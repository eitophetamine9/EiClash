import { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  ClipboardCopy,
  ClipboardList,
  Clock,
  FlaskConical,
  Hammer,
  PawPrint,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  PLANNER_CATEGORY_ORDER,
  buildCustomPlanPreset,
  calculateCustomPlan,
  countBuilders,
  formatDuration,
  formatResource,
  getItemPlanBaseline,
  trackableItems,
  type Category,
  type Cost,
  type CustomPlanEntry,
  type CustomPlanKind,
  type CustomPlanPreset,
  type Dataset,
  type DiscountConfig,
  type DiscountSelection,
  type Village,
  type VillageType,
} from '@eiclashtracker/core';
import { getItemAssetUrl } from '../assets';
import { GameAsset } from './GameAsset';

interface CustomPlannerPanelProps {
  village: Village;
  dataset: Dataset;
  discounts: DiscountConfig;
  discountSelection: DiscountSelection;
  villageType: VillageType;
  now: number;
  onNotice?: (msg: string) => void;
}

type FilterCategory = Category | 'all' | 'supercharge';

const CATEGORY_LABELS: Record<FilterCategory, string> = {
  all: 'All',
  hero: 'Heroes',
  building: 'Buildings',
  equipment: 'Equipment',
  pet: 'Pets',
  troop: 'Troops',
  spell: 'Spells',
  siege: 'Sieges',
  trap: 'Traps',
  wall: 'Walls',
  townhall: 'Town Hall',
  helper: 'Helpers',
  guardian: 'Guardians',
  supercharge: 'Supercharges',
};

const RESOURCE_STYLE: Record<string, { label: string; dot: string }> = {
  Gold: { label: 'Gold', dot: '#f5b942' },
  Elixir: { label: 'Elixir', dot: '#d946ef' },
  'Dark Elixir': { label: 'Dark Elixir', dot: '#8b5cf6' },
  'Shiny Ore': { label: 'Shiny Ore', dot: '#38bdf8' },
  'Glowy Ore': { label: 'Glowy Ore', dot: '#c084fc' },
  'Starry Ore': { label: 'Starry Ore', dot: '#facc15' },
  'Builder Gold': { label: 'Builder Gold', dot: '#f59e0b' },
  'Builder Elixir': { label: 'Builder Elixir', dot: '#a855f7' },
};

function storageKey(villageId: string, villageType: VillageType): string {
  return `eiclash:custom-plan:v1:${villageId}:${villageType}`;
}

function loadSavedPlan(villageId: string, villageType: VillageType): CustomPlanEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(storageKey(villageId, villageType));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is CustomPlanEntry =>
        e &&
        typeof e === 'object' &&
        typeof e.id === 'string' &&
        typeof e.itemId === 'number' &&
        typeof e.fromLevel === 'number' &&
        typeof e.toLevel === 'number' &&
        typeof e.quantity === 'number',
    );
  } catch {
    return [];
  }
}

function savePlan(villageId: string, villageType: VillageType, entries: CustomPlanEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey(villageId, villageType), JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

function formatCostInline(cost: Cost): string {
  const parts = Object.entries(cost)
    .filter(([, amt]) => amt > 0)
    .map(([res, amt]) => `${formatResource(amt)} ${res}`);
  return parts.length > 0 ? parts.join(' + ') : 'Free';
}

interface DraftRow {
  fromLevel: number;
  toLevel: number;
  quantity: number;
}

export function CustomPlannerPanel({
  village,
  dataset,
  discounts,
  discountSelection,
  villageType,
  now,
  onNotice,
}: CustomPlannerPanelProps) {
  const [entries, setEntries] = useState<CustomPlanEntry[]>(() =>
    loadSavedPlan(village.id, villageType),
  );
  const [filterCat, setFilterCat] = useState<FilterCategory>('all');
  const [search, setSearch] = useState('');
  const [includeFutureTh, setIncludeFutureTh] = useState(false);
  const [useHelpers, setUseHelpers] = useState(true);
  const defaultBuilders = useMemo(() => countBuilders(village, villageType), [village, villageType]);
  const [builderOverride, setBuilderOverride] = useState<number>(defaultBuilders);
  const [drafts, setDrafts] = useState<Record<string, DraftRow>>({});
  const [copied, setCopied] = useState(false);

  // Keep plan synced when switching village or Home <-> Builder Base
  useEffect(() => {
    setEntries(loadSavedPlan(village.id, villageType));
    setDrafts({});
    setFilterCat('all');
    setSearch('');
  }, [village.id, villageType]);

  useEffect(() => {
    setBuilderOverride(defaultBuilders);
  }, [defaultBuilders]);

  useEffect(() => {
    savePlan(village.id, villageType, entries);
  }, [village.id, villageType, entries]);

  // Catalog items with real current-level baselines
  const catalog = useMemo(() => {
    const items = trackableItems(dataset, villageType);
    const out: {
      key: string;
      kind: CustomPlanKind;
      itemId: number;
      name: string;
      category: Category;
      minLevel: number;
      maxCap: number;
      maxCount: number;
      ownedCount: number;
      isUnfinishedAtHall: boolean;
      defaultTo: number;
    }[] = [];

    for (const item of items) {
      if (item.levels.length === 0) continue;
      const base = getItemPlanBaseline(village, dataset, item.id, villageType);
      if (!base) continue;

      const cap = includeFutureTh ? base.absoluteMax : base.maxLevelAtHall;
      if (cap > 0) {
        const defaultTo = Math.min(cap, Math.max(base.minLevel + 1, cap));
        out.push({
          key: `${item.id}:level`,
          kind: 'level',
          itemId: item.id,
          name: item.name,
          category: item.category,
          minLevel: base.minLevel,
          maxCap: cap,
          maxCount: base.maxCountAtHall,
          ownedCount: base.ownedCount,
          isUnfinishedAtHall: base.minLevel < base.maxLevelAtHall,
          defaultTo: base.minLevel < cap ? defaultTo : cap,
        });
      }

      if (item.supercharge?.levels && item.supercharge.levels.length > 0) {
        const scMax = item.supercharge.levels.length;
        out.push({
          key: `${item.id}:supercharge`,
          kind: 'supercharge',
          itemId: item.id,
          name: `${item.name} (Supercharge)`,
          category: item.category,
          minLevel: base.superchargeCurrent,
          maxCap: scMax,
          maxCount: base.maxCountAtHall,
          ownedCount: base.ownedCount,
          isUnfinishedAtHall: base.superchargeCurrent < scMax,
          defaultTo: scMax,
        });
      }
    }

    const catOrder = new Map(PLANNER_CATEGORY_ORDER.map((c, i) => [c, i]));
    return out.sort((a, b) => {
      const ca = catOrder.get(a.category) ?? 99;
      const cb = catOrder.get(b.category) ?? 99;
      if (ca !== cb) return ca - cb;
      return a.name.localeCompare(b.name);
    });
  }, [dataset, village, villageType, includeFutureTh]);

  const availableCategories = useMemo(() => {
    const cats = new Set<FilterCategory>(['all']);
    let hasSc = false;
    for (const c of catalog) {
      if (c.kind === 'supercharge') hasSc = true;
      else cats.add(c.category);
    }
    const ordered: FilterCategory[] = ['all'];
    for (const c of PLANNER_CATEGORY_ORDER) {
      if (cats.has(c)) ordered.push(c);
    }
    if (hasSc) ordered.push('supercharge');
    return ordered;
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((row) => {
      if (filterCat === 'supercharge') {
        if (row.kind !== 'supercharge') return false;
      } else if (filterCat !== 'all') {
        if (row.kind === 'supercharge' || row.category !== filterCat) return false;
      }
      if (!includeFutureTh && !row.isUnfinishedAtHall) return false;
      if (q && !row.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [catalog, filterCat, includeFutureTh, search]);

  const summary = useMemo(
    () =>
      calculateCustomPlan(entries, village, {
        dataset,
        discounts,
        discountSelection,
        villageType,
        useHelperSpeedup: useHelpers,
        builderCountOverride: builderOverride,
      }),
    [entries, village, dataset, discounts, discountSelection, villageType, useHelpers, builderOverride],
  );

  const existingByKey = useMemo(() => {
    const map = new Map<string, CustomPlanEntry>();
    for (const e of entries) map.set(`${e.itemId}:${e.kind}`, e);
    return map;
  }, [entries]);

  const getDraft = (row: (typeof catalog)[number]): DraftRow => {
    const existing = existingByKey.get(row.key);
    const saved = drafts[row.key];
    if (saved) return saved;
    if (existing) {
      return {
        fromLevel: existing.fromLevel,
        toLevel: existing.toLevel,
        quantity: existing.quantity,
      };
    }
    return {
      fromLevel: Math.min(row.minLevel, Math.max(0, row.maxCap - 1)),
      toLevel: row.defaultTo,
      quantity: Math.max(1, row.ownedCount || 1),
    };
  };

  const setDraftField = (
    row: (typeof catalog)[number],
    patch: Partial<DraftRow>,
  ) => {
    const cur = getDraft(row);
    const next: DraftRow = {
      fromLevel: Math.max(0, Math.min(row.maxCap - 1, patch.fromLevel ?? cur.fromLevel)),
      toLevel: Math.max(1, Math.min(row.maxCap, patch.toLevel ?? cur.toLevel)),
      quantity: Math.max(1, Math.min(Math.max(1, row.maxCount), patch.quantity ?? cur.quantity)),
    };
    if (next.toLevel <= next.fromLevel) {
      next.toLevel = Math.min(row.maxCap, next.fromLevel + 1);
    }
    setDrafts((prev) => ({ ...prev, [row.key]: next }));
  };

  const upsertPlanEntry = (row: (typeof catalog)[number]) => {
    const d = getDraft(row);
    if (d.toLevel <= d.fromLevel) return;
    const entry: CustomPlanEntry = {
      id: `plan-${row.itemId}-${row.kind}`,
      itemId: row.itemId,
      village: villageType,
      kind: row.kind,
      fromLevel: d.fromLevel,
      toLevel: d.toLevel,
      quantity: d.quantity,
    };
    setEntries((prev) => {
      const idx = prev.findIndex((p) => p.itemId === entry.itemId && p.kind === entry.kind);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = entry;
        return copy;
      }
      return [...prev, entry];
    });
  };

  const updatePlannedEntry = (id: string, patch: Partial<CustomPlanEntry>, maxCap: number) => {
    setEntries((prev) =>
      prev.map((e) => {
        if (e.id !== id) return e;
        const fromLevel = Math.max(0, Math.min(maxCap - 1, patch.fromLevel ?? e.fromLevel));
        let toLevel = Math.max(1, Math.min(maxCap, patch.toLevel ?? e.toLevel));
        if (toLevel <= fromLevel) toLevel = Math.min(maxCap, fromLevel + 1);
        const quantity = Math.max(1, Math.min(400, patch.quantity ?? e.quantity));
        return { ...e, fromLevel, toLevel, quantity };
      }),
    );
  };

  const removePlanEntry = (id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
  };

  const handleApplyPreset = (preset: CustomPlanPreset, label: string) => {
    const generated = buildCustomPlanPreset(village, dataset, villageType, preset);
    if (generated.length === 0) {
      onNotice?.(`Nothing left to add for "${label}" at your current hall level!`);
      return;
    }
    setEntries((prev) => {
      const map = new Map(prev.map((e) => [`${e.itemId}:${e.kind}`, e]));
      for (const g of generated) map.set(`${g.itemId}:${g.kind}`, g);
      return [...map.values()];
    });
    onNotice?.(`Added ${generated.length} upgrades from "${label}".`);
  };

  const handleCopySummary = async () => {
    if (summary.items.length === 0) return;
    const hallLabel =
      villageType === 'home'
        ? `TH${village.townHall.value}`
        : `BH${village.builderHall?.value ?? 1}`;
    const lines: string[] = [
      `EiClash Custom Upgrade Plan — ${village.name ?? village.id} (${hallLabel})`,
      `Planned upgrades: ${summary.totalSteps} steps (${summary.items.length} items)`,
      `Resources: ${formatCostInline(summary.totalCost)}`,
      `Builder time: ${formatDuration(summary.builderSec)} (est. ${formatDuration(summary.estimatedBuilderWallSec)} across ${summary.builderCount} builders)`,
    ];
    if (summary.labSec > 0) lines.push(`Lab time: ${formatDuration(summary.labSec)}`);
    if (summary.petSec > 0) lines.push(`Pet House time: ${formatDuration(summary.petSec)}`);
    lines.push('', 'Items:');
    for (const b of summary.items) {
      const qtyStr = b.entry.quantity > 1 ? ` ×${b.entry.quantity}` : '';
      const scStr = b.entry.kind === 'supercharge' ? ' [SC]' : '';
      lines.push(
        `- ${b.item.name}${scStr}${qtyStr}: Lv ${b.entry.fromLevel} → ${b.entry.toLevel} (${formatCostInline(b.cost)} · ${formatDuration(b.timeSec)})`,
      );
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      onNotice?.('Could not copy to clipboard in this browser.');
    }
  };

  const resourceEntries = Object.entries(summary.totalCost).filter(([, amt]) => amt > 0);
  const finishDate =
    summary.estimatedWallSec > 0
      ? new Date(now + summary.estimatedWallSec * 1000).toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      : null;

  const presets: { id: CustomPlanPreset; label: string }[] =
    villageType === 'home'
      ? [
          { id: 'heroes_plus_1', label: 'All Heroes +1' },
          { id: 'core_offense', label: 'Core Offense' },
          { id: 'core_defenses', label: 'Core Defenses' },
          { id: 'pets_plus_1', label: 'All Pets +1' },
          { id: 'equipment_breakpoints', label: 'Gear Breakpoints' },
        ]
      : [
          { id: 'heroes_plus_1', label: 'BB Heroes +1' },
          { id: 'core_offense', label: 'Core Offense' },
          { id: 'core_defenses', label: 'Core Defenses' },
        ];

  return (
    <section
      aria-label="Custom Upgrade Planner"
      className="animate-panel-enter space-y-5"
    >
      {/* Header + Live Totals Summary */}
      <div className="rounded-2xl border border-[var(--border-gold)]/45 bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)] ring-1 ring-[var(--border-gold)]">
              <ClipboardList className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-[var(--text-primary)] sm:text-lg">
                Custom Upgrade Planner
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Pick any buildings, heroes, equipment, pets, troops, or spells to calculate exact
                resources and time — independent of your main tracker.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)]">
              <Hammer className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
              <span>Builders</span>
              <select
                aria-label="Number of builders for plan estimate"
                value={builderOverride}
                onChange={(e) => setBuilderOverride(Number(e.target.value))}
                className="cursor-pointer bg-transparent font-bold text-[var(--text-primary)] focus:outline-none"
              >
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n} value={n} className="bg-[var(--bg-surface)]">
                    {n}
                  </option>
                ))}
              </select>
            </label>

            {villageType === 'home' && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={useHelpers}
                  onChange={(e) => setUseHelpers(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--accent-gold)]"
                />
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-helper-text)]" aria-hidden="true" />
                <span>Include Helpers</span>
              </label>
            )}

            {entries.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopySummary()}
                  className="press-scale inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-gold-text)] hover:bg-[var(--accent-gold)] hover:text-[var(--text-on-accent)]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy Plan
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setEntries([])}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-muted)] hover:border-[var(--status-danger)]/50 hover:text-[var(--status-danger-text)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear
                </button>
              </>
            )}
          </div>
        </div>

        {/* Live KPI Strip */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
              <span>Builder Time</span>
              <Hammer className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
            </div>
            <div className="mt-1 font-display text-lg font-bold text-[var(--text-primary)] tabular-nums">
              {summary.builderSec > 0 ? formatDuration(summary.estimatedBuilderWallSec) : '0m'}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
              {formatDuration(summary.builderSec)} raw ÷ {summary.builderCount} builders
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
              <span>{villageType === 'builderBase' ? 'Star Lab Time' : 'Laboratory Time'}</span>
              <FlaskConical className="h-3.5 w-3.5 text-fuchsia-400" aria-hidden="true" />
            </div>
            <div className="mt-1 font-display text-lg font-bold text-[var(--text-primary)] tabular-nums">
              {summary.labSec > 0 ? formatDuration(summary.estimatedLabWallSec) : '0m'}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
              {summary.labDailySavedSec > 0
                ? `${formatDuration(summary.labSec)} before Lab Assistant`
                : 'Single lab queue'}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
              <span>Pet House Time</span>
              <PawPrint className="h-3.5 w-3.5 text-purple-400" aria-hidden="true" />
            </div>
            <div className="mt-1 font-display text-lg font-bold text-[var(--text-primary)] tabular-nums">
              {summary.petSec > 0 ? formatDuration(summary.petSec) : '0m'}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
              {summary.totalSteps} planned {summary.totalSteps === 1 ? 'upgrade' : 'upgrades'}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-gold)]/45 bg-[var(--accent-gold-soft)] p-3">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--accent-gold-text)]">
              <span>Estimated Finish</span>
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <div className="mt-1 font-display text-lg font-bold text-[var(--text-primary)] tabular-nums">
              {summary.estimatedWallSec > 0 ? formatDuration(summary.estimatedWallSec) : 'Add items'}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
              {finishDate ? `Est. ${finishDate}` : 'Pick upgrades below'}
              {summary.savedTimeSec > 0 ? ` · Saved ${formatDuration(summary.savedTimeSec)}` : ''}
            </div>
          </div>
        </div>

        {/* Resource Totals Strip */}
        {resourceEntries.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {resourceEntries.map(([res, amt]) => {
              const meta = RESOURCE_STYLE[res] ?? { label: res, dot: '#f5b942' };
              const savedAmt = summary.savedCost[res] ?? 0;
              return (
                <div
                  key={res}
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-1.5 text-xs"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: meta.dot }}
                    aria-hidden="true"
                  />
                  <span className="text-[var(--text-secondary)]">{meta.label}:</span>
                  <strong className="font-display font-bold text-[var(--text-primary)] tabular-nums">
                    {formatResource(amt)}
                  </strong>
                  {savedAmt > 0 && (
                    <span className="text-[10.5px] font-semibold text-[var(--status-success-text)] tabular-nums">
                      (-{formatResource(savedAmt)})
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Two-Column Planner Body */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Item Catalog Picker */}
        <div className="space-y-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
              1. Pick Upgrades to Plan
            </h3>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={includeFutureTh}
                onChange={(e) => setIncludeFutureTh(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--accent-gold)]"
              />
              <span>Include maxed / future TH levels</span>
            </label>
          </div>

          {/* Quick-Add Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">Quick add:</span>
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleApplyPreset(p.id, p.label)}
                className="cursor-pointer rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-gold)] hover:text-[var(--accent-gold-text)]"
              >
                + {p.label}
              </button>
            ))}
          </div>

          {/* Search + Category Filter Pills */}
          <div className="space-y-2.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search buildings, heroes, equipment, pets, troops, spells…"
                aria-label="Search upgrades to plan"
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] py-1.5 pr-3 pl-9 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-gold)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {availableCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilterCat(cat)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    filterCat === cat
                      ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                      : 'border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          </div>

          {/* Catalog Items List */}
          <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
            {filteredCatalog.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                No matching upgrades found. Try clearing your search or enabling{' '}
                <strong>Include maxed / future TH levels</strong>.
              </div>
            ) : (
              filteredCatalog.slice(0, 80).map((row) => {
                const item = dataset.items[String(row.itemId)];
                if (!item) return null;
                const d = getDraft(row);
                const isAdded = existingByKey.has(row.key);
                const spriteUrl = getItemAssetUrl(item, {
                  level: Math.max(1, d.toLevel),
                  variant: item.category === 'hero' ? 'portrait' : 'icon',
                });

                return (
                  <div
                    key={row.key}
                    className={`flex flex-col gap-2.5 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between ${
                      isAdded
                        ? 'border-[var(--border-gold)] bg-[var(--accent-gold-soft)]/45'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <GameAsset
                        src={spriteUrl}
                        alt={row.name}
                        width={40}
                        height={40}
                        category={item.category}
                        pedestal={item.category !== 'hero'}
                        heroPedestal={item.category === 'hero'}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-[var(--text-primary)]">
                            {row.name}
                          </span>
                          {row.kind === 'supercharge' && (
                            <Zap className="h-3 w-3 shrink-0 text-[var(--accent-helper-text)]" />
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          Current Lv {row.minLevel} · Max Lv {row.maxCap}
                          {row.maxCount > 1 ? ` · ${row.ownedCount}/${row.maxCount} built` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-secondary)]">
                        <span>Lv</span>
                        <input
                          type="number"
                          min={0}
                          max={Math.max(0, row.maxCap - 1)}
                          value={d.fromLevel}
                          aria-label={`${row.name} from level`}
                          onChange={(e) =>
                            setDraftField(row, { fromLevel: Number(e.target.value) })
                          }
                          className="w-10 bg-transparent text-center font-bold text-[var(--text-primary)] tabular-nums focus:outline-none"
                        />
                        <span>→</span>
                        <input
                          type="number"
                          min={1}
                          max={row.maxCap}
                          value={d.toLevel}
                          aria-label={`${row.name} target level`}
                          onChange={(e) => setDraftField(row, { toLevel: Number(e.target.value) })}
                          className="w-10 bg-transparent text-center font-bold text-[var(--accent-gold-text)] tabular-nums focus:outline-none"
                        />
                      </label>

                      {row.maxCount > 1 && (
                        <label className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-secondary)]">
                          <span>×</span>
                          <input
                            type="number"
                            min={1}
                            max={row.maxCount}
                            value={d.quantity}
                            aria-label={`${row.name} quantity`}
                            onChange={(e) =>
                              setDraftField(row, { quantity: Number(e.target.value) })
                            }
                            className="w-9 bg-transparent text-center font-bold text-[var(--text-primary)] tabular-nums focus:outline-none"
                          />
                        </label>
                      )}

                      <button
                        type="button"
                        onClick={() => upsertPlanEntry(row)}
                        className={`press-scale inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                          isAdded
                            ? 'border border-[var(--border-gold)] bg-[var(--bg-surface)] text-[var(--accent-gold-text)] hover:bg-[var(--accent-gold)] hover:text-[var(--text-on-accent)]'
                            : 'bg-[var(--accent-gold)] text-[var(--text-on-accent)] hover:bg-[var(--accent-gold-hover)]'
                        }`}
                      >
                        {isAdded ? (
                          <>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Update
                          </>
                        ) : (
                          <>
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            Add
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: My Planned Upgrades Breakdown */}
        <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
              2. My Custom Plan ({summary.items.length})
            </h3>
            <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {summary.totalSteps} total steps
            </span>
          </div>

          {summary.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-4 py-12 text-center">
              <Clock className="h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Your custom plan is empty
              </p>
              <p className="max-w-xs text-[11px] text-[var(--text-muted)]">
                Pick any buildings, heroes, equipment, pets, or troops on the left — or tap a
                Quick Add preset — to see exact resource &amp; builder time totals.
              </p>
            </div>
          ) : (
            <div className="max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
              {summary.items.map((b) => {
                const maxCap =
                  b.entry.kind === 'supercharge'
                    ? (b.item.supercharge?.levels?.length ?? 1)
                    : b.item.levels[b.item.levels.length - 1]?.level ?? b.entry.toLevel;
                const spriteUrl = getItemAssetUrl(b.item, {
                  level: Math.max(1, b.entry.toLevel),
                  variant: b.item.category === 'hero' ? 'portrait' : 'icon',
                });

                return (
                  <div
                    key={b.entry.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <GameAsset
                          src={spriteUrl}
                          alt={b.item.name}
                          width={36}
                          height={36}
                          category={b.item.category}
                          pedestal={b.item.category !== 'hero'}
                          heroPedestal={b.item.category === 'hero'}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                            {b.item.name}
                            {b.entry.kind === 'supercharge' ? ' (SC)' : ''}
                            {b.entry.quantity > 1 ? ` ×${b.entry.quantity}` : ''}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                            Lv {b.entry.fromLevel} → {b.entry.toLevel} ·{' '}
                            {b.timeSec > 0 ? formatDuration(b.timeSec) : 'Instant'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => removePlanEntry(b.entry.id)}
                        aria-label={`Remove ${b.item.name} from plan`}
                        className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-surface-raised)] hover:text-[var(--status-danger-text)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 pt-2">
                      <span className="text-[11px] font-semibold text-[var(--accent-gold-text)] tabular-nums">
                        {formatCostInline(b.cost)}
                      </span>
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            updatePlannedEntry(
                              b.entry.id,
                              { toLevel: Math.max(b.entry.fromLevel + 1, b.entry.toLevel - 1) },
                              maxCap,
                            )
                          }
                          disabled={b.entry.toLevel <= b.entry.fromLevel + 1}
                          className="h-6 w-6 cursor-pointer rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-[var(--text-primary)] disabled:opacity-40"
                          title="Decrease target level"
                        >
                          -
                        </button>
                        <span className="min-w-[3.5rem] text-center font-semibold text-[var(--text-secondary)] tabular-nums">
                          To Lv {b.entry.toLevel}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updatePlannedEntry(
                              b.entry.id,
                              { toLevel: Math.min(maxCap, b.entry.toLevel + 1) },
                              maxCap,
                            )
                          }
                          disabled={b.entry.toLevel >= maxCap}
                          className="h-6 w-6 cursor-pointer rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-bold text-[var(--text-primary)] disabled:opacity-40"
                          title="Increase target level"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
