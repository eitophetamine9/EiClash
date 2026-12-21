import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  FlaskConical,
  Hammer,
  PawPrint,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  effectiveUpgradeEndsAt,
  formatCountdown,
  formatDuration,
  formatRelativeTime,
  getItem,
  remainingMs,
  upgradeProgress,
  upgradeStatus,
  type ActiveUpgrade,
  type Dataset,
  type HelperAssignments,
  type Village,
  type VillageHelpersSummary,
  type VillageType,
} from '@eiclashtracker/core';
import { getItemAssetUrl } from '../assets';
import { GameAsset } from './GameAsset';

interface ActiveTimersProps {
  upgrades: ActiveUpgrade[];
  dataset: Dataset;
  now: number;
  village?: Village;
  villageType?: VillageType;
  helpers?: VillageHelpersSummary;
  helperAssignments?: HelperAssignments;
  applyHelperSpeedup?: boolean;
  readOnly?: boolean;
  onComplete?: (upgradeId: string) => void;
  onCompleteAllFinished?: () => void;
  onCancel?: (upgradeId: string) => void;
  onDismiss?: (upgradeId: string) => void;
  onReimport?: () => void;
}

function queueBadge(queue: string, villageType?: VillageType) {
  const isBB = villageType === 'builderBase';
  if (queue === 'lab') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-elixir-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-elixir-text)]">
        <FlaskConical className="h-3 w-3" aria-hidden="true" />
        {isBB ? 'Star Lab' : 'Lab'}
      </span>
    );
  }
  if (queue === 'pet') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-dark-elixir-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-dark-elixir-text)]">
        <PawPrint className="h-3 w-3" aria-hidden="true" />
        Pet House
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-gold-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-gold-text)]">
      <Hammer className="h-3 w-3" aria-hidden="true" />
      {isBB ? 'Master Builder' : 'Builder'}
    </span>
  );
}

function kindLabel(u: ActiveUpgrade): string {
  if (u.kind === 'supercharge') return `Supercharge ${u.fromLevel} → ${u.toLevel}`;
  if (u.kind === 'weapon') return `Weapon ${u.fromLevel} → ${u.toLevel}`;
  return `Lv ${u.fromLevel} → ${u.toLevel}`;
}

export function ActiveTimers({
  upgrades,
  dataset,
  now,
  village,
  villageType,
  helpers,
  helperAssignments,
  applyHelperSpeedup = true,
  readOnly = false,
  onComplete,
  onCompleteAllFinished,
  onCancel,
  onDismiss,
  onReimport,
}: ActiveTimersProps) {
  const [showHistory, setShowHistory] = useState(false);

  const scopedUpgrades = villageType
    ? upgrades.filter((u) => u.village === villageType)
    : upgrades;

  const hasRunning = scopedUpgrades.some((u) => u.status === 'in_progress');
  const [liveNow, setLiveNow] = useState(() => Math.max(now, Date.now()));

  useEffect(() => {
    setLiveNow((prev) => Math.max(prev, now));
  }, [now]);

  // Isolate the 1-second live countdown tick to ActiveTimers only when upgrades are running & tab is visible
  useEffect(() => {
    if (!hasRunning) return;
    let id: number | undefined;
    const start = () => {
      if (id !== undefined) return;
      setLiveNow(Date.now());
      id = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          setLiveNow(Date.now());
        }
      }, 1000);
    };
    const stop = () => {
      if (id !== undefined) {
        window.clearInterval(id);
        id = undefined;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') start();
      else stop();
    };

    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      start();
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [hasRunning]);

  const effectiveNow = hasRunning ? liveNow : now;

  const getEffective = (u: ActiveUpgrade) =>
    village
      ? effectiveUpgradeEndsAt(u, village, dataset, applyHelperSpeedup)
      : { endsAt: u.endsAt, savedMs: 0 };

  const running = scopedUpgrades
    .filter((u) => u.status === 'in_progress')
    .map((u) => {
      const eff = getEffective(u);
      return { raw: u, effective: { ...u, endsAt: eff.endsAt }, savedMs: eff.savedMs };
    })
    .sort((a, b) => {
      const sa = upgradeStatus(a.effective, effectiveNow) === 'probably_finished' ? 0 : 1;
      const sb = upgradeStatus(b.effective, effectiveNow) === 'probably_finished' ? 0 : 1;
      if (sa !== sb) return sa - sb;
      return a.effective.endsAt - b.effective.endsAt;
    });

  const finishedOrStale = scopedUpgrades
    .filter((u) => u.status !== 'in_progress')
    .sort((a, b) => (b.statusAt ?? b.createdAt) - (a.statusAt ?? a.createdAt));

  const probablyCount = running.filter(
    (entry) => upgradeStatus(entry.effective, effectiveNow) === 'probably_finished',
  ).length;

  return (
    <section
      id="section-timers"
      data-tour="timers"
      aria-label="Active upgrade timers"
      className="animate-panel-enter space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <Clock className="h-5 w-5 text-[var(--accent-gold)]" aria-hidden="true" />
          <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
            Active upgrades
            <span className="ml-2 text-sm font-normal text-[var(--text-secondary)] tabular-nums">
              ({running.length})
            </span>
          </h3>
          {probablyCount > 0 && (
            <>
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-warning)]/45 bg-[var(--status-warning)]/15 px-2.5 py-0.5 text-xs font-semibold text-[var(--status-warning-text)]">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {probablyCount} probably finished
              </span>
              {!readOnly && onCompleteAllFinished && (
                <button
                  type="button"
                  onClick={onCompleteAllFinished}
                  className="press-scale inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--status-success)] px-3 py-1 text-xs font-semibold text-[var(--text-on-success)] transition-colors hover:bg-[var(--status-success-hover)]"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Complete all {probablyCount} finished
                </button>
              )}
            </>
          )}
        </div>

        {finishedOrStale.length > 0 && (
          <button
            type="button"
            onClick={() => setShowHistory((s) => !s)}
            aria-expanded={showHistory}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] sm:min-h-[36px]"
          >
            {showHistory ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
            Recent completed / stale ({finishedOrStale.length})
          </button>
        )}
      </div>

      {running.length > 0 && !readOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3.5 py-2 text-xs text-[var(--text-secondary)]">
          <span>
            Boosts, Potions, or Helper Hut assignments can shift finish times —{' '}
            <strong className="font-semibold text-[var(--text-primary)]">
              manually re-import your village JSON
            </strong>{' '}
            for exact countdowns.
          </span>
          {onReimport && (
            <button
              type="button"
              onClick={onReimport}
              className="shrink-0 cursor-pointer font-semibold text-[var(--accent-gold-text)] hover:underline"
            >
              Re-import now
            </button>
          )}
        </div>
      )}

      {running.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 px-4 py-7 text-center text-sm text-[var(--text-secondary)]">
          No active upgrade timers right now. Start one in the checklist below or paste a fresh
          export from Clash of Clans.
        </div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {running.map(({ raw: u, effective, savedMs }) => {
            const item = getItem(dataset, u.itemId);
            const name = item?.name ?? `Item #${u.itemId}`;
            const status = upgradeStatus(effective, effectiveNow);
            const isProbablyDone = status === 'probably_finished';
            const remMs = remainingMs(effective, effectiveNow);
            const pct = upgradeProgress(effective, effectiveNow);
            const spriteUrl = item
              ? getItemAssetUrl(item, {
                  level: Math.max(1, u.toLevel),
                  variant: item.category === 'hero' ? 'portrait' : 'icon',
                })
              : null;

            return (
              <article
                key={u.id}
                className={`hover-lift flex flex-col justify-between rounded-2xl border p-4 shadow-[var(--shadow-card)] ${
                  isProbablyDone
                    ? 'border-[var(--status-warning)]/65 bg-[var(--bg-warning-card)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div>
                  <div className="flex items-start gap-3">
                    <GameAsset
                      src={spriteUrl}
                      alt={`${name} level ${u.toLevel}`}
                      width={54}
                      height={54}
                      category={item?.category}
                      pedestal={item?.category !== 'hero'}
                      heroPedestal={item?.category === 'hero'}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="truncate font-display text-base font-bold text-[var(--text-primary)]">
                          {name}
                        </h4>
                        {u.source === 'api' ? (
                          <span
                            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--accent-api-border)] bg-[var(--accent-api-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-api-text)]"
                            title="Verified via official Clash of Clans API"
                          >
                            <Cloud className="h-3 w-3" aria-hidden="true" />
                            synced from API
                          </span>
                        ) : (
                          <span
                            className="shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]"
                            title={`Source: ${u.source}`}
                          >
                            {u.source}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        {u.kind === 'supercharge' ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-helper-text)]/40 bg-[var(--accent-helper-bg)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-helper-text)] tabular-nums">
                            <Zap className="h-3 w-3" aria-hidden="true" />
                            {kindLabel(u)}
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                            {kindLabel(u)}
                          </span>
                        )}
                        {queueBadge(item?.queue ?? 'builder', u.village)}
                      </div>
                    </div>
                  </div>

                  {/* Countdown / probably finished state */}
                  <div className="mt-3.5">
                    {isProbablyDone ? (
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-[var(--status-warning-text)]">
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-[var(--status-warning)]"
                          aria-hidden="true"
                        />
                        <span>Probably finished</span>
                        <span className="text-xs font-normal text-[var(--text-secondary)]">
                          (ended {formatRelativeTime(effective.endsAt, effectiveNow)})
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-xl font-bold text-[var(--text-primary)] tabular-nums">
                          {formatCountdown(remMs)}
                        </span>
                        <span className="text-right text-xs text-[var(--text-muted)] tabular-nums">
                          Ends{' '}
                          {new Date(effective.endsAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {savedMs >= 60_000 && (
                            <span
                              className="ml-1.5 inline-block rounded bg-[var(--accent-helper-bg)] px-1 py-0.5 text-[10px] font-semibold text-[var(--accent-helper-text)]"
                              title="Shortened by your recurring Helper Hut assignment"
                            >
                              -{formatDuration(Math.round(savedMs / 1000))}
                            </span>
                          )}
                        </span>
                      </div>
                    )}

                    {/* Progress bar */}
                    <div
                      className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-sunken)]"
                      role="progressbar"
                      aria-label={`${name} upgrade progress`}
                      aria-valuenow={isProbablyDone ? 100 : Math.round((pct ?? 0.15) * 100)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className={`h-full rounded-full transition-[width] duration-500 ease-out ${
                          isProbablyDone ? 'bg-[var(--status-warning)]' : ''
                        }`}
                        style={{
                          width: `${isProbablyDone ? 100 : Math.round((pct ?? 0.15) * 100)}%`,
                          ...(isProbablyDone ? {} : { backgroundImage: 'var(--progress-gradient)' }),
                        }}
                      />
                    </div>
                  </div>

                  {/* Optional flags */}
                  {(u.extraBuilder ||
                    u.helperActive ||
                    helperAssignments?.builderApprenticeUpgradeId === u.id ||
                    helperAssignments?.labAssistantUpgradeId === u.id ||
                    u.ambiguous) && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                      {u.extraBuilder && (
                        <span className="rounded bg-[var(--status-success)]/15 px-1.5 py-0.5 font-medium text-[var(--status-success-text)]">
                          Goblin builder
                        </span>
                      )}
                      {helperAssignments?.builderApprenticeUpgradeId === u.id ? (
                        <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-helper-bg)] px-1.5 py-0.5 font-medium text-[var(--accent-helper-text)]">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          Apprentice{helpers?.builderApprentice.level ? ` Lv ${helpers.builderApprentice.level}` : ''}
                          {helperAssignments.builderApprenticeRecurrent ? ' · daily' : ''}
                        </span>
                      ) : helperAssignments?.labAssistantUpgradeId === u.id ? (
                        <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-helper-bg)] px-1.5 py-0.5 font-medium text-[var(--accent-helper-text)]">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          Lab Assistant{helpers?.labAssistant.level ? ` Lv ${helpers.labAssistant.level}` : ''}
                          {helperAssignments.labAssistantRecurrent ? ' · daily' : ''}
                        </span>
                      ) : u.helperActive ? (
                        <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-helper-bg)] px-1.5 py-0.5 font-medium text-[var(--accent-helper-text)]">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          Helper active
                        </span>
                      ) : null}
                      {u.ambiguous && (
                        <span className="text-[var(--status-warning-text)]" title={u.ambiguous}>
                          {u.ambiguous}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Action buttons — >=44px mobile touch targets */}
                {!readOnly && onComplete && onCancel && (
                  <div className="mt-4 flex items-center gap-2 border-t border-[var(--border-subtle)]/80 pt-3">
                    <button
                      type="button"
                      onClick={() => onComplete(u.id)}
                      className={`inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors duration-150 sm:min-h-[38px] ${
                        isProbablyDone
                          ? 'bg-[var(--status-success)] text-[var(--text-on-success)] hover:bg-[var(--status-success-hover)]'
                          : 'border border-[var(--status-success)]/45 bg-[var(--status-success)]/12 text-[var(--status-success-text)] hover:bg-[var(--status-success)]/22'
                      }`}
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      {isProbablyDone ? 'Confirm finished' : 'Complete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onCancel(u.id)}
                      className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--status-danger)]/55 hover:text-[var(--status-danger-text)] sm:min-h-[38px]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      Cancel
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Collapsible recent finished / stale upgrades */}
      {showHistory && finishedOrStale.length > 0 && (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="mb-2.5 text-xs font-semibold text-[var(--text-secondary)]">
            Recently completed or cancelled upgrades (retained 7 days)
          </div>
          <ul className="divide-y divide-[var(--border-subtle)]/70">
            {finishedOrStale.map((u) => {
              const item = getItem(dataset, u.itemId);
              const name = item?.name ?? `Item #${u.itemId}`;
              const isConfirmed = u.status === 'confirmed_finished';
              const spriteUrl = item
                ? getItemAssetUrl(item, { level: Math.max(1, u.toLevel) })
                : null;
              return (
                <li key={u.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <GameAsset
                      src={spriteUrl}
                      alt={name}
                      width={26}
                      height={26}
                      category={item?.category}
                      decorative
                    />
                    <span
                      className={`rounded-md px-2 py-0.5 font-semibold ${
                        isConfirmed
                          ? 'bg-[var(--status-success)]/15 text-[var(--status-success-text)]'
                          : 'bg-[var(--status-danger)]/15 text-[var(--status-danger-text)]'
                      }`}
                    >
                      {isConfirmed
                        ? 'Confirmed finished'
                        : `Stale (${u.staleReason ?? 'cancelled'})`}
                    </span>
                    <span className="font-semibold text-[var(--text-primary)]">{name}</span>
                    <span className="text-[var(--text-secondary)] tabular-nums">
                      {kindLabel(u)}
                    </span>
                    {u.source === 'api' ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-api-border)] bg-[var(--accent-api-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-api-text)]">
                        <Cloud className="h-3 w-3" aria-hidden="true" />
                        synced from API · {formatRelativeTime(u.statusAt ?? u.createdAt, now)}
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)]">
                        via {u.source} · {formatRelativeTime(u.statusAt ?? u.createdAt, now)}
                      </span>
                    )}
                  </div>
                  {!readOnly && onDismiss && (
                    <button
                      type="button"
                      onClick={() => onDismiss(u.id)}
                      className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--text-primary)]"
                      aria-label={`Dismiss ${name}`}
                      title="Dismiss"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
