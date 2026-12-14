import type { ActiveUpgrade, Village } from '@eiclashtracker/core';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import { loadConfig, SESSION_COOKIE_NAME, type ServerConfig } from '../src/config';
import { MemoryRepository } from '../src/db/memory-repository';

export function makeTestConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    ...loadConfig({
      NODE_ENV: 'test',
      SESSION_SECRET: 'test-session-secret-that-is-at-least-32-chars-long',
      CORS_ORIGIN: 'http://localhost:5173',
    }),
    ...overrides,
  };
}

export async function createTestServer(overrides: Partial<ServerConfig> = {}): Promise<{
  app: FastifyInstance;
  repo: MemoryRepository;
  config: ServerConfig;
}> {
  const config = makeTestConfig(overrides);
  const repo = new MemoryRepository();
  const app = await buildApp({ config, repo });
  return { app, repo, config };
}

export function extractSessionCookie(setCookieHeader: string | string[] | undefined): string {
  const headers = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];

  for (const header of headers) {
    if (header.startsWith(`${SESSION_COOKIE_NAME}=`)) {
      return header.split(';')[0]!;
    }
  }
  throw new Error(`Expected ${SESSION_COOKIE_NAME} cookie in Set-Cookie header.`);
}

export function makeUpgrade(overrides: Partial<ActiveUpgrade> = {}): ActiveUpgrade {
  const now = 1_760_000_000_000;
  return {
    id: 'upg-1',
    groupUid: 'grp-cannon-1',
    itemId: 1000008,
    village: 'home',
    kind: 'level',
    fromLevel: 15,
    toLevel: 16,
    endsAt: now + 3_600_000,
    durationSec: 86_400,
    source: 'export',
    createdAt: now,
    status: 'in_progress',
    ...overrides,
  };
}

export function makeVillage(overrides: Partial<Village> = {}): Village {
  const importedAt = overrides.importedAt ?? 1_760_000_000_000;
  return {
    id: '#2PP',
    tag: '#2PP',
    name: 'Chief Main',
    townHall: { value: 16, source: 'export', at: importedAt },
    builderHall: { value: 10, source: 'export', at: importedAt },
    groups: [
      {
        uid: 'grp-th',
        itemId: 1000001,
        village: 'home',
        level: { value: 16, source: 'export', at: importedAt },
        count: 1,
      },
      {
        uid: 'grp-cannon-1',
        itemId: 1000008,
        village: 'home',
        level: { value: 15, source: 'export', at: importedAt },
        count: 1,
      },
    ],
    upgrades: [makeUpgrade({ createdAt: importedAt, endsAt: importedAt + 7_200_000 })],
    history: [
      {
        at: importedAt,
        action: 'import',
        source: 'export',
        detail: 'Imported export JSON',
      },
    ],
    unknownIds: [],
    importedAt,
    exportTimestamp: importedAt - 60_000,
    timerBase: importedAt - 60_000,
    datasetVersion: '2025-12-01',
    warnings: [],
    ...overrides,
  };
}

export async function registerAndGetCookie(
  app: FastifyInstance,
  email: string,
  password = 'super-secret-password',
  displayName?: string,
): Promise<{ cookie: string; userId: string }> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { email, password, displayName },
  });
  if (res.statusCode !== 201) {
    throw new Error(`Register failed with ${res.statusCode}: ${res.body}`);
  }
  const cookie = extractSessionCookie(res.headers['set-cookie']);
  const body = res.json<{ user: { id: string } }>();
  return { cookie, userId: body.user.id };
}
