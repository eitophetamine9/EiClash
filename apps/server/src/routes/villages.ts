import {
  calculateProgress,
  countBuilders,
  type Dataset,
  type DiscountConfig,
  type DiscountSelection,
} from '@eiclashtracker/core';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ServerConfig } from '../config';
import type { MigrateVillageEntry, PublicUser, StoreRepository } from '../db/repository';
import {
  resolveUserVillageParam,
  validateDiscounts,
  validateVillage,
  villageIdMatchesParam,
} from '../validation';
import { resolveSession } from './auth';

const MAX_MIGRATE_BATCH_SIZE = 50;

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: PublicUser;
  }
}

export function registerVillageRoutes(
  app: FastifyInstance,
  deps: {
    repo: StoreRepository;
    config: ServerConfig;
    dataset?: Dataset;
    discounts?: DiscountConfig;
    nowFn?: () => number;
  },
): void {
  const { repo, config, dataset, discounts } = deps;
  const nowFn = deps.nowFn ?? Date.now;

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

    protectedScope.get('/api/villages', async (request, reply) => {
      const user = request.authUser!;
      const villages = await repo.listVillages(user.id);
      return reply.code(200).send({ villages });
    });

    protectedScope.get<{ Params: { villageId: string } }>(
      '/api/villages/:villageId/builder-base',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Invalid villageId parameter.',
          });
        }

        const record = resolved.record;
        if (!record) {
          return reply.code(404).send({
            error: 'NOT_FOUND',
            message: 'Village not found.',
          });
        }

        const groups = record.village.groups.filter((g) => g.village === 'builderBase');
        const activeUpgrades = record.village.upgrades.filter((u) => u.village === 'builderBase');
        const builderHall = record.village.builderHall?.value ?? null;
        const hasBuilderBase = builderHall !== null || groups.length > 0 || activeUpgrades.length > 0;
        const now = nowFn();

        const progress =
          hasBuilderBase && dataset && discounts
            ? calculateProgress(record.village, {
                dataset,
                discounts,
                discountSelection: record.discounts,
                now,
                villageType: 'builderBase',
              })
            : null;

        return reply.code(200).send({
          villageId: record.id,
          builderHall,
          hasBuilderBase,
          builders: hasBuilderBase ? countBuilders(record.village, 'builderBase') : 0,
          progress,
          activeUpgrades,
          groups,
          updatedAt: record.updatedAt,
        });
      },
    );

    protectedScope.get<{ Params: { villageId: string } }>(
      '/api/villages/:villageId/summary',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Invalid villageId parameter.',
          });
        }

        const record = resolved.record;
        if (!record) {
          return reply.code(404).send({
            error: 'NOT_FOUND',
            message: 'Village not found.',
          });
        }

        const hasBuilderBase =
          record.village.builderHall !== undefined ||
          record.village.groups.some((g) => g.village === 'builderBase');
        const now = nowFn();

        const home =
          dataset && discounts
            ? calculateProgress(record.village, {
                dataset,
                discounts,
                discountSelection: record.discounts,
                now,
                villageType: 'home',
              })
            : null;

        const builderBase =
          hasBuilderBase && dataset && discounts
            ? calculateProgress(record.village, {
                dataset,
                discounts,
                discountSelection: record.discounts,
                now,
                villageType: 'builderBase',
              })
            : null;

        return reply.code(200).send({
          villageId: record.id,
          townHall: record.village.townHall.value,
          builderHall: record.village.builderHall?.value ?? null,
          hasBuilderBase,
          home,
          builderBase,
          updatedAt: record.updatedAt,
        });
      },
    );

    protectedScope.put<{ Params: { villageId: string } }>(
      '/api/villages/:villageId',
      async (request, reply) => {
        const user = request.authUser!;
        const villageId = request.params.villageId?.trim();
        if (!villageId || villageId.length > 128) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Invalid villageId parameter.',
          });
        }

        const body =
          typeof request.body === 'object' && request.body !== null
            ? (request.body as Record<string, unknown>)
            : {};

        const villageResult = validateVillage(body.village);
        if (!villageResult.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: villageResult.message,
          });
        }

        if (!villageIdMatchesParam(villageId, villageResult.value.id)) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Path villageId must match village.id.',
          });
        }

        let discounts: DiscountSelection | undefined;
        if (body.discounts !== undefined) {
          const discountsResult = validateDiscounts(body.discounts);
          if (!discountsResult.ok) {
            return reply.code(400).send({
              error: 'VALIDATION_ERROR',
              message: discountsResult.message,
            });
          }
          discounts = discountsResult.value;
        }

        const record = await repo.upsertVillage(
          user.id,
          villageResult.value.id,
          villageResult.value,
          discounts,
        );
        return reply.code(200).send({ record });
      },
    );

    protectedScope.delete<{ Params: { villageId: string } }>(
      '/api/villages/:villageId',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Invalid villageId parameter.',
          });
        }

        await repo.deleteVillage(user.id, resolved.villageId);
        return reply.code(204).send();
      },
    );

    protectedScope.post('/api/villages/migrate', async (request, reply) => {
      const user = request.authUser!;
      const body =
        typeof request.body === 'object' && request.body !== null
          ? (request.body as Record<string, unknown>)
          : {};

      if (!Array.isArray(body.villages)) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Body must contain a villages array.',
        });
      }

      if (body.villages.length > MAX_MIGRATE_BATCH_SIZE) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: `Cannot migrate more than ${MAX_MIGRATE_BATCH_SIZE} villages in one request.`,
        });
      }

      if (body.force !== undefined && typeof body.force !== 'boolean') {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'force flag must be a boolean.',
        });
      }

      const entries: MigrateVillageEntry[] = [];
      for (let i = 0; i < body.villages.length; i += 1) {
        const item = body.villages[i];
        if (typeof item !== 'object' || item === null || Array.isArray(item)) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: `villages[${i}] must be an object containing a village field.`,
          });
        }

        const record = item as Record<string, unknown>;
        const villageResult = validateVillage(record.village);
        if (!villageResult.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: `villages[${i}].village: ${villageResult.message}`,
          });
        }

        let discounts: DiscountSelection | undefined;
        if (record.discounts !== undefined) {
          const discountsResult = validateDiscounts(record.discounts);
          if (!discountsResult.ok) {
            return reply.code(400).send({
              error: 'VALIDATION_ERROR',
              message: `villages[${i}].discounts: ${discountsResult.message}`,
            });
          }
          discounts = discountsResult.value;
        }

        entries.push({ village: villageResult.value, discounts });
      }

      const result = await repo.migrateVillages(user.id, entries, {
        force: body.force === true,
      });

      return reply.code(200).send(result);
    });
  });
}
