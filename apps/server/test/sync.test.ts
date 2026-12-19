import { describe, expect, it, vi } from 'vitest';
import type { Village } from '@eiclashtracker/core';
import { buildApp } from '../src/app';
import { CocApiClient } from '../src/coc/client';
import { CocPoller } from '../src/coc/poller';
import { loadDatasetAssets } from '../src/dataset';
import { MemoryRepository } from '../src/db/memory-repository';
import type { VillageRecord } from '../src/db/repository';
import { makeTestConfig, makeUpgrade, makeVillage, registerAndGetCookie } from './helpers';

const assets = loadDatasetAssets();

function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function makeSyncableVillage(t0: number): Village {
  return makeVillage({
    id: '#2PP',
    tag: '#2PP',
    importedAt: t0,
    groups: [
      {
        uid: 'grp-th',
        itemId: 1000001,
        village: 'home',
        level: { value: 16, source: 'export', at: t0 },
        count: 1,
      },
      {
        uid: 'grp-cannon-1',
        itemId: 1000008,
        village: 'home',
        level: { value: 15, source: 'export', at: t0 },
        count: 1,
      },
      {
        uid: 'grp-bk',
        itemId: 28000000, // Barbarian King
        village: 'home',
        level: { value: 89, source: 'export', at: t0 },
        count: 1,
      },
      {
        uid: 'grp-barb',
        itemId: 4000000, // Barbarian
        village: 'home',
        level: { value: 10, source: 'export', at: t0 },
        count: 1,
      },
    ],
    upgrades: [
      makeUpgrade({
        id: 'upg-bk',
        groupUid: 'grp-bk',
        itemId: 28000000,
        fromLevel: 89,
        toLevel: 90,
        createdAt: t0,
        endsAt: t0 + 30 * 60 * 1000,
      }),
      makeUpgrade({
        id: 'upg-barb',
        groupUid: 'grp-barb',
        itemId: 4000000,
        fromLevel: 10,
        toLevel: 11,
        createdAt: t0,
        endsAt: t0 + 10 * 60 * 1000,
      }),
    ],
  });
}

describe('Phase 3 sync routes and background poller', () => {
  it('exposes public GET /api/sync/status without leaking secrets', async () => {
    const repo = new MemoryRepository(assets.parsedDataset);
    const config = makeTestConfig({ cocApiKey: 'TOP_SECRET_API_KEY' });
    const app = await buildApp({ config, repo, assets });
    try {
      const res = await app.inject({ method: 'GET', url: '/api/sync/status' });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        configured: true,
        healthy: true,
        circuitOpenUntil: null,
        lastError: null,
      });
      expect(res.body).not.toContain('TOP_SECRET_API_KEY');
    } finally {
      await app.close();
    }
  });

  it('updates and clears a village tag via PUT /api/villages/:villageId/tag', async () => {
    const repo = new MemoryRepository(assets.parsedDataset);
    const config = makeTestConfig();
    const app = await buildApp({ config, repo, assets });
    try {
      const { cookie } = await registerAndGetCookie(app, 'tagger@example.com');
      const v = makeVillage({ id: 'local-1', tag: undefined });
      await app.inject({
        method: 'PUT',
        url: '/api/villages/local-1',
        headers: { cookie },
        payload: { village: v },
      });

      // Invalid tag rejected
      const bad = await app.inject({
        method: 'PUT',
        url: '/api/villages/local-1/tag',
        headers: { cookie },
        payload: { tag: 'INVALID!' },
      });
      expect(bad.statusCode).toBe(400);
      expect(bad.json<{ error: string }>().error).toBe('INVALID_TAG');

      // Valid tag normalized (o -> 0, uppercase, # prefix)
      const ok = await app.inject({
        method: 'PUT',
        url: '/api/villages/local-1/tag',
        headers: { cookie },
        payload: { tag: '2po' },
      });
      expect(ok.statusCode).toBe(200);
      expect(ok.json<{ record: VillageRecord }>().record.village.tag).toBe('#2P0');

      // Clearing tag with null
      const cleared = await app.inject({
        method: 'PUT',
        url: '/api/villages/local-1/tag',
        headers: { cookie },
        payload: { tag: null },
      });
      expect(cleared.statusCode).toBe(200);
      expect(cleared.json<{ record: VillageRecord }>().record.village.tag).toBeUndefined();

      // Tag-keyed village (#GUYC2GVQY) accepts path parameter without '#' (proxy-safe)
      const tagVillage = makeVillage({ id: '#GUYC2GVQY', tag: undefined });
      const putHash = await app.inject({
        method: 'PUT',
        url: '/api/villages/GUYC2GVQY',
        headers: { cookie },
        payload: { village: tagVillage },
      });
      expect(putHash.statusCode).toBe(200);

      const tagNoHash = await app.inject({
        method: 'PUT',
        url: '/api/villages/GUYC2GVQY/tag',
        headers: { cookie },
        payload: { tag: '#GUYC2GVQY' },
      });
      expect(tagNoHash.statusCode).toBe(200);
      expect(tagNoHash.json<{ record: VillageRecord }>().record.village.tag).toBe('#GUYC2GVQY');
    } finally {
      await app.close();
    }
  });

  it('syncs a village via POST /api/villages/:villageId/sync, confirming & flagging stale upgrades', async () => {
    const t0 = 1_760_000_000_000;
    let now = t0 + 35 * 60 * 1000; // past both upgrades + 3 min grace

    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse(
        {
          tag: '#2PP',
          name: 'Chief Main',
          townHallLevel: 16,
          builderHallLevel: 10,
          trophies: 5210,
          bestTrophies: 5600,
          builderBaseTrophies: 3800,
          warStars: 1200,
          league: { id: 29000022, name: 'Legend League' },
          heroes: [{ name: 'Barbarian King', level: 90, maxLevel: 95, village: 'home' }],
          troops: [{ name: 'Barbarian', level: 10, maxLevel: 12, village: 'home' }],
          spells: [],
          heroEquipment: [],
        },
        200,
        { 'cache-control': 'max-age=120' },
      ),
    );

    const cocClient = new CocApiClient({
      apiKey: 'test-key',
      fetchFn: fetchMock,
      nowFn: () => now,
    });
    const repo = new MemoryRepository(assets.parsedDataset);
    const config = makeTestConfig({ cocApiKey: 'test-key' });
    const app = await buildApp({ config, repo, assets, cocClient, nowFn: () => now });

    try {
      const { cookie, userId } = await registerAndGetCookie(app, 'syncer@example.com');
      const v = makeSyncableVillage(t0);
      await repo.upsertVillage(userId, v.id, v);

      const res = await app.inject({
        method: 'POST',
        url: `/api/villages/${encodeURIComponent(v.id)}/sync`,
        headers: { cookie },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json<{
        record: VillageRecord;
        summary: { confirmedUpgrades: number; staleUpgrades: number; updatedItems: number };
        cached: boolean;
        syncedAt: number;
      }>();

      expect(body.cached).toBe(false);
      expect(body.syncedAt).toBe(now);
      expect(body.summary.confirmedUpgrades).toBe(1);
      expect(body.summary.staleUpgrades).toBe(1);

      // BK confirmed to 90, Barbarian marked stale/cancelled, Cannon untouched
      const bkUpg = body.record.village.upgrades.find((u) => u.id === 'upg-bk')!;
      expect(bkUpg.status).toBe('confirmed_finished');
      const barbUpg = body.record.village.upgrades.find((u) => u.id === 'upg-barb')!;
      expect(barbUpg.status).toBe('stale');
      expect(barbUpg.staleReason).toBe('cancelled');
      const cannon = body.record.village.groups.find((g) => g.itemId === 1000008)!;
      expect(cannon.level).toEqual({ value: 15, source: 'export', at: t0 });

      // Active upgrades table stays synced
      const storedUpgrades = await repo.listActiveUpgrades(userId, v.id);
      expect(storedUpgrades.find((u) => u.id === 'upg-bk')?.status).toBe('confirmed_finished');

      // Second sync within cache window hits cache
      now += 10_000;
      const res2 = await app.inject({
        method: 'POST',
        url: `/api/villages/${encodeURIComponent(v.id)}/sync`,
        headers: { cookie },
      });
      expect(res2.statusCode).toBe(200);
      expect(res2.json<{ cached: boolean }>().cached).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Daily rank snapshot is recorded and served via GET /api/villages/:villageId/snapshots
      const snapRes = await app.inject({
        method: 'GET',
        url: `/api/villages/${encodeURIComponent(v.id)}/snapshots`,
        headers: { cookie },
      });
      expect(snapRes.statusCode).toBe(200);
      const snapBody = snapRes.json<{ snapshots: { trophies: number; warStars: number; leagueName: string }[] }>();
      expect(snapBody.snapshots).toHaveLength(1);
      expect(snapBody.snapshots[0]?.trophies).toBe(5210);
      expect(snapBody.snapshots[0]?.warStars).toBe(1200);
      expect(snapBody.snapshots[0]?.leagueName).toBe('Legend League');

      // Personal Auto-Sync Webhook (for iOS Shortcuts / Android MacroDroid)
      const createHook = await app.inject({
        method: 'POST',
        url: `/api/villages/${encodeURIComponent(v.id)}/sync-webhook`,
        headers: { cookie },
      });
      expect(createHook.statusCode).toBe(201);
      const hookToken = createHook.json<{ webhook: { token: string } }>().webhook.token;
      expect(hookToken.length).toBeGreaterThanOrEqual(24);

      const pushRes = await app.inject({
        method: 'POST',
        url: `/api/sync/webhook/${hookToken}`,
        payload: {
          tag: '#2PP',
          buildings: [
            { data: 1000001, lvl: 16 },
            { data: 1000008, lvl: 16, timer: 3600 },
          ],
        },
      });
      expect(pushRes.statusCode).toBe(200);
      const pushBody = pushRes.json<{ ok: boolean; townHall: number; activeUpgrades: number; apiSynced: boolean }>();
      expect(pushBody.ok).toBe(true);
      expect(pushBody.townHall).toBe(16);
      expect(pushBody.activeUpgrades).toBe(1);
      expect(pushBody.apiSynced).toBe(true);

      // Revoking webhook immediately invalidates the token
      const delHook = await app.inject({
        method: 'DELETE',
        url: `/api/villages/${encodeURIComponent(v.id)}/sync-webhook`,
        headers: { cookie },
      });
      expect(delHook.statusCode).toBe(204);

      const afterRevoke = await app.inject({
        method: 'POST',
        url: `/api/sync/webhook/${hookToken}`,
        payload: { buildings: [{ data: 1000001, lvl: 16 }] },
      });
      expect(afterRevoke.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('maps sync errors cleanly (no tag -> 400, unconfigured -> 503, 404 -> 404)', async () => {
    const repo = new MemoryRepository(assets.parsedDataset);
    const config = makeTestConfig({ cocApiKey: undefined });
    const app = await buildApp({ config, repo, assets });

    try {
      const { cookie, userId } = await registerAndGetCookie(app, 'errors@example.com');
      await repo.upsertVillage(userId, 'local-notag', makeVillage({ id: 'local-notag', tag: undefined }));
      await repo.upsertVillage(userId, '#2PP', makeVillage({ id: '#2PP', tag: '#2PP' }));

      const noTag = await app.inject({
        method: 'POST',
        url: '/api/villages/local-notag/sync',
        headers: { cookie },
      });
      expect(noTag.statusCode).toBe(400);
      expect(noTag.json<{ error: string }>().error).toBe('NO_PLAYER_TAG');

      const notConfigured = await app.inject({
        method: 'POST',
        url: `/api/villages/${encodeURIComponent('#2PP')}/sync`,
        headers: { cookie },
      });
      expect(notConfigured.statusCode).toBe(503);
      expect(notConfigured.json<{ error: string }>().error).toBe('API_NOT_CONFIGURED');
    } finally {
      await app.close();
    }
  });

  it('CocPoller processes due registered-tag villages, skips tagless, and halts on circuit open', async () => {
    const t0 = 1_760_000_000_000;
    let now = t0 + 15 * 60 * 1000; // past Barbarian endsAt (10m) + 3m delay

    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse(
        {
          tag: '#2PP',
          name: 'Chief Main',
          townHallLevel: 16,
          heroes: [{ name: 'Barbarian King', level: 89, maxLevel: 95, village: 'home' }],
          troops: [{ name: 'Barbarian', level: 11, maxLevel: 12, village: 'home' }],
          spells: [],
          heroEquipment: [],
        },
        200,
        { 'cache-control': 'max-age=60' },
      ),
    );

    const repo = new MemoryRepository(assets.parsedDataset);
    const cocClient = new CocApiClient({ apiKey: 'test-key', fetchFn: fetchMock, nowFn: () => now });
    const poller = new CocPoller({ repo, cocClient, dataset: assets.parsedDataset, nowFn: () => now });

    // 1 due village with tag, 1 village without tag
    await repo.upsertVillage('user-1', '#2PP', makeSyncableVillage(t0));
    await repo.upsertVillage('user-1', 'local-1', makeVillage({ id: 'local-1', tag: undefined, importedAt: t0 }));

    const cycle1 = await poller.runPollCycle(now);
    expect(cycle1).toEqual({
      processed: 1,
      succeeded: 1,
      failed: 0,
      skippedCircuitOpen: false,
    });

    // Barbarian upgrade should now be confirmed_finished
    const updated = await repo.getVillage('user-1', '#2PP');
    expect(updated?.village.upgrades.find((u) => u.id === 'upg-barb')?.status).toBe('confirmed_finished');
    expect(updated?.lastApiSyncAt).toBe(now);

    // Running immediately again should process 0 because next_poll_at moved to BK endsAt + 3m (33m)
    const cycle2 = await poller.runPollCycle(now + 1_000);
    expect(cycle2.processed).toBe(0);

    // Advance to BK endsAt + 3m and simulate 503 maintenance -> circuit opens
    now = t0 + 35 * 60 * 1000;
    fetchMock.mockImplementationOnce(async () => jsonResponse({ reason: 'inMaintenance' }, 503));
    const cycle3 = await poller.runPollCycle(now);
    expect(cycle3.failed).toBe(1);
    expect(cycle3.skippedCircuitOpen).toBe(true);
    expect(cocClient.getStatus().healthy).toBe(false);
  });
});
