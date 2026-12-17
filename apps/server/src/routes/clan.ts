import type { FastifyInstance } from 'fastify';
import { normalizeTag } from '@eiclashtracker/core';
import { CocApiError, type CocApiClient } from '../coc/client';

export interface ClanRouteDeps {
  cocClient: CocApiClient;
}

function decodeClanTagParam(raw: string): string | null {
  const decoded = decodeURIComponent(raw).trim();
  const withHash = decoded.startsWith('#') ? decoded : `#${decoded}`;
  return normalizeTag(withHash);
}

export function registerClanRoutes(app: FastifyInstance, deps: ClanRouteDeps): void {
  const { cocClient } = deps;

  app.get<{ Params: { clanTag: string } }>('/api/clans/:clanTag', async (request, reply) => {
    const tag = decodeClanTagParam(request.params.clanTag);
    if (!tag) {
      return reply.code(400).send({
        error: 'INVALID_TAG',
        message: 'Please enter a valid Clash of Clans clan tag (e.g. #2PP).',
      });
    }

    try {
      const result = await cocClient.fetchClan(tag);
      return reply.code(200).send(result);
    } catch (err) {
      if (err instanceof CocApiError) {
        return reply.code(err.httpStatus).send({
          error: err.code,
          message: err.message,
        });
      }
      throw err;
    }
  });

  app.get<{ Params: { clanTag: string } }>(
    '/api/clans/:clanTag/currentwar',
    async (request, reply) => {
      const tag = decodeClanTagParam(request.params.clanTag);
      if (!tag) {
        return reply.code(400).send({
          error: 'INVALID_TAG',
          message: 'Please enter a valid Clash of Clans clan tag.',
        });
      }

      try {
        const result = await cocClient.fetchClanCurrentWar(tag);
        return reply.code(200).send(result);
      } catch (err) {
        if (err instanceof CocApiError) {
          return reply.code(err.httpStatus).send({
            error: err.code,
            message: err.message,
          });
        }
        throw err;
      }
    },
  );
}
