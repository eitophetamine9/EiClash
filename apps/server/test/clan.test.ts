import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app';
import { CocApiClient } from '../src/coc/client';
import { loadDatasetAssets } from '../src/dataset';
import { MemoryRepository } from '../src/db/memory-repository';
import { makeTestConfig } from './helpers';

const assets = loadDatasetAssets();

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

describe('Clan & Current War API routes', () => {
  it('fetches clan roster with caching and handles private war logs gracefully without opening circuit', async () => {
    const fetchMock: typeof fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.endsWith('/currentwar')) {
        return jsonResponse({ reason: 'accessDenied', message: 'War log is private' }, 403);
      }
      return jsonResponse(
        {
          tag: '#2PP8YQ9V',
          name: 'EiClash Elite',
          clanLevel: 21,
          clanPoints: 49200,
          warWins: 310,
          warWinStreak: 7,
          isWarLogPublic: false,
          members: 2,
          warLeague: { id: 48000016, name: 'Champion League III' },
          memberList: [
            {
              tag: '#2PP',
              name: 'Chief One',
              role: 'leader',
              townHallLevel: 17,
              expLevel: 240,
              trophies: 5600,
              builderBaseTrophies: 4200,
              clanRank: 1,
              donations: 4500,
              donationsReceived: 1200,
            },
          ],
        },
        200,
        { 'cache-control': 'max-age=60' },
      );
    });

    const cocClient = new CocApiClient({ apiKey: 'test-key', fetchFn: fetchMock });
    const app = await buildApp({
      config: makeTestConfig({ cocApiKey: 'test-key' }),
      repo: new MemoryRepository(assets.parsedDataset),
      assets,
      cocClient,
    });

    try {
      const res1 = await app.inject({ method: 'GET', url: '/api/clans/2PP8YQ9V' });
      expect(res1.statusCode).toBe(200);
      const body1 = res1.json<{ clan: { name: string; warWinStreak: number }; cached: boolean }>();
      expect(body1.clan.name).toBe('EiClash Elite');
      expect(body1.clan.warWinStreak).toBe(7);
      expect(body1.cached).toBe(false);

      // Cached on second request
      const res2 = await app.inject({ method: 'GET', url: '/api/clans/%232PP8YQ9V' });
      expect(res2.statusCode).toBe(200);
      expect(res2.json<{ cached: boolean }>().cached).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Private war log returns 200 with privateWarLog=true and does NOT trip API circuit breaker
      const warRes = await app.inject({ method: 'GET', url: '/api/clans/2PP8YQ9V/currentwar' });
      expect(warRes.statusCode).toBe(200);
      const warBody = warRes.json<{ war: null; privateWarLog: boolean }>();
      expect(warBody.war).toBeNull();
      expect(warBody.privateWarLog).toBe(true);
      expect(cocClient.getStatus().healthy).toBe(true);
    } finally {
      await app.close();
    }
  });
});
