import { memo } from 'react';
import { Clock, FlaskConical, Hammer, PawPrint } from 'lucide-react';
import {
  formatDuration,
  formatPercent,
  type Category,
  type VillageProgress,
} from '@eiclashtracker/core';
import {
  BUILDER_CATEGORY_ICON_URLS,
  CATEGORY_ICON_URLS,
  getBuilderHallAssetUrl,
  getTownHallAssetUrl,
} from '../assets';
import { GameAsset } from './GameAsset';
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

export const ProgressOverview = memo(function ProgressOverview({
  progress,
  maxHall,
  selectedHall,
  onSelectHall,
  selectedCategory,
  onSelectCategory,
}: ProgressOverviewProps) {
  const resources = sortResourceEntries(progress.remainingCost);
  const halls = Array.from({ length: maxHall }, (_, i) => i + 1);
  const isBuilderBase = progress.villageType === 'builderBase';
  const hallTitle = isBuilderBase ? 'Builder Hall' : 'Town Hall';
  const hallShort = isBuilderBase ? 'BH' : 'TH';
  const hallAssetUrl = isBuilderBase
    ? getBuilderHallAssetUrl(progress.currentHall)
    : getTownHallAssetUrl(progress.currentHall);
  const selectedHallAssetUrl = isBuilderBase
    ? getBuilderHallAssetUrl(selectedHall)
    : getTownHallAssetUrl(selectedHall);
  const categoryIcons = isBuilderBase ? BUILDER_CATEGORY_ICON_URLS : CATEGORY_ICON_URLS;

  return (
    <section
      id="section-progress"
      data-tour="progress"
      aria-label={`${hallTitle} progress overview`}
      className="animate-panel-enter rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-6"
    >
      {/* Top row: Hall hero artwork + overall progress + target hall selector */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="relative shrink-0">
            <GameAsset
              src={hallAssetUrl}
              alt={`${hallTitle} level ${progress.currentHall}`}
              width={68}
              height={68}
              category="townhall"
              heroPedestal
              priority
            />
            <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-md border border-[var(--border-gold)] bg-[var(--bg-surface)] px-2 py-0.5 font-display text-[11px] font-bold leading-none text-[var(--accent-gold-text)] shadow-md tabular-nums">
              {hallShort}
              {progress.currentHall}
            </span>
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h2 className="font-display text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
                {hallTitle} {progress.targetHall} progress
              </h2>
              <span className="font-display text-lg font-bold text-[var(--accent-gold-text)] tabular-nums">
                {formatPercent(progress.percent)}
              </span>
            </div>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)] tabular-nums">
              {progress.remainingUpgrades.toLocaleString('en-US')} upgrades remaining
              {progress.inProgressCount > 0 && (
                <span className="font-medium text-[var(--accent-gold-text)]">
                  {' '}
                  ({progress.inProgressCount} running now)
                </span>
              )}
              <span className="text-[var(--text-muted)]">
                {' '}
                — {progress.completedLevels.toLocaleString('en-US')} /{' '}
                {progress.totalLevels.toLocaleString('en-US')} levels
              </span>
            </p>
          </div>
        </div>

        {/* Target Hall selector */}
        <label className="inline-flex min-h-[44px] items-center gap-2.5 self-start rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] sm:self-auto">
          <GameAsset
            src={selectedHallAssetUrl}
            alt={`Target ${hallTitle} ${selectedHall}`}
            width={26}
            height={26}
            category="townhall"
            decorative
          />
          <span>Target</span>
          <select
            aria-label={`Target ${hallTitle} level`}
            value={selectedHall}
            onChange={(e) => onSelectHall(Number(e.target.value))}
            className="cursor-pointer bg-transparent font-display text-sm font-semibold text-[var(--text-primary)] focus:outline-none"
          >
            {halls.map((h) => (
              <option key={h} value={h} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                {hallShort} {h}
                {h === progress.currentHall ? ' (Current)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Main completion bar */}
      <div
        className="mt-5 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-sunken)] ring-1 ring-inset ring-[var(--border-subtle)]/70"
        role="progressbar"
        aria-label={`${hallTitle} ${progress.targetHall} completion`}
        aria-valuenow={Math.round(progress.percent)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full transition-[width] duration-300 ease-out"
          style={{
            width: `${Math.min(100, Math.max(0, progress.percent))}%`,
            backgroundImage: 'var(--progress-gradient)',
          }}
        />
      </div>

      {/* Remaining Costs + Remaining Times */}
      <div className="mt-5 grid gap-4 lg:grid-cols-12">
        {/* Costs by resource */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-4 lg:col-span-7">
          <div className="text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
            Remaining cost by resource
          </div>
          {resources.length === 0 ? (
            <p className="mt-2.5 text-sm font-medium text-[var(--status-success-text)]">
              All tracked upgrades for {hallShort} {progress.targetHall} are maxed!
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {resources.map(([resource, amount]) => (
                <ResourceBadge key={resource} resource={resource} amount={amount} />
              ))}
            </div>
          )}
        </div>

        {/* Remaining Times */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-4 lg:col-span-5">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
            <span>Remaining upgrade time</span>
            <span className="inline-flex items-center gap-1 font-medium normal-case text-[var(--text-muted)]">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {progress.times.builderCount}{' '}
              {progress.times.builderCount === 1 ? 'builder' : 'builders'}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
            <div>
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <Hammer className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
                {isBuilderBase ? 'Master Builder' : 'Builders (est.)'}
              </div>
              <div className="mt-1 font-display text-base font-bold text-[var(--text-primary)] tabular-nums">
                {formatDuration(progress.times.builderEstimatedSec, {
                  maxParts: 2,
                  showSeconds: false,
                })}
              </div>
              <div className="text-xs text-[var(--text-muted)] tabular-nums">
                {formatDuration(progress.times.builderSec, { maxParts: 2, showSeconds: false })}{' '}
                total
                {progress.times.builderDailySavedSec > 0 && (
                  <span className="font-medium text-[var(--accent-gold-text)]">
                    {' '}
                    · +{Math.round(progress.times.builderDailySavedSec / 3600)}h/d Apprentice
                  </span>
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <FlaskConical
                  className="h-3.5 w-3.5 text-[var(--accent-elixir)]"
                  aria-hidden="true"
                />
                {isBuilderBase ? 'Star Laboratory' : 'Laboratory'}
              </div>
              <div className="mt-1 font-display text-base font-bold text-[var(--text-primary)] tabular-nums">
                {formatDuration(progress.times.labEstimatedSec, { maxParts: 2, showSeconds: false })}
              </div>
              <div className="text-xs text-[var(--text-muted)] tabular-nums">
                {progress.times.labDailySavedSec > 0 ? (
                  <>
                    {formatDuration(progress.times.labSec, { maxParts: 2, showSeconds: false })}{' '}
                    raw{' '}
                    <span className="font-medium text-[var(--accent-gold-text)]">
                      · +{Math.round(progress.times.labDailySavedSec / 3600)}h/d Assistant
                    </span>
                  </>
                ) : (
                  '1 slot'
                )}
              </div>
            </div>

            {progress.times.petSec > 0 && (
              <div>
                <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                  <PawPrint
                    className="h-3.5 w-3.5 text-[var(--accent-dark-elixir)]"
                    aria-hidden="true"
                  />
                  Pet House
                </div>
                <div className="mt-1 font-display text-base font-bold text-[var(--text-primary)] tabular-nums">
                  {formatDuration(progress.times.petSec, { maxParts: 2, showSeconds: false })}
                </div>
                <div className="text-xs text-[var(--text-muted)]">1 slot</div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Per-category mini progress strip with Clash of Clans sprites */}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-9">
        {DISPLAY_CATEGORIES.map((cat) => {
          const stats = progress.byCategory[cat];
          if (stats.totalLevels === 0) return null;
          const active = selectedCategory === cat;
          const maxed = stats.remainingUpgrades === 0;
          const label = CATEGORY_LABELS[cat] ?? cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => onSelectCategory(cat)}
              aria-pressed={active}
              className={`group flex min-h-[68px] cursor-pointer flex-col justify-between rounded-xl border px-2.5 py-2 text-left transition-colors duration-150 ${
                active
                  ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-raised)]/60'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <GameAsset
                    src={categoryIcons[cat] ?? CATEGORY_ICON_URLS[cat] ?? null}
                    alt={label}
                    width={22}
                    height={22}
                    category={cat}
                    decorative
                  />
                  <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {label}
                  </span>
                </div>
                <span
                  className={`shrink-0 text-xs font-bold tabular-nums ${
                    maxed ? 'text-[var(--status-success-text)]' : 'text-[var(--text-primary)]'
                  }`}
                >
                  {Math.floor(stats.percent)}%
                </span>
              </div>

              <div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-raised)]">
                  <div
                    className={`h-full rounded-full transition-[width] duration-200 ${
                      maxed ? 'bg-[var(--status-success)]' : 'bg-[var(--accent-gold)]'
                    }`}
                    style={{ width: `${Math.min(100, stats.percent)}%` }}
                  />
                </div>
                <div className="mt-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                  {maxed ? 'Maxed' : `${stats.remainingUpgrades} left`}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
});
