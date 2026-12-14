import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app';
import { loadDatasetAssets } from '../src/dataset';
import { MemoryRepository } from '../src/db/memory-repository';
import {
  NotificationChannels,
  isValidDiscordWebhookUrl,
  type MailSender,
  type WebPushSender,
} from '../src/notifications/channels';
import { NotificationDispatcher } from '../src/notifications/dispatcher';
import { makeTestConfig, makeUpgrade, makeVillage, registerAndGetCookie } from './helpers';

const VALID_DISCORD_WEBHOOK =
  'https://discord.com/api/webhooks/123456789012345678/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';

describe('Discord webhook SSRF validation', () => {
  it('accepts valid Discord webhook URLs and rejects SSRF / non-Discord URLs', () => {
    expect(isValidDiscordWebhookUrl(VALID_DISCORD_WEBHOOK)).toBe(true);
    expect(
      isValidDiscordWebhookUrl('https://discordapp.com/api/webhooks/987654321/token_123.abc-xyz'),
    ).toBe(true);

    // Reject non-Discord, HTTP, internal IPs, credentialed URLs, and path traversal
    expect(isValidDiscordWebhookUrl('http://127.0.0.1:8080/api/webhooks/1/2')).toBe(false);
    expect(isValidDiscordWebhookUrl('http://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isValidDiscordWebhookUrl('https://evil.com/api/webhooks/123/abc')).toBe(false);
    expect(isValidDiscordWebhookUrl('https://discord.com.evil.com/api/webhooks/123/abc')).toBe(
      false,
    );
    expect(isValidDiscordWebhookUrl('http://discord.com/api/webhooks/123/abc')).toBe(false);
    expect(isValidDiscordWebhookUrl('https://user:pass@discord.com/api/webhooks/123/abc')).toBe(
      false,
    );
    expect(isValidDiscordWebhookUrl('https://discord.com:8443/api/webhooks/123/abc')).toBe(false);
    expect(isValidDiscordWebhookUrl('https://discord.com/api/users/@me')).toBe(false);
  });
});

describe('Notifications API routes', () => {
  it('serves public status without leaking private VAPID keys or SMTP credentials', async () => {
    const config = makeTestConfig({
      vapidPublicKey: 'BFakePublicVapidKey123',
      vapidPrivateKey: 'SuperSecretPrivateKey',
      vapidSubject: 'mailto:admin@example.com',
      smtpHost: 'smtp.example.com',
      smtpFrom: 'EiClashTracker <no-reply@example.com>',
    });
    const repo = new MemoryRepository();
    const app = await buildApp({ config, repo });

    const res = await app.inject({
      method: 'GET',
      url: '/api/notifications/status',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      webPushConfigured: true,
      vapidPublicKey: 'BFakePublicVapidKey123',
      emailConfigured: true,
      discordEnabled: true,
    });
    expect(res.body).not.toContain('SuperSecretPrivateKey');
    await app.close();
  });

  it('requires authentication on protected notification routes', async () => {
    const config = makeTestConfig();
    const repo = new MemoryRepository();
    const app = await buildApp({ config, repo });

    for (const [method, url] of [
      ['GET', '/api/notifications/preferences'],
      ['PUT', '/api/notifications/preferences'],
      ['POST', '/api/notifications/push/subscribe'],
      ['DELETE', '/api/notifications/push/subscribe'],
      ['POST', '/api/notifications/test'],
      ['GET', '/api/notifications/history'],
    ] as const) {
      const res = await app.inject({ method, url });
      expect(res.statusCode).toBe(401);
    }

    await app.close();
  });

  it('manages preferences, rejects SSRF webhook URLs, manages push subscriptions, and sends test notifications', async () => {
    const config = makeTestConfig({
      vapidPublicKey: 'BFakePublicKey',
      vapidPrivateKey: 'FakePrivateKey',
      vapidSubject: 'mailto:admin@example.com',
      smtpHost: 'smtp.example.com',
      smtpFrom: 'EiClashTracker <no-reply@example.com>',
    });
    const repo = new MemoryRepository();

    const webPushSend = vi.fn().mockResolvedValue({ statusCode: 201 });
    const webPushClient: WebPushSender = {
      setVapidDetails: vi.fn(),
      sendNotification: webPushSend,
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const sendMailMock = vi.fn().mockResolvedValue({ messageId: 'msg-1' });
    const mailTransport: MailSender = {
      sendMail: sendMailMock,
    };

    const channels = new NotificationChannels({
      config,
      webPushClient,
      fetchFn: fetchMock as unknown as typeof fetch,
      mailTransport,
    });

    const app = await buildApp({ config, repo, notificationChannels: channels });
    const { cookie } = await registerAndGetCookie(app, 'chief@example.com');

    // Initial preferences
    const initialPrefs = await app.inject({
      method: 'GET',
      url: '/api/notifications/preferences',
      headers: { cookie },
    });
    expect(initialPrefs.statusCode).toBe(200);
    expect(initialPrefs.json()).toMatchObject({
      pushSubscriptionCount: 0,
      preferences: {
        webPushEnabled: false,
        discordEnabled: false,
        discordWebhookUrl: null,
        emailEnabled: false,
        notifyFinished: true,
        notifyShouldBeDone: true,
        notifyStale: true,
      },
    });

    // Reject SSRF Discord webhook URL
    const ssrfRes = await app.inject({
      method: 'PUT',
      url: '/api/notifications/preferences',
      headers: { cookie },
      payload: {
        discordEnabled: true,
        discordWebhookUrl: 'http://127.0.0.1:9999/internal',
      },
    });
    expect(ssrfRes.statusCode).toBe(400);
    expect(ssrfRes.json().error).toBe('INVALID_WEBHOOK_URL');

    // Reject invalid email
    const badEmailRes = await app.inject({
      method: 'PUT',
      url: '/api/notifications/preferences',
      headers: { cookie },
      payload: {
        emailEnabled: true,
        emailAddress: 'not-an-email',
      },
    });
    expect(badEmailRes.statusCode).toBe(400);
    expect(badEmailRes.json().error).toBe('INVALID_EMAIL');

    // Save valid preferences
    const saveRes = await app.inject({
      method: 'PUT',
      url: '/api/notifications/preferences',
      headers: { cookie },
      payload: {
        webPushEnabled: true,
        discordEnabled: true,
        discordWebhookUrl: VALID_DISCORD_WEBHOOK,
        emailEnabled: true,
        emailAddress: 'alerts@example.com',
        notifyStale: false,
      },
    });
    expect(saveRes.statusCode).toBe(200);
    expect(saveRes.json().preferences).toMatchObject({
      webPushEnabled: true,
      discordEnabled: true,
      discordWebhookUrl: VALID_DISCORD_WEBHOOK,
      emailEnabled: true,
      emailAddress: 'alerts@example.com',
      notifyStale: false,
    });

    // Subscribe browser push
    const subRes = await app.inject({
      method: 'POST',
      url: '/api/notifications/push/subscribe',
      headers: { cookie },
      payload: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/device-1',
        keys: { p256dh: 'p256dh-key-1', auth: 'auth-key-1' },
        userAgent: 'VitestBrowser/1.0',
      },
    });
    expect(subRes.statusCode).toBe(201);
    expect(subRes.json().pushSubscriptionCount).toBe(1);

    // Send test notifications across all 3 channels
    const testPush = await app.inject({
      method: 'POST',
      url: '/api/notifications/test',
      headers: { cookie },
      payload: { channel: 'web_push' },
    });
    expect(testPush.statusCode).toBe(200);
    expect(testPush.json().ok).toBe(true);
    expect(webPushSend).toHaveBeenCalledTimes(1);
    expect(String(webPushSend.mock.calls[0]?.[1])).toContain('EiClashTracker test notification');

    const testDiscord = await app.inject({
      method: 'POST',
      url: '/api/notifications/test',
      headers: { cookie },
      payload: { channel: 'discord' },
    });
    expect(testDiscord.statusCode).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(VALID_DISCORD_WEBHOOK);
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).toContain(
      'EiClashTracker test notification',
    );

    const testEmail = await app.inject({
      method: 'POST',
      url: '/api/notifications/test',
      headers: { cookie },
      payload: { channel: 'email' },
    });
    expect(testEmail.statusCode).toBe(200);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sendMailMock.mock.calls[0]?.[0]).toMatchObject({
      to: 'alerts@example.com',
      subject: 'EiClashTracker test notification',
    });

    // Unsubscribe browser push
    const unsubRes = await app.inject({
      method: 'DELETE',
      url: '/api/notifications/push/subscribe',
      headers: { cookie },
      payload: { endpoint: 'https://fcm.googleapis.com/fcm/send/device-1' },
    });
    expect(unsubRes.statusCode).toBe(200);
    expect(unsubRes.json().pushSubscriptionCount).toBe(0);

    await app.close();
  });

  it('returns 503 when testing unconfigured Web Push or Email channels', async () => {
    const config = makeTestConfig();
    const repo = new MemoryRepository();
    const app = await buildApp({ config, repo });
    const { cookie } = await registerAndGetCookie(app, 'unconfigured@example.com');

    const pushRes = await app.inject({
      method: 'POST',
      url: '/api/notifications/test',
      headers: { cookie },
      payload: { channel: 'web_push' },
    });
    expect(pushRes.statusCode).toBe(503);

    const emailRes = await app.inject({
      method: 'POST',
      url: '/api/notifications/test',
      headers: { cookie },
      payload: { channel: 'email' },
    });
    expect(emailRes.statusCode).toBe(503);

    await app.close();
  });
});

describe('NotificationDispatcher', () => {
  it('dispatches confidence-aware notifications, cleans up 410 push subscriptions, and enforces zero duplicates', async () => {
    const assets = loadDatasetAssets();
    const now = 1_760_000_000_000;
    const repo = new MemoryRepository(assets.parsedDataset);

    const user = await repo.createUser({
      id: 'user-1',
      email: 'dispatcher@example.com',
      passwordHash: 'hash',
      displayName: 'Chief',
    });

    await repo.upsertNotificationPreferences(user.id, {
      webPushEnabled: true,
      discordEnabled: true,
      discordWebhookUrl: VALID_DISCORD_WEBHOOK,
      emailEnabled: true,
      emailAddress: 'dispatcher@example.com',
      notifyFinished: true,
      notifyShouldBeDone: true,
      notifyStale: true,
    });

    // Add two push subscriptions: one valid, one that will return 410 Gone
    await repo.upsertPushSubscription({
      id: 'sub-good',
      userId: user.id,
      endpoint: 'https://push.example.com/good',
      p256dh: 'p256dh-good',
      auth: 'auth-good',
      userAgent: 'GoodBrowser',
    });
    await repo.upsertPushSubscription({
      id: 'sub-expired',
      userId: user.id,
      endpoint: 'https://push.example.com/expired',
      p256dh: 'p256dh-exp',
      auth: 'auth-exp',
      userAgent: 'ExpiredBrowser',
    });

    // Village with 1 API-confirmed upgrade ("finished") and 1 elapsed export upgrade ("should be done")
    const village = makeVillage({
      id: '#2PP',
      name: 'Chief Main',
      upgrades: [
        makeUpgrade({
          id: 'upg-api-hero',
          itemId: 28000000, // Barbarian King
          fromLevel: 94,
          toLevel: 95,
          source: 'api',
          status: 'confirmed_finished',
          endsAt: now - 30_000,
          statusAt: now - 10_000,
        }),
        makeUpgrade({
          id: 'upg-export-cannon',
          itemId: 1000008, // Cannon
          fromLevel: 20,
          toLevel: 21,
          source: 'export',
          status: 'in_progress',
          endsAt: now - 60_000,
        }),
      ],
    });
    await repo.upsertVillage(user.id, village.id, village);

    const sentPushPayloads: string[] = [];
    const webPushClient: WebPushSender = {
      setVapidDetails: vi.fn(),
      sendNotification: vi.fn(async (sub, payload) => {
        if (sub.endpoint === 'https://push.example.com/expired') {
          const err = new Error('Gone') as Error & { statusCode: number };
          err.statusCode = 410;
          throw err;
        }
        sentPushPayloads.push(String(payload));
        return { statusCode: 201 };
      }),
    };

    const discordPayloads: string[] = [];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      discordPayloads.push(String(init?.body ?? ''));
      return new Response(null, { status: 204 });
    });

    const sentEmails: Array<{ subject: string; text: string; to: string }> = [];
    const mailTransport: MailSender = {
      sendMail: vi.fn(async (opts) => {
        sentEmails.push({ subject: opts.subject, text: opts.text, to: opts.to });
        return { messageId: 'ok' };
      }),
    };

    const channels = new NotificationChannels({
      config: makeTestConfig({
        vapidPublicKey: 'BFakePub',
        vapidPrivateKey: 'FakePriv',
        vapidSubject: 'mailto:admin@example.com',
        smtpHost: 'smtp.example.com',
        smtpFrom: 'EiClashTracker <no-reply@example.com>',
      }),
      webPushClient,
      fetchFn: fetchMock as unknown as typeof fetch,
      mailTransport,
    });

    const dispatcher = new NotificationDispatcher({
      repo,
      channels,
      dataset: assets.parsedDataset,
      nowFn: () => now,
    });

    // First cycle: 2 upgrades * 3 channels = 6 notifications
    const first = await dispatcher.runDispatchCycle(now);
    expect(first).toEqual({
      usersScanned: 1,
      attempted: 6,
      sent: 6,
      failed: 0,
      skippedDuplicate: 0,
    });

    // Expired 410 subscription must have been automatically removed
    const remainingSubs = await repo.listPushSubscriptions(user.id);
    expect(remainingSubs).toHaveLength(1);
    expect(remainingSubs[0]?.endpoint).toBe('https://push.example.com/good');

    // Verify exact confidence wording in deliveries
    const history = await repo.listDeliveries(user.id, 30);
    expect(history).toHaveLength(6);
    expect(history.every((d) => d.status === 'sent')).toBe(true);

    const apiDelivery = history.find((d) => d.upgradeId === 'upg-api-hero');
    expect(apiDelivery?.title).toContain('finished!');
    expect(apiDelivery?.body).toContain('confirmed via Clash of Clans API');

    const exportDelivery = history.find((d) => d.upgradeId === 'upg-export-cannon');
    expect(exportDelivery?.title).toContain('should be done');
    expect(exportDelivery?.body).toContain('should be done based on your export timer');

    // Verify all 3 channels received both notifications
    expect(sentPushPayloads).toHaveLength(2);
    expect(discordPayloads).toHaveLength(2);
    expect(sentEmails).toHaveLength(2);

    // Second & third cycles: ZERO duplicates!
    const second = await dispatcher.runDispatchCycle(now + 60_000);
    expect(second).toEqual({
      usersScanned: 1,
      attempted: 0,
      sent: 0,
      failed: 0,
      skippedDuplicate: 0,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentEmails).toHaveLength(2);

    // Direct claimDelivery duplicate check at repository layer
    const duplicateClaim = await repo.claimDelivery({
      id: 'dup-attempt',
      userId: user.id,
      villageId: '#2PP',
      upgradeId: 'upg-api-hero',
      channel: 'discord',
      eventKind: 'confirmed_finished',
      title: 'dup',
      body: 'dup',
    });
    expect(duplicateClaim).toBe(false);
  });
});
