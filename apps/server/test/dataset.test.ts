import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { SERVER_VERSION } from '../src/config';
import { createTestServer } from './helpers';

describe('health and dataset endpoints', () => {
  const apps: FastifyInstance[] = [];

  afterEach(async () => {
    while (apps.length > 0) {
      await apps.pop()!.close();
    }
  });

  it('returns healthy status from /api/health', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      ok: true,
      db: 'memory',
      version: SERVER_VERSION,
    });
  });

  it('returns 503 from /api/health when repository healthCheck fails', async () => {
    const { app, repo } = await createTestServer();
    apps.push(app);

    repo.healthCheck = async () => false;

    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({
      ok: false,
      db: 'error',
      version: SERVER_VERSION,
    });
  });

  it('serves /api/dataset, /api/id-map, and /api/discounts with ETag, Cache-Control, and 304 support', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    const endpoints = [
      { url: '/api/dataset', assertKey: 'items' },
      { url: '/api/id-map', assertKey: 'ids' },
      { url: '/api/discounts', assertKey: 'rules' },
    ] as const;

    for (const endpoint of endpoints) {
      const res = await app.inject({ method: 'GET', url: endpoint.url });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toContain('application/json');
      expect(res.headers['cache-control']).toContain('public');
      const etag = res.headers.etag;
      expect(typeof etag).toBe('string');
      expect(etag).toMatch(/^"[a-f0-9]+"$/);

      const json = res.json<Record<string, unknown>>();
      expect(json[endpoint.assertKey]).toBeDefined();

      // Exact ETag -> 304 Not Modified
      const cachedRes = await app.inject({
        method: 'GET',
        url: endpoint.url,
        headers: { 'if-none-match': etag as string },
      });
      expect(cachedRes.statusCode).toBe(304);
      expect(cachedRes.body).toBe('');

      // Weak ETag form -> 304 Not Modified
      const weakRes = await app.inject({
        method: 'GET',
        url: endpoint.url,
        headers: { 'if-none-match': `W/${etag}` },
      });
      expect(weakRes.statusCode).toBe(304);
    }
  });
});
