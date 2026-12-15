import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { VillageRecord } from '../src/db/repository';
import {
  createTestServer,
  makeUpgrade,
  makeVillage,
  registerAndGetCookie,
} from './helpers';

describe('villages and Phase 1 migration routes', () => {
  const apps: FastifyInstance[] = [];

  afterEach(async () => {
    while (apps.length > 0) {
      await apps.pop()!.close();
    }
  });

  it('rejects unauthenticated requests to all village endpoints with 401', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    const village = makeVillage();

    const listRes = await app.inject({ method: 'GET', url: '/api/villages' });
    expect(listRes.statusCode).toBe(401);

    const putRes = await app.inject({
      method: 'PUT',
      url: `/api/villages/${encodeURIComponent(village.id)}`,
      payload: { village },
    });
    expect(putRes.statusCode).toBe(401);

    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/villages/${encodeURIComponent(village.id)}`,
    });
    expect(delRes.statusCode).toBe(401);

    const migRes = await app.inject({
      method: 'POST',
      url: '/api/villages/migrate',
      payload: { villages: [{ village }] },
    });
    expect(migRes.statusCode).toBe(401);
  });

  it('supports multi-village CRUD, active_upgrades sync, and per-user isolation', async () => {
    const { app, repo } = await createTestServer();
    apps.push(app);

    const userA = await registerAndGetCookie(app, 'alice@example.com');
    const userB = await registerAndGetCookie(app, 'bob@example.com');

    const mainVillage = makeVillage({ id: '#2PP', tag: '#2PP', name: 'Alice Main' });
    const altVillage = makeVillage({
      id: 'local-mini',
      tag: undefined,
      name: 'Alice Mini',
      townHall: { value: 12, source: 'export', at: 1_760_000_050_000 },
      upgrades: [
        makeUpgrade({ id: 'upg-mini-1', itemId: 1000001, fromLevel: 12, toLevel: 13 }),
        makeUpgrade({ id: 'upg-mini-2', itemId: 28000000, fromLevel: 60, toLevel: 61 }),
      ],
    });

    // Create main village with discounts
    const putMain = await app.inject({
      method: 'PUT',
      url: `/api/villages/${encodeURIComponent(mainVillage.id)}`,
      headers: { cookie: userA.cookie },
      payload: {
        village: mainVillage,
        discounts: { goldPass: 'gp20' },
      },
    });
    expect(putMain.statusCode).toBe(200);
    const putMainBody = putMain.json<{ record: VillageRecord }>();
    expect(putMainBody.record.id).toBe('#2PP');
    expect(putMainBody.record.village).toEqual(mainVillage);
    expect(putMainBody.record.discounts).toEqual({ goldPass: 'gp20' });

    // Create alt village
    const putAlt = await app.inject({
      method: 'PUT',
      url: `/api/villages/${encodeURIComponent(altVillage.id)}`,
      headers: { cookie: userA.cookie },
      payload: { village: altVillage },
    });
    expect(putAlt.statusCode).toBe(200);

    // Verify normalized active_upgrades mirror
    const miniUpgrades = await repo.listActiveUpgrades(userA.userId, 'local-mini');
    expect(miniUpgrades).toHaveLength(2);
    expect(miniUpgrades.map((u) => u.id)).toEqual(['upg-mini-1', 'upg-mini-2']);

    // Update main village without discounts field -> preserves existing discounts
    const updatedMain = makeVillage({
      ...mainVillage,
      name: 'Alice Main Updated',
      upgrades: [],
    });
    const updateMainRes = await app.inject({
      method: 'PUT',
      url: `/api/villages/${encodeURIComponent(mainVillage.id)}`,
      headers: { cookie: userA.cookie },
      payload: { village: updatedMain },
    });
    expect(updateMainRes.statusCode).toBe(200);
    expect(updateMainRes.json<{ record: VillageRecord }>().record.discounts).toEqual({
      goldPass: 'gp20',
    });
    expect(await repo.listActiveUpgrades(userA.userId, '#2PP')).toEqual([]);

    // User A sees both villages
    const listA = await app.inject({
      method: 'GET',
      url: '/api/villages',
      headers: { cookie: userA.cookie },
    });
    expect(listA.statusCode).toBe(200);
    const listABody = listA.json<{ villages: VillageRecord[] }>();
    expect(listABody.villages).toHaveLength(2);

    // User B sees 0 villages and cannot delete User A's village
    const listB = await app.inject({
      method: 'GET',
      url: '/api/villages',
      headers: { cookie: userB.cookie },
    });
    expect(listB.statusCode).toBe(200);
    expect(listB.json<{ villages: VillageRecord[] }>().villages).toEqual([]);

    const bobDeleteAttempt = await app.inject({
      method: 'DELETE',
      url: `/api/villages/${encodeURIComponent('#2PP')}`,
      headers: { cookie: userB.cookie },
    });
    expect(bobDeleteAttempt.statusCode).toBe(204);

    // User A still has both villages
    const listAAfterBob = await app.inject({
      method: 'GET',
      url: '/api/villages',
      headers: { cookie: userA.cookie },
    });
    expect(listAAfterBob.json<{ villages: VillageRecord[] }>().villages).toHaveLength(2);

    // User A deletes #2PP
    const delMain = await app.inject({
      method: 'DELETE',
      url: `/api/villages/${encodeURIComponent('#2PP')}`,
      headers: { cookie: userA.cookie },
    });
    expect(delMain.statusCode).toBe(204);

    const listFinal = await app.inject({
      method: 'GET',
      url: '/api/villages',
      headers: { cookie: userA.cookie },
    });
    expect(listFinal.json<{ villages: VillageRecord[] }>().villages.map((v) => v.id)).toEqual([
      'local-mini',
    ]);
  });

  it('rejects PUT when path villageId does not match village.id', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    const { cookie } = await registerAndGetCookie(app, 'mismatch@example.com');
    const village = makeVillage({ id: '#2PP' });

    const res = await app.inject({
      method: 'PUT',
      url: `/api/villages/${encodeURIComponent('#OTHER')}`,
      headers: { cookie },
      payload: { village },
    });
    expect(res.statusCode).toBe(400);
  });

  it('migrates Phase 1 villages, skips equal/older server duplicates, and honors force flag', async () => {
    const { app, repo } = await createTestServer();
    apps.push(app);

    const { cookie, userId } = await registerAndGetCookie(app, 'migrate@example.com');

    const v1Server = makeVillage({
      id: '#MAIN',
      tag: '#MAIN',
      name: 'Server Newer',
      importedAt: 1_760_000_200_000,
      upgrades: [makeUpgrade({ id: 'srv-timer', createdAt: 1_760_000_200_000, endsAt: 1_760_010_000_000 })],
    });

    // Pre-populate #MAIN on the server
    await app.inject({
      method: 'PUT',
      url: `/api/villages/${encodeURIComponent('#MAIN')}`,
      headers: { cookie },
      payload: { village: v1Server, discounts: { goldPass: 'gp15' } },
    });

    const v1OlderLocal = makeVillage({
      id: '#MAIN',
      tag: '#MAIN',
      name: 'Stale Local Copy',
      importedAt: 1_760_000_100_000,
      upgrades: [makeUpgrade({ id: 'old-local-timer', createdAt: 1_760_000_100_000 })],
    });

    const v2NewLocal = makeVillage({
      id: 'local-new',
      tag: undefined,
      name: 'Brand New Local',
      importedAt: 1_760_000_150_000,
      exportTimestamp: 1_760_000_140_000,
      timerBase: 1_760_000_140_000,
      upgrades: [
        makeUpgrade({
          id: 'local-active-1',
          createdAt: 1_760_000_150_000,
          endsAt: 1_760_005_000_000,
        }),
      ],
    });

    // Migrate batch: #MAIN should be skipped, local-new should be imported
    const migRes = await app.inject({
      method: 'POST',
      url: '/api/villages/migrate',
      headers: { cookie },
      payload: {
        villages: [
          { village: v1OlderLocal, discounts: { goldPass: 'gp10' } },
          { village: v2NewLocal, discounts: { goldPass: 'gp20' } },
        ],
      },
    });

    expect(migRes.statusCode).toBe(200);
    const migBody = migRes.json<{
      imported: number;
      skipped: number;
      villages: VillageRecord[];
    }>();
    expect(migBody.imported).toBe(1);
    expect(migBody.skipped).toBe(1);
    expect(migBody.villages).toHaveLength(2);

    const serverMain = migBody.villages.find((v) => v.id === '#MAIN')!;
    expect(serverMain.village.name).toBe('Server Newer');
    expect(serverMain.village.importedAt).toBe(1_760_000_200_000);
    expect(serverMain.discounts).toEqual({ goldPass: 'gp15' });

    const migratedNew = migBody.villages.find((v) => v.id === 'local-new')!;
    expect(migratedNew.village.importedAt).toBe(1_760_000_150_000);
    expect(migratedNew.village.upgrades[0]!.endsAt).toBe(1_760_005_000_000);
    expect(migratedNew.discounts).toEqual({ goldPass: 'gp20' });
    expect((await repo.listActiveUpgrades(userId, 'local-new'))[0]!.id).toBe('local-active-1');

    // Re-running identical migration skips everything
    const repeatRes = await app.inject({
      method: 'POST',
      url: '/api/villages/migrate',
      headers: { cookie },
      payload: {
        villages: [{ village: v2NewLocal, discounts: { goldPass: 'gp20' } }],
      },
    });
    expect(repeatRes.statusCode).toBe(200);
    expect(repeatRes.json<{ imported: number; skipped: number }>()).toMatchObject({
      imported: 0,
      skipped: 1,
    });

    // Migrating with force: true overwrites even a newer server record
    const forceRes = await app.inject({
      method: 'POST',
      url: '/api/villages/migrate',
      headers: { cookie },
      payload: {
        force: true,
        villages: [{ village: v1OlderLocal, discounts: { goldPass: 'gp10' } }],
      },
    });
    expect(forceRes.statusCode).toBe(200);
    const forceBody = forceRes.json<{
      imported: number;
      skipped: number;
      villages: VillageRecord[];
    }>();
    expect(forceBody.imported).toBe(1);
    expect(forceBody.skipped).toBe(0);
    const overwritten = forceBody.villages.find((v) => v.id === '#MAIN')!;
    expect(overwritten.village.name).toBe('Stale Local Copy');
    expect(overwritten.discounts).toEqual({ goldPass: 'gp10' });
  });

  it('rejects entire migration batch atomically when any item is invalid', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    const { cookie } = await registerAndGetCookie(app, 'atomic@example.com');
    const validVillage = makeVillage({ id: '#VALID' });

    const res = await app.inject({
      method: 'POST',
      url: '/api/villages/migrate',
      headers: { cookie },
      payload: {
        villages: [
          { village: validVillage },
          { village: { id: '#BROKEN' } },
        ],
      },
    });
    expect(res.statusCode).toBe(400);

    // Nothing should have been written
    const listRes = await app.inject({
      method: 'GET',
      url: '/api/villages',
      headers: { cookie },
    });
    expect(listRes.json<{ villages: VillageRecord[] }>().villages).toEqual([]);
  });

  it('serves dedicated Builder Base section and Home+Builder Base summary endpoints', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    const { cookie } = await registerAndGetCookie(app, 'builder@example.com');
    const now = Date.now();
    const village = makeVillage({
      id: '#BB123',
      townHall: { value: 12, source: 'export', at: now },
      builderHall: { value: 7, source: 'export', at: now },
      groups: [
        {
          uid: 'g-th',
          itemId: 1000001,
          village: 'home',
          level: { value: 12, source: 'export', at: now },
          count: 1,
        },
        {
          uid: 'g-bh',
          itemId: 1000034,
          village: 'builderBase',
          level: { value: 7, source: 'export', at: now },
          count: 1,
        },
        {
          uid: 'g-mbh',
          itemId: 1000047,
          village: 'builderBase',
          level: { value: 1, source: 'export', at: now },
          count: 1,
        },
        {
          uid: 'g-bm',
          itemId: 28000003,
          village: 'builderBase',
          level: { value: 15, source: 'export', at: now },
          count: 1,
        },
      ],
      upgrades: [
        {
          id: 'u-bb-1',
          groupUid: 'g-bm',
          itemId: 28000003,
          village: 'builderBase',
          kind: 'level',
          fromLevel: 15,
          toLevel: 16,
          endsAt: now + 3600_000,
          source: 'export',
          createdAt: now,
          status: 'in_progress',
        },
      ],
    });

    const putRes = await app.inject({
      method: 'PUT',
      url: `/api/villages/${encodeURIComponent('#BB123')}`,
      headers: { cookie },
      payload: { village, discounts: { goldPass: '20' } },
    });
    expect(putRes.statusCode).toBe(200);

    const bbRes = await app.inject({
      method: 'GET',
      url: `/api/villages/${encodeURIComponent('#BB123')}/builder-base`,
      headers: { cookie },
    });
    expect(bbRes.statusCode).toBe(200);
    const bbBody = bbRes.json<{
      villageId: string;
      builderHall: number | null;
      hasBuilderBase: boolean;
      builders: number;
      progress: { currentHall: number; villageType: string; remainingUpgrades: number } | null;
      activeUpgrades: { id: string }[];
      groups: { uid: string }[];
    }>();
    expect(bbBody.villageId).toBe('#BB123');
    expect(bbBody.hasBuilderBase).toBe(true);
    expect(bbBody.builderHall).toBe(7);
    expect(bbBody.builders).toBe(1);
    expect(bbBody.progress?.villageType).toBe('builderBase');
    expect(bbBody.progress?.currentHall).toBe(7);
    expect(bbBody.progress?.remainingUpgrades).toBeGreaterThan(0);
    expect(bbBody.activeUpgrades).toHaveLength(1);
    expect(bbBody.groups).toHaveLength(3);

    const sumRes = await app.inject({
      method: 'GET',
      url: `/api/villages/${encodeURIComponent('#BB123')}/summary`,
      headers: { cookie },
    });
    expect(sumRes.statusCode).toBe(200);
    const sumBody = sumRes.json<{
      townHall: number;
      builderHall: number | null;
      hasBuilderBase: boolean;
      home: { currentHall: number } | null;
      builderBase: { currentHall: number } | null;
    }>();
    expect(sumBody.townHall).toBe(12);
    expect(sumBody.builderHall).toBe(7);
    expect(sumBody.hasBuilderBase).toBe(true);
    expect(sumBody.home?.currentHall).toBe(12);
    expect(sumBody.builderBase?.currentHall).toBe(7);
  });
});
