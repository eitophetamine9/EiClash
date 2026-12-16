import { useMemo, useState } from 'react';
import { Compass, Flame, Play, Scale, ShieldCheck } from 'lucide-react';
import {
  formatDuration,
  getItem,
  recommendUpgrades,
  type AdvisorQueue,
  type Dataset,
  type DiscountConfig,
  type DiscountSelection,
  type Playstyle,
  type UpgradeKind,
  type Village,
  type VillageProgress,
  type VillageType,
} from '@eiclashtracker/core';
import { getItemAssetUrl } from '../assets';
import { GameAsset } from './GameAsset';
import { ResourceBadge, sortResourceEntries } from './ResourceBadge';

const PLAYSTYLE_STORAGE_KEY = 'eiclash:playstyle:v1';

const PLAYSTYLES: {
  id: Playstyle;
  label: string;
  desc: string;
  icon: typeof Flame;
}[] = [
  {
    id: 'rush',
    label: 'Strategic Rush',
    desc: 'Max offense, heroes & storages first, advance Hall fast',
    icon: Flame,
  },
  {
    id: 'balanced',
    label: 'Balanced',
    desc: 'Offense & heroes first, then core defenses before Hall',
    icon: Scale,
  },
  {
    id: 'max',
    label: 'Full Max',
    desc: 'Complete every upgrade evenly before advancing Hall',
    icon: ShieldCheck,
  },
];

const QUEUE_LABELS: Record<AdvisorQueue, { home: string; builderBase: string }> = {
  builder: { home: 'Builders', builderBase: 'Master Builder' },
  hero: { home: 'Heroes', builderBase: 'BB Heroes' },
  lab: { home: 'Laboratory', builderBase: 'Star Lab' },
  pet: { home: 'Pet House', builderBase: 'Pet House' },
};

function loadPlaystyle(): Playstyle {
  if (typeof window === 'undefined' || !window.localStorage) return 'balanced';
  const raw = window.localStorage.getItem(PLAYSTYLE_STORAGE_KEY);
  if (raw === 'rush' || raw === 'balanced' || raw === 'max') return raw;
  return 'balanced';
}

interface UpgradeAdvisorProps {
  village: Village;
  progress: VillageProgress;
  dataset: Dataset;
  discounts: DiscountConfig;
  discountSelection: DiscountSelection;
  villageType: VillageType;
  now: number;
  onStartUpgrade?: (
    groupUid: string,
    itemId: number,
    instant: boolean,
    kind?: UpgradeKind,
  ) => void;
}

export function UpgradeAdvisor({
  village,
  progress,
  dataset,
  discounts,
  discountSelection,
  villageType,
  now,
  onStartUpgrade,
}: UpgradeAdvisorProps) {
  const [playstyle, setPlaystyle] = useState<Playstyle>(() => loadPlaystyle());
  const [queueTab, setQueueTab] = useState<AdvisorQueue>('builder');

  const handleSelectPlaystyle = (next: Playstyle) => {
    setPlaystyle(next);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(PLAYSTYLE_STORAGE_KEY, next);
      } catch {
        // Ignore storage quota errors
      }
    }
  };

  const report = useMemo(
    () =>
      recommendUpgrades(village, {
        dataset,
        discounts,
        discountSelection,
        now,
        playstyle,
        villageType,
        progress,
        limitPerQueue: 6,
      }),
    [village, dataset, discounts, discountSelection, now, playstyle, villageType, progress],
  );

  const availableQueues = (['builder', 'hero', 'lab', 'pet'] as AdvisorQueue[]).filter(
    (q) => report.queues[q].length > 0,
  );
  const activeQueue = availableQueues.includes(queueTab)
    ? queueTab
    : (availableQueues[0] ?? 'builder');
  const recommendations = report.queues[activeQueue] ?? [];

  return (
    <section
      id="section-advisor"
      aria-label="Playstyle upgrade advisor"
      className="animate-panel-enter rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-6"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="h-4.5 w-4.5 text-[var(--accent-gold)]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)] sm:text-xl">
              Upgrade Advisor
            </h2>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)] sm:text-sm">
            {report.bottleneckSummary}
          </p>
        </div>

        {/* Playstyle segmented control */}
        <div
          role="radiogroup"
          aria-label="Choose upgrade playstyle"
          className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-1"
        >
          {PLAYSTYLES.map((style) => {
            const Icon = style.icon;
            const selected = playstyle === style.id;
            return (
              <button
                key={style.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => handleSelectPlaystyle(style.id)}
                title={style.desc}
                className={`inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  selected
                    ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{style.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Queue selector tabs */}
      {availableQueues.length > 0 && (
        <div
          role="tablist"
          aria-label="Recommendation queues"
          className="mt-4 flex flex-wrap gap-2"
        >
          {availableQueues.map((q) => {
            const active = activeQueue === q;
            const label = QUEUE_LABELS[q][villageType];
            return (
              <button
                key={q}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setQueueTab(q)}
                className={`min-h-[38px] cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)]'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}{' '}
                <span className="opacity-75 tabular-nums">({report.queues[q].length})</span>
              </button>
            );
          })}
        </div>
      )}

      {recommendations.length === 0 ? (
        <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-4 py-6 text-center text-sm text-[var(--text-secondary)]">
          All tracked upgrades in this queue are maxed or currently running.
        </div>
      ) : (
        <ol className="mt-4 grid gap-3 md:grid-cols-2">
          {recommendations.map((rec, index) => {
            const dsItem = getItem(dataset, rec.itemId);
            const spriteUrl = dsItem
              ? getItemAssetUrl(dsItem, {
                  level: Math.max(1, rec.toLevel),
                  variant: dsItem.category === 'hero' ? 'portrait' : 'icon',
                })
              : null;
            const costEntries = sortResourceEntries(rec.cost);
            const canStart = Boolean(onStartUpgrade && rec.groupUid && !rec.unbuilt);

            return (
              <li
                key={`${rec.itemId}-${rec.toLevel}-${index}`}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] font-display text-xs font-bold text-[var(--accent-gold-text)] tabular-nums">
                      {index + 1}
                    </span>
                    <GameAsset
                      src={spriteUrl}
                      alt={rec.itemName}
                      width={44}
                      height={44}
                      category={rec.category}
                      pedestal
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-display text-sm font-bold text-[var(--text-primary)]">
                          {rec.itemName}
                        </span>
                        <span className="rounded-md bg-[var(--accent-primary-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-primary-text)]">
                          {rec.tag}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
                        {rec.unbuilt ? `Build Lv 1` : `Lv ${rec.fromLevel} → ${rec.toLevel}`}
                        {rec.durationSec > 0 &&
                          ` · ${formatDuration(rec.durationSec, { maxParts: 2, showSeconds: false })}`}
                      </div>
                    </div>
                  </div>

                  {canStart && rec.groupUid && onStartUpgrade && (
                    <button
                      type="button"
                      onClick={() =>
                        onStartUpgrade(rec.groupUid!, rec.itemId, rec.durationSec === 0, 'level')
                      }
                      className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-gold-text)] transition-colors hover:bg-[var(--accent-gold)] hover:text-[var(--text-on-accent)]"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Start
                    </button>
                  )}
                </div>

                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{rec.reason}</p>

                {costEntries.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {costEntries.map(([res, amt]) => (
                      <ResourceBadge key={res} resource={res} amount={amt} compact />
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
