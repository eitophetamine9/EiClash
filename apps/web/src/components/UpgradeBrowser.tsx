import { memo, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Cloud, Play, Plus, Search, Zap } from 'lucide-react';
import {
  formatDuration,
  getLevel,
  type ActiveUpgrade,
  type Category,
  type ItemGroup,
  type ItemGroupProgress,
  type ItemProgress,
  type UpgradeKind,
} from '@eiclashtracker/core';
import { getItemAssetUrl } from '../assets';
import { GameAsset } from './GameAsset';
import { ResourceBadge, sortResourceEntries } from './ResourceBadge';

const TABS: { id: Category | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'building', label: 'Buildings' },
  { id: 'trap', label: 'Traps' },
  { id: 'wall', label: 'Walls' },
  { id: 'hero', label: 'Heroes' },
  { id: 'troop', label: 'Troops' },
  { id: 'spell', label: 'Spells' },
  { id: 'siege', label: 'Siege' },
  { id: 'pet', label: 'Pets' },
  { id: 'equipment', label: 'Equipment' },
];

interface UpgradeBrowserProps {
  items: ItemProgress[];
  selectedCategory: Category | 'all';
  onSelectCategory: (cat: Category | 'all') => void;
  onStartUpgrade?: (
    groupUid: string,
    itemId: number,
    instant: boolean,
    kind?: UpgradeKind,
  ) => void;
  villageGroups?: ItemGroup[];
  activeUpgrades?: ActiveUpgrade[];
  readOnly?: boolean;
}

function getDisplaySpriteLevel(entry: ItemProgress): number {
  let highest = 0;
  for (const g of entry.groups) {
    if (!g.unbuilt && g.level > highest) {
      highest = g.level;
    }
  }
  return Math.max(1, highest);
}

const PAGE_SIZE = 36;

export const UpgradeBrowser = memo(function UpgradeBrowser({
  items,
  selectedCategory,
  onSelectCategory,
  onStartUpgrade,
  villageGroups,
  activeUpgrades,
  readOnly = false,
}: UpgradeBrowserProps) {
  const [search, setSearch] = useState('');
  const [hideMaxed, setHideMaxed] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [selectedCategory, search, hideMaxed]);

  const superchargeByUid = useMemo(() => {
    const map = new Map<string, number>();
    if (!villageGroups) return map;
    for (const g of villageGroups) {
      if (g.supercharge?.value !== undefined) {
        map.set(g.uid, g.supercharge.value);
      }
    }
    return map;
  }, [villageGroups]);

  const activeUpgradeById = useMemo(() => {
    const map = new Map<string, ActiveUpgrade>();
    if (!activeUpgrades) return map;
    for (const u of activeUpgrades) {
      map.set(u.id, u);
    }
    return map;
  }, [activeUpgrades]);

  const availableCategories = useMemo(() => {
    const set = new Set<Category>();
    for (const it of items) set.add(it.item.category);
    return set;
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((it) => {
        if (selectedCategory !== 'all' && it.item.category !== selectedCategory) return false;
        if (hideMaxed && it.remainingUpgrades === 0) return false;
        if (q && !it.item.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const aRem = a.remainingUpgrades > 0 ? 0 : 1;
        const bRem = b.remainingUpgrades > 0 ? 0 : 1;
        if (aRem !== bRem) return aRem - bRem;
        return a.item.name.localeCompare(b.item.name);
      });
  }, [items, selectedCategory, hideMaxed, search]);

  return (
    <section id="section-upgrades" aria-label="Village upgrades browser" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
          Upgrade checklist
          <span className="ml-2 text-sm font-normal text-[var(--text-secondary)] tabular-nums">
            ({filtered.length} {filtered.length === 1 ? 'item' : 'items'})
          </span>
        </h3>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-0 flex-1 sm:w-60 sm:flex-initial">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter items..."
              aria-label="Filter items by name"
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pr-3 pl-9 text-base text-[var(--text-primary)] placeholder-[var(--text-muted)] transition-colors focus:border-[var(--accent-gold)] focus:outline-none sm:min-h-[40px] sm:text-sm"
            />
          </div>

          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors select-none hover:border-[var(--border-strong)] sm:min-h-[40px]">
            <input
              type="checkbox"
              checked={hideMaxed}
              onChange={(e) => setHideMaxed(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--accent-gold)]"
            />
            Hide maxed
          </label>
        </div>
      </div>

      {/* Category tabs (cleanly wraps on desktop, horizontally scrollable with safe padding on narrow mobile) */}
      <div
        role="tablist"
        aria-label="Filter by upgrade category"
        className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap"
      >
        {TABS.filter((t) => t.id === 'all' || availableCategories.has(t.id)).map((tab) => {
          const active = selectedCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectCategory(tab.id)}
              className={`min-h-[44px] shrink-0 cursor-pointer rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors duration-150 sm:min-h-[36px] ${
                active
                  ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                  : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-8 text-center text-sm text-[var(--text-secondary)]">
          {selectedCategory === 'equipment'
            ? 'Only Hero Equipment owned on your account is tracked here. Sync from API or re-import your village export to update owned equipment.'
            : 'No items match the current filters.'}
        </div>
      ) : (
        <>
          <div className="grid gap-3.5 md:grid-cols-2">
            {filtered.slice(0, visibleLimit).map((entry) => {
              const maxed = entry.remainingUpgrades === 0;
              const resources = sortResourceEntries(entry.remainingCost);
              const isHero = entry.item.category === 'hero';
              const spriteLevel = getDisplaySpriteLevel(entry);
              const spriteUrl = getItemAssetUrl(entry.item, {
                level: spriteLevel,
                variant: isHero ? 'portrait' : 'icon',
              });

              return (
                <article
                  key={entry.item.id}
                  className={`cv-card hover-lift flex flex-col justify-between rounded-2xl border p-4 shadow-[var(--shadow-card)] ${
                  isHero
                    ? 'border-[var(--border-gold)]/70'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                }`}
                style={isHero ? { backgroundImage: 'var(--hero-card-bg)' } : undefined}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <GameAsset
                        src={spriteUrl}
                        alt={
                          entry.item.category === 'building' ||
                          entry.item.category === 'wall' ||
                          entry.item.category === 'trap'
                            ? `${entry.item.name} level ${spriteLevel}`
                            : entry.item.name
                        }
                        width={isHero ? 64 : 52}
                        height={isHero ? 64 : 52}
                        category={entry.item.category}
                        pedestal={!isHero}
                        heroPedestal={isHero}
                      />

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-display text-base font-bold text-[var(--text-primary)]">
                            {entry.item.name}
                          </h4>
                          {maxed && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--status-success)]/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--status-success-text)]">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              Maxed
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                          {entry.item.village === 'builderBase' ? 'BH' : 'TH'} max Lv {entry.targetMax}
                          {entry.expectedCount > 1 &&
                            ` · ${entry.ownedCount}/${entry.expectedCount} built`}
                        </p>
                      </div>
                    </div>

                    {!maxed && (
                      <div className="shrink-0 text-right text-xs text-[var(--text-secondary)] tabular-nums">
                        <div className="font-semibold text-[var(--text-primary)]">
                          {entry.remainingUpgrades}{' '}
                          {entry.remainingUpgrades === 1 ? 'upgrade' : 'upgrades'}
                        </div>
                        {entry.remainingTimeSec > 0 && (
                          <div className="text-[var(--text-muted)]">
                            {formatDuration(entry.remainingTimeSec, {
                              maxParts: 2,
                              showSeconds: false,
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Per-group rows */}
                  <div className="mt-3.5 space-y-2">
                    {entry.groups.map((g, idx) => (
                      <GroupRow
                        key={g.groupUid ?? `unbuilt-${idx}`}
                        entry={entry}
                        group={g}
                        superchargeLevel={
                          g.groupUid ? (superchargeByUid.get(g.groupUid) ?? 0) : 0
                        }
                        activeUpgrade={
                          g.activeUpgradeId ? activeUpgradeById.get(g.activeUpgradeId) : undefined
                        }
                        readOnly={readOnly}
                        onStartUpgrade={onStartUpgrade}
                      />
                    ))}
                  </div>
                </div>

                {/* Remaining item cost pills */}
                {resources.length > 0 && (
                  <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-[var(--border-subtle)]/75 pt-3">
                    {resources.map(([res, amt]) => (
                      <ResourceBadge key={res} resource={res} amount={amt} compact />
                    ))}
                  </div>
                )}
              </article>
            );
          })}
          </div>
          {filtered.length > visibleLimit && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + PAGE_SIZE)}
                className="press-scale inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-4 py-2 text-xs font-semibold text-[var(--accent-gold-text)] transition-colors hover:bg-[var(--accent-gold)] hover:text-[var(--text-on-accent)] sm:min-h-[38px]"
              >
                Show more ({filtered.length - visibleLimit} remaining)
              </button>
              <button
                type="button"
                onClick={() => setVisibleLimit(filtered.length)}
                className="inline-flex min-h-[42px] cursor-pointer items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] sm:min-h-[38px]"
              >
                Show all ({filtered.length})
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
});

function GroupRow({
  entry,
  group,
  superchargeLevel,
  activeUpgrade,
  readOnly,
  onStartUpgrade,
}: {
  entry: ItemProgress;
  group: ItemGroupProgress;
  superchargeLevel: number;
  activeUpgrade?: ActiveUpgrade;
  readOnly: boolean;
  onStartUpgrade?: (
    groupUid: string,
    itemId: number,
    instant: boolean,
    kind?: UpgradeKind,
  ) => void;
}) {
  const nextRow = getLevel(entry.item, group.level + 1);
  const canStart =
    !readOnly &&
    Boolean(onStartUpgrade) &&
    !group.unbuilt &&
    Boolean(group.groupUid) &&
    !group.activeUpgradeId &&
    group.level < group.targetMax &&
    Boolean(nextRow);
  const isInstant = Boolean(nextRow && nextRow.time === 0);
  const pct = group.targetMax > 0 ? Math.min(100, (group.level / group.targetMax) * 100) : 100;

  const sc = entry.item.supercharge;
  const scUnlocked =
    Boolean(entry.item.superchargeable && sc) && !group.unbuilt && group.level >= sc!.baseLevel;
  const scMax = sc?.levels.length ?? 0;
  const nextScRow = scUnlocked
    ? sc!.levels.find((l) => l.level === superchargeLevel + 1)
    : undefined;
  const canStartSupercharge =
    !readOnly &&
    Boolean(onStartUpgrade) &&
    scUnlocked &&
    Boolean(group.groupUid) &&
    !group.activeUpgradeId &&
    Boolean(nextScRow);
  const isSupercharging = activeUpgrade?.kind === 'supercharge';
  const nextScCostEntries = nextScRow ? sortResourceEntries(nextScRow.cost) : [];

  return (
    <div className="space-y-2 rounded-xl border border-[var(--border-subtle)]/80 bg-[var(--bg-surface-sunken)] px-3 py-2 text-xs">
      <div className="flex items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
            {group.count > 1 && (
              <span className="font-bold text-[var(--accent-gold-text)]">{group.count}×</span>
            )}
            {group.unbuilt ? (
              <span className="font-medium text-[var(--status-warning-text)]">
                Not built yet (Lv 0 / {group.targetMax})
              </span>
            ) : (
              <span className="font-semibold text-[var(--text-primary)]">
                Lv {group.level}{' '}
                <span className="font-normal text-[var(--text-muted)]">/ {group.targetMax}</span>
              </span>
            )}
            {group.upgradingTo !== undefined && !isSupercharging && (
              <span className="rounded bg-[var(--accent-gold-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-gold-text)]">
                Upgrading → {group.upgradingTo}
              </span>
            )}
            {isSupercharging && activeUpgrade && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--accent-helper-text)]/40 bg-[var(--accent-helper-bg)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-helper-text)]">
                <Zap className="h-3 w-3" aria-hidden="true" />
                Supercharging → {activeUpgrade.toLevel}
              </span>
            )}
            {!group.unbuilt &&
              (group.source === 'api' ? (
                <span
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-api-border)] bg-[var(--accent-api-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-api-text)]"
                  title="Synced from official Clash of Clans API"
                >
                  <Cloud className="h-3 w-3" aria-hidden="true" />
                  synced from API
                </span>
              ) : (
                <span className="text-[11px] text-[var(--text-muted)]">{group.source}</span>
              ))}
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-raised)]">
            <div
              className={`h-full rounded-full transition-[width] duration-200 ${
                group.level >= group.targetMax
                  ? 'bg-[var(--status-success)]'
                  : 'bg-[var(--accent-gold)]/90'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {canStart && group.groupUid && onStartUpgrade && (
          <button
            type="button"
            onClick={() => onStartUpgrade(group.groupUid!, entry.item.id, isInstant, 'level')}
            className="inline-flex min-h-[38px] min-w-[68px] shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-gold-text)] transition-colors duration-150 hover:bg-[var(--accent-gold)] hover:text-[var(--text-on-accent)]"
            aria-label={
              isInstant
                ? `Upgrade one ${entry.item.name} to level ${group.level + 1}`
                : `Start upgrading ${entry.item.name} to level ${group.level + 1}`
            }
            title={
              isInstant
                ? `Mark one ${entry.item.name} upgraded to Lv ${group.level + 1}`
                : `Start upgrading ${entry.item.name} to Lv ${group.level + 1}`
            }
          >
            {isInstant ? (
              <>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Lv {group.level + 1}
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Start
              </>
            )}
          </button>
        )}
      </div>

      {/* Supercharge level badge & action for maxed superchargeable buildings */}
      {scUnlocked && scMax > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)]/60 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-helper-text)]/40 bg-[var(--accent-helper-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-helper-text)] tabular-nums">
              <Zap className="h-3 w-3" aria-hidden="true" />
              Supercharge {superchargeLevel} / {scMax}
            </span>
            {nextScRow && (
              <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {formatDuration(nextScRow.time, { maxParts: 2, showSeconds: false })}
              </span>
            )}
            {nextScCostEntries.map(([res, amt]) => (
              <ResourceBadge key={res} resource={res} amount={amt} compact />
            ))}
          </div>

          {canStartSupercharge && group.groupUid && onStartUpgrade && nextScRow && (
            <button
              type="button"
              onClick={() =>
                onStartUpgrade(group.groupUid!, entry.item.id, nextScRow.time === 0, 'supercharge')
              }
              className="inline-flex min-h-[34px] shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border border-[var(--accent-helper-text)]/50 bg-[var(--accent-helper-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-helper-text)] transition-colors hover:bg-[var(--accent-helper-text)] hover:text-[var(--bg-canvas)]"
              aria-label={`Supercharge ${entry.item.name} to supercharge level ${superchargeLevel + 1}`}
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              Supercharge
            </button>
          )}
        </div>
      )}
    </div>
  );
}
