import { Clock, FlaskConical, Hammer, PawPrint } from 'lucide-react';
import {
  formatDuration,
  formatPercent,
  type Category,
  type VillageProgress,
} from '@eiclashtracker/core';
import { ResourceBadge, sortResourceEntries } from './ResourceBadge';

const CATEGORY_LABELS: Partial<Record<Category, string>> = {
  building: 'Buildings',
  trap: 'Traps',
  wall: 'Walls',
  hero: 'Heroes',
  troop: 'Troops',
  spell: 'Spells',
  siege: 'Siege',
  pet: 'Pets',
  equipment: 'Equipment',
};

const DISPLAY_CATEGORIES: Category[] = [
  'building',
  'trap',
  'wall',
  'hero',
  'troop',
  'spell',
  'siege',
  'pet',
  'equipment',
];

interface ProgressOverviewProps {
  progress: VillageProgress;
  maxHall: number;
  selectedHall: number;
  onSelectHall: (hall: number) => void;
  selectedCategory: Category | 'all';
  onSelectCategory: (cat: Category) => void;
}

export function ProgressOverview({
  progress,
  maxHall,
  selectedHall,
  onSelectHall,
  selectedCategory,
  onSelectCategory,
}: ProgressOverviewProps) {
  const resources = sortResourceEntries(progress.remainingCost);
  const halls = Array.from({ length: maxHall }, (_, i) => i + 1);

  return (
    <section
      aria-label="Town Hall progress overview"
      className="rounded-xl border border-[#38312B] bg-[#211D19] p-4 sm:p-6"
    >
      {/* Top row: Town Hall emblem + overall progress + target TH selector */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex h-13 w-13 shrink-0 flex-col items-center justify-center rounded-xl border border-[#E8AA2C]/40 bg-[#E8AA2C]/12 text-[#F5CC6E]">
            <span className="text-[10px] font-medium leading-none text-[#D6AE58]">TH</span>
            <span className="font-display text-2xl font-bold leading-tight tabular-nums">
              {progress.currentHall}
            </span>
          </div>
          <div>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h2 className="font-display text-xl font-bold text-[#F4EFE7] sm:text-2xl">
                Town Hall {progress.targetHall} progress
              </h2>
              <span className="font-display text-lg font-semibold text-[#E8AA2C] tabular-nums">
                {formatPercent(progress.percent)}
              </span>
            </div>
            <p className="text-sm text-[#B5AA9C] tabular-nums">
              {progress.remainingUpgrades.toLocaleString('en-US')} upgrades remaining
              {progress.inProgressCount > 0 && (
                <span className="text-[#E8AA2C]"> ({progress.inProgressCount} running now)</span>
              )}
              <span className="text-[#7B7268]">
                {' '}
                — {progress.completedLevels.toLocaleString('en-US')} / {progress.totalLevels.toLocaleString('en-US')} levels
              </span>
            </p>
          </div>
        </div>

        {/* Target Town Hall selector */}
        <label className="flex items-center gap-2 self-start rounded-lg border border-[#38312B] bg-[#161311] px-3 py-1.5 text-xs text-[#B5AA9C] sm:self-auto">
          <span>Target</span>
          <select
            aria-label="Target Town Hall level"
            value={selectedHall}
            onChange={(e) => onSelectHall(Number(e.target.value))}
            className="bg-transparent font-display text-sm font-semibold text-[#F4EFE7] focus:outline-none"
          >
            {halls.map((h) => (
              <option key={h} value={h} className="bg-[#211D19] text-[#F4EFE7]">
                TH {h}
                {h === progress.currentHall ? ' (Current)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Main completion bar */}
      <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[#161311]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#D89B22] via-[#E8AA2C] to-[#F5CC6E] transition-all duration-300"
          style={{ width: `${Math.min(100, Math.max(0, progress.percent))}%` }}
        />
      </div>

      {/* Remaining Costs + Remaining Times */}
      <div className="mt-5 grid gap-4 lg:grid-cols-12">
        {/* Costs by resource */}
        <div className="rounded-lg border border-[#38312B] bg-[#161311] p-3.5 lg:col-span-7">
          <div className="text-xs font-medium text-[#B5AA9C]">Remaining cost by resource</div>
          {resources.length === 0 ? (
            <p className="mt-2 text-sm font-medium text-[#34C782]">
              All tracked upgrades for TH {progress.targetHall} are maxed!
            </p>
          ) : (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {resources.map(([resource, amount]) => (
                <ResourceBadge key={resource} resource={resource} amount={amount} />
              ))}
            </div>
          )}
        </div>

        {/* Remaining Times */}
        <div className="rounded-lg border border-[#38312B] bg-[#161311] p-3.5 lg:col-span-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#B5AA9C]">
            <span>Remaining upgrade time</span>
            <span className="inline-flex items-center gap-1 text-[#9E9386]">
              <Clock className="h-3.5 w-3.5" />
              {progress.times.builderCount} {progress.times.builderCount === 1 ? 'builder' : 'builders'}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
            <div>
              <div className="flex items-center gap-1 text-xs text-[#B5AA9C]">
                <Hammer className="h-3.5 w-3.5 text-[#E8AA2C]" />
                Builders (est.)
              </div>
              <div className="mt-0.5 font-display text-base font-semibold text-[#F4EFE7] tabular-nums">
                {formatDuration(progress.times.builderEstimatedSec, { maxParts: 2, showSeconds: false })}
              </div>
              <div className="text-[11px] text-[#8E8478] tabular-nums">
                {formatDuration(progress.times.builderSec, { maxParts: 2, showSeconds: false })} total
              </div>
            </div>

            <div>
              <div className="flex items-center gap-1 text-xs text-[#B5AA9C]">
                <FlaskConical className="h-3.5 w-3.5 text-[#D157E8]" />
                Laboratory
              </div>
              <div className="mt-0.5 font-display text-base font-semibold text-[#F4EFE7] tabular-nums">
                {formatDuration(progress.times.labSec, { maxParts: 2, showSeconds: false })}
              </div>
              <div className="text-[11px] text-[#8E8478]">1 slot</div>
            </div>

            {progress.times.petSec > 0 && (
              <div>
                <div className="flex items-center gap-1 text-xs text-[#B5AA9C]">
                  <PawPrint className="h-3.5 w-3.5 text-[#8A7CFF]" />
                  Pet House
                </div>
                <div className="mt-0.5 font-display text-base font-semibold text-[#F4EFE7] tabular-nums">
                  {formatDuration(progress.times.petSec, { maxParts: 2, showSeconds: false })}
                </div>
                <div className="text-[11px] text-[#8E8478]">1 slot</div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Per-category mini progress strip */}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-9">
        {DISPLAY_CATEGORIES.map((cat) => {
          const stats = progress.byCategory[cat];
          if (stats.totalLevels === 0) return null;
          const active = selectedCategory === cat;
          const maxed = stats.remainingUpgrades === 0;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => onSelectCategory(cat)}
              className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                active
                  ? 'border-[#E8AA2C] bg-[#E8AA2C]/10'
                  : 'border-[#38312B] bg-[#161311] hover:border-[#564B41]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-xs font-medium text-[#D6CEC2]">
                  {CATEGORY_LABELS[cat]}
                </span>
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    maxed ? 'text-[#34C782]' : 'text-[#F4EFE7]'
                  }`}
                >
                  {Math.floor(stats.percent)}%
                </span>
              </div>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[#2A2520]">
                <div
                  className={`h-full rounded-full ${maxed ? 'bg-[#34C782]' : 'bg-[#E8AA2C]'}`}
                  style={{ width: `${Math.min(100, stats.percent)}%` }}
                />
              </div>
              <div className="mt-1 text-[11px] text-[#8E8478] tabular-nums">
                {maxed ? 'Maxed' : `${stats.remainingUpgrades} left`}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
