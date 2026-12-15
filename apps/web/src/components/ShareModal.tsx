import { useEffect, useState } from 'react';
import { Check, Copy, Link2, Loader2, ShieldOff, X } from 'lucide-react';
import type { DiscountSelection, Village } from '@eiclashtracker/core';
import {
  ApiError,
  createShareLink,
  encodeShareSnapshot,
  revokeShareLink,
} from '../api';

interface ShareModalProps {
  village: Village;
  discounts: DiscountSelection;
  isSignedIn: boolean;
  onClose: () => void;
}

export function ShareModal({ village, discounts, isSignedIn, onClose }: ShareModalProps) {
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [mode, setMode] = useState<'server' | 'snapshot'>(isSignedIn ? 'server' : 'snapshot');
  const [loading, setLoading] = useState(isSignedIn);
  const [revoking, setRevoking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revokedNotice, setRevokedNotice] = useState(false);

  const buildSnapshotUrl = () => {
    const encoded = encodeShareSnapshot(village, discounts);
    return `${window.location.origin}/#share=${encoded}`;
  };

  useEffect(() => {
    let active = true;
    if (!isSignedIn) {
      setMode('snapshot');
      setShareUrl(buildSnapshotUrl());
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    void createShareLink(village.id)
      .then((res) => {
        if (!active) return;
        const path = res.urlPath?.startsWith('/') ? res.urlPath : `/share/${res.token}`;
        setMode('server');
        setShareUrl(`${window.location.origin}${path}`);
      })
      .catch((err) => {
        if (!active) return;
        // Graceful fallback to self-contained snapshot link if server is unreachable
        if (err instanceof ApiError && err.isNetworkError) {
          setMode('snapshot');
          setShareUrl(buildSnapshotUrl());
          setError('Server offline — generated an offline read-only snapshot link instead.');
        } else {
          setMode('snapshot');
          setShareUrl(buildSnapshotUrl());
          setError(
            err instanceof ApiError
              ? `${err.message} Falling back to an offline snapshot link.`
              : 'Could not reach share service. Falling back to an offline snapshot link.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [village.id, isSignedIn]);

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('Could not copy automatically — select and copy the link manually.');
    }
  };

  const handleRevoke = async () => {
    setRevoking(true);
    setError(null);
    try {
      await revokeShareLink(village.id);
      setShareUrl(null);
      setRevokedNotice(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to revoke share link.');
    } finally {
      setRevoking(false);
    }
  };

  const handleRegenerate = async () => {
    setRevokedNotice(false);
    setLoading(true);
    setError(null);
    try {
      const res = await createShareLink(village.id);
      const path = res.urlPath?.startsWith('/') ? res.urlPath : `/share/${res.token}`;
      setMode('server');
      setShareUrl(`${window.location.origin}${path}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to generate share link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-scrim)] p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-panel-enter w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)] ring-1 ring-[var(--border-gold)]">
              <Link2 className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="share-modal-title"
                className="font-display text-lg font-bold text-[var(--text-primary)]"
              >
                Share read-only progress
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {village.name ?? village.tag ?? village.id} · TH{village.townHall.value}
                {village.builderHall ? ` · BH${village.builderHall.value}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--text-primary)]"
            aria-label="Close share dialog"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-3.5 text-sm">
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {mode === 'server'
              ? 'Anyone with this link can view your current village progress, active timers, and remaining costs in read-only mode. They cannot edit, cancel, or sync your village.'
              : 'This self-contained snapshot link encodes your current progress directly in the URL so anyone can inspect it in read-only mode — no account required.'}
          </p>

          {error && (
            <div className="rounded-xl border border-[var(--status-warning)]/45 bg-[var(--status-warning)]/12 px-3 py-2 text-xs text-[var(--status-warning-text)]">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] py-6 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-gold)]" aria-hidden="true" />
              Creating share link...
            </div>
          ) : revokedNotice ? (
            <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-4 text-center">
              <p className="text-xs font-medium text-[var(--text-primary)]">
                Share link revoked. Previous URLs can no longer view this village.
              </p>
              <button
                type="button"
                onClick={() => void handleRegenerate()}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)]"
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                Create new share link
              </button>
            </div>
          ) : (
            shareUrl && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    aria-label="Shareable read-only link"
                    onFocus={(e) => e.currentTarget.select()}
                    className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--accent-gold)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="press-scale inline-flex min-h-[42px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)]"
                  >
                    {copied ? (
                      <>
                        <Check className="h-4 w-4" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </button>
                </div>

                {mode === 'server' && isSignedIn && (
                  <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 pt-3">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Want to disable this link later?
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleRevoke()}
                      disabled={revoking}
                      className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--status-danger)]/45 bg-[var(--status-danger)]/10 px-3 py-1 text-xs font-semibold text-[var(--status-danger-text)] transition-colors hover:bg-[var(--status-danger)]/20 disabled:opacity-50"
                    >
                      {revoking ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Revoke link
                    </button>
                  </div>
                )}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
