export type NotificationChannel = 'web_push' | 'discord' | 'email';

export type NotificationEventKind = 'confirmed_finished' | 'should_be_done' | 'stale';

export type NotificationConfidence = 'confirmed' | 'estimated' | 'warning';

export interface FormatUpgradeNotificationInput {
  itemName: string;
  toLevel: number;
  villageName: string;
  eventKind: NotificationEventKind;
}

export interface FormattedNotification {
  title: string;
  body: string;
  eventKind: NotificationEventKind;
  confidence: NotificationConfidence;
}

/**
 * Builds confidence-aware notification copy for an upgrade event:
 * - `confirmed_finished` (API-confirmed): uses "finished" wording.
 * - `should_be_done` (export/manual timer elapsed): uses "should be done" wording.
 * - `stale` (cancelled or unconfirmed after timer): warns that the upgrade may be cancelled.
 */
export function formatUpgradeNotification(
  input: FormatUpgradeNotificationInput,
): FormattedNotification {
  const { itemName, toLevel, villageName, eventKind } = input;

  if (eventKind === 'confirmed_finished') {
    return {
      title: `${itemName} finished!`,
      body: `${itemName} (Lv ${toLevel}) in ${villageName} finished (confirmed via Clash of Clans API).`,
      eventKind,
      confidence: 'confirmed',
    };
  }

  if (eventKind === 'should_be_done') {
    return {
      title: `${itemName} should be done`,
      body: `${itemName} (Lv ${toLevel}) in ${villageName} should be done based on your export timer. Re-import to confirm.`,
      eventKind,
      confidence: 'estimated',
    };
  }

  return {
    title: `${itemName} upgrade may be cancelled`,
    body: `${itemName} (Lv ${toLevel}) in ${villageName} did not increase after its timer passed.`,
    eventKind,
    confidence: 'warning',
  };
}

/**
 * Deterministic idempotency key for a single notification delivery.
 * Matches the database uniqueness constraint on (user_id, village_id, upgrade_id, channel, event_kind).
 */
export function notificationIdempotencyKey(
  villageId: string,
  upgradeId: string,
  channel: NotificationChannel,
  eventKind: NotificationEventKind,
): string {
  return `${villageId}::${upgradeId}::${channel}::${eventKind}`;
}
