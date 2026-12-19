import { useEffect, useState } from 'react';
import {
  Check,
  ClipboardCheck,
  Cloud,
  Copy,
  KeyRound,
  Loader2,
  LogIn,
  RefreshCw,
  Smartphone,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { formatRelativeTime, type Village } from '@eiclashtracker/core';
import {
  ApiError,
  createSyncWebhook,
  deleteSyncWebhook,
  fetchSyncWebhook,
  getSyncWebhookUrl,
  toEpochMs,
  type SyncWebhookInfo,
} from '../api';
import type { AutoSyncPrefs } from '../autoSyncPrefs';

interface AutoSyncModalProps {
  village: Village;
  isSignedIn: boolean;
  now: number;
  prefs: AutoSyncPrefs;
  onChangePrefs: (next: AutoSyncPrefs) => void;
  onClipboardSync: () => void;
  onOpenAuth: () => void;
  onClose: () => void;
}

export function AutoSyncModal({
  village,
  isSignedIn,
  now,
  prefs,
  onChangePrefs,
  onClipboardSync,
  onOpenAuth,
  onClose,
}: AutoSyncModalProps) {
  const [webhook, setWebhook] = useState<SyncWebhookInfo | null>(null);
  const [loadingWebhook, setLoadingWebhook] = useState(false);
  const [busyWebhook, setBusyWebhook] = useState(false);
  const [webhookError, setWebhookError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [guideTab, setGuideTab] = useState<'ios' | 'android'>('ios');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!isSignedIn) {
      setWebhook(null);
      return;
    }
    let active = true;
    setLoadingWebhook(true);
    setWebhookError(null);
    void fetchSyncWebhook(village.id)
      .then((info) => {
        if (active) setWebhook(info);
      })
      .catch((err) => {
        if (active) {
          setWebhookError(
            err instanceof ApiError ? err.message : 'Could not load personal sync webhook.',
          );
        }
      })
      .finally(() => {
        if (active) setLoadingWebhook(false);
      });
    return () => {
      active = false;
    };
  }, [isSignedIn, village.id]);

  const webhookUrl = webhook ? getSyncWebhookUrl(webhook.token) : null;
  const lastUsedMs = toEpochMs(webhook?.lastUsedAt);

  const handleCreateOrRotate = async () => {
    setBusyWebhook(true);
    setWebhookError(null);
    try {
      const created = await createSyncWebhook(village.id);
      setWebhook(created);
      setCopiedUrl(false);
    } catch (err) {
      setWebhookError(
        err instanceof ApiError ? err.message : 'Failed to generate personal sync URL.',
      );
    } finally {
      setBusyWebhook(false);
    }
  };

  const handleRevoke = async () => {
    setBusyWebhook(true);
    setWebhookError(null);
    try {
      await deleteSyncWebhook(village.id);
      setWebhook(null);
      setCopiedUrl(false);
    } catch (err) {
      setWebhookError(err instanceof ApiError ? err.message : 'Failed to revoke sync URL.');
    } finally {
      setBusyWebhook(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!webhookUrl) return;
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      setWebhookError('Could not copy automatically — select and copy the URL box directly.');
    }
  };

  const toggle = (key: keyof AutoSyncPrefs) => {
    onChangePrefs({ ...prefs, [key]: !prefs[key] });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="autosync-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="panel-enter flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl shadow-black/50">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)] ring-1 ring-[var(--border-gold)]">
              <Zap className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="autosync-modal-title"
                className="font-display text-base font-bold text-[var(--text-primary)] sm:text-lg"
              >
                Auto-Sync Center
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Keep {village.name ?? village.tag ?? 'your village'} fresh automatically — 100% Supercell ToS compliant
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Auto-Sync Center"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 overflow-y-auto p-5">
          {/* 1. Smart Automatic Sync Toggles */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Automatic Tracker Behavior
            </h3>

            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3.5 transition-colors hover:border-[var(--border-strong)]">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                  <Cloud className="h-4 w-4 text-[var(--accent-api)]" aria-hidden="true" />
                  <span>Auto Official API Sync</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Quietly updates your Heroes, Troops, Spells, Pets, Equipment &amp; Trophies from
                  Supercell&apos;s official API whenever you open EiClash or switch back to this tab.
                </p>
              </div>
              <input
                type="checkbox"
                checked={prefs.autoApiSync}
                onChange={() => toggle('autoApiSync')}
                className="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-[var(--accent-gold)]"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3.5 transition-colors hover:border-[var(--border-strong)]">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                  <Sparkles className="h-4 w-4 text-[var(--accent-helper-text)]" aria-hidden="true" />
                  <span>Helper-Adjusted Countdowns</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Automatically applies your daily recurring Builder&apos;s Apprentice &amp; Lab Assistant
                  assignments to running timers so finish times stay accurate between exports.
                </p>
              </div>
              <input
                type="checkbox"
                checked={prefs.helperSpeedupTimers}
                onChange={() => toggle('helperSpeedupTimers')}
                className="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-[var(--accent-gold)]"
              />
            </label>

            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3.5 transition-colors hover:border-[var(--border-strong)]">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                  <Check className="h-4 w-4 text-[var(--status-success)]" aria-hidden="true" />
                  <span>Auto-Complete Elapsed Timers</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Automatically levels up finished buildings &amp; lab timers when their countdown hits
                  zero instead of waiting in &ldquo;probably finished&rdquo;. Always includes a 1-click Undo.
                </p>
              </div>
              <input
                type="checkbox"
                checked={prefs.autoAdvanceFinished}
                onChange={() => toggle('autoAdvanceFinished')}
                className="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-[var(--accent-gold)]"
              />
            </label>
          </section>

          {/* 2. Instant Desktop / Browser Sync */}
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                  <ClipboardCheck className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
                  <span>1-Tap Clipboard Sync &amp; Paste Anywhere</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  After copying your Clash export in-game, press{' '}
                  <kbd className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px]">
                    Ctrl+V
                  </kbd>{' '}
                  (or{' '}
                  <kbd className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px]">
                    ⌘V
                  </kbd>
                  ) anywhere on EiClash, or tap the button right here.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onClipboardSync();
                }}
                className="press-scale inline-flex min-h-[42px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)]"
              >
                <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                Sync from Clipboard
              </button>
            </div>
          </section>

          {/* 3. Personal Phone Auto-Sync Webhook (iPhone Shortcuts / Android MacroDroid) */}
          <section className="space-y-3 rounded-xl border border-[var(--border-gold)]/45 bg-[var(--bg-surface-sunken)] p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                  <Smartphone className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
                  <span>Phone 1-Tap Background Sync (Shortcuts &amp; MacroDroid)</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Because Supercell&apos;s official API never exposes buildings, walls, or builder timers,
                  you can link a private sync URL to an iPhone Shortcut or Android MacroDroid button.
                  Copy your village in-game → trigger your shortcut → your buildings, timers, heroes
                  &amp; lab sync straight to your account without even opening a browser.
                </p>
              </div>
            </div>

            {!isSignedIn ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <span className="text-xs text-[var(--text-secondary)]">
                  Sign in to generate your private personal sync URL.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuth();
                  }}
                  className="press-scale inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-gold-hover)]"
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign in
                </button>
              </div>
            ) : loadingWebhook ? (
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-gold)]" aria-hidden="true" />
                Checking personal sync URL…
              </div>
            ) : (
              <div className="space-y-3">
                {webhookError && (
                  <p role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                    {webhookError}
                  </p>
                )}

                {webhookUrl ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        readOnly
                        value={webhookUrl}
                        aria-label="Personal Auto-Sync webhook URL"
                        onFocus={(e) => e.currentTarget.select()}
                        className="min-h-[42px] flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl()}
                        className="press-scale inline-flex min-h-[42px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-gold-hover)]"
                      >
                        {copiedUrl ? (
                          <>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Copied!
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            Copy URL
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                      <span>
                        {lastUsedMs
                          ? `Last synced via phone shortcut ${formatRelativeTime(lastUsedMs, now)}`
                          : 'Ready — not triggered yet. Keep this URL private.'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyWebhook}
                          onClick={() => void handleCreateOrRotate()}
                          className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-gold-text)] disabled:opacity-50"
                        >
                          <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          Rotate URL
                        </button>
                        <span>·</span>
                        <button
                          type="button"
                          disabled={busyWebhook}
                          onClick={() => void handleRevoke()}
                          className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[var(--status-danger-text)] hover:underline disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          Revoke
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busyWebhook}
                    onClick={() => void handleCreateOrRotate()}
                    className="press-scale inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-4 py-2 text-xs font-semibold text-[var(--accent-gold-text)] transition-colors hover:bg-[var(--accent-gold)] hover:text-[var(--text-on-accent)] disabled:opacity-50"
                  >
                    {busyWebhook ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <KeyRound className="h-4 w-4" aria-hidden="true" />
                    )}
                    Generate Personal Sync URL
                  </button>
                )}

                {/* 3-Step Mobile Shortcut Setup Guide */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      3-Step Phone Setup
                    </span>
                    <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setGuideTab('ios')}
                        className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors ${
                          guideTab === 'ios'
                            ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        iPhone Shortcuts
                      </button>
                      <button
                        type="button"
                        onClick={() => setGuideTab('android')}
                        className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors ${
                          guideTab === 'android'
                            ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Android
                      </button>
                    </div>
                  </div>

                  {guideTab === 'ios' ? (
                    <ol className="list-decimal space-y-1.5 pl-4 text-xs text-[var(--text-secondary)]">
                      <li>
                        Open Apple <strong>Shortcuts</strong> → tap <strong>+</strong> → add{' '}
                        <strong>Get Clipboard</strong>.
                      </li>
                      <li>
                        Add <strong>Get Contents of URL</strong> → paste your Personal Sync URL →
                        Method <strong>POST</strong> → Request Body <strong>File</strong> → choose{' '}
                        <strong>Clipboard</strong>.
                      </li>
                      <li>
                        Add <strong>Show Notification</strong> (&ldquo;EiClash synced!&rdquo;). Bind
                        to <strong>Back-Tap</strong> or the <strong>Action Button</strong> — copy in
                        Clash of Clans, tap once, done!
                      </li>
                    </ol>
                  ) : (
                    <ol className="list-decimal space-y-1.5 pl-4 text-xs text-[var(--text-secondary)]">
                      <li>
                        Install free <strong>HTTP Shortcuts</strong> or <strong>MacroDroid</strong>{' '}
                        from Google Play.
                      </li>
                      <li>
                        Create a <strong>POST</strong> request to your Personal Sync URL with
                        Content-Type <code>text/plain</code> and Body set to your{' '}
                        <strong>Clipboard</strong> variable.
                      </li>
                      <li>
                        Pin the shortcut to your <strong>Quick Settings</strong> tile or home screen
                        — copy in Clash of Clans, tap the tile, done!
                      </li>
                    </ol>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
