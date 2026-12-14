import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyDummyPassword,
  verifyPassword,
} from '../auth/password';
import { SESSION_COOKIE_NAME, type ServerConfig } from '../config';
import {
  DuplicateEmailError,
  toPublicUser,
  type PublicUser,
  type StoreRepository,
} from '../db/repository';
import { validateDisplayName, validateEmail, validatePassword } from '../validation';

export interface ResolvedSession {
  tokenHash: string;
  user: PublicUser;
}

export function setSessionCookie(
  reply: FastifyReply,
  rawToken: string,
  config: ServerConfig,
): void {
  reply.setCookie(SESSION_COOKIE_NAME, rawToken, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: Math.floor(config.sessionTtlMs / 1000),
  });
}

export function clearSessionCookie(reply: FastifyReply, config: ServerConfig): void {
  reply.clearCookie(SESSION_COOKIE_NAME, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
  });
}

export async function resolveSession(
  request: FastifyRequest,
  repo: StoreRepository,
  config: ServerConfig,
): Promise<ResolvedSession | null> {
  const rawToken = request.cookies?.[SESSION_COOKIE_NAME];
  if (!rawToken || typeof rawToken !== 'string') {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken, config.sessionSecret);
  const found = await repo.findSessionWithUser(tokenHash);
  if (!found) {
    return null;
  }

  // Update last_seen_at opportunistically; ignore transient errors.
  await repo.touchSession(tokenHash).catch(() => undefined);

  return {
    tokenHash,
    user: found.user,
  };
}

async function createAndAttachSession(
  reply: FastifyReply,
  userId: string,
  repo: StoreRepository,
  config: ServerConfig,
): Promise<void> {
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken, config.sessionSecret);
  const expiresAt = new Date(Date.now() + config.sessionTtlMs);

  await repo.createSession({
    tokenHash,
    userId,
    expiresAt,
  });

  setSessionCookie(reply, rawToken, config);
}

export function registerAuthRoutes(
  app: FastifyInstance,
  deps: { repo: StoreRepository; config: ServerConfig },
): void {
  const { repo, config } = deps;

  app.post('/api/auth/register', async (request, reply) => {
    const body =
      typeof request.body === 'object' && request.body !== null
        ? (request.body as Record<string, unknown>)
        : {};

    const emailResult = validateEmail(body.email);
    if (!emailResult.ok) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', message: emailResult.message });
    }

    const passwordResult = validatePassword(body.password, true);
    if (!passwordResult.ok) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', message: passwordResult.message });
    }

    const displayNameResult = validateDisplayName(body.displayName);
    if (!displayNameResult.ok) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', message: displayNameResult.message });
    }

    const passwordHash = await hashPassword(passwordResult.value);

    try {
      const user = await repo.createUser({
        id: randomUUID(),
        email: emailResult.value,
        passwordHash,
        displayName: displayNameResult.value,
      });

      await createAndAttachSession(reply, user.id, repo, config);
      return reply.code(201).send({ user });
    } catch (err) {
      if (err instanceof DuplicateEmailError) {
        return reply.code(409).send({
          error: 'EMAIL_TAKEN',
          message: 'An account with this email already exists.',
        });
      }
      throw err;
    }
  });

  app.post('/api/auth/login', async (request, reply) => {
    const body =
      typeof request.body === 'object' && request.body !== null
        ? (request.body as Record<string, unknown>)
        : {};

    const emailResult = validateEmail(body.email);
    if (!emailResult.ok) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', message: emailResult.message });
    }

    const passwordResult = validatePassword(body.password, false);
    if (!passwordResult.ok) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', message: passwordResult.message });
    }

    const storedUser = await repo.findUserByEmail(emailResult.value);
    if (!storedUser) {
      await verifyDummyPassword(passwordResult.value);
      return reply.code(401).send({
        error: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    const passwordOk = await verifyPassword(passwordResult.value, storedUser.passwordHash);
    if (!passwordOk) {
      return reply.code(401).send({
        error: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    await createAndAttachSession(reply, storedUser.id, repo, config);
    return reply.code(200).send({ user: toPublicUser(storedUser) });
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const rawToken = request.cookies?.[SESSION_COOKIE_NAME];
    if (rawToken && typeof rawToken === 'string') {
      const tokenHash = hashSessionToken(rawToken, config.sessionSecret);
      await repo.deleteSession(tokenHash);
    }

    clearSessionCookie(reply, config);
    return reply.code(204).send();
  });

  app.get('/api/auth/me', async (request, reply) => {
    const rawToken = request.cookies?.[SESSION_COOKIE_NAME];
    const resolved = await resolveSession(request, repo, config);
    if (!resolved) {
      if (rawToken) {
        clearSessionCookie(reply, config);
      }
      return reply.code(200).send({ user: null });
    }

    return reply.code(200).send({ user: resolved.user });
  });
}
