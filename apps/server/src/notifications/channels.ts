import type { NotificationEventKind } from '@eiclashtracker/core';
import nodemailer, { type Transporter } from 'nodemailer';
import * as webpushModule from 'web-push';
import type { ServerConfig } from '../config';
import type { PushSubscriptionRecord } from '../db/repository';

const webpush =
  (webpushModule as unknown as { default?: typeof webpushModule }).default ?? webpushModule;

const DISCORD_WEBHOOK_HOSTS = new Set(['discord.com', 'discordapp.com']);
const DISCORD_WEBHOOK_PATH_RE = /^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidDiscordWebhookUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (!DISCORD_WEBHOOK_HOSTS.has(parsed.hostname.toLowerCase())) return false;
  if (parsed.port !== '' || parsed.username !== '' || parsed.password !== '') return false;
  return DISCORD_WEBHOOK_PATH_RE.test(parsed.pathname);
}

export function isValidNotificationEmail(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed.length <= 254 && EMAIL_RE.test(trimmed);
}

export class NotificationChannelError extends Error {
  constructor(
    readonly code:
      | 'CHANNEL_NOT_CONFIGURED'
      | 'INVALID_WEBHOOK_URL'
      | 'INVALID_EMAIL'
      | 'NO_PUSH_SUBSCRIPTIONS'
      | 'DELIVERY_FAILED',
    readonly httpStatus: number,
    message: string,
  ) {
    super(message);
    this.name = 'NotificationChannelError';
  }
}

export interface NotificationPayload {
  title: string;
  body: string;
  eventKind?: NotificationEventKind | 'test';
  villageId?: string;
  upgradeId?: string;
}

export interface WebPushSender {
  setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  sendNotification(
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload?: string | Buffer | null,
  ): Promise<unknown>;
}

export interface MailSender {
  sendMail(options: {
    from: string;
    to: string;
    subject: string;
    text: string;
  }): Promise<unknown>;
}

export interface NotificationChannelStatus {
  webPushConfigured: boolean;
  vapidPublicKey: string | null;
  emailConfigured: boolean;
  discordEnabled: true;
}

export interface NotificationChannelsOptions {
  config: Pick<
    ServerConfig,
    | 'vapidPublicKey'
    | 'vapidPrivateKey'
    | 'vapidSubject'
    | 'smtpHost'
    | 'smtpPort'
    | 'smtpUser'
    | 'smtpPass'
    | 'smtpFrom'
  >;
  webPushClient?: WebPushSender;
  fetchFn?: typeof fetch;
  mailTransport?: MailSender;
}

export interface WebPushSendResult {
  sent: number;
  expiredEndpoints: string[];
  failed: number;
}

function discordEmbedColor(eventKind: NotificationPayload['eventKind']): number {
  switch (eventKind) {
    case 'confirmed_finished':
      return 0x22c55e; // green
    case 'should_be_done':
      return 0xf59e0b; // amber
    case 'stale':
      return 0xef4444; // red
    default:
      return 0x3b82f6; // blue (test)
  }
}

export class NotificationChannels {
  private readonly vapidPublicKey: string | undefined;
  private readonly vapidPrivateKey: string | undefined;
  private readonly vapidSubject: string | undefined;
  private readonly smtpHost: string | undefined;
  private readonly smtpPort: number;
  private readonly smtpUser: string | undefined;
  private readonly smtpPass: string | undefined;
  private readonly smtpFrom: string | undefined;

  private readonly webPushClient: WebPushSender;
  private readonly fetchFn: typeof fetch;
  private mailTransport: MailSender | undefined;
  private vapidInitialized = false;

  constructor(options: NotificationChannelsOptions) {
    this.vapidPublicKey = options.config.vapidPublicKey;
    this.vapidPrivateKey = options.config.vapidPrivateKey;
    this.vapidSubject = options.config.vapidSubject;
    this.smtpHost = options.config.smtpHost;
    this.smtpPort = options.config.smtpPort;
    this.smtpUser = options.config.smtpUser;
    this.smtpPass = options.config.smtpPass;
    this.smtpFrom = options.config.smtpFrom;

    this.webPushClient = options.webPushClient ?? webpush;
    this.fetchFn = options.fetchFn ?? fetch;
    this.mailTransport = options.mailTransport;
  }

  isWebPushConfigured(): boolean {
    return Boolean(this.vapidPublicKey && this.vapidPrivateKey && this.vapidSubject);
  }

  isEmailConfigured(): boolean {
    return Boolean((this.mailTransport || this.smtpHost) && this.smtpFrom);
  }

  getStatus(): NotificationChannelStatus {
    return {
      webPushConfigured: this.isWebPushConfigured(),
      vapidPublicKey: this.isWebPushConfigured() ? (this.vapidPublicKey ?? null) : null,
      emailConfigured: this.isEmailConfigured(),
      discordEnabled: true,
    };
  }

  private ensureVapid(): void {
    if (!this.isWebPushConfigured()) {
      throw new NotificationChannelError(
        'CHANNEL_NOT_CONFIGURED',
        503,
        'Web Push is not configured on this server (missing VAPID keys).',
      );
    }
    if (!this.vapidInitialized) {
      this.webPushClient.setVapidDetails(
        this.vapidSubject!,
        this.vapidPublicKey!,
        this.vapidPrivateKey!,
      );
      this.vapidInitialized = true;
    }
  }

  private getMailTransport(): MailSender {
    if (!this.isEmailConfigured()) {
      throw new NotificationChannelError(
        'CHANNEL_NOT_CONFIGURED',
        503,
        'SMTP email is not configured on this server.',
      );
    }
    if (!this.mailTransport) {
      const transport: Transporter = nodemailer.createTransport({
        host: this.smtpHost!,
        port: this.smtpPort,
        secure: this.smtpPort === 465,
        auth:
          this.smtpUser && this.smtpPass
            ? { user: this.smtpUser, pass: this.smtpPass }
            : undefined,
      });
      this.mailTransport = transport;
    }
    return this.mailTransport;
  }

  async sendWebPush(
    subscriptions: PushSubscriptionRecord[],
    payload: NotificationPayload,
    onExpired?: (endpoint: string) => Promise<void>,
  ): Promise<WebPushSendResult> {
    this.ensureVapid();

    if (subscriptions.length === 0) {
      throw new NotificationChannelError(
        'NO_PUSH_SUBSCRIPTIONS',
        400,
        'No active browser push subscriptions found for this account.',
      );
    }

    const serialized = JSON.stringify({
      title: payload.title,
      body: payload.body,
      eventKind: payload.eventKind ?? 'test',
      villageId: payload.villageId,
      upgradeId: payload.upgradeId,
    });

    let sent = 0;
    let failed = 0;
    const expiredEndpoints: string[] = [];
    let lastErrorMessage = 'Web Push delivery failed.';

    for (const sub of subscriptions) {
      try {
        await this.webPushClient.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          serialized,
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : NaN;

        if (statusCode === 404 || statusCode === 410) {
          expiredEndpoints.push(sub.endpoint);
          if (onExpired) {
            await onExpired(sub.endpoint);
          }
          failed += 1;
          lastErrorMessage = `Push subscription expired (${statusCode}).`;
        } else {
          failed += 1;
          lastErrorMessage = err instanceof Error ? err.message : 'Web Push delivery failed.';
        }
      }
    }

    if (sent === 0 && failed > 0) {
      throw new NotificationChannelError('DELIVERY_FAILED', 502, lastErrorMessage);
    }

    return { sent, expiredEndpoints, failed };
  }

  async sendDiscord(webhookUrl: string, payload: NotificationPayload): Promise<void> {
    if (!isValidDiscordWebhookUrl(webhookUrl)) {
      throw new NotificationChannelError(
        'INVALID_WEBHOOK_URL',
        400,
        'Discord webhook URL must start with https://discord.com/api/webhooks/ or https://discordapp.com/api/webhooks/.',
      );
    }

    const res = await this.fetchFn(webhookUrl.trim(), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        embeds: [
          {
            title: payload.title,
            description: payload.body,
            color: discordEmbedColor(payload.eventKind),
            timestamp: new Date().toISOString(),
            footer: { text: 'EiClashTracker' },
          },
        ],
      }),
    });

    if (!res.ok) {
      throw new NotificationChannelError(
        'DELIVERY_FAILED',
        502,
        `Discord webhook returned HTTP ${res.status}.`,
      );
    }
  }

  async sendEmail(to: string, payload: NotificationPayload): Promise<void> {
    if (!isValidNotificationEmail(to)) {
      throw new NotificationChannelError(
        'INVALID_EMAIL',
        400,
        'Please provide a valid email address for notifications.',
      );
    }

    const transport = this.getMailTransport();
    try {
      await transport.sendMail({
        from: this.smtpFrom!,
        to: to.trim(),
        subject: payload.title,
        text: payload.body,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Email delivery failed.';
      throw new NotificationChannelError('DELIVERY_FAILED', 502, msg);
    }
  }
}
