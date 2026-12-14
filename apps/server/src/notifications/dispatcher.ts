import { randomUUID } from 'node:crypto';
import { findDueNotifications, type Dataset } from '@eiclashtracker/core';
import type { PushSubscriptionRecord, StoreRepository } from '../db/repository';
import {
  isValidDiscordWebhookUrl,
  isValidNotificationEmail,
  type NotificationChannels,
} from './channels';

export interface DispatcherLogger {
  info?: (obj: unknown, msg?: string) => void;
  warn?: (obj: unknown, msg?: string) => void;
  error?: (obj: unknown, msg?: string) => void;
}

export interface NotificationDispatcherOptions {
  repo: StoreRepository;
  channels: NotificationChannels;
  dataset: Dataset;
  intervalMs?: number;
  nowFn?: () => number;
  logger?: DispatcherLogger;
}

export interface DispatchCycleResult {
  usersScanned: number;
  attempted: number;
  sent: number;
  failed: number;
  skippedDuplicate: number;
}

const DEFAULT_INTERVAL_MS = 60_000;

export class NotificationDispatcher {
  private readonly repo: StoreRepository;
  private readonly channels: NotificationChannels;
  private readonly dataset: Dataset;
  private readonly intervalMs: number;
  private readonly nowFn: () => number;
  private readonly logger: DispatcherLogger | undefined;

  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(options: NotificationDispatcherOptions) {
    this.repo = options.repo;
    this.channels = options.channels;
    this.dataset = options.dataset;
    this.intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.logger = options.logger;
  }

  start(): void {
    if (this.timer !== null) return;
    this.timer = setInterval(() => {
      void this.runDispatchCycle();
    }, this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runDispatchCycle(nowOverride?: number): Promise<DispatchCycleResult> {
    if (this.running) {
      return { usersScanned: 0, attempted: 0, sent: 0, failed: 0, skippedDuplicate: 0 };
    }

    this.running = true;
    let usersScanned = 0;
    let attempted = 0;
    let sent = 0;
    let failed = 0;
    let skippedDuplicate = 0;

    try {
      const now = nowOverride ?? this.nowFn();
      const targets = await this.repo.listNotificationUsers();

      for (const target of targets) {
        usersScanned += 1;
        const prefs = target.preferences;
        const [villages, sentKeys] = await Promise.all([
          this.repo.listVillages(target.userId),
          this.repo.listDeliveryKeys(target.userId),
        ]);

        let pushSubs: PushSubscriptionRecord[] | null = null;
        const getPushSubs = async (): Promise<PushSubscriptionRecord[]> => {
          if (pushSubs === null) {
            pushSubs = await this.repo.listPushSubscriptions(target.userId);
          }
          return pushSubs;
        };

        for (const villageRecord of villages) {
          const dueList = findDueNotifications(
            villageRecord.village,
            this.dataset,
            now,
            prefs,
            sentKeys,
          );

          for (const due of dueList) {
            // Skip channels that are not configured or missing destination details
            // so we don't permanently claim a delivery slot before the user finishes setup.
            if (due.channel === 'web_push') {
              if (!this.channels.isWebPushConfigured()) continue;
              const subs = await getPushSubs();
              if (subs.length === 0) continue;
            } else if (due.channel === 'discord') {
              if (!prefs.discordWebhookUrl || !isValidDiscordWebhookUrl(prefs.discordWebhookUrl)) {
                continue;
              }
            } else if (due.channel === 'email') {
              const recipient = prefs.emailAddress?.trim() || target.email;
              if (!this.channels.isEmailConfigured() || !isValidNotificationEmail(recipient)) {
                continue;
              }
            }

            const deliveryId = randomUUID();
            const claimed = await this.repo.claimDelivery({
              id: deliveryId,
              userId: target.userId,
              villageId: due.villageId,
              upgradeId: due.upgradeId,
              channel: due.channel,
              eventKind: due.eventKind,
              title: due.title,
              body: due.body,
              sentAt: new Date(now),
            });

            if (!claimed) {
              skippedDuplicate += 1;
              sentKeys.add(due.idempotencyKey);
              continue;
            }

            sentKeys.add(due.idempotencyKey);
            attempted += 1;

            try {
              const payload = {
                title: due.title,
                body: due.body,
                eventKind: due.eventKind,
                villageId: due.villageId,
                upgradeId: due.upgradeId,
              };

              if (due.channel === 'web_push') {
                const subs = await getPushSubs();
                await this.channels.sendWebPush(subs, payload, async (expiredEndpoint) => {
                  await this.repo.deletePushSubscription(target.userId, expiredEndpoint);
                  pushSubs = (pushSubs ?? []).filter((s) => s.endpoint !== expiredEndpoint);
                });
              } else if (due.channel === 'discord') {
                await this.channels.sendDiscord(prefs.discordWebhookUrl!, payload);
              } else if (due.channel === 'email') {
                const recipient = prefs.emailAddress?.trim() || target.email;
                await this.channels.sendEmail(recipient, payload);
              }

              await this.repo.updateDeliveryStatus(deliveryId, 'sent', null);
              sent += 1;
            } catch (err: unknown) {
              const message = err instanceof Error ? err.message : 'Notification delivery failed.';
              await this.repo.updateDeliveryStatus(deliveryId, 'failed', message);
              failed += 1;
              this.logger?.warn?.(
                {
                  userId: target.userId,
                  villageId: due.villageId,
                  upgradeId: due.upgradeId,
                  channel: due.channel,
                  err: message,
                },
                'Notification delivery failed',
              );
            }
          }
        }
      }
    } finally {
      this.running = false;
    }

    return { usersScanned, attempted, sent, failed, skippedDuplicate };
  }
}
