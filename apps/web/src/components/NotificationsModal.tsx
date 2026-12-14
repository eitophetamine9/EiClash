import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellOff,
  CheckCircle2,
  History,
  Info,
  Loader2,
  LogIn,
  Mail,
  MessageSquare,
  Send,
  Smartphone,
  X,
} from 'lucide-react';
import { formatRelativeTime } from '@eiclashtracker/core';
import {
  ApiError,
  fetchNotificationHistory,
  fetchNotificationPreferences,
  fetchNotificationStatus,
  isValidDiscordWebhookUrl,
  sendTestNotification,
  subscribeWebPush,
  toEpochMs,
  unsubscribeWebPush,
  updateNotificationPreferences,
  urlBase64ToUint8Array,
  type NotificationChannel,
  type NotificationDeliveryItem,
  type NotificationPreferences,
  type NotificationStatus,
} from '../api';
import { HEALER_ICON_URL } from '../assets';
import { GameAsset } from './GameAsset';

interface NotificationsModalProps {
  isSignedIn: boolean;
  userEmail?: string | null;
  now: number;
  onClose: () => void;
  onOpenAuth: () => void;
  onActiveChange?: (active: boolean) => void;
}

const DEFAULT_PREFS: NotificationPreferences = {
  webPushEnabled: false,
  discordEnabled: false,
  discordWebhookUrl: null,
  emailEnabled: false,
  emailAddress: null,
  notifyFinished: true,
  notifyShouldBeDone: true,
  notifyStale: true,
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isBrowserPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function channelLabel(channel: NotificationChannel): string {
  if (channel === 'web_push') return 'Web Push';
  if (channel === 'discord') return 'Discord';
  return 'Email';
}

export function NotificationsModal({
  isSignedIn,
  userEmail,
  now,
  onClose,
  onOpenAuth,
  onActiveChange,
}: NotificationsModalProps) {
  const [status, setStatus] = useState<NotificationStatus | null>(null);
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_PREFS);
  const [pushCount, setPushCount] = useState(0);
  const [browserSubscribed, setBrowserSubscribed] = useState(false);
  const [history, setHistory] = useState<NotificationDeliveryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [testingChannel, setTestingChannel] = useState<NotificationChannel | null>(null);
  const [discordDraft, setDiscordDraft] = useState('');
  const [emailDraft, setEmailDraft] = useState(userEmail ?? '');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null,
  );

  const pushSupported = isBrowserPushSupported();

  const reportActive = useCallback(
    (p: NotificationPreferences, count: number) => {
      onActiveChange?.(
        Boolean((p.webPushEnabled && count > 0) || p.discordEnabled || p.emailEnabled),
      );
    },
    [onActiveChange],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const st = await fetchNotificationStatus();
      setStatus(st);

      if (!isSignedIn) {
        setLoading(false);
        return;
      }

      const [prefRes, hist] = await Promise.all([
        fetchNotificationPreferences(),
        fetchNotificationHistory().catch(() => [] as NotificationDeliveryItem[]),
      ]);
      setPrefs(prefRes.preferences);
      setPushCount(prefRes.pushSubscriptionCount);
      setDiscordDraft(prefRes.preferences.discordWebhookUrl ?? '');
      setEmailDraft(prefRes.preferences.emailAddress ?? userEmail ?? '');
      setHistory(hist);
      reportActive(prefRes.preferences, prefRes.pushSubscriptionCount);

      if (pushSupported) {
        try {
          const reg = await navigator.serviceWorker.getRegistration('/sw.js');
          const sub = reg ? await reg.pushManager.getSubscription() : null;
          setBrowserSubscribed(Boolean(sub));
        } catch {
          setBrowserSubscribed(false);
        }
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Could not load notification settings. Server may be offline.';
      setFeedback({ tone: 'error', text: msg });
    } finally {
      setLoading(false);
    }
  }, [isSignedIn, pushSupported, reportActive, userEmail]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const discordTrimmed = discordDraft.trim();
  const discordInvalid = discordTrimmed.length > 0 && !isValidDiscordWebhookUrl(discordTrimmed);
  const emailTrimmed = emailDraft.trim();
  const emailInvalid = emailTrimmed.length > 0 && !EMAIL_RE.test(emailTrimmed);

  const persistPrefs = async (patch: Partial<NotificationPreferences>, successMsg?: string) => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await updateNotificationPreferences({ ...prefs, ...patch });
      setPrefs(res.preferences);
      setPushCount(res.pushSubscriptionCount);
      reportActive(res.preferences, res.pushSubscriptionCount);
      if (successMsg) setFeedback({ tone: 'success', text: successMsg });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to save preferences.';
      setFeedback({ tone: 'error', text: msg });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleWebPush = async () => {
    if (!pushSupported || !status?.webPushConfigured || !status.vapidPublicKey) return;
    setPushBusy(true);
    setFeedback(null);
    try {
      if (browserSubscribed) {
        const reg = await navigator.serviceWorker.getRegistration('/sw.js');
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (sub) {
          const endpoint = sub.endpoint;
          await sub.unsubscribe();
          const res = await unsubscribeWebPush(endpoint);
          setPushCount(res.pushSubscriptionCount);
          setBrowserSubscribed(false);
          const updated = await updateNotificationPreferences({
            ...prefs,
            webPushEnabled: res.pushSubscriptionCount > 0 ? prefs.webPushEnabled : false,
          });
          setPrefs(updated.preferences);
          reportActive(updated.preferences, updated.pushSubscriptionCount);
          setFeedback({ tone: 'success', text: 'Web Push disabled on this device.' });
        } else {
          setBrowserSubscribed(false);
        }
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setFeedback({
            tone: 'error',
            text: 'Browser notification permission was denied. Enable notifications in browser site settings.',
          });
          return;
        }
        const reg = await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(status.vapidPublicKey),
        });
        const json = sub.toJSON();
        if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
          throw new Error('Browser returned an incomplete push subscription.');
        }
        const res = await subscribeWebPush({
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
          userAgent: navigator.userAgent,
        });
        setPushCount(res.pushSubscriptionCount);
        setBrowserSubscribed(true);
        const updated = await updateNotificationPreferences({
          ...prefs,
          webPushEnabled: true,
        });
        setPrefs(updated.preferences);
        reportActive(updated.preferences, updated.pushSubscriptionCount);
        setFeedback({ tone: 'success', text: 'Web Push enabled for this device.' });
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Web Push setup failed.';
      setFeedback({ tone: 'error', text: msg });
    } finally {
      setPushBusy(false);
    }
  };

  const handleSaveDiscord = async () => {
    if (discordInvalid) return;
    await persistPrefs(
      {
        discordWebhookUrl: discordTrimmed || null,
        discordEnabled: discordTrimmed ? prefs.discordEnabled : false,
      },
      'Discord webhook settings saved.',
    );
  };

  const handleSaveEmail = async () => {
    if (emailInvalid) return;
    await persistPrefs(
      {
        emailAddress: emailTrimmed || null,
        emailEnabled: emailTrimmed ? prefs.emailEnabled : false,
      },
      'Email alert settings saved.',
    );
  };

  const handleSendTest = async (channel: NotificationChannel) => {
    setTestingChannel(channel);
    setFeedback(null);
    try {
      const res = await sendTestNotification(channel);
      setFeedback({ tone: 'success', text: res.message || `Sent ${channelLabel(channel)} test.` });
      const hist = await fetchNotificationHistory().catch(() => null);
      if (hist) setHistory(hist);
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : `Failed to send ${channelLabel(channel)} test.`;
      setFeedback({ tone: 'error', text: msg });
    } finally {
      setTestingChannel(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--bg-scrim)] p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notifications-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in pb-safe max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-b-0 border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl sm:rounded-2xl sm:border-b sm:p-6">
        <div
          className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-strong)] sm:hidden"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <GameAsset
              src={HEALER_ICON_URL}
              alt="Upgrade alerts"
              width={44}
              height={44}
              category="troop"
              pedestal
              decorative
            />
            <div>
              <h2
                id="notifications-modal-title"
                className="font-display text-lg font-bold text-[var(--text-primary)] sm:text-xl"
              >
                Upgrade Alerts
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Get notified via Web Push, Discord, or Email with zero duplicate spam.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--text-primary)]"
            aria-label="Close upgrade alerts dialog"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Confidence wording explainer */}
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[var(--accent-api-border)] bg-[var(--accent-api-bg)] px-3.5 py-2.5 text-xs text-[var(--accent-api-text)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="leading-relaxed">
            <span className="font-semibold">Honest confidence wording:</span> API-confirmed
            upgrades say &lsquo;finished&rsquo;; export-based timers say &lsquo;should be
            done&rsquo;.
          </p>
        </div>

        {/* Feedback banner */}
        {feedback && (
          <div
            role={feedback.tone === 'error' ? 'alert' : 'status'}
            className={`mt-4 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              feedback.tone === 'error'
                ? 'border-[var(--status-danger)]/45 bg-[var(--status-danger)]/12 text-[var(--status-danger-text)]'
                : 'border-[var(--status-success)]/45 bg-[var(--status-success)]/12 text-[var(--status-success-text)]'
            }`}
          >
            {feedback.tone === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Guest prompt */}
        {!isSignedIn ? (
          <div className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-well)] p-5 text-center">
            <BellOff
              className="mx-auto h-8 w-8 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <h3 className="mt-3 font-display text-base font-bold text-[var(--text-primary)]">
              Sign in to enable background alerts
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
              Upgrade notifications run on the server while your browser is closed. Sign in or
              create a free account to configure Web Push, Discord webhooks, or Email alerts.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="press-scale mt-4 inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent-gold)] px-5 py-2.5 text-sm font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)]"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              Sign in to configure alerts
            </button>
          </div>
        ) : loading ? (
          <div className="mt-6 flex items-center justify-center gap-2 py-10 text-sm text-[var(--text-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
            Loading notification settings...
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {/* 1. Web Push Section */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-well)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Smartphone
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                      Web Push Notifications
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Instant browser &amp; mobile push alerts via Service Worker.
                      {pushCount > 0 && (
                        <span className="ml-1.5 font-semibold text-[var(--accent-api-text)] tabular-nums">
                          {pushCount} {pushCount === 1 ? 'device' : 'devices'} subscribed
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={pushBusy || !pushSupported || !status?.webPushConfigured}
                    onClick={() => void handleToggleWebPush()}
                    className={`press-scale inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[38px] ${
                      browserSubscribed
                        ? 'border border-[var(--status-danger)]/45 bg-[var(--status-danger)]/12 text-[var(--status-danger-text)] hover:bg-[var(--status-danger)]/20'
                        : 'bg-[var(--accent-gold)] text-[var(--text-on-accent)] hover:bg-[var(--accent-gold-hover)]'
                    }`}
                  >
                    {pushBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {browserSubscribed ? 'Unsubscribe device' : 'Enable on this device'}
                  </button>

                  {pushCount > 0 && status?.webPushConfigured && (
                    <button
                      type="button"
                      disabled={testingChannel !== null}
                      onClick={() => void handleSendTest('web_push')}
                      className="press-scale inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-50 sm:min-h-[38px]"
                    >
                      {testingChannel === 'web_push' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Send className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                      )}
                      Send test
                    </button>
                  )}
                </div>
              </div>

              {!pushSupported && (
                <p className="mt-2.5 text-xs text-[var(--status-warning-text)]">
                  This browser does not support Web Push notifications (on iOS Safari, add
                  EiClashTracker to your Home Screen first).
                </p>
              )}
              {pushSupported && status && !status.webPushConfigured && (
                <p className="mt-2.5 text-xs text-[var(--text-muted)]">
                  Web Push is not configured on this server yet (VAPID keys unset).
                </p>
              )}
            </section>

            {/* 2. Discord Webhook Section */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-well)] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <MessageSquare
                    className="h-4 w-4 text-[var(--accent-primary)]"
                    aria-hidden="true"
                  />
                  <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                    Discord Webhook
                  </h3>
                </div>

                <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={prefs.discordEnabled}
                    disabled={saving || !isValidDiscordWebhookUrl(discordDraft)}
                    onChange={(e) =>
                      void persistPrefs(
                        {
                          discordEnabled: e.target.checked,
                          discordWebhookUrl: discordTrimmed || null,
                        },
                        e.target.checked ? 'Discord alerts enabled.' : 'Discord alerts paused.',
                      )
                    }
                    className="h-4 w-4 rounded accent-[var(--accent-gold)]"
                  />
                  Enabled
                </label>
              </div>

              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  type="url"
                  value={discordDraft}
                  onChange={(e) => setDiscordDraft(e.target.value)}
                  placeholder="https://discord.com/api/webhooks/..."
                  aria-label="Discord webhook URL"
                  aria-invalid={discordInvalid}
                  className={`min-h-[44px] flex-1 rounded-xl border bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none sm:min-h-[38px] ${
                    discordInvalid
                      ? 'border-[var(--status-danger)]'
                      : 'border-[var(--border-subtle)] focus:border-[var(--accent-gold)]'
                  }`}
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving || discordInvalid}
                    onClick={() => void handleSaveDiscord()}
                    className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-[var(--accent-gold)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)] disabled:opacity-50 sm:min-h-[38px]"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    disabled={
                      testingChannel !== null ||
                      !prefs.discordWebhookUrl ||
                      !isValidDiscordWebhookUrl(prefs.discordWebhookUrl)
                    }
                    onClick={() => void handleSendTest('discord')}
                    className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-50 sm:min-h-[38px]"
                  >
                    {testingChannel === 'discord' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                    )}
                    Send test
                  </button>
                </div>
              </div>
              {discordInvalid && (
                <p className="mt-1.5 text-xs text-[var(--status-danger-text)]">
                  Must be a valid Discord webhook URL starting with{' '}
                  <code>https://discord.com/api/webhooks/</code>.
                </p>
              )}
            </section>

            {/* 3. Email Section */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-well)] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                  <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                    Email Alerts
                  </h3>
                </div>

                <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={prefs.emailEnabled}
                    disabled={saving || !status?.emailConfigured || emailInvalid || !emailTrimmed}
                    onChange={(e) =>
                      void persistPrefs(
                        {
                          emailEnabled: e.target.checked,
                          emailAddress: emailTrimmed || null,
                        },
                        e.target.checked ? 'Email alerts enabled.' : 'Email alerts paused.',
                      )
                    }
                    className="h-4 w-4 rounded accent-[var(--accent-gold)]"
                  />
                  Enabled
                </label>
              </div>

              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  type="email"
                  value={emailDraft}
                  onChange={(e) => setEmailDraft(e.target.value)}
                  placeholder="chief@example.com"
                  aria-label="Notification email address"
                  aria-invalid={emailInvalid}
                  className={`min-h-[44px] flex-1 rounded-xl border bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none sm:min-h-[38px] ${
                    emailInvalid
                      ? 'border-[var(--status-danger)]'
                      : 'border-[var(--border-subtle)] focus:border-[var(--accent-gold)]'
                  }`}
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving || emailInvalid}
                    onClick={() => void handleSaveEmail()}
                    className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-[var(--accent-gold)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)] disabled:opacity-50 sm:min-h-[38px]"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    disabled={
                      testingChannel !== null || !status?.emailConfigured || !prefs.emailAddress
                    }
                    onClick={() => void handleSendTest('email')}
                    className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-50 sm:min-h-[38px]"
                  >
                    {testingChannel === 'email' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                    )}
                    Send test
                  </button>
                </div>
              </div>

              {emailInvalid && (
                <p className="mt-1.5 text-xs text-[var(--status-danger-text)]">
                  Enter a valid email address.
                </p>
              )}
              {status && !status.emailConfigured && (
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  Server SMTP is not configured yet — you can still save your address for when
                  email delivery is enabled.
                </p>
              )}
            </section>

            {/* 4. Event Filters */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-well)] p-4">
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Event Filters
              </h3>
              <div className="mt-2.5 space-y-2">
                {(
                  [
                    {
                      key: 'notifyFinished' as const,
                      label: 'API-confirmed finished',
                      desc: 'Sends "finished!" when Supercell API confirms a hero, troop, spell, or pet leveled up.',
                    },
                    {
                      key: 'notifyShouldBeDone' as const,
                      label: 'Export timer "should be done"',
                      desc: 'Sends "should be done" when a building, trap, or manual timer reaches 0.',
                    },
                    {
                      key: 'notifyStale' as const,
                      label: 'Stale / cancelled warnings',
                      desc: 'Alerts when an upgrade did not increase after its timer passed.',
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border border-[var(--border-subtle)]/70 bg-[var(--bg-surface)] px-3 py-2.5"
                  >
                    <input
                      type="checkbox"
                      checked={prefs[item.key]}
                      disabled={saving}
                      onChange={(e) => void persistPrefs({ [item.key]: e.target.checked })}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--accent-gold)]"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-[var(--text-primary)]">
                        {item.label}
                      </span>
                      <span className="block text-[11px] text-[var(--text-secondary)]">
                        {item.desc}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </section>

            {/* 5. Recent Notification Log */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-well)] p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                  <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                    Recent notifications
                  </h3>
                </div>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  {history.length} recent
                </span>
              </div>

              {history.length === 0 ? (
                <p className="mt-2.5 text-xs text-[var(--text-muted)]">
                  No notifications delivered yet. Send a test above to verify your setup.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-[var(--border-subtle)]/70">
                  {history.slice(0, 12).map((item) => {
                    const sentMs = toEpochMs(item.sentAt);
                    return (
                      <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            {item.title}
                          </span>
                          <div className="flex items-center gap-1.5 text-[10px]">
                            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-medium text-[var(--text-secondary)]">
                              {channelLabel(item.channel)}
                            </span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 font-semibold ${
                                item.status === 'sent'
                                  ? 'bg-[var(--status-success)]/15 text-[var(--status-success-text)]'
                                  : item.status === 'failed'
                                    ? 'bg-[var(--status-danger)]/15 text-[var(--status-danger-text)]'
                                    : 'bg-[var(--bg-surface-raised)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {item.status}
                            </span>
                            {sentMs && (
                              <span className="text-[var(--text-muted)] tabular-nums">
                                {formatRelativeTime(sentMs, now)}
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                          {item.body}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
