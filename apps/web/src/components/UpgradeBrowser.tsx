import { useMemo, useState } from 'react';
import { CheckCircle2, Play, Plus, Search } from 'lucide-react';
import {
  formatDuration,
  getLevel,
  type Category,
  type ItemGroupProgress,
  type ItemProgress,
} from '@eiclashtracker/core';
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
  onStartUpgrade: (groupUid: string, itemId: number, instant: boolean) => void;
}

export function UpgradeBrowser({
  items,
  selectedCategory,
  onSelectCategory,
  onStartUpgrade,
}: UpgradeBrowserProps) {
  const [search, setSearch] = useState('');
  const [hideMaxed, setHideMaxed] = useState(false);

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
        // Put items with remaining upgrades first, then alphabetical
        const aRem = a.remainingUpgrades > 0 ? 0 : 1;
        const bRem = b.remainingUpgrades > 0 ? 0 : 1;
        if (aRem !== bRem) return aRem - bRem;
        return a.item.name.localeCompare(b.item.name);
      });
  }, [items, selectedCategory, hideMaxed, search]);

  return (
    <section aria-label="Village upgrades browser" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h3 className="font-display text-lg font-semibold text-[#F4EFE7]">
          Upgrade checklist
          <span className="ml-2 text-sm font-normal text-[#B5AA9C] tabular-nums">
            ({filtered.length} items)
          </span>
        </h3>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-56 sm:flex-initial">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-[#8E8478]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter items..."
              aria-label="Filter items by name"
              className="w-full rounded-lg border border-[#38312B] bg-[#211D19] py-1.5 pr-3 pl-8 text-sm text-[#F4EFE7] placeholder-[#7B7268] focus:border-[#E8AA2C] focus:outline-none"
            />
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#38312B] bg-[#211D19] px-3 py-1.5 text-xs font-medium text-[#D6CEC2] select-none">
            <input
              type="checkbox"
              checked={hideMaxed}
              onChange={(e) => setHideMaxed(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[#E8AA2C]"
            />
            Hide maxed
          </label>
        </div>
      </div>

      {/* Category tabs (horizontally scrollable on mobile) */}
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {TABS.filter((t) => t.id === 'all' || availableCategories.has(t.id)).map((tab) => {
          const active = selectedCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectCategory(tab.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#E8AA2C] font-semibold text-[#161311]'
                  : 'border border-[#38312B] bg-[#211D19] text-[#D6CEC2] hover:border-[#564B41] hover:text-[#F4EFE7]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#38312B] bg-[#211D19] px-4 py-8 text-center text-sm text-[#B5AA9C]">
          No items match the current filters.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((entry) => {
            const maxed = entry.remainingUpgrades === 0;
            const resources = sortResourceEntries(entry.remainingCost);
            return (
              <div
                key={entry.item.id}
                className="flex flex-col justify-between rounded-xl border border-[#38312B] bg-[#211D19] p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-display text-base font-semibold text-[#F4EFE7]">
                          {entry.item.name}
                        </h4>
                        {maxed && (
                          <span className="inline-flex items-center gap-1 rounded bg-[#34C782]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#7AE2AE]">
                            <CheckCircle2 className="h-3 w-3" />
                            Maxed
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#8E8478] tabular-nums">
                        TH max Lv {entry.targetMax}
                        {entry.expectedCount > 1 && ` · ${entry.ownedCount}/${entry.expectedCount} built`}
                      </p>
                    </div>

                    {!maxed && (
                      <div className="text-right text-xs text-[#B5AA9C] tabular-nums">
                        <div className="font-medium text-[#F4EFE7]">
                          {entry.remainingUpgrades} {entry.remainingUpgrades === 1 ? 'upgrade' : 'upgrades'}
                        </div>
                        {entry.remainingTimeSec > 0 && (
                          <div className="text-[#8E8478]">
                            {formatDuration(entry.remainingTimeSec, { maxParts: 2, showSeconds: false })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Per-group rows */}
                  <div className="mt-3 space-y-1.5">
                    {entry.groups.map((g, idx) => (
                      <GroupRow
                        key={g.groupUid ?? `unbuilt-${idx}`}
                        entry={entry}
                        group={g}
                        onStartUpgrade={onStartUpgrade}
                      />
                    ))}
                  </div>
                </div>

                {/* Remaining item cost pills */}
                {resources.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#38312B]/70 pt-2.5">
                    {resources.map(([res, amt]) => (
                      <ResourceBadge key={res} resource={res} amount={amt} compact />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function GroupRow({
  entry,
  group,
  onStartUpgrade,
}: {
  entry: ItemProgress;
  group: ItemGroupProgress;
  onStartUpgrade: (groupUid: string, itemId: number, instant: boolean) => void;
}) {
  const nextRow = getLevel(entry.item, group.level + 1);
  const canStart =
    !group.unbuilt &&
    Boolean(group.groupUid) &&
    !group.activeUpgradeId &&
    group.level < group.targetMax &&
    Boolean(nextRow);
  const isInstant = Boolean(nextRow && nextRow.time === 0);
  const pct = group.targetMax > 0 ? Math.min(100, (group.level / group.targetMax) * 100) : 100;

  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-[#38312B]/70 bg-[#161311] px-2.5 py-1.5 text-xs">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
          {group.count > 1 && <span className="font-semibold text-[#E8AA2C]">{group.count}×</span>}
          {group.unbuilt ? (
            <span className="text-[#F7B166]">Not built yet (Lv 0 / {group.targetMax})</span>
          ) : (
            <span className="font-medium text-[#F4EFE7]">
              Lv {group.level} <span className="text-[#7B7268]">/ {group.targetMax}</span>
            </span>
          )}
          {group.upgradingTo !== undefined && (
            <span className="rounded bg-[#E8AA2C]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#F5CC6E]">
              Upgrading → {group.upgradingTo}
            </span>
          )}
          {!group.unbuilt && (
            <span className="text-[10px] text-[#7B7268]">{group.source}</span>
          )}
        </div>
        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[#2A2520]">
          <div
            className={`h-full rounded-full ${group.level >= group.targetMax ? 'bg-[#34C782]' : 'bg-[#E8AA2C]/80'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {canStart && group.groupUid && (
        <button
          type="button"
          onClick={() => onStartUpgrade(group.groupUid!, entry.item.id, isInstant)}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E8AA2C]/40 bg-[#E8AA2C]/10 px-2 py-1 text-[11px] font-medium text-[#F5CC6E] hover:bg-[#E8AA2C]/20"
          title={
            isInstant
              ? `Mark one ${entry.item.name} upgraded to Lv ${group.level + 1}`
              : `Start upgrading ${entry.item.name} to Lv ${group.level + 1}`
          }
        >
          {isInstant ? (
            <>
              <Plus className="h-3 w-3" />
              Lv {group.level + 1}
            </>
          ) : (
            <>
              <Play className="h-3 w-3" />
              Start
            </>
          )}
        </button>
      )}
    </div>
  );
}
