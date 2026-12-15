import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ServerConfig } from '../config';
import type { StoreRepository } from '../db/repository';
import { resolveUserVillageParam } from '../validation';
import { resolveSession } from './auth';

function generateShareToken(): string {
  return randomBytes(24).toString('base64url');
}

export function registerShareRoutes(
  app: FastifyInstance,
  deps: { repo: StoreRepository; config: ServerConfig },
): void {
  const { repo, config } = deps;

  // Public, read-only sanitized village progress snapshot
  app.get<{ Params: { token: string } }>('/api/share/:token', async (request, reply) => {
    const token = request.params.token?.trim();
    if (!token || token.length > 128) {
      return reply.code(404).send({
        error: 'NOT_FOUND',
        message: 'Share link not found or revoked.',
      });
    }

    const shared = await repo.getShareByToken(token);
    if (!shared) {
      return reply.code(404).send({
        error: 'NOT_FOUND',
        message: 'Share link not found or revoked.',
      });
    }

    return reply.code(200).send({
      token: shared.token,
      sharedAt: shared.sharedAt,
      village: shared.village,
      discounts: shared.discounts,
    });
  });

  // Authenticated share management routes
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

    protectedScope.post<{ Params: { villageId: string } }>(
      '/api/villages/:villageId/share',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Invalid villageId parameter.',
          });
        }

        const share = await repo.createOrGetShare(
          user.id,
          resolved.villageId,
          generateShareToken(),
        );
        if (!share) {
          return reply.code(404).send({
            error: 'NOT_FOUND',
            message: 'Village not found.',
          });
        }

        return reply.code(200).send({
          token: share.token,
          urlPath: `/share/${share.token}`,
          createdAt: share.createdAt,
        });
      },
    );

    protectedScope.delete<{ Params: { villageId: string } }>(
      '/api/villages/:villageId/share',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Invalid villageId parameter.',
          });
        }

        await repo.revokeShare(user.id, resolved.villageId);
        return reply.code(204).send();
      },
    );
  });
}
