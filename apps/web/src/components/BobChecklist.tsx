import { useMemo } from 'react';
import { CheckCircle2, Hammer } from 'lucide-react';
import {
  evaluateBobChecklist,
  formatPercent,
  type Dataset,
  type Village,
} from '@eiclashtracker/core';
import { getAssetUrlByName } from '../assets';
import { GameAsset } from './GameAsset';

interface BobChecklistProps {
  village: Village;
  dataset: Dataset;
}

export function BobChecklist({ village, dataset }: BobChecklistProps) {
  const report = useMemo(() => evaluateBobChecklist(village, dataset), [village, dataset]);
  const bobSprite = getAssetUrlByName('building', 'B.O.B Control', {
    village: 'builderBase',
    level: 5,
  });

  return (
    <section
      aria-label="6th Builder B.O.B unlock checklist"
      className="animate-panel-enter rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <GameAsset
            src={bobSprite}
            alt="B.O.B Control"
            width={48}
            height={48}
            category="building"
            pedestal
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                6th Builder (B.O.B) Checklist
              </h3>
              {report.unlocked ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-success)]/15 px-2.5 py-0.5 text-xs font-semibold text-[var(--status-success-text)]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Unlocked
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-gold-text)] tabular-nums">
                  <Hammer className="h-3 w-3" aria-hidden="true" />
                  {report.completedCount} / {report.totalCount} complete ·{' '}
                  {formatPercent(report.overallPercent)}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Reach Builder Hall 9 and complete all 4 milestones to unlock the 6th Builder in Home
              Village.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
        {report.milestones.map((m) => (
          <div
            key={m.id}
            className={`rounded-xl border px-3.5 py-3 ${
              m.completed
                ? 'border-[var(--status-success)]/40 bg-[var(--status-success)]/10'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-semibold">
              <span className="text-[var(--text-primary)]">{m.title}</span>
              <span
                className={`tabular-nums ${
                  m.completed
                    ? 'text-[var(--status-success-text)]'
                    : 'text-[var(--accent-gold-text)]'
                }`}
              >
                {m.current} / {m.target}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-raised)]">
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${
                  m.completed ? 'bg-[var(--status-success)]' : 'bg-[var(--accent-gold)]'
                }`}
                style={{ width: `${Math.min(100, m.percent)}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">{m.detail}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
