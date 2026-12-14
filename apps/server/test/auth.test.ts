import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { SESSION_COOKIE_NAME } from '../src/config';
import { createTestServer, extractSessionCookie } from './helpers';

describe('authentication routes', () => {
  const apps: FastifyInstance[] = [];

  afterEach(async () => {
    while (apps.length > 0) {
      await apps.pop()!.close();
    }
  });

  it('registers a user, sets httpOnly SameSite=Lax cookie, and resolves /api/auth/me', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    const registerRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: '  Chief@Example.COM ',
        password: 'password123',
        displayName: '  Chief Clash  ',
      },
    });

    expect(registerRes.statusCode).toBe(201);
    const registerBody = registerRes.json<{
      user: { id: string; email: string; displayName: string | null; createdAt: string };
    }>();
    expect(registerBody.user.email).toBe('chief@example.com');
    expect(registerBody.user.displayName).toBe('Chief Clash');
    expect(typeof registerBody.user.id).toBe('string');
    expect(typeof registerBody.user.createdAt).toBe('string');

    const rawSetCookie = registerRes.headers['set-cookie'];
    const cookieHeader = Array.isArray(rawSetCookie) ? rawSetCookie[0]! : rawSetCookie!;
    expect(cookieHeader).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(cookieHeader).toContain('HttpOnly');
    expect(cookieHeader).toContain('SameSite=Lax');
    expect(cookieHeader).not.toContain('Secure');

    const cookie = extractSessionCookie(rawSetCookie);
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });

    expect(meRes.statusCode).toBe(200);
    expect(meRes.json()).toEqual({ user: registerBody.user });
  });

  it('sets Secure cookie attribute when cookieSecure is enabled', async () => {
    const { app } = await createTestServer({ cookieSecure: true });
    apps.push(app);

    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'secure@example.com', password: 'password123' },
    });

    expect(res.statusCode).toBe(201);
    const rawSetCookie = res.headers['set-cookie'];
    const cookieHeader = Array.isArray(rawSetCookie) ? rawSetCookie[0]! : rawSetCookie!;
    expect(cookieHeader).toContain('Secure');
    expect(cookieHeader).toContain('HttpOnly');
    expect(cookieHeader).toContain('SameSite=Lax');
  });

  it('rejects duplicate email registration (case-insensitive) with 409', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    const first = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'dup@example.com', password: 'password123' },
    });
    expect(first.statusCode).toBe(201);

    const second = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'DUP@Example.com', password: 'another-password' },
    });
    expect(second.statusCode).toBe(409);
    expect(second.json<{ error: string }>().error).toBe('EMAIL_TAKEN');
  });

  it('validates register input fields', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    const badEmail = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'not-an-email', password: 'password123' },
    });
    expect(badEmail.statusCode).toBe(400);

    const shortPw = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'ok@example.com', password: 'short' },
    });
    expect(shortPw.statusCode).toBe(400);
  });

  it('logs in with valid credentials and rejects invalid credentials', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'player@example.com', password: 'correct-password' },
    });

    const wrongPw = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'player@example.com', password: 'wrong-password' },
    });
    expect(wrongPw.statusCode).toBe(401);
    expect(wrongPw.json<{ error: string }>().error).toBe('INVALID_CREDENTIALS');

    const unknownEmail = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'nobody@example.com', password: 'correct-password' },
    });
    expect(unknownEmail.statusCode).toBe(401);
    expect(unknownEmail.json<{ error: string }>().error).toBe('INVALID_CREDENTIALS');

    const okLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'PLAYER@example.com', password: 'correct-password' },
    });
    expect(okLogin.statusCode).toBe(200);
    const cookie = extractSessionCookie(okLogin.headers['set-cookie']);

    const meRes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json<{ user: { email: string } }>().user.email).toBe('player@example.com');
  });

  it('logs out and invalidates the server-side session', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    const regRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'logout@example.com', password: 'password123' },
    });
    const cookie = extractSessionCookie(regRes.headers['set-cookie']);

    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie },
    });
    expect(logoutRes.statusCode).toBe(204);

    // Reusing the revoked cookie returns user: null
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json()).toEqual({ user: null });
  });

  it('returns user: null on /api/auth/me when unauthenticated or with an invalid cookie', async () => {
    const { app } = await createTestServer();
    apps.push(app);

    const anon = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(anon.statusCode).toBe(200);
    expect(anon.json()).toEqual({ user: null });

    const bogus = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: `${SESSION_COOKIE_NAME}=bogus-token` },
    });
    expect(bogus.statusCode).toBe(200);
    expect(bogus.json()).toEqual({ user: null });
  });
});
