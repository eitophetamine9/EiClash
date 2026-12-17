import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  validateCocLayoutUrl,
  type BaseLayoutCategory,
  type BaseLayoutData,
  type VillageType,
} from '@eiclashtracker/core';
import type { ServerConfig } from '../config';
import type { StoreRepository } from '../db/repository';
import { resolveUserVillageParam } from '../validation';
import { resolveSession } from './auth';

const VALID_CATEGORIES = new Set<BaseLayoutCategory>(['war', 'farming', 'trophy', 'builderBase']);
const VALID_VILLAGE_TYPES = new Set<VillageType>(['home', 'builderBase']);

function generateLayoutShareToken(): string {
  return randomBytes(18).toString('base64url');
}

function validateLayoutPayload(body: unknown):
  | {
      ok: true;
      name: string;
      category: BaseLayoutCategory;
      villageType: VillageType;
      layout: BaseLayoutData;
      cocLayoutUrl: string | null;
      isPublic: boolean;
      tags: string[];
    }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const b = body as Record<string, unknown>;
  const name = typeof b.name === 'string' ? b.name.trim() : '';
  if (!name || name.length > 80) {
    return { ok: false, error: 'Layout name must be between 1 and 80 characters.' };
  }

  const category = (typeof b.category === 'string' ? b.category : 'war') as BaseLayoutCategory;
  if (!VALID_CATEGORIES.has(category)) {
    return { ok: false, error: 'Invalid layout category.' };
  }

  const villageType = (typeof b.villageType === 'string' ? b.villageType : 'home') as VillageType;
  if (!VALID_VILLAGE_TYPES.has(villageType)) {
    return { ok: false, error: 'Invalid villageType.' };
  }

  const layout = b.layout as Partial<BaseLayoutData> | undefined;
  if (
    !layout ||
    typeof layout !== 'object' ||
    typeof layout.gridSize !== 'number' ||
    layout.gridSize < 16 ||
    layout.gridSize > 60 ||
    !Array.isArray(layout.buildings) ||
    layout.buildings.length > 600
  ) {
    return { ok: false, error: 'Invalid layout grid data.' };
  }

  let cocLayoutUrl: string | null = null;
  if (typeof b.cocLayoutUrl === 'string' && b.cocLayoutUrl.trim().length > 0) {
    const check = validateCocLayoutUrl(b.cocLayoutUrl);
    if (!check.ok) {
      return { ok: false, error: check.error };
    }
    cocLayoutUrl = check.parsed.url;
  }

  const isPublic = b.isPublic === true;
  const tags: string[] = Array.isArray(b.tags)
    ? b.tags
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim().toLowerCase().slice(0, 24))
        .slice(0, 5)
    : [];

  return {
    ok: true,
    name,
    category,
    villageType,
    layout: {
      gridSize: Math.floor(layout.gridSize),
      villageType,
      townHallLevel:
        typeof layout.townHallLevel === 'number' && Number.isFinite(layout.townHallLevel)
          ? Math.max(1, Math.floor(layout.townHallLevel))
          : 1,
      buildings: layout.buildings,
    },
    cocLayoutUrl,
    isPublic,
    tags,
  };
}

export function registerLayoutRoutes(
  app: FastifyInstance,
  deps: { repo: StoreRepository; config: ServerConfig },
): void {
  const { repo, config } = deps;

  // Public read-only shared layout endpoint (powers /share/layout/:token & QR scan)
  app.get<{ Params: { token: string } }>('/api/share/layout/:token', async (request, reply) => {
    const token = request.params.token?.trim();
    if (!token || token.length > 128) {
      return reply.code(404).send({
        error: 'NOT_FOUND',
        message: 'Shared base layout not found.',
      });
    }
    const found = await repo.getBaseLayoutByShareToken(token);
    if (!found) {
      return reply.code(404).send({
        error: 'NOT_FOUND',
        message: 'Shared base layout not found.',
      });
    }
    return reply.code(200).send(found);
  });

  // Public opt-in Community Base Gallery browse endpoint
  app.get<{
    Querystring: { villageType?: string; th?: string; category?: string; limit?: string };
  }>('/api/layouts/public', async (request, reply) => {
    const q = request.query ?? {};
    const villageType = VALID_VILLAGE_TYPES.has(q.villageType as VillageType)
      ? (q.villageType as VillageType)
      : undefined;
    const category = VALID_CATEGORIES.has(q.category as BaseLayoutCategory)
      ? (q.category as BaseLayoutCategory)
      : undefined;
    const thNum = q.th ? Number.parseInt(q.th, 10) : NaN;
    const townHallLevel = Number.isFinite(thNum) && thNum >= 1 && thNum <= 25 ? thNum : undefined;
    const limNum = q.limit ? Number.parseInt(q.limit, 10) : NaN;
    const limit = Number.isFinite(limNum) && limNum >= 1 ? Math.min(60, limNum) : 30;

    const layouts = await repo.listPublicBaseLayouts({
      villageType,
      category,
      townHallLevel,
      limit,
    });
    return reply.code(200).send({ layouts });
  });

  // Record a community base clone into a user's Studio
  app.post<{ Params: { token: string } }>(
    '/api/layouts/public/:token/clone',
    async (request, reply) => {
      const token = request.params.token?.trim();
      if (!token || token.length > 128) {
        return reply.code(404).send({ error: 'NOT_FOUND', message: 'Public layout not found.' });
      }
      const updated = await repo.incrementPublicLayoutCloneCount(token);
      if (!updated) {
        return reply.code(404).send({ error: 'NOT_FOUND', message: 'Public layout not found.' });
      }
      return reply.code(200).send({ layout: updated });
    },
  );

  // Authenticated CRUD endpoints for a user's saved village layouts
  app.register(async (protectedScope) => {
    protectedScope.addHook('preHandler', async (request: FastifyRequest, reply: FastifyReply) => {
      const resolved = await resolveSession(request, repo, config);
      if (!resolved) {
        return reply.code(401).send({
          error: 'UNAUTHORIZED',
          message: 'Authentication required.',
        });
      }
      request.authUser = resolved.user;
    });

    protectedScope.get<{ Params: { villageId: string } }>(
      '/api/villages/:villageId/layouts',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Invalid villageId parameter.',
          });
        }
        const layouts = await repo.listBaseLayouts(user.id, resolved.villageId);
        return reply.code(200).send({ layouts });
      },
    );

    protectedScope.post<{ Params: { villageId: string } }>(
      '/api/villages/:villageId/layouts',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Invalid villageId parameter.',
          });
        }

        const parsed = validateLayoutPayload(request.body);
        if (!parsed.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: parsed.error,
          });
        }

        const created = await repo.upsertBaseLayout({
          id: randomUUID(),
          userId: user.id,
          villageId: resolved.villageId,
          name: parsed.name,
          category: parsed.category,
          villageType: parsed.villageType,
          layout: parsed.layout,
          cocLayoutUrl: parsed.cocLayoutUrl,
          shareToken: generateLayoutShareToken(),
          isPublic: parsed.isPublic,
          tags: parsed.tags,
        });
        if (!created) {
          return reply.code(404).send({
            error: 'NOT_FOUND',
            message: 'Village not found.',
          });
        }
        return reply.code(201).send({ layout: created });
      },
    );

    protectedScope.put<{ Params: { villageId: string; layoutId: string } }>(
      '/api/villages/:villageId/layouts/:layoutId',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Invalid villageId parameter.',
          });
        }

        const layoutId = request.params.layoutId?.trim();
        if (!layoutId || layoutId.length > 80) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Invalid layoutId parameter.',
          });
        }

        const parsed = validateLayoutPayload(request.body);
        if (!parsed.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: parsed.error,
          });
        }

        const saved = await repo.upsertBaseLayout({
          id: layoutId,
          userId: user.id,
          villageId: resolved.villageId,
          name: parsed.name,
          category: parsed.category,
          villageType: parsed.villageType,
          layout: parsed.layout,
          cocLayoutUrl: parsed.cocLayoutUrl,
          shareToken: generateLayoutShareToken(),
          isPublic: parsed.isPublic,
          tags: parsed.tags,
        });
        if (!saved) {
          return reply.code(404).send({
            error: 'NOT_FOUND',
            message: 'Village or layout not found.',
          });
        }
        return reply.code(200).send({ layout: saved });
      },
    );

    protectedScope.delete<{ Params: { villageId: string; layoutId: string } }>(
      '/api/villages/:villageId/layouts/:layoutId',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Invalid villageId parameter.',
          });
        }

        const deleted = await repo.deleteBaseLayout(
          user.id,
          resolved.villageId,
          request.params.layoutId,
        );
        if (!deleted) {
          return reply.code(404).send({
            error: 'NOT_FOUND',
            message: 'Layout not found.',
          });
        }
        return reply.code(204).send();
      },
    );
  });
}
