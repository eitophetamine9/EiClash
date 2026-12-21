import { memo, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  FlaskConical,
  Hammer,
  PawPrint,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  formatDuration,
  getItem,
  getLevel,
  type Dataset,
  type DiscountConfig,
  type DiscountSelection,
  type Village,
  type VillageProgress,
  type VillageType,
} from '@eiclashtracker/core';
import { getItemAssetUrl } from '../assets';
import {
  loadPlanQueue,
  savePlanQueue,
  simulateTimeline,
  suggestQuickQueue,
  type PlannedUpgradeStep,
  type TimelineBar,
  type TimelineLane,
} from '../planner';
import { GameAsset } from './GameAsset';
import { ResourceBadge, sortResourceEntries } from './ResourceBadge';

interface TimelinePlannerProps {
  village: Village;
  progress: VillageProgress;
  dataset: Dataset;
  discounts: DiscountConfig;
  discountSelection: DiscountSelection;
  villageType: VillageType;
  now: number;
}

interface PickerOption {
  key: string;
  groupUid?: string;
  itemId: number;
  label: string;
  fromLevel: number;
  toLevel: number;
  queue: string;
}

function formatShortTimestamp(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function laneIcon(queue: TimelineLane['queue']) {
  if (queue === 'lab') {
    return <FlaskConical className="h-3.5 w-3.5 text-[var(--accent-elixir)]" aria-hidden="true" />;
  }
  if (queue === 'pet') {
    return <PawPrint className="h-3.5 w-3.5 text-[var(--accent-dark-elixir)]" aria-hidden="true" />;
  }
  return <Hammer className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />;
}

function barClasses(bar: TimelineBar): string {
  if (bar.isActive) {
    if (bar.queue === 'lab') {
      return 'border-[var(--accent-elixir)]/70 bg-[var(--accent-elixir-soft)] text-[var(--accent-elixir-text)]';
    }
    if (bar.queue === 'pet') {
      return 'border-[var(--accent-dark-elixir)]/70 bg-[var(--accent-dark-elixir-soft)] text-[var(--accent-dark-elixir-text)]';
    }
    return 'border-[var(--border-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)]';
  }
  if (bar.queue === 'lab') {
    return 'border-dashed border-[var(--accent-elixir)]/60 bg-[var(--bg-surface)] text-[var(--text-primary)]';
  }
  if (bar.queue === 'pet') {
    return 'border-dashed border-[var(--accent-dark-elixir)]/60 bg-[var(--bg-surface)] text-[var(--text-primary)]';
  }
  return 'border-dashed border-[var(--border-gold)] bg-[var(--bg-surface)] text-[var(--text-primary)]';
}

export const TimelinePlanner = memo(function TimelinePlanner({
  village,
  progress,
  dataset,
  discounts,
  discountSelection,
  villageType,
  now,
}: TimelinePlannerProps) {
  const [steps, setSteps] = useState<PlannedUpgradeStep[]>(() =>
    loadPlanQueue(village.id, villageType),
  );
  const [selectedOptionKey, setSelectedOptionKey] = useState<string>('');

  // Reload persisted plan when switching villages or Home <-> Builder Base
  useEffect(() => {
    setSteps(loadPlanQueue(village.id, villageType));
    setSelectedOptionKey('');
  }, [village.id, villageType]);

  // Persist changes to localStorage
  useEffect(() => {
    savePlanQueue(village.id, villageType, steps);
  }, [village.id, villageType, steps]);

  const pickerOptions = useMemo<PickerOption[]>(() => {
    const list: PickerOption[] = [];
    for (const entry of progress.items) {
      const item = entry.item;
      if (item.category === 'wall' || item.category === 'equipment') continue;
      if (item.queue !== 'builder' && item.queue !== 'lab' && item.queue !== 'pet') continue;

      // Pick lowest-level group that isn't maxed so the picker stays clean & readable
      const candidateGroup = entry.groups
        .filter((g) => !g.unbuilt && g.level < g.targetMax)
        .sort((a, b) => a.level - b.level)[0];
      if (!candidateGroup) continue;

      const nextRow = getLevel(item, candidateGroup.level + 1);
      if (!nextRow || nextRow.time <= 0) continue;

      const qLabel =
        item.queue === 'lab'
          ? villageType === 'builderBase'
            ? 'Star Lab'
            : 'Lab'
          : item.queue === 'pet'
            ? 'Pet'
            : 'Builder';

      list.push({
        key: `${item.id}:${candidateGroup.level + 1}`,
        groupUid: candidateGroup.groupUid,
        itemId: item.id,
        label: `${item.name} (Lv ${candidateGroup.level} → ${candidateGroup.level + 1}) · ${qLabel} · ${formatDuration(nextRow.time, { maxParts: 2, showSeconds: false })}`,
        fromLevel: candidateGroup.level,
        toLevel: candidateGroup.level + 1,
        queue: qLabel,
      });
    }
    return list.sort((a, b) => a.label.localeCompare(b.label));
  }, [progress.items, villageType]);

  const simulation = useMemo(
    () =>
      simulateTimeline(village, steps, {
        dataset,
        discounts,
        discountSelection,
        now,
        villageType,
      }),
    [village, steps, dataset, discounts, discountSelection, now, villageType],
  );

  const totalSpanMs = Math.max(1, simulation.finishAtMs - simulation.now);
  const queuedCostEntries = sortResourceEntries(simulation.totalCost);

  const visibleLanes = simulation.lanes.filter(
    (lane) => lane.queue !== 'pet' || lane.bars.length > 0 || progress.times.petSec > 0,
  );

  const handleAddStep = () => {
    const key = selectedOptionKey || pickerOptions[0]?.key;
    const opt = pickerOptions.find((o) => o.key === key);
    if (!opt) return;
    const newStep: PlannedUpgradeStep = {
      id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      groupUid: opt.groupUid,
      itemId: opt.itemId,
      village: villageType,
      kind: 'level',
      fromLevel: opt.fromLevel,
      toLevel: opt.toLevel,
    };
    setSteps((prev) => [...prev, newStep]);
  };

  const handleAutoPlan = () => {
    const suggested = suggestQuickQueue(village, progress, { dataset, count: 6 });
    setSteps(suggested);
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    setSteps((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      if (moved) copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleRemove = (id: string) => {
    setSteps((prev) => prev.filter((s) => s.id !== id));
  };

  const handleClear = () => {
    setSteps([]);
  };

  const axisMidMs = simulation.now + totalSpanMs / 2;

  return (
    <section
      id="section-planner"
      aria-label="Builder and Lab timeline planner"
      className="animate-panel-enter space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-6"
    >
      {/* Header + Makespan summary + Quick actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <CalendarClock
            className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <div>
            <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Timeline planner
            </h3>
            <p className="text-xs text-[var(--text-secondary)] tabular-nums">
              {simulation.makespanSec > 0 ? (
                <>
                  Total makespan{' '}
                  <span className="font-semibold text-[var(--accent-gold-text)]">
                    {formatDuration(simulation.makespanSec, { maxParts: 2, showSeconds: false })}
                  </span>{' '}
                  · Finishes {formatShortTimestamp(simulation.finishAtMs)}
                </>
              ) : (
                'Queue upcoming upgrades to simulate your builder & lab schedule with active discounts.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAutoPlan}
            disabled={pickerOptions.length === 0}
            className="press-scale inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-gold-text)] transition-colors hover:bg-[var(--accent-gold)] hover:text-[var(--text-on-accent)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Auto-plan next 6
          </button>
          {steps.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--status-danger)]/50 hover:text-[var(--status-danger-text)]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear queue
            </button>
          )}
        </div>
      </div>

      {/* Queued cost summary */}
      {queuedCostEntries.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)]/80 bg-[var(--bg-surface-sunken)] px-3.5 py-2.5 text-xs">
          <span className="font-semibold text-[var(--text-secondary)]">Queued cost:</span>
          {queuedCostEntries.map(([res, amt]) => (
            <ResourceBadge key={res} resource={res} amount={amt} compact />
          ))}
        </div>
      )}

      {/* Visual lane timeline — Desktop horizontal tracks */}
      <div className="hidden space-y-2.5 sm:block">
        {simulation.makespanSec > 0 && (
          <div className="grid grid-cols-[136px_1fr] items-center gap-3 px-1 text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
            <span>Lane</span>
            <div className="flex items-center justify-between">
              <span>Now</span>
              <span>{formatShortTimestamp(axisMidMs)}</span>
              <span>{formatShortTimestamp(simulation.finishAtMs)}</span>
            </div>
          </div>
        )}

        {visibleLanes.map((lane) => (
          <div
            key={lane.id}
            className="grid grid-cols-[136px_1fr] items-center gap-3 rounded-xl border border-[var(--border-subtle)]/80 bg-[var(--bg-surface-sunken)] p-2.5"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                {laneIcon(lane.queue)}
                <span className="truncate">{lane.label}</span>
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                {lane.bars.length === 0
                  ? 'Idle'
                  : `Free ${formatShortTimestamp(lane.freeAtMs)}`}
              </div>
            </div>

            <div className="relative h-11 w-full overflow-hidden rounded-lg bg-[var(--bg-surface)]/70 ring-1 ring-inset ring-[var(--border-subtle)]/60">
              {lane.bars.length === 0 ? (
                <div className="flex h-full items-center px-3 text-[11px] text-[var(--text-muted)]">
                  Available now
                </div>
              ) : (
                lane.bars.map((bar) => {
                  const leftPct = Math.max(
                    0,
                    Math.min(100, ((bar.startMs - simulation.now) / totalSpanMs) * 100),
                  );
                  const widthPct = Math.max(
                    4,
                    Math.min(100 - leftPct, ((bar.endMs - bar.startMs) / totalSpanMs) * 100),
                  );
                  const item = getItem(dataset, bar.itemId);
                  const spriteUrl = item
                    ? getItemAssetUrl(item, { level: Math.max(1, bar.toLevel) })
                    : null;

                  return (
                    <div
                      key={bar.id}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      title={`${bar.itemName} Lv ${bar.fromLevel} → ${bar.toLevel} (${bar.isActive ? 'Running' : 'Planned'}) · ${formatShortTimestamp(bar.startMs)} → ${formatShortTimestamp(bar.endMs)}`}
                      className={`absolute top-1 bottom-1 flex items-center gap-1.5 overflow-hidden rounded-md border px-2 text-xs font-semibold shadow-xs ${barClasses(bar)}`}
                    >
                      <GameAsset
                        src={spriteUrl}
                        alt={bar.itemName}
                        width={22}
                        height={22}
                        category={bar.category}
                        decorative
                      />
                      <span className="truncate">{bar.itemName}</span>
                      <span className="shrink-0 text-[10px] opacity-80 tabular-nums">
                        Lv {bar.toLevel}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Visual lane timeline — Mobile stacked lane cards */}
      <div className="space-y-2.5 sm:hidden">
        {visibleLanes.map((lane) => (
          <div
            key={lane.id}
            className="rounded-xl border border-[var(--border-subtle)]/80 bg-[var(--bg-surface-sunken)] p-3"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                {laneIcon(lane.queue)}
                {lane.label}
              </span>
              <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {lane.bars.length === 0 ? 'Idle' : `Free ${formatShortTimestamp(lane.freeAtMs)}`}
              </span>
            </div>

            {lane.bars.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {lane.bars.map((bar) => {
                  const item = getItem(dataset, bar.itemId);
                  const spriteUrl = item
                    ? getItemAssetUrl(item, { level: Math.max(1, bar.toLevel) })
                    : null;
                  return (
                    <div
                      key={bar.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${barClasses(bar)}`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <GameAsset
                          src={spriteUrl}
                          alt={bar.itemName}
                          width={24}
                          height={24}
                          category={bar.category}
                          decorative
                        />
                        <div className="min-w-0">
                          <div className="truncate font-semibold">
                            {bar.itemName} Lv {bar.fromLevel}→{bar.toLevel}
                          </div>
                          <div className="text-[10px] opacity-80 tabular-nums">
                            {bar.isActive ? 'Running' : 'Planned'} ·{' '}
                            {formatDuration(bar.durationSec, { maxParts: 2, showSeconds: false })}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 text-[10px] opacity-85 tabular-nums">
                        {formatShortTimestamp(bar.endMs)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Queue editor: quick picker + ordered list */}
      <div className="space-y-3 border-t border-[var(--border-subtle)]/80 pt-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <select
            aria-label="Choose an upgrade to add to the planner queue"
            value={selectedOptionKey || pickerOptions[0]?.key || ''}
            onChange={(e) => setSelectedOptionKey(e.target.value)}
            disabled={pickerOptions.length === 0}
            className="min-h-[44px] min-w-0 flex-1 cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-gold)] focus:outline-none sm:min-h-[38px]"
          >
            {pickerOptions.length === 0 ? (
              <option value="">All trackable upgrades are maxed</option>
            ) : (
              pickerOptions.map((opt) => (
                <option
                  key={opt.key}
                  value={opt.key}
                  className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                >
                  {opt.label}
                </option>
              ))
            )}
          </select>

          <button
            type="button"
            onClick={handleAddStep}
            disabled={pickerOptions.length === 0}
            className="press-scale inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[38px]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add to queue
          </button>
        </div>

        {steps.length > 0 && (
          <ul className="divide-y divide-[var(--border-subtle)]/70 rounded-xl border border-[var(--border-subtle)]/80 bg-[var(--bg-surface-sunken)]">
            {steps.map((step, idx) => {
              const item = getItem(dataset, step.itemId);
              const bar = simulation.bars.find((b) => b.stepId === step.id);
              const spriteUrl = item
                ? getItemAssetUrl(item, { level: Math.max(1, step.toLevel) })
                : null;
              return (
                <li
                  key={step.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-5 shrink-0 text-center font-bold text-[var(--text-muted)] tabular-nums">
                      {idx + 1}
                    </span>
                    <GameAsset
                      src={spriteUrl}
                      alt={item?.name ?? `Item #${step.itemId}`}
                      width={26}
                      height={26}
                      category={item?.category}
                      decorative
                    />
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[var(--text-primary)]">
                        {item?.name ?? `Item #${step.itemId}`}{' '}
                        <span className="font-normal text-[var(--text-secondary)] tabular-nums">
                          Lv {step.fromLevel} → {step.toLevel}
                        </span>
                      </div>
                      {bar && (
                        <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {bar.laneLabel} ·{' '}
                          {formatDuration(bar.durationSec, { maxParts: 2, showSeconds: false })} ·
                          Ends {formatShortTimestamp(bar.endMs)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleMove(idx, -1)}
                      disabled={idx === 0}
                      className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--text-primary)] disabled:opacity-35 sm:h-8 sm:w-8"
                      aria-label={`Move ${item?.name ?? 'step'} up`}
                      title="Move up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(idx, 1)}
                      disabled={idx === steps.length - 1}
                      className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--text-primary)] disabled:opacity-35 sm:h-8 sm:w-8"
                      aria-label={`Move ${item?.name ?? 'step'} down`}
                      title="Move down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(step.id)}
                      className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--status-danger-text)] sm:h-8 sm:w-8"
                      aria-label={`Remove ${item?.name ?? 'step'} from queue`}
                      title="Remove"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
});
