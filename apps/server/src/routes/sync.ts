import { randomBytes, randomUUID } from 'node:crypto';
import {
  computeNextPollAt,
  mergeApiPlayer,
  normalizeTag,
  parseExport,
  reconcileReimport,
  type Dataset,
  type IdMap,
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
  idMap?: IdMap;
  nowFn?: () => number;
}

function extractRawExportText(body: unknown): string | null {
  if (typeof body === 'string') {
    const trimmed = body.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const rec = body as Record<string, unknown>;
    if (typeof rec.export === 'string' && rec.export.trim().length > 0) {
      return rec.export.trim();
    }
    if (typeof rec.json === 'string' && rec.json.trim().length > 0) {
      return rec.json.trim();
    }
    if ('buildings' in rec) {
      return JSON.stringify(rec);
    }
  }
  return null;
}

export function registerSyncRoutes(app: FastifyInstance, deps: SyncRouteDeps): void {
  const { repo, config, cocClient, dataset, idMap } = deps;
  const nowFn = deps.nowFn ?? (() => Date.now());

  // Public sync status endpoint (never exposes COC_API_KEY)
  app.get('/api/sync/status', async (_request, reply) => {
    return reply.code(200).send(cocClient.getStatus());
  });

  // Public token-authenticated background Auto-Sync Webhook (for iOS Shortcuts / Android MacroDroid)
  app.post<{ Params: { token: string } }>('/api/sync/webhook/:token', async (request, reply) => {
    const token = request.params.token?.trim();
    if (!token || token.length < 16 || token.length > 128) {
      return reply.code(404).send({
        error: 'WEBHOOK_NOT_FOUND',
        message: 'Invalid or revoked Auto-Sync webhook token.',
      });
    }

    const hook = await repo.findSyncWebhookByToken(token);
    if (!hook) {
      return reply.code(404).send({
        error: 'WEBHOOK_NOT_FOUND',
        message: 'Invalid or revoked Auto-Sync webhook token.',
      });
    }

    if (!idMap) {
      return reply.code(503).send({
        error: 'SERVICE_UNAVAILABLE',
        message: 'Dataset ID map is unavailable on this server.',
      });
    }

    const rawText = extractRawExportText(request.body);
    if (!rawText) {
      return reply.code(400).send({
        error: 'INVALID_EXPORT',
        message: 'Send your Clash of Clans village export JSON in the request body.',
      });
    }

    const existing = await repo.getVillage(hook.userId, hook.villageId);
    if (!existing) {
      return reply.code(404).send({
        error: 'VILLAGE_NOT_FOUND',
        message: 'Target village no longer exists.',
      });
    }

    const now = nowFn();
    const parsed = parseExport(rawText, {
      dataset,
      idMap,
      now,
      fallbackVillageId: hook.villageId,
    });
    if (!parsed.ok) {
      return reply.code(400).send({
        error: 'INVALID_EXPORT',
        message: parsed.errors[0]?.message ?? 'Malformed Clash of Clans village export JSON.',
        errors: parsed.errors.slice(0, 5),
      });
    }

    const { village: reconciled, changes } = reconcileReimport(existing.village, parsed.village, now);
    let finalVillage = reconciled;
    let apiSynced = false;

    // Best-effort chain official Supercell API merge right after export reconcile
    const tag = normalizeTag(finalVillage.tag);
    if (tag && cocClient.getStatus().configured) {
      try {
        const { player } = await cocClient.fetchPlayer(tag);
        const merged = mergeApiPlayer(finalVillage, player, dataset, now);
        finalVillage = merged.village;
        apiSynced = true;
      } catch {
        // Export sync still succeeds even if Supercell API is temporarily unavailable
      }
    }

    await repo.upsertVillage(hook.userId, hook.villageId, finalVillage);
    const nextPoll = computeNextPollAt(finalVillage, dataset, now);
    await repo.updatePollSchedule(
      hook.userId,
      hook.villageId,
      nextPoll?.at ?? null,
      apiSynced ? now : undefined,
      apiSynced ? null : undefined,
    );
    await repo.touchSyncWebhook(token, new Date(now));

    if (apiSynced && finalVillage.playerProfile) {
      const p = finalVillage.playerProfile;
      await repo.recordPlayerSnapshot({
        id: randomUUID(),
        userId: hook.userId,
        villageId: hook.villageId,
        recordedAt: new Date(now),
        townHall: finalVillage.townHall.value,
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
      ok: true,
      villageId: hook.villageId,
      townHall: finalVillage.townHall.value,
      builderHall: finalVillage.builderHall?.value ?? null,
      activeUpgrades: finalVillage.upgrades.filter((u) => u.status === 'in_progress').length,
      confirmed: changes.filter((c) => c.result === 'confirmed_finished').length,
      carriedOver: changes.filter((c) => c.result === 'carried_over').length,
      apiSynced,
      syncedAt: now,
    });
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
              leagueName: p.leagueTier?.name ?? p.league?.name ?? null,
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

    protectedScope.get<{ Params: { villageId: string } }>(
      '/api/villages/:villageId/sync-webhook',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Invalid villageId.' });
        }
        if (!resolved.record) {
          return reply.code(404).send({ error: 'VILLAGE_NOT_FOUND', message: 'Village not found.' });
        }
        const webhook = await repo.getSyncWebhook(user.id, resolved.villageId);
        return reply.code(200).send({ webhook });
      },
    );

    protectedScope.post<{ Params: { villageId: string } }>(
      '/api/villages/:villageId/sync-webhook',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Invalid villageId.' });
        }
        if (!resolved.record) {
          return reply.code(404).send({ error: 'VILLAGE_NOT_FOUND', message: 'Village not found.' });
        }
        const token = randomBytes(24).toString('base64url');
        const webhook = await repo.upsertSyncWebhook(user.id, resolved.villageId, token);
        return reply.code(201).send({ webhook });
      },
    );

    protectedScope.delete<{ Params: { villageId: string } }>(
      '/api/villages/:villageId/sync-webhook',
      async (request, reply) => {
        const user = request.authUser!;
        const resolved = await resolveUserVillageParam(repo, user.id, request.params.villageId);
        if (!resolved.ok) {
          return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Invalid villageId.' });
        }
        await repo.deleteSyncWebhook(user.id, resolved.villageId);
        return reply.code(204).send();
      },
    );
  });
}
