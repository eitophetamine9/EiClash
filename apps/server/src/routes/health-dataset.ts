import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { SERVER_VERSION } from '../config';
import type { DatasetAssets, LoadedJsonAsset } from '../dataset';
import type { StoreRepository } from '../db/repository';

const DATASET_CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=86400';

function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch) return false;
  const trimmed = ifNoneMatch.trim();
  if (trimmed === '*') return true;
  const candidates = trimmed.split(',').map((part) => part.trim());
  for (const candidate of candidates) {
    if (candidate === etag || candidate === `W/${etag}`) {
      return true;
    }
  }
  return false;
}

function sendJsonAsset(
  request: FastifyRequest,
  reply: FastifyReply,
  asset: LoadedJsonAsset,
): FastifyReply {
  reply.header('ETag', asset.etag);
  reply.header('Cache-Control', DATASET_CACHE_CONTROL);

  const ifNoneMatch = request.headers['if-none-match'];
  const headerValue = Array.isArray(ifNoneMatch) ? ifNoneMatch.join(',') : ifNoneMatch;

  if (etagMatches(headerValue, asset.etag)) {
    return reply.code(304).send();
  }

  return reply
    .code(200)
    .type('application/json; charset=utf-8')
    .send(asset.body);
}

export function registerHealthAndDatasetRoutes(
  app: FastifyInstance,
  deps: { repo: StoreRepository; assets: DatasetAssets },
): void {
  app.get('/api/health', async (_request, reply) => {
    const healthy = await deps.repo.healthCheck();
    if (!healthy) {
      return reply.code(503).send({
        ok: false,
        db: 'error',
        version: SERVER_VERSION,
      });
    }

    return reply.code(200).send({
      ok: true,
      db: deps.repo.kind === 'postgres' ? 'ok' : 'memory',
      version: SERVER_VERSION,
    });
  });

  app.get('/api/dataset', async (request, reply) => {
    return sendJsonAsset(request, reply, deps.assets.dataset);
  });

  app.get('/api/id-map', async (request, reply) => {
    return sendJsonAsset(request, reply, deps.assets.idMap);
  });

  app.get('/api/discounts', async (request, reply) => {
    return sendJsonAsset(request, reply, deps.assets.discounts);
  });
}
