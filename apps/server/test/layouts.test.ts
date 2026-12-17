import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createEmptyLayout } from '@eiclashtracker/core';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { MemoryRepository } from '../src/db/memory-repository';

const TEST_CONFIG = loadConfig({
  NODE_ENV: 'test',
  SESSION_SECRET: 'test-session-secret-0123456789',
  LOG_LEVEL: 'silent',
});

let app: FastifyInstance | null = null;

afterEach(async () => {
  if (app) {
    await app.close();
    app = null;
  }
});

async function registerAndLogin(instance: FastifyInstance, email: string) {
  const res = await instance.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { email, password: 'password1234', displayName: 'Chief' },
  });
  expect(res.statusCode).toBe(201);
  const cookieHeader = res.headers['set-cookie'];
  const cookie = Array.isArray(cookieHeader) ? cookieHeader[0]! : (cookieHeader as string);
  return cookie.split(';')[0]!;
}

describe('Base Builder layouts API routes', () => {
  it('supports CRUD, CoC OpenLayout link validation, share token lookup, and user isolation', async () => {
    const repo = new MemoryRepository();
    app = await buildApp({ repo, config: TEST_CONFIG });

    const cookieA = await registerAndLogin(app, 'builderA@example.com');
    const cookieB = await registerAndLogin(app, 'builderB@example.com');

    // Seed village for user A
    const putVillage = await app.inject({
      method: 'PUT',
      url: '/api/villages/2PP8YQ9V',
      headers: { cookie: cookieA },
      payload: {
        village: {
          id: '#2PP8YQ9V',
          tag: '#2PP8YQ9V',
          townHall: { value: 16, source: 'export', at: Date.now() },
          groups: [],
          upgrades: [],
          history: [],
          unknownIds: [],
          importedAt: Date.now(),
          timerBase: Date.now(),
          datasetVersion: 'test',
          warnings: [],
        },
        discounts: {},
      },
    });
    expect(putVillage.statusCode).toBe(200);

    const grid = createEmptyLayout('home', 16);
    grid.buildings.push({ uid: 'th-1', itemId: 1000001, level: 16, x: 20, y: 20, width: 4 });

    // Rejects invalid CoC URL
    const badRes = await app.inject({
      method: 'POST',
      url: '/api/villages/2PP8YQ9V/layouts',
      headers: { cookie: cookieA },
      payload: {
        name: 'CWL Anti-2',
        category: 'war',
        villageType: 'home',
        layout: grid,
        cocLayoutUrl: 'https://evil.example.com/?action=OpenLayout&id=TH16:HV:123',
      },
    });
    expect(badRes.statusCode).toBe(400);

    // Creates layout with valid official CoC OpenLayout link
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/villages/2PP8YQ9V/layouts',
      headers: { cookie: cookieA },
      payload: {
        name: 'CWL Anti-2',
        category: 'war',
        villageType: 'home',
        layout: grid,
        cocLayoutUrl: 'https://link.clashofclans.com/en?action=OpenLayout&id=TH16%3AHV%3AAAAAGAAAAAJxSample',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json().layout;
    expect(created.name).toBe('CWL Anti-2');
    expect(created.shareToken).toBeTruthy();

    // Lists layouts for user A
    const listRes = await app.inject({
      method: 'GET',
      url: '/api/villages/2PP8YQ9V/layouts',
      headers: { cookie: cookieA },
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().layouts).toHaveLength(1);

    // Public share lookup works without auth
    const publicRes = await app.inject({
      method: 'GET',
      url: `/api/share/layout/${created.shareToken}`,
    });
    expect(publicRes.statusCode).toBe(200);
    expect(publicRes.json().name).toBe('CWL Anti-2');
    expect(publicRes.json().cocLayoutUrl).toContain('link.clashofclans.com');

    // User B cannot delete User A's layout
    const forbiddenDel = await app.inject({
      method: 'DELETE',
      url: `/api/villages/2PP8YQ9V/layouts/${created.id}`,
      headers: { cookie: cookieB },
    });
    expect(forbiddenDel.statusCode).toBe(404);

    // User A can update (publishing to Community Gallery with tags), browse publicly, clone, and delete
    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/villages/2PP8YQ9V/layouts/${created.id}`,
      headers: { cookie: cookieA },
      payload: {
        name: 'CWL Anti-3 Updated',
        category: 'war',
        villageType: 'home',
        layout: grid,
        cocLayoutUrl: null,
        isPublic: true,
        tags: ['anti-3', 'cwl'],
      },
    });
    expect(updateRes.statusCode).toBe(200);
    expect(updateRes.json().layout.name).toBe('CWL Anti-3 Updated');
    expect(updateRes.json().layout.isPublic).toBe(true);

    const galleryRes = await app.inject({
      method: 'GET',
      url: '/api/layouts/public?villageType=home&category=war',
    });
    expect(galleryRes.statusCode).toBe(200);
    expect(galleryRes.json().layouts).toHaveLength(1);
    expect(galleryRes.json().layouts[0].tags).toEqual(['anti-3', 'cwl']);

    const cloneRes = await app.inject({
      method: 'POST',
      url: `/api/layouts/public/${created.shareToken}/clone`,
    });
    expect(cloneRes.statusCode).toBe(200);
    expect(cloneRes.json().layout.cloneCount).toBe(1);

    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/villages/2PP8YQ9V/layouts/${created.id}`,
      headers: { cookie: cookieA },
    });
    expect(delRes.statusCode).toBe(204);
  });
});
