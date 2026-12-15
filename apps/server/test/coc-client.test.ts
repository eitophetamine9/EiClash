import { describe, expect, it, vi } from 'vitest';
import { CocApiClient, CocApiError } from '../src/coc/client';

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

const SAMPLE_PLAYER = {
  tag: '#2PP',
  name: 'Chief Main',
  townHallLevel: 16,
  townHallWeaponLevel: 1,
  builderHallLevel: 10,
  heroes: [{ name: 'Barbarian King', level: 90, maxLevel: 95, village: 'home' }],
  troops: [{ name: 'Barbarian', level: 12, maxLevel: 12, village: 'home' }],
  spells: [{ name: 'Lightning Spell', level: 11, maxLevel: 13, village: 'home' }],
  heroEquipment: [{ name: 'Barbarian Puppet', level: 15, maxLevel: 18, village: 'home' }],
};

describe('CocApiClient', () => {
  it('reports unconfigured status and throws API_NOT_CONFIGURED when key is missing', async () => {
    const client = new CocApiClient({});
    expect(client.getStatus()).toEqual({
      configured: false,
      healthy: false,
      circuitOpenUntil: null,
      lastError: null,
    });

    await expect(client.fetchPlayer('#2PP')).rejects.toMatchObject({
      code: 'API_NOT_CONFIGURED',
      httpStatus: 503,
    });
  });

  it('caches responses per Cache-Control max-age and deduplicates concurrent in-flight requests', async () => {
    let now = 1_760_000_000_000;
    const fetchMock = vi.fn<typeof fetch>(async (url, init) => {
      expect(String(url)).toBe('https://api.clashofclans.com/v1/players/%232PP');
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer super-secret-key');
      return jsonResponse(SAMPLE_PLAYER, 200, { 'cache-control': 'public, max-age=120' });
    });

    const client = new CocApiClient({
      apiKey: 'super-secret-key',
      fetchFn: fetchMock,
      nowFn: () => now,
      sleepFn: async (ms) => {
        now += ms;
      },
    });

    // Two concurrent calls for the same tag should coalesce to 1 upstream fetch
    const [r1, r2] = await Promise.all([client.fetchPlayer('2pp'), client.fetchPlayer('#2PP')]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(r1.cached).toBe(false);
    expect(r2.player.name).toBe('Chief Main');
    expect(r1.cacheExpiresAt).toBe(now + 120_000);

    // Within max-age: served from cache without calling fetch
    now += 60_000;
    const r3 = await client.fetchPlayer('#2PP');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(r3.cached).toBe(true);

    // After max-age: re-fetches from upstream
    now += 61_000;
    const r4 = await client.fetchPlayer('#2PP');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(r4.cached).toBe(false);
  });

  it('enforces token-bucket rate limit queueing across bursts', async () => {
    let now = 1_760_000_000_000;
    const sleeps: number[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      const tag = decodeURIComponent(String(url).split('/').pop()!);
      return jsonResponse({ ...SAMPLE_PLAYER, tag }, 200, { 'cache-control': 'no-store' });
    });

    const client = new CocApiClient({
      apiKey: 'secret',
      maxRps: 2,
      fetchFn: fetchMock,
      nowFn: () => now,
      sleepFn: async (ms) => {
        sleeps.push(ms);
        now += ms;
      },
    });

    await Promise.all([
      client.fetchPlayer('#2PP'),
      client.fetchPlayer('#8QQ'),
      client.fetchPlayer('#9RR'),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    // First 2 tokens consumed immediately; 3rd waits ~500ms at 2 RPS
    expect(sleeps.length).toBeGreaterThanOrEqual(1);
    expect(sleeps[0]).toBeGreaterThanOrEqual(500);
  });

  it('opens circuit breaker on 403 key rejection and never leaks the API key', async () => {
    let now = 1_760_000_000_000;
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse({ reason: 'accessDenied.invalidIp' }, 403),
    );

    const client = new CocApiClient({
      apiKey: 'VERY_SECRET_KEY_12345',
      fetchFn: fetchMock,
      nowFn: () => now,
      circuitCooldown403Ms: 600_000,
    });

    let thrown: unknown;
    try {
      await client.fetchPlayer('#2PP');
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(CocApiError);
    const apiErr = thrown as CocApiError;
    expect(apiErr.code).toBe('API_KEY_REJECTED');
    expect(apiErr.httpStatus).toBe(503);
    expect(apiErr.message).not.toContain('VERY_SECRET_KEY_12345');

    const status = client.getStatus();
    expect(status.configured).toBe(true);
    expect(status.healthy).toBe(false);
    expect(status.circuitOpenUntil).toBe(now + 600_000);
    expect(status.lastError).toBe('API_KEY_REJECTED');
    expect(JSON.stringify(status)).not.toContain('VERY_SECRET_KEY_12345');

    // Subsequent call while circuit is open fails fast without invoking fetch
    await expect(client.fetchPlayer('#2PP')).rejects.toMatchObject({
      code: 'API_KEY_REJECTED',
      httpStatus: 503,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('opens circuit breaker on 503 maintenance and respects Retry-After', async () => {
    let now = 1_760_000_000_000;
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse({ reason: 'inMaintenance' }, 503, { 'retry-after': '600' }),
    );

    const client = new CocApiClient({
      apiKey: 'secret',
      fetchFn: fetchMock,
      nowFn: () => now,
      circuitCooldown503Ms: 300_000,
    });

    await expect(client.fetchPlayer('#2PP')).rejects.toMatchObject({
      code: 'API_MAINTENANCE',
      httpStatus: 503,
    });

    expect(client.getStatus().circuitOpenUntil).toBe(now + 600_000);
    expect(client.getStatus().healthy).toBe(false);
  });

  it('retries 429 with exponential backoff + Retry-After and succeeds on recovery', async () => {
    let now = 1_760_000_000_000;
    const sleeps: number[] = [];
    let attempt = 0;
    const fetchMock = vi.fn<typeof fetch>(async () => {
      attempt += 1;
      if (attempt === 1) {
        return jsonResponse({ reason: 'requestThrottled' }, 429, { 'retry-after': '3' });
      }
      return jsonResponse(SAMPLE_PLAYER, 200, { 'cache-control': 'max-age=60' });
    });

    const client = new CocApiClient({
      apiKey: 'secret',
      fetchFn: fetchMock,
      nowFn: () => now,
      sleepFn: async (ms) => {
        sleeps.push(ms);
        now += ms;
      },
      maxRetries: 2,
      backoffBaseMs: 1_000,
    });

    const res = await client.fetchPlayer('#2PP');
    expect(res.player.tag).toBe('#2PP');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleeps).toEqual([3_000]);
    expect(client.getStatus().healthy).toBe(true);
    expect(client.getStatus().lastError).toBeNull();
  });

  it('returns PLAYER_NOT_FOUND on 404 without tripping the circuit breaker', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse({ reason: 'notFound' }, 404),
    );
    const client = new CocApiClient({ apiKey: 'secret', fetchFn: fetchMock });

    await expect(client.fetchPlayer('#2PP')).rejects.toMatchObject({
      code: 'PLAYER_NOT_FOUND',
      httpStatus: 404,
    });
    expect(client.getStatus().healthy).toBe(true);
    expect(client.getStatus().circuitOpenUntil).toBeNull();
  });

  it('accepts proxyUrl to build an undici ProxyAgent and closes cleanly', async () => {
    const client = new CocApiClient({
      apiKey: 'secret',
      proxyUrl: 'http://user:pass@23.26.71.145:8080',
    });
    expect(client.isConfigured()).toBe(true);
    await client.close();
  });
});
