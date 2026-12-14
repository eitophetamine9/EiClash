import { describe, expect, it } from 'vitest';
import { parseExport } from '@eiclashtracker/core';
import {
  ApiError,
  buildStoreFromServerRecords,
  deleteServerVillage,
  fetchCurrentUser,
  findLocalVillagesToMigrate,
  loadGameDataWithFallback,
  loginAccount,
  logoutAccount,
  migrateLocalVillages,
  registerAccount,
  saveServerVillage,
  type FetchLike,
  type ServerVillageRecord,
} from '../src/api';
import { dataset, discountConfig, idMap } from '../src/data';
import { emptyStore, updateDiscountSelection, upsertVillage } from '../src/storage';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: status === 204 ? undefined : { 'content-type': 'application/json' },
  });
}

function makeSampleVillage(tag: string, thLevel: number, now = 1_765_700_000_000) {
  const parsed = parseExport(
    JSON.stringify({
      tag,
      buildings: [{ data: 1000001, lvl: thLevel }],
    }),
    { dataset, idMap, now },
  );
  if (!parsed.ok) throw new Error('expected valid sample village');
  return parsed.village;
}

describe('Phase 2 API client & migration helpers', () => {
  it('loads dataset from backend /api/* when available and falls back cleanly when offline', async () => {
    const serverFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url === '/api/dataset') return jsonResponse(dataset);
      if (url === '/api/id-map') return jsonResponse(idMap);
      if (url === '/api/discounts') return jsonResponse(discountConfig);
      return jsonResponse({ error: 'Not found' }, 404);
    };

    const live = await loadGameDataWithFallback(
      { dataset, idMap, discountConfig },
      { fetchImpl: serverFetch },
    );
    expect(live.source).toBe('server');
    expect(live.dataset.datasetVersion).toBe(dataset.datasetVersion);

    const offlineFetch: FetchLike = async () => {
      throw new TypeError('Failed to fetch');
    };
    const fallback = await loadGameDataWithFallback(
      { dataset, idMap, discountConfig },
      { fetchImpl: offlineFetch },
    );
    expect(fallback.source).toBe('bundled');
    expect(fallback.dataset.datasetVersion).toBe(dataset.datasetVersion);
  });

  it('sends credentials: include on auth calls and surfaces server ApiError messages', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const mockFetch: FetchLike = async (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url === '/api/auth/me') {
        return jsonResponse({ user: null });
      }
      if (url === '/api/auth/register') {
        return jsonResponse(
          {
            user: {
              id: 'u1',
              email: 'chief@example.com',
              displayName: 'Chief',
              createdAt: '2026-12-14T00:00:00Z',
            },
          },
          201,
        );
      }
      if (url === '/api/auth/login') {
        return jsonResponse({ error: 'Invalid email or password' }, 401);
      }
      if (url === '/api/auth/logout') {
        return jsonResponse(null, 204);
      }
      return jsonResponse({ error: 'Unexpected' }, 500);
    };

    expect(await fetchCurrentUser(mockFetch)).toBeNull();
    expect(calls[0]?.init?.credentials).toBe('include');

    const user = await registerAccount(
      { email: ' chief@example.com ', password: 'password123', displayName: ' Chief ' },
      mockFetch,
    );
    expect(user.id).toBe('u1');
    expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({
      email: 'chief@example.com',
      password: 'password123',
      displayName: 'Chief',
    });

    await expect(
      loginAccount({ email: 'chief@example.com', password: 'wrong' }, mockFetch),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      message: 'Invalid email or password',
    });

    await logoutAccount(mockFetch);
    expect(calls[3]?.init?.method).toBe('POST');
  });

  it('URL-encodes player tag village IDs for PUT/DELETE and migrates local villages', async () => {
    const village = makeSampleVillage('#2PP8YQ9V', 14);
    const seenUrls: string[] = [];

    const mockFetch: FetchLike = async (input, init) => {
      const url = String(input);
      seenUrls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url === '/api/villages/%232PP8YQ9V' && init?.method === 'PUT') {
        return jsonResponse({
          record: {
            id: village.id,
            village,
            discounts: { goldPass: '20' },
            updatedAt: '2026-12-14T10:00:00Z',
          },
        });
      }
      if (url === '/api/villages/%232PP8YQ9V' && init?.method === 'DELETE') {
        return jsonResponse(null, 204);
      }
      if (url === '/api/villages/migrate' && init?.method === 'POST') {
        return jsonResponse({
          imported: 1,
          skipped: 0,
          villages: [
            {
              id: village.id,
              village,
              discounts: { goldPass: '15' },
              updatedAt: '2026-12-14T10:05:00Z',
            },
          ],
        });
      }
      throw new ApiError('Unexpected request', 500);
    };

    const saved = await saveServerVillage(village.id, village, { goldPass: '20' }, mockFetch);
    expect(saved.id).toBe('#2PP8YQ9V');

    const migrated = await migrateLocalVillages(
      [{ village, discounts: { goldPass: '15' } }],
      { fetchImpl: mockFetch },
    );
    expect(migrated.imported).toBe(1);
    expect(migrated.villages).toHaveLength(1);

    await deleteServerVillage(village.id, mockFetch);
    expect(seenUrls).toEqual([
      'PUT /api/villages/%232PP8YQ9V',
      'POST /api/villages/migrate',
      'DELETE /api/villages/%232PP8YQ9V',
    ]);
  });

  it('detects unmigrated Phase 1 localStorage villages and builds UI store from server records', () => {
    const v1 = makeSampleVillage('#2PP8YQ9V', 12);
    const v2 = makeSampleVillage('#9ULG2V8Q', 15);

    let local = emptyStore();
    local = upsertVillage(local, v1);
    local = updateDiscountSelection(local, v1.id, { goldPass: '20' });
    local = upsertVillage(local, v2);

    const serverRecords: ServerVillageRecord[] = [
      {
        id: v1.id,
        village: v1,
        discounts: { goldPass: '20' },
        updatedAt: '2026-12-14T10:00:00Z',
      },
    ];

    const pending = findLocalVillagesToMigrate(local, serverRecords);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.village.id).toBe('#9ULG2V8Q');

    const store = buildStoreFromServerRecords(serverRecords, '#9ULG2V8Q');
    expect(store.activeVillageId).toBe('#2PP8YQ9V');
    expect(store.discounts['#2PP8YQ9V']).toEqual({ goldPass: '20' });

    const storePreferred = buildStoreFromServerRecords(
      [
        ...serverRecords,
        { id: v2.id, village: v2, discounts: {}, updatedAt: '2026-12-14T10:05:00Z' },
      ],
      '#9ULG2V8Q',
    );
    expect(storePreferred.activeVillageId).toBe('#9ULG2V8Q');
  });
});
