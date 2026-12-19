import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardCheck,
  CloudDownload,
  Edit3,
  Loader2,
  LogIn,
  RefreshCw,
  Tag,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { formatRelativeTime, normalizeTag } from '@eiclashtracker/core';
import { toEpochMs, type ApiSyncedVillage, type SyncStatus } from '../api';

interface ApiSyncBarProps {
  village: ApiSyncedVillage;
  now: number;
  isSignedIn: boolean;
  syncStatus: SyncStatus | null;
  serverOffline: boolean;
  syncing: boolean;
  savingTag: boolean;
  cacheExpiresAt: number | null;
  syncError: string | null;
  onSaveTag: (normalizedTag: string | null) => Promise<boolean>;
  onSyncFromApi: () => void;
  onReimport: () => void;
  onClipboardSync?: () => void;
  onOpenAutoSync?: () => void;
  autoApiSyncEnabled?: boolean;
  onOpenAuth: () => void;
}

export function ApiSyncBar({
  village,
  now,
  isSignedIn,
  syncStatus,
  serverOffline,
  syncing,
  savingTag,
  cacheExpiresAt,
  syncError,
  onSaveTag,
  onSyncFromApi,
  onReimport,
  onClipboardSync,
  onOpenAutoSync,
  autoApiSyncEnabled = true,
  onOpenAuth,
}: ApiSyncBarProps) {
  const [editingTag, setEditingTag] = useState(false);
  const [tagDraft, setTagDraft] = useState(village.tag ?? '');

  useEffect(() => {
    setTagDraft(village.tag ?? '');
    setEditingTag(false);
  }, [village.id, village.tag]);

  const trimmedDraft = tagDraft.trim();
  const normalizedDraft = trimmedDraft ? normalizeTag(trimmedDraft) : null;
  const draftInvalid = trimmedDraft.length > 0 && !normalizedDraft;

  const validTag = normalizeTag(village.tag);
  const lastApiSyncAt = toEpochMs(village.lastApiSyncAt);
  const circuitUntilMs = toEpochMs(syncStatus?.circuitOpenUntil);
  const circuitOpen = Boolean(circuitUntilMs && circuitUntilMs > now);
  const apiUnavailable =
    serverOffline || (syncStatus !== null && (!syncStatus.configured || !syncStatus.healthy || circuitOpen));
  const canSyncNow = isSignedIn && Boolean(validTag) && !apiUnavailable && !syncing && !savingTag;

  const cacheHint =
    cacheExpiresAt && cacheExpiresAt > now
      ? `Cached · next fresh sync in ${Math.max(1, Math.ceil((cacheExpiresAt - now) / 1000))}s`
      : null;

  const handleTagSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (draftInvalid) return;
    const ok = await onSaveTag(normalizedDraft);
    if (ok) setEditingTag(false);
  };

  let statusNote: { tone: 'warn' | 'muted' | 'error'; text: string } | null = null;
  if (syncError) {
    statusNote = { tone: 'error', text: syncError };
  } else if (serverOffline) {
    statusNote = {
      tone: 'warn',
      text: 'Server offline — API sync unavailable. Re-import still works offline.',
    };
  } else if (!isSignedIn) {
    statusNote = {
      tone: 'muted',
      text: 'Sign in to sync heroes, troops, spells & equipment from the official API.',
    };
  } else if (syncStatus && !syncStatus.configured) {
    statusNote = {
      tone: 'warn',
      text: 'Official API sync is not configured on this server (COC_API_KEY unset).',
    };
  } else if (syncStatus && (!syncStatus.healthy || circuitOpen)) {
    statusNote = {
      tone: 'warn',
      text: syncStatus.lastError || 'Official Clash of Clans API is temporarily degraded.',
    };
  } else if (village.lastApiError) {
    statusNote = { tone: 'warn', text: village.lastApiError };
  }

  return (
    <section
      id="section-sync"
      data-tour="sync"
      aria-label="Official API sync and Player Tag"
      className="animate-panel-enter rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5"
    >
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Player Tag editor + last API sync timestamp */}
        <div className="flex flex-wrap items-center gap-3">
          {editingTag ? (
            <form onSubmit={(e) => void handleTagSubmit(e)} className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <label htmlFor="village-player-tag" className="sr-only">
                  Clash of Clans Player Tag
                </label>
                <input
                  id="village-player-tag"
                  type="text"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  placeholder="#2PP8YQ9V"
                  autoFocus
                  spellCheck={false}
                  aria-invalid={draftInvalid}
                  className={`min-h-[44px] w-40 rounded-xl border bg-[var(--bg-surface-sunken)] px-3 py-1.5 font-mono text-sm uppercase text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none sm:min-h-[38px] ${
                    draftInvalid
                      ? 'border-[var(--status-danger)]'
                      : 'border-[var(--border-gold)]'
                  }`}
                />
              </div>
              <button
                type="submit"
                disabled={draftInvalid || savingTag}
                className="press-scale inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-xl bg-[var(--accent-gold)] px-3 py-1.5 text-xs font-bold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[38px]"
              >
                {savingTag ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setTagDraft(village.tag ?? '');
                  setEditingTag(false);
                }}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-[var(--border-subtle)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:min-h-[38px]"
                aria-label="Cancel tag edit"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
              {draftInvalid ? (
                <span className="text-xs text-[var(--status-danger-text)]">
                  Invalid tag (use 0289PYLQGRJCUV)
                </span>
              ) : normalizedDraft ? (
                <span className="font-mono text-xs text-[var(--status-success-text)]">
                  {normalizedDraft}
                </span>
              ) : null}
            </form>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] py-1 pr-1.5 pl-3">
              <Tag className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
              <span className="text-xs text-[var(--text-muted)]">Tag</span>
              <span className="font-mono text-xs font-bold text-[var(--text-primary)]">
                {validTag ?? 'Not set'}
              </span>
              <button
                type="button"
                onClick={() => setEditingTag(true)}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--accent-gold-text)] sm:h-7 sm:w-7"
                aria-label={validTag ? 'Edit Player Tag' : 'Add Player Tag'}
                title={validTag ? 'Edit Player Tag' : 'Add Player Tag'}
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Last API sync timestamp + cache hint */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {lastApiSyncAt ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-api-border)] bg-[var(--accent-api-bg)] px-2.5 py-1 font-medium text-[var(--accent-api-text)] tabular-nums">
                <span className="live-dot h-1.5 w-1.5 rounded-full bg-[var(--accent-api)]" aria-hidden="true" />
                Synced via API {formatRelativeTime(lastApiSyncAt, now)}
              </span>
            ) : (
              <span className="text-[var(--text-muted)]">Not synced via API yet</span>
            )}
            {cacheHint && (
              <span className="text-[11px] text-[var(--text-muted)] tabular-nums">{cacheHint}</span>
            )}
          </div>
        </div>

        {/* Right: Sync from API + Re-import export buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {!isSignedIn ? (
            <button
              type="button"
              onClick={onOpenAuth}
              className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--accent-api-border)] bg-[var(--accent-api-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-api-text)] transition-colors hover:bg-[var(--accent-api-hover)] sm:min-h-[38px]"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              Sign in to Sync API
            </button>
          ) : (
            <button
              type="button"
              onClick={onSyncFromApi}
              disabled={!canSyncNow}
              title={
                !validTag
                  ? 'Add a Player Tag first'
                  : apiUnavailable
                    ? 'Official API sync is currently unavailable'
                    : 'Fetch latest heroes, troops, spells & equipment from Supercell API'
              }
              className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--accent-api-border)] bg-[var(--accent-api-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-api-text)] transition-colors hover:bg-[var(--accent-api-hover)] disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-[38px]"
            >
              {syncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <CloudDownload className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {syncing ? 'Syncing…' : 'Sync from API'}
            </button>
          )}

          {onClipboardSync && (
            <button
              type="button"
              onClick={onClipboardSync}
              title="Read Clash of Clans JSON straight from your clipboard (or press Ctrl+V anywhere)"
              className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent-gold-text)] transition-colors hover:bg-[var(--accent-gold)] hover:text-[var(--text-on-accent)] sm:min-h-[38px]"
            >
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Paste Sync
            </button>
          )}

          {onOpenAutoSync && (
            <button
              type="button"
              onClick={onOpenAutoSync}
              title="Configure Auto-Sync, Helper-adjusted timers & iPhone/Android 1-tap Shortcuts"
              className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-gold)] hover:text-[var(--accent-gold-text)] sm:min-h-[38px]"
            >
              <Zap className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
              <span>Auto-Sync</span>
              {autoApiSyncEnabled && (
                <span
                  className="live-dot h-1.5 w-1.5 rounded-full bg-[var(--status-success)]"
                  aria-hidden="true"
                />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onReimport}
            className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)] sm:min-h-[38px]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Re-import export
          </button>
        </div>
      </div>

      {/* Concise scope note + optional graceful degradation notice */}
      <div className="mt-3 flex flex-col gap-1.5 border-t border-[var(--border-subtle)]/70 pt-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[var(--text-muted)]">
          Heroes, troops, spells &amp; equipment auto-sync via Supercell&apos;s API. For buildings &amp;
          exact timers, press{' '}
          <strong className="font-semibold text-[var(--text-secondary)]">Ctrl+V anywhere</strong>,
          tap <strong className="font-semibold text-[var(--text-secondary)]">Paste Sync</strong>, or
          link a phone Shortcut in{' '}
          <strong className="font-semibold text-[var(--text-secondary)]">Auto-Sync</strong>.
        </p>

        {statusNote && (
          <div
            role={statusNote.tone === 'error' ? 'alert' : 'status'}
            className={`inline-flex items-center gap-1.5 font-medium ${
              statusNote.tone === 'error'
                ? 'text-[var(--status-danger-text)]'
                : statusNote.tone === 'warn'
                  ? 'text-[var(--status-warning-text)]'
                  : 'text-[var(--text-secondary)]'
            }`}
          >
            {serverOffline ? (
              <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : statusNote.tone !== 'muted' ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : null}
            <span>{statusNote.text}</span>
          </div>
        )}
      </div>
    </section>
  );
}
