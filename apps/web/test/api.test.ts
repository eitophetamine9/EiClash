import { describe, expect, it } from 'vitest';
import { parseExport } from '@eiclashtracker/core';
import {
  ApiError,
  buildStoreFromServerRecords,
  createShareLink,
  decodeShareSnapshot,
  deleteServerVillage,
  describeSyncError,
  encodeShareSnapshot,
  fetchCurrentUser,
  fetchNotificationHistory,
  fetchNotificationPreferences,
  fetchNotificationStatus,
  fetchSharedVillage,
  fetchSyncStatus,
  findLocalVillagesToMigrate,
  isValidDiscordWebhookUrl,
  loadGameDataWithFallback,
  loginAccount,
  logoutAccount,
  migrateLocalVillages,
  registerAccount,
  revokeShareLink,
  saveServerVillage,
  sendTestNotification,
  subscribeWebPush,
  syncVillageFromApi,
  toEpochMs,
  unsubscribeWebPush,
  updateNotificationPreferences,
  updateVillageTag,
  urlBase64ToUint8Array,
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

describe('Phase 3 official API sync client', () => {
  it('fetches /api/sync/status cleanly', async () => {
    const mockFetch: FetchLike = async (input) => {
      expect(String(input)).toBe('/api/sync/status');
      return jsonResponse({
        configured: true,
        healthy: true,
        circuitOpenUntil: null,
        lastError: null,
      });
    };

    const status = await fetchSyncStatus(mockFetch);
    expect(status).toEqual({
      configured: true,
      healthy: true,
      circuitOpenUntil: null,
      lastError: null,
    });
  });

  it('updates per-village Player Tag via PUT /api/villages/:villageId/tag', async () => {
    const village = makeSampleVillage('#2PP8YQ9V', 12);
    let seenBody: unknown = null;

    const mockFetch: FetchLike = async (input, init) => {
      expect(String(input)).toBe('/api/villages/%232PP8YQ9V/tag');
      expect(init?.method).toBe('PUT');
      seenBody = JSON.parse(String(init?.body));
      return jsonResponse({
        record: {
          id: village.id,
          village: { ...village, tag: '#9ULG2V8Q' },
          discounts: {},
          updatedAt: '2026-12-14T11:00:00Z',
        },
      });
    };

    const rec = await updateVillageTag(village.id, '#9ULG2V8Q', mockFetch);
    expect(seenBody).toEqual({ tag: '#9ULG2V8Q' });
    expect(rec.village.tag).toBe('#9ULG2V8Q');
  });

  it('syncs a village via POST /api/villages/:villageId/sync and returns summary + cache info', async () => {
    const village = makeSampleVillage('#2PP8YQ9V', 12);

    const mockFetch: FetchLike = async (input, init) => {
      expect(String(input)).toBe('/api/villages/%232PP8YQ9V/sync');
      expect(init?.method).toBe('POST');
      return jsonResponse({
        record: {
          id: village.id,
          village,
          discounts: {},
          updatedAt: '2026-12-14T11:05:00Z',
        },
        summary: {
          updatedItems: 4,
          confirmedUpgrades: 1,
          staleUpgrades: 0,
          unmatchedApiNames: [],
        },
        cached: false,
        cacheExpiresAt: 1_765_700_060_000,
        syncedAt: 1_765_700_000_000,
      });
    };

    const res = await syncVillageFromApi(village.id, mockFetch);
    expect(res.summary.updatedItems).toBe(4);
    expect(res.summary.confirmedUpgrades).toBe(1);
    expect(res.cached).toBe(false);
    expect(toEpochMs(res.cacheExpiresAt)).toBe(1_765_700_060_000);
  });

  it('maps 503, 403, 429, 404, and network failures gracefully via describeSyncError', async () => {
    const cases: Array<{ status: number; code?: string; expectedKind: string }> = [
      { status: 503, code: 'API_NOT_CONFIGURED', expectedKind: 'not_configured' },
      { status: 503, code: 'API_MAINTENANCE', expectedKind: 'maintenance' },
      { status: 403, code: 'API_KEY_REJECTED', expectedKind: 'key_rejected' },
      { status: 429, code: 'API_RATE_LIMITED', expectedKind: 'rate_limited' },
      { status: 404, code: 'PLAYER_NOT_FOUND', expectedKind: 'not_found' },
    ];

    for (const c of cases) {
      const mockFetch: FetchLike = async () =>
        jsonResponse({ code: c.code, message: `error ${c.status}` }, c.status);
      try {
        await syncVillageFromApi('#2PP8YQ9V', mockFetch);
        expect.unreachable('should have thrown ApiError');
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        const described = describeSyncError(err);
        expect(described.kind).toBe(c.expectedKind);
        expect(described.message.length).toBeGreaterThan(10);
      }
    }

    const offlineFetch: FetchLike = async () => {
      throw new TypeError('Failed to fetch');
    };
    try {
      await fetchSyncStatus(offlineFetch);
      expect.unreachable('should have thrown network ApiError');
    } catch (err) {
      expect(describeSyncError(err).kind).toBe('offline');
    }
  });
});

describe('Phase 4 notification API client & helpers', () => {
  it('converts base64url VAPID public keys to Uint8Array and validates Discord webhook URLs', () => {
    // "Hello" in base64url is "SGVsbG8" (no padding)
    const bytes = urlBase64ToUint8Array('SGVsbG8');
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(Array.from(bytes)).toEqual([72, 101, 108, 108, 111]);

    // URL-safe characters (- and _) decode properly
    const urlSafe = urlBase64ToUint8Array('-_8');
    expect(Array.from(urlSafe)).toEqual([0xfb, 0xff]);

    expect(
      isValidDiscordWebhookUrl('https://discord.com/api/webhooks/1234567890/abcDEF_123-xyz'),
    ).toBe(true);
    expect(
      isValidDiscordWebhookUrl('https://discordapp.com/api/webhooks/1234567890/token_value'),
    ).toBe(true);
    expect(isValidDiscordWebhookUrl('http://discord.com/api/webhooks/123/abc')).toBe(false);
    expect(isValidDiscordWebhookUrl('https://evil.example.com/api/webhooks/123/abc')).toBe(false);
  });

  it('calls status, preferences, push subscribe/unsubscribe, test, and history endpoints', async () => {
    const calls: string[] = [];
    const samplePrefs = {
      webPushEnabled: true,
      discordEnabled: true,
      discordWebhookUrl: 'https://discord.com/api/webhooks/123456/token-abc',
      emailEnabled: false,
      emailAddress: 'chief@example.com',
      notifyFinished: true,
      notifyShouldBeDone: true,
      notifyStale: false,
    };

    const mockFetch: FetchLike = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url}`);

      if (method === 'GET' && url === '/api/notifications/status') {
        return jsonResponse({
          webPushConfigured: true,
          vapidPublicKey: 'SGVsbG8',
          emailConfigured: false,
          discordEnabled: true,
        });
      }
      if (method === 'GET' && url === '/api/notifications/preferences') {
        return jsonResponse({ preferences: samplePrefs, pushSubscriptionCount: 1 });
      }
      if (method === 'PUT' && url === '/api/notifications/preferences') {
        const body = JSON.parse(String(init?.body));
        return jsonResponse({
          preferences: { ...samplePrefs, ...body },
          pushSubscriptionCount: 1,
        });
      }
      if (method === 'POST' && url === '/api/notifications/push/subscribe') {
        return jsonResponse({ id: 'sub-1', pushSubscriptionCount: 2 }, 201);
      }
      if (method === 'DELETE' && url === '/api/notifications/push/subscribe') {
        return jsonResponse({ pushSubscriptionCount: 1 });
      }
      if (method === 'POST' && url === '/api/notifications/test') {
        return jsonResponse({ ok: true, message: 'EiClashTracker test notification sent' });
      }
      if (method === 'GET' && url === '/api/notifications/history') {
        return jsonResponse({
          deliveries: [
            {
              id: 'del-1',
              villageId: '#2PP8YQ9V',
              upgradeId: 'upg-1',
              channel: 'discord',
              eventKind: 'confirmed_finished',
              title: 'Archer Queen finished!',
              body: 'Archer Queen (Lv 90) finished (confirmed via Clash of Clans API).',
              status: 'sent',
              sentAt: 1_765_700_000_000,
            },
          ],
        });
      }
      return jsonResponse({ error: 'Unexpected' }, 500);
    };

    const status = await fetchNotificationStatus(mockFetch);
    expect(status).toEqual({
      webPushConfigured: true,
      vapidPublicKey: 'SGVsbG8',
      emailConfigured: false,
      discordEnabled: true,
    });

    const prefsRes = await fetchNotificationPreferences(mockFetch);
    expect(prefsRes.pushSubscriptionCount).toBe(1);
    expect(prefsRes.preferences.notifyFinished).toBe(true);

    const updated = await updateNotificationPreferences({ notifyStale: true }, mockFetch);
    expect(updated.preferences.notifyStale).toBe(true);

    const sub = await subscribeWebPush(
      {
        endpoint: 'https://push.example.com/sub/1',
        keys: { p256dh: 'key1', auth: 'auth1' },
        userAgent: 'Vitest',
      },
      mockFetch,
    );
    expect(sub.pushSubscriptionCount).toBe(2);

    const unsub = await unsubscribeWebPush('https://push.example.com/sub/1', mockFetch);
    expect(unsub.pushSubscriptionCount).toBe(1);

    const testRes = await sendTestNotification('discord', mockFetch);
    expect(testRes.ok).toBe(true);

    const history = await fetchNotificationHistory(mockFetch);
    expect(history).toHaveLength(1);
    expect(history[0]?.title).toBe('Archer Queen finished!');

    expect(calls).toEqual([
      'GET /api/notifications/status',
      'GET /api/notifications/preferences',
      'PUT /api/notifications/preferences',
      'POST /api/notifications/push/subscribe',
      'DELETE /api/notifications/push/subscribe',
      'POST /api/notifications/test',
      'GET /api/notifications/history',
    ]);
  });
});

describe('Phase 5 shareable read-only progress links', () => {
  it('calls createShareLink, fetchSharedVillage, and revokeShareLink with URL encoding', async () => {
    const village = makeSampleVillage('#2PP8YQ9V', 14);
    const calls: string[] = [];

    const mockFetch: FetchLike = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${url}`);

      if (method === 'POST' && url === '/api/villages/%232PP8YQ9V/share') {
        return jsonResponse(
          {
            token: 'abc123token',
            urlPath: '/share/abc123token',
            createdAt: '2026-12-15T10:00:00Z',
          },
          201,
        );
      }
      if (method === 'GET' && url === '/api/share/abc123token') {
        return jsonResponse({
          token: 'abc123token',
          sharedAt: '2026-12-15T10:00:00Z',
          village,
          discounts: { goldPass: '20' },
        });
      }
      if (method === 'DELETE' && url === '/api/villages/%232PP8YQ9V/share') {
        return jsonResponse(null, 204);
      }
      return jsonResponse({ error: 'Unexpected' }, 500);
    };

    const created = await createShareLink(village.id, mockFetch);
    expect(created.token).toBe('abc123token');
    expect(created.urlPath).toBe('/share/abc123token');

    const fetched = await fetchSharedVillage('abc123token', mockFetch);
    expect(fetched.village.id).toBe('#2PP8YQ9V');
    expect(fetched.discounts).toEqual({ goldPass: '20' });

    await revokeShareLink(village.id, mockFetch);

    expect(calls).toEqual([
      'POST /api/villages/%232PP8YQ9V/share',
      'GET /api/share/abc123token',
      'DELETE /api/villages/%232PP8YQ9V/share',
    ]);
  });

  it('encodes and decodes offline client-side read-only snapshot links safely', () => {
    const village = makeSampleVillage('#9ULG2V8Q', 12);
    const encoded = encodeShareSnapshot(village, { goldPass: '15' }, 1_765_800_000_000);
    expect(encoded).not.toContain('+');
    expect(encoded).not.toContain('/');
    expect(encoded).not.toContain('=');

    const decoded = decodeShareSnapshot(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded?.village.id).toBe('#9ULG2V8Q');
    expect(decoded?.village.townHall.value).toBe(12);
    expect(decoded?.discounts).toEqual({ goldPass: '15' });
    expect(decoded?.sharedAt).toBe(1_765_800_000_000);

    expect(decodeShareSnapshot('not-valid-base64!!!')).toBeNull();
  });
});
