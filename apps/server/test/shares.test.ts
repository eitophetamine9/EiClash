import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { DiscountSelection, Village } from '@eiclashtracker/core';
import { createTestServer, makeVillage, registerAndGetCookie } from './helpers';

describe('shareable read-only progress links routes', () => {
  const apps: FastifyInstance[] = [];

  afterEach(async () => {
    while (apps.length > 0) {
      await apps.pop()!.close();
    }
  });

  it('requires authentication to create or revoke share links', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    const createRes = await app.inject({
      method: 'POST',
      url: `/api/villages/${encodeURIComponent('#2PP')}/share`,
    });
    expect(createRes.statusCode).toBe(401);

    const revokeRes = await app.inject({
      method: 'DELETE',
      url: `/api/villages/${encodeURIComponent('#2PP')}/share`,
    });
    expect(revokeRes.statusCode).toBe(401);
  });

  it('supports create, idempotent get, public sanitized fetch, revoke -> 404, and re-create with new token', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    const alice = await registerAndGetCookie(app, 'alice-share@example.com');
    const village = makeVillage({ id: '#2PP', tag: '#2PP', name: 'Alice Main' });

    const putRes = await app.inject({
      method: 'PUT',
      url: `/api/villages/${encodeURIComponent('#2PP')}`,
      headers: { cookie: alice.cookie },
      payload: { village, discounts: { goldPass: '20' } },
    });
    expect(putRes.statusCode).toBe(200);

    // Create share link
    const shareRes1 = await app.inject({
      method: 'POST',
      url: `/api/villages/${encodeURIComponent('#2PP')}/share`,
      headers: { cookie: alice.cookie },
    });
    expect(shareRes1.statusCode).toBe(200);
    const shareBody1 = shareRes1.json<{ token: string; urlPath: string; createdAt: string }>();
    expect(shareBody1.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(shareBody1.urlPath).toBe(`/share/${shareBody1.token}`);
    expect(Date.parse(shareBody1.createdAt)).not.toBeNaN();

    // Idempotent second call returns the same active token
    const shareRes2 = await app.inject({
      method: 'POST',
      url: `/api/villages/${encodeURIComponent('#2PP')}/share`,
      headers: { cookie: alice.cookie },
    });
    expect(shareRes2.statusCode).toBe(200);
    expect(shareRes2.json<{ token: string }>()).toEqual(shareBody1);

    // Public read-only fetch requires NO auth and exposes NO user private fields
    const publicRes = await app.inject({
      method: 'GET',
      url: `/api/share/${encodeURIComponent(shareBody1.token)}`,
    });
    expect(publicRes.statusCode).toBe(200);
    const publicBody = publicRes.json<{
      token: string;
      sharedAt: string;
      village: Village;
      discounts: DiscountSelection;
      email?: unknown;
      userId?: unknown;
    }>();
    expect(publicBody.token).toBe(shareBody1.token);
    expect(publicBody.sharedAt).toBe(shareBody1.createdAt);
    expect(publicBody.village).toEqual(village);
    expect(publicBody.discounts).toEqual({ goldPass: '20' });
    expect(publicBody.email).toBeUndefined();
    expect(publicBody.userId).toBeUndefined();
    expect(JSON.stringify(publicBody)).not.toContain('alice-share@example.com');
    expect(JSON.stringify(publicBody)).not.toContain(alice.userId);

    // Unknown token returns 404
    const unknownRes = await app.inject({
      method: 'GET',
      url: '/api/share/nonexistent-token-12345',
    });
    expect(unknownRes.statusCode).toBe(404);

    // Revoke share link -> 204 and public fetch now returns 404
    const revokeRes = await app.inject({
      method: 'DELETE',
      url: `/api/villages/${encodeURIComponent('#2PP')}/share`,
      headers: { cookie: alice.cookie },
    });
    expect(revokeRes.statusCode).toBe(204);

    const afterRevokeRes = await app.inject({
      method: 'GET',
      url: `/api/share/${encodeURIComponent(shareBody1.token)}`,
    });
    expect(afterRevokeRes.statusCode).toBe(404);

    // Creating again after revoke mints a brand-new token
    const shareRes3 = await app.inject({
      method: 'POST',
      url: `/api/villages/${encodeURIComponent('#2PP')}/share`,
      headers: { cookie: alice.cookie },
    });
    expect(shareRes3.statusCode).toBe(200);
    const shareBody3 = shareRes3.json<{ token: string }>();
    expect(shareBody3.token).not.toBe(shareBody1.token);
  });

  it('enforces cross-user authorization isolation on share create and revoke', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    const alice = await registerAndGetCookie(app, 'alice-iso@example.com');
    const bob = await registerAndGetCookie(app, 'bob-iso@example.com');

    const village = makeVillage({ id: '#ALICE', tag: '#ALICE', name: 'Alice Private' });
    await app.inject({
      method: 'PUT',
      url: `/api/villages/${encodeURIComponent('#ALICE')}`,
      headers: { cookie: alice.cookie },
      payload: { village },
    });

    // Bob cannot create a share link for Alice's village
    const bobCreate = await app.inject({
      method: 'POST',
      url: `/api/villages/${encodeURIComponent('#ALICE')}/share`,
      headers: { cookie: bob.cookie },
    });
    expect(bobCreate.statusCode).toBe(404);

    // Alice creates a share link
    const aliceCreate = await app.inject({
      method: 'POST',
      url: `/api/villages/${encodeURIComponent('#ALICE')}/share`,
      headers: { cookie: alice.cookie },
    });
    expect(aliceCreate.statusCode).toBe(200);
    const { token } = aliceCreate.json<{ token: string }>();

    // Bob attempting to revoke #ALICE does NOT revoke Alice's share link
    const bobRevoke = await app.inject({
      method: 'DELETE',
      url: `/api/villages/${encodeURIComponent('#ALICE')}/share`,
      headers: { cookie: bob.cookie },
    });
    expect(bobRevoke.statusCode).toBe(204);

    // Alice's share link is still active
    const stillActive = await app.inject({
      method: 'GET',
      url: `/api/share/${encodeURIComponent(token)}`,
    });
    expect(stillActive.statusCode).toBe(200);
  });
});
