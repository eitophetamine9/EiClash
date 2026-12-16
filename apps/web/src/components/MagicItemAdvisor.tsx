import { useMemo, useState } from 'react';
import { AlertTriangle, Sparkles } from 'lucide-react';
import {
  evaluateMagicItems,
  formatDuration,
  getItem,
  type Dataset,
  type DiscountConfig,
  type DiscountSelection,
  type MagicItemKind,
  type Village,
  type VillageProgress,
  type VillageType,
} from '@eiclashtracker/core';
import { getItemAssetUrl, getMagicItemAssetUrl } from '../assets';
import { GameAsset } from './GameAsset';
import { ResourceBadge, sortResourceEntries } from './ResourceBadge';

type MagicTab = 'book' | 'hammer' | 'potion' | 'rune_ring';

interface MagicItemAdvisorProps {
  village: Village;
  progress: VillageProgress;
  dataset: Dataset;
  discounts: DiscountConfig;
  discountSelection: DiscountSelection;
  villageType: VillageType;
  now: number;
}

const TAB_DEFS: { id: MagicTab; label: string; kinds: MagicItemKind[] }[] = [
  { id: 'book', label: 'Books', kinds: ['book'] },
  { id: 'hammer', label: 'Hammers (CWL)', kinds: ['hammer'] },
  { id: 'potion', label: 'Potions', kinds: ['potion'] },
  { id: 'rune_ring', label: 'Runes & Rings', kinds: ['rune', 'ring'] },
];

export function MagicItemAdvisor({
  village,
  progress,
  dataset,
  discounts,
  discountSelection,
  villageType,
  now,
}: MagicItemAdvisorProps) {
  const [tab, setTab] = useState<MagicTab>('book');

  const recommendations = useMemo(
    () =>
      evaluateMagicItems(village, {
        dataset,
        discounts,
        discountSelection,
        now,
        villageType,
        progress,
        limitTargets: 3,
      }),
    [village, dataset, discounts, discountSelection, now, villageType, progress],
  );

  const availableTabs = TAB_DEFS.filter((t) =>
    recommendations.some((r) => t.kinds.includes(r.kind)),
  );
  const activeTab = availableTabs.some((t) => t.id === tab) ? tab : (availableTabs[0]?.id ?? 'book');
  const activeDef = availableTabs.find((t) => t.id === activeTab);
  const visible = activeDef
    ? recommendations.filter((r) => activeDef.kinds.includes(r.kind))
    : recommendations;

  return (
    <section
      id="section-magic-items"
      aria-label="Magic Item value optimizer"
      className="animate-panel-enter rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4.5 w-4.5 text-[var(--accent-gold)]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)] sm:text-xl">
              Magic Item Value Optimizer
            </h2>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)] sm:text-sm">
            Calculates highest time, resource, and CWL medal value from your live village upgrades.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Magic item categories"
          className="flex flex-wrap gap-1.5"
        >
          {availableTabs.map((t) => {
            const selected = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setTab(t.id)}
                className={`min-h-[38px] cursor-pointer rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selected
                    ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 grid gap-3.5 md:grid-cols-2">
        {visible.map((rec) => (
          <article
            key={rec.id}
            className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-4"
          >
            <div>
              <div className="flex items-start gap-3">
                <GameAsset
                  src={getMagicItemAssetUrl(rec.spriteSlug)}
                  alt={rec.label}
                  width={48}
                  height={48}
                  category="equipment"
                  pedestal
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-sm font-bold text-[var(--text-primary)] sm:text-base">
                      {rec.label}
                    </h3>
                    {rec.cwlMedals !== undefined && (
                      <span className="rounded-md border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-gold-text)] tabular-nums">
                        {rec.cwlMedals} CWL medals
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs font-semibold text-[var(--accent-gold-text)]">
                    {rec.headline}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{rec.summary}</p>
                </div>
              </div>

              {rec.warning && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--status-warning)]/40 bg-[var(--status-warning)]/12 px-2.5 py-2 text-xs text-[var(--status-warning-text)]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{rec.warning}</span>
                </div>
              )}

              {rec.targets.length > 0 && (
                <ul className="mt-3 space-y-2 border-t border-[var(--border-subtle)]/70 pt-3">
                  {rec.targets.map((t, i) => {
                    const dsItem = getItem(dataset, t.itemId);
                    const iconUrl = dsItem
                      ? getItemAssetUrl(dsItem, { level: Math.max(1, t.toLevel) })
                      : null;
                    const costs = sortResourceEntries(t.costSaved);

                    return (
                      <li
                        key={`${t.itemId}-${t.toLevel}-${i}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="font-display text-[11px] font-bold text-[var(--text-muted)] tabular-nums">
                            #{i + 1}
                          </span>
                          <GameAsset
                            src={iconUrl}
                            alt={t.itemName}
                            width={28}
                            height={28}
                            category={t.category}
                            decorative
                          />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[var(--text-primary)]">
                              {t.itemName}{' '}
                              <span className="font-normal text-[var(--text-muted)] tabular-nums">
                                Lv {t.fromLevel} → {t.toLevel}
                              </span>
                            </div>
                            <div className="truncate text-[11px] text-[var(--text-secondary)]">
                              {t.reason}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5 tabular-nums">
                          {t.timeSavedSec > 0 && (
                            <span className="rounded-md bg-[var(--accent-primary-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-primary-text)]">
                              {formatDuration(t.timeSavedSec, { maxParts: 2, showSeconds: false })}
                            </span>
                          )}
                          {costs.map(([res, amt]) => (
                            <ResourceBadge key={res} resource={res} amount={amt} compact />
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
