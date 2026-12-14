import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ServerConfig } from '../config';
import type { StoreRepository, UpdateNotificationPreferencesInput } from '../db/repository';
import {
  NotificationChannelError,
  isValidDiscordWebhookUrl,
  isValidNotificationEmail,
  type NotificationChannels,
} from '../notifications/channels';
import { resolveSession } from './auth';

export interface NotificationRouteDeps {
  repo: StoreRepository;
  config: ServerConfig;
  channels: NotificationChannels;
}

function isHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function registerNotificationRoutes(
  app: FastifyInstance,
  deps: NotificationRouteDeps,
): void {
  const { repo, config, channels } = deps;

  // Public status endpoint — exposes VAPID public key (never private key or SMTP creds)
  app.get('/api/notifications/status', async (_request, reply) => {
    return reply.code(200).send(channels.getStatus());
  });

  app.register(async (protectedScope) => {
    protectedScope.addHook('preHandler', async (request: FastifyRequest, reply: FastifyReply) => {
      const resolved = await resolveSession(request, repo, config);
      if (!resolved) {
        return reply.code(401).send({
          error: 'UNAUTHORIZED',
          message: 'Authentication required.',
        });
      }
      request.authUser = resolved.user;
    });

    protectedScope.get('/api/notifications/preferences', async (request, reply) => {
      const user = request.authUser!;
      const [preferences, subs] = await Promise.all([
        repo.getNotificationPreferences(user.id),
        repo.listPushSubscriptions(user.id),
      ]);
      return reply.code(200).send({
        preferences,
        pushSubscriptionCount: subs.length,
      });
    });

    protectedScope.put('/api/notifications/preferences', async (request, reply) => {
      const user = request.authUser!;
      const body =
        typeof request.body === 'object' && request.body !== null
          ? (request.body as Record<string, unknown>)
          : null;

      if (!body) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Request body must be a JSON object.',
        });
      }

      const update: UpdateNotificationPreferencesInput = {};

      const boolFields = [
        'webPushEnabled',
        'discordEnabled',
        'emailEnabled',
        'notifyFinished',
        'notifyShouldBeDone',
        'notifyStale',
      ] as const;

      for (const field of boolFields) {
        if (body[field] !== undefined) {
          if (typeof body[field] !== 'boolean') {
            return reply.code(400).send({
              error: 'VALIDATION_ERROR',
              message: `${field} must be a boolean.`,
            });
          }
          update[field] = body[field] as boolean;
        }
      }

      if (body.discordWebhookUrl !== undefined) {
        if (body.discordWebhookUrl === null || body.discordWebhookUrl === '') {
          update.discordWebhookUrl = null;
        } else if (typeof body.discordWebhookUrl === 'string') {
          const trimmed = body.discordWebhookUrl.trim();
          if (!isValidDiscordWebhookUrl(trimmed)) {
            return reply.code(400).send({
              error: 'INVALID_WEBHOOK_URL',
              message:
                'Discord webhook URL must start with https://discord.com/api/webhooks/ or https://discordapp.com/api/webhooks/.',
            });
          }
          update.discordWebhookUrl = trimmed;
        } else {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'discordWebhookUrl must be a string or null.',
          });
        }
      }

      if (body.emailAddress !== undefined) {
        if (body.emailAddress === null || body.emailAddress === '') {
          update.emailAddress = null;
        } else if (typeof body.emailAddress === 'string') {
          const trimmed = body.emailAddress.trim();
          if (!isValidNotificationEmail(trimmed)) {
            return reply.code(400).send({
              error: 'INVALID_EMAIL',
              message: 'Please provide a valid email address.',
            });
          }
          update.emailAddress = trimmed;
        } else {
          return reply.code(400).send({
            error: 'VALIDATION_ERROR',
            message: 'emailAddress must be a string or null.',
          });
        }
      }

      const [preferences, subs] = await Promise.all([
        repo.upsertNotificationPreferences(user.id, update),
        repo.listPushSubscriptions(user.id),
      ]);

      return reply.code(200).send({
        preferences,
        pushSubscriptionCount: subs.length,
      });
    });

    protectedScope.post('/api/notifications/push/subscribe', async (request, reply) => {
      const user = request.authUser!;
      const body =
        typeof request.body === 'object' && request.body !== null
          ? (request.body as Record<string, unknown>)
          : null;

      const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : '';
      const keys =
        typeof body?.keys === 'object' && body.keys !== null
          ? (body.keys as Record<string, unknown>)
          : null;
      const p256dh = typeof keys?.p256dh === 'string' ? keys.p256dh.trim() : '';
      const auth = typeof keys?.auth === 'string' ? keys.auth.trim() : '';
      const userAgent =
        typeof body?.userAgent === 'string'
          ? body.userAgent.slice(0, 512)
          : typeof request.headers['user-agent'] === 'string'
            ? request.headers['user-agent'].slice(0, 512)
            : null;

      if (!endpoint || endpoint.length > 2048 || !isHttpsUrl(endpoint)) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'A valid https push subscription endpoint is required.',
        });
      }

      if (!p256dh || !auth) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'Push subscription keys.p256dh and keys.auth are required.',
        });
      }

      const saved = await repo.upsertPushSubscription({
        id: randomUUID(),
        userId: user.id,
        endpoint,
        p256dh,
        auth,
        userAgent,
      });
      const subs = await repo.listPushSubscriptions(user.id);

      return reply.code(201).send({
        id: saved.id,
        pushSubscriptionCount: subs.length,
      });
    });

    protectedScope.delete('/api/notifications/push/subscribe', async (request, reply) => {
      const user = request.authUser!;
      const body =
        typeof request.body === 'object' && request.body !== null
          ? (request.body as Record<string, unknown>)
          : null;
      const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : '';

      if (!endpoint) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'endpoint is required.',
        });
      }

      await repo.deletePushSubscription(user.id, endpoint);
      const subs = await repo.listPushSubscriptions(user.id);
      return reply.code(200).send({
        pushSubscriptionCount: subs.length,
      });
    });

    protectedScope.post('/api/notifications/test', async (request, reply) => {
      const user = request.authUser!;
      const body =
        typeof request.body === 'object' && request.body !== null
          ? (request.body as Record<string, unknown>)
          : null;
      const channel = body?.channel;

      if (channel !== 'web_push' && channel !== 'discord' && channel !== 'email') {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: 'channel must be one of: web_push, discord, email.',
        });
      }

      const prefs = await repo.getNotificationPreferences(user.id);
      const testPayload = {
        title: 'EiClashTracker test notification',
        body: 'This is a test notification from EiClashTracker. Your channel is configured correctly!',
        eventKind: 'test' as const,
      };

      try {
        if (channel === 'web_push') {
          const subs = await repo.listPushSubscriptions(user.id);
          const result = await channels.sendWebPush(subs, testPayload, async (expiredEndpoint) => {
            await repo.deletePushSubscription(user.id, expiredEndpoint);
          });
          return reply.code(200).send({
            ok: true,
            message: `Sent EiClashTracker test notification to ${result.sent} browser subscription(s).`,
          });
        }

        if (channel === 'discord') {
          if (!prefs.discordWebhookUrl) {
            return reply.code(400).send({
              error: 'WEBHOOK_NOT_SET',
              message: 'Please save a Discord webhook URL before sending a test notification.',
            });
          }
          await channels.sendDiscord(prefs.discordWebhookUrl, testPayload);
          return reply.code(200).send({
            ok: true,
            message: 'Sent EiClashTracker test notification to Discord.',
          });
        }

        const targetEmail = prefs.emailAddress?.trim() || user.email;
        await channels.sendEmail(targetEmail, testPayload);
        return reply.code(200).send({
          ok: true,
          message: `Sent EiClashTracker test notification to ${targetEmail}.`,
        });
      } catch (err: unknown) {
        if (err instanceof NotificationChannelError) {
          return reply.code(err.httpStatus).send({
            error: err.code,
            message: err.message,
          });
        }
        throw err;
      }
    });

    protectedScope.get('/api/notifications/history', async (request, reply) => {
      const user = request.authUser!;
      const deliveries = await repo.listDeliveries(user.id, 30);
      return reply.code(200).send({ deliveries });
    });
  });
}
