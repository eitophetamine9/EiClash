import { randomUUID } from 'node:crypto';
import {
  computeNextPollAt,
  mergeApiPlayer,
  normalizeTag,
  type Dataset,
} from '@eiclashtracker/core';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { CocApiError, type CocApiClient } from '../coc/client';
import type { ServerConfig } from '../config';
import type { StoreRepository } from '../db/repository';
import { resolveUserVillageParam } from '../validation';
import { resolveSession } from './auth';

export interface SyncRouteDeps {
  repo: StoreRepository;
  config: ServerConfig;
  cocClient: CocApiClient;
  dataset: Dataset;
  nowFn?: () => number;
}

export function registerSyncRoutes(app: FastifyInstance, deps: SyncRouteDeps): void {
  const { repo, config, cocClient, dataset } = deps;
  const nowFn = deps.nowFn ?? (() => Date.now());

  // Public sync status endpoint (never exposes COC_API_KEY)
  app.get('/api/sync/status', async (_request, reply) => {
    return reply.code(200).send(cocClient.getStatus());
  });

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

    protectedScope.put<{ Params: { villageId: string } }>(
      '/api/villages/:villageId/tag',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Invalid villageId parameter.',
          });
        }
        const villageId = resolved.villageId;

        const body =
          typeof request.body === 'object' && request.body !== null
            ? (request.body as Record<string, unknown>)
            : {};

        let normalizedTag: string | null;
        if (body.tag === null || body.tag === '') {
          normalizedTag = null;
        } else if (typeof body.tag === 'string') {
          normalizedTag = normalizeTag(body.tag);
          if (!normalizedTag) {
            return reply.code(400).send({
              error: 'INVALID_TAG',
              message: 'Please enter a valid Clash of Clans player tag (e.g. #2PP).',
            });
          }
        } else {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Body must contain tag as a string or null.',
          });
        }

        const record = await repo.updateVillageTag(user.id, villageId, normalizedTag);
        if (!record) {
          return reply.code(404).send({
            error: 'VILLAGE_NOT_FOUND',
            message: 'Village not found.',
          });
        }

        return reply.code(200).send({ record });
      },
    );

    protectedScope.post<{ Params: { villageId: string } }>(
      '/api/villages/:villageId/sync',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Invalid villageId parameter.',
          });
        }
        const villageId = resolved.villageId;
        const existing = resolved.record;
        if (!existing) {
          return reply.code(404).send({
            error: 'VILLAGE_NOT_FOUND',
            message: 'Village not found.',
          });
        }

        const tag = normalizeTag(existing.village.tag);
        if (!tag) {
          return reply.code(400).send({
            error: 'NO_PLAYER_TAG',
            message: 'This village does not have a valid player tag registered for API sync.',
          });
        }

        const now = nowFn();
        try {
          const { player, cached, cacheExpiresAt } = await cocClient.fetchPlayer(tag);
          const { village: mergedVillage, summary } = mergeApiPlayer(
            existing.village,
            player,
            dataset,
            now,
          );

          const record = await repo.upsertVillage(user.id, villageId, mergedVillage);
          const nextPoll = computeNextPollAt(mergedVillage, dataset, now);
          await repo.updatePollSchedule(user.id, villageId, nextPoll?.at ?? null, now, null);

          if (mergedVillage.playerProfile) {
            const p = mergedVillage.playerProfile;
            await repo.recordPlayerSnapshot({
              id: randomUUID(),
              userId: user.id,
              villageId,
              recordedAt: new Date(now),
              townHall: mergedVillage.townHall.value,
              trophies: p.trophies ?? 0,
              bestTrophies: p.bestTrophies ?? p.trophies ?? 0,
              builderBaseTrophies: p.builderBaseTrophies ?? 0,
              warStars: p.warStars ?? 0,
              attackWins: p.attackWins ?? 0,
              defenseWins: p.defenseWins ?? 0,
              donations: p.donations ?? 0,
              leagueName: p.league?.name ?? null,
              activeSuperTroops: p.activeSuperTroops,
              equippedGear: p.equippedGear,
            });
          }

          return reply.code(200).send({
            record,
            summary,
            cached,
            cacheExpiresAt,
            syncedAt: now,
          });
        } catch (err) {
          if (err instanceof CocApiError) {
            if (err.code !== 'API_NOT_CONFIGURED' && err.code !== 'INVALID_TAG') {
              await repo.updatePollSchedule(
                user.id,
                villageId,
                now + (err.retryAfterMs ?? 60_000),
                undefined,
                err.code,
              );
            }
            return reply.code(err.httpStatus).send({
              error: err.code,
              message: err.message,
              ...(err.retryAfterMs !== undefined ? { retryAfterMs: err.retryAfterMs } : {}),
            });
          }
          throw err;
        }
      },
    );

    protectedScope.get<{ Params: { villageId: string } }>(
      '/api/villages/:villageId/snapshots',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'Invalid villageId parameter.',
          });
        }
        if (!resolved.record) {
          return reply.code(404).send({
            error: 'VILLAGE_NOT_FOUND',
            message: 'Village not found.',
          });
        }
        const snapshots = await repo.listPlayerSnapshots(user.id, resolved.villageId, 90);
        return reply.code(200).send({ snapshots });
      },
    );
  });
}
