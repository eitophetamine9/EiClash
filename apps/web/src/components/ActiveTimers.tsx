import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FlaskConical,
  Hammer,
  PawPrint,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatCountdown,
  formatRelativeTime,
  getItem,
  remainingMs,
  upgradeProgress,
  upgradeStatus,
  type ActiveUpgrade,
  type Dataset,
} from '@eiclashtracker/core';

interface ActiveTimersProps {
  upgrades: ActiveUpgrade[];
  dataset: Dataset;
  now: number;
  onComplete: (upgradeId: string) => void;
  onCancel: (upgradeId: string) => void;
  onDismiss: (upgradeId: string) => void;
}

function queueBadge(queue: string) {
  if (queue === 'lab') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-[#D157E8]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#EB9FF8]">
        <FlaskConical className="h-3 w-3" />
        Lab
      </span>
    );
  }
  if (queue === 'pet') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-[#8A7CFF]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#BDB4FF]">
        <PawPrint className="h-3 w-3" />
        Pet House
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded bg-[#E8AA2C]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#F5CC6E]">
      <Hammer className="h-3 w-3" />
      Builder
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
  onComplete,
  onCancel,
  onDismiss,
}: ActiveTimersProps) {
  const [showHistory, setShowHistory] = useState(false);

  const running = upgrades
    .filter((u) => u.status === 'in_progress')
    .sort((a, b) => {
      const sa = upgradeStatus(a, now) === 'probably_finished' ? 0 : 1;
      const sb = upgradeStatus(b, now) === 'probably_finished' ? 0 : 1;
      if (sa !== sb) return sa - sb;
      return a.endsAt - b.endsAt;
    });

  const finishedOrStale = upgrades
    .filter((u) => u.status !== 'in_progress')
    .sort((a, b) => (b.statusAt ?? b.createdAt) - (a.statusAt ?? a.createdAt));

  const probablyCount = running.filter((u) => upgradeStatus(u, now) === 'probably_finished').length;

  return (
    <section aria-label="Active upgrade timers" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Clock className="h-4.5 w-4.5 text-[#E8AA2C]" />
          <h3 className="font-display text-lg font-semibold text-[#F4EFE7]">
            Active upgrades
            <span className="ml-2 text-sm font-normal text-[#B5AA9C] tabular-nums">({running.length})</span>
          </h3>
          {probablyCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#F28C28]/40 bg-[#F28C28]/15 px-2.5 py-0.5 text-xs font-medium text-[#F9BA7A]">
              <AlertTriangle className="h-3 w-3" />
              {probablyCount} probably finished
            </span>
          )}
        </div>

        {finishedOrStale.length > 0 && (
          <button
            type="button"
            onClick={() => setShowHistory((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#38312B] bg-[#211D19] px-2.5 py-1 text-xs font-medium text-[#B5AA9C] hover:text-[#F4EFE7]"
          >
            {showHistory ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            Recent completed / stale ({finishedOrStale.length})
          </button>
        )}
      </div>

      {running.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#38312B] bg-[#211D19]/60 px-4 py-6 text-center text-sm text-[#B5AA9C]">
          No active upgrade timers right now. Start one below or paste a fresh export from the game.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {running.map((u) => {
            const item = getItem(dataset, u.itemId);
            const name = item?.name ?? `Item #${u.itemId}`;
            const status = upgradeStatus(u, now);
            const isProbablyDone = status === 'probably_finished';
            const remMs = remainingMs(u, now);
            const pct = upgradeProgress(u, now);

            return (
              <article
                key={u.id}
                className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                  isProbablyDone
                    ? 'border-[#F28C28]/60 bg-[#F28C28]/8'
                    : 'border-[#38312B] bg-[#211D19]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-display text-base font-semibold text-[#F4EFE7]">{name}</h4>
                      <div className="mt-0.5 text-xs text-[#B5AA9C] tabular-nums">{kindLabel(u)}</div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      {queueBadge(item?.queue ?? 'builder')}
                      <span
                        className="rounded border border-[#38312B] bg-[#161311] px-1.5 py-0.5 text-[10px] text-[#B5AA9C]"
                        title={`Source: ${u.source}`}
                      >
                        {u.source}
                      </span>
                    </div>
                  </div>

                  {/* Countdown / probably finished state */}
                  <div className="mt-3">
                    {isProbablyDone ? (
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-[#F9BA7A]">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#F28C28]" />
                        <span>Probably finished</span>
                        <span className="text-xs font-normal text-[#D6AE86]">
                          (ended {formatRelativeTime(u.endsAt, now)})
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-xl font-bold text-[#F4EFE7] tabular-nums">
                          {formatCountdown(remMs)}
                        </span>
                        <span className="text-[11px] text-[#8E8478] tabular-nums">
                          Ends{' '}
                          {new Date(u.endsAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    )}

                    {/* Progress bar */}
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#161311]">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isProbablyDone ? 'bg-[#F28C28]' : 'bg-[#E8AA2C]'
                        }`}
                        style={{ width: `${isProbablyDone ? 100 : Math.round((pct ?? 0.15) * 100)}%` }}
                      />
                    </div>
                  </div>

                  {/* Optional flags */}
                  {(u.extraBuilder || u.helperActive || u.ambiguous) && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                      {u.extraBuilder && (
                        <span className="rounded bg-[#34C782]/15 px-1.5 py-0.5 text-[#7AE2AE]">
                          Goblin builder
                        </span>
                      )}
                      {u.helperActive && (
                        <span className="inline-flex items-center gap-1 rounded bg-[#56B4E9]/15 px-1.5 py-0.5 text-[#9AD4F5]">
                          <Sparkles className="h-3 w-3" />
                          Helper active
                        </span>
                      )}
                      {u.ambiguous && (
                        <span className="text-[#F7B166]" title={u.ambiguous}>
                          {u.ambiguous}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Action buttons */}
                <div className="mt-4 flex items-center gap-2 border-t border-[#38312B]/80 pt-3">
                  <button
                    type="button"
                    onClick={() => onComplete(u.id)}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      isProbablyDone
                        ? 'bg-[#34C782] text-[#111915] hover:bg-[#49D593]'
                        : 'border border-[#34C782]/40 bg-[#34C782]/10 text-[#7AE2AE] hover:bg-[#34C782]/20'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                    {isProbablyDone ? 'Confirm finished' : 'Complete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCancel(u.id)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#38312B] bg-[#161311] px-3 py-1.5 text-xs font-medium text-[#B5AA9C] hover:border-[#E55353]/50 hover:text-[#FF8A8A]"
                  >
                    <X className="h-3.5 w-3.5" />
                    Cancel
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Collapsible recent finished / stale upgrades */}
      {showHistory && finishedOrStale.length > 0 && (
        <div className="rounded-xl border border-[#38312B] bg-[#211D19] p-3.5">
          <div className="mb-2 text-xs font-medium text-[#B5AA9C]">
            Recently completed or cancelled upgrades (retained 7 days)
          </div>
          <ul className="divide-y divide-[#38312B]/60">
            {finishedOrStale.map((u) => {
              const item = getItem(dataset, u.itemId);
              const name = item?.name ?? `Item #${u.itemId}`;
              const isConfirmed = u.status === 'confirmed_finished';
              return (
                <li key={u.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 font-medium ${
                        isConfirmed
                          ? 'bg-[#34C782]/15 text-[#7AE2AE]'
                          : 'bg-[#E55353]/15 text-[#FF9999]'
                      }`}
                    >
                      {isConfirmed ? 'Confirmed finished' : `Stale (${u.staleReason ?? 'cancelled'})`}
                    </span>
                    <span className="font-medium text-[#F4EFE7]">{name}</span>
                    <span className="text-[#B5AA9C]">{kindLabel(u)}</span>
                    <span className="text-[#7B7268]">
                      via {u.source} · {formatRelativeTime(u.statusAt ?? u.createdAt, now)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDismiss(u.id)}
                    className="rounded p-1 text-[#8E8478] hover:bg-[#2A2520] hover:text-[#F4EFE7]"
                    aria-label={`Dismiss ${name}`}
                    title="Dismiss"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
