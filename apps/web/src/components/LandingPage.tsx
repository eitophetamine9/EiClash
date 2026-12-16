import { ArrowDown, ArrowLeft, ArrowRight, Clock, Compass, Grid3X3, Upload } from 'lucide-react';
import {
  formatPercent,
  type Dataset,
  type IdMap,
  type Village,
  type VillageProgress,
  type VillageType,
} from '@eiclashtracker/core';
import {
  ASSETS_BASE_URL,
  BRAND_ICON_URL,
  getBuilderHallAssetUrl,
  getResourceAssetUrl,
  getTownHallAssetUrl,
} from '../assets';
import { useScrollReveal } from '../hooks/useScrollReveal';
import { GameAsset } from './GameAsset';
import { ImportPanel } from './ImportModal';

interface LandingPageProps {
  dataset: Dataset;
  idMap: IdMap;
  isSignedIn: boolean;
  activeVillage: Village | null;
  homeProgress: VillageProgress | null;
  builderBaseProgress: VillageProgress | null;
  hasBuilderBase: boolean;
  onImport: (village: Village, rawMode: 'onboarding' | 'reimport' | 'add') => void;
  onStartTour: () => void;
  onOpenDashboard?: (villageType?: VillageType) => void;
  onOpenBaseBuilder?: () => void;
}

const GUIDE_STEPS = [
  {
    num: '1',
    title: 'Export JSON',
    caption: 'Copy your village data from Settings → More Settings → Data Export.',
    sprite: getTownHallAssetUrl(16),
    alt: 'Town Hall 16',
    category: 'townhall' as const,
  },
  {
    num: '2',
    title: 'Track & Discount',
    caption: 'Toggle Gold Pass & Season boosts to recalculate costs and builder time live.',
    sprite: `${ASSETS_BASE_URL}/buildings/home-village/eagle_artillery/level_7.webp`,
    alt: 'Eagle Artillery',
    category: 'building' as const,
  },
  {
    num: '3',
    title: 'Sync Heroes & Lab',
    caption: 'Link your Player Tag to sync heroes, troops, spells & equipment from Supercell.',
    sprite: `${ASSETS_BASE_URL}/heroes/archer_queen/icon.webp`,
    alt: 'Archer Queen',
    category: 'hero' as const,
  },
];

export function LandingPage({
  dataset,
  idMap,
  isSignedIn,
  activeVillage,
  homeProgress,
  builderBaseProgress,
  hasBuilderBase,
  onImport,
  onStartTour,
  onOpenDashboard,
  onOpenBaseBuilder,
}: LandingPageProps) {
  const stepsReveal = useScrollReveal<HTMLElement>();
  const importReveal = useScrollReveal<HTMLElement>();
  const hasActiveVillage = Boolean(activeVillage && homeProgress);
  const activeTimersCount = activeVillage
    ? activeVillage.upgrades.filter((u) => u.status === 'in_progress').length
    : 0;

  const scrollToImport = () => {
    const el = document.getElementById('import-section');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-12 pb-6 sm:space-y-16">
      {/* Return banner when viewing guide with an existing village */}
      {hasActiveVillage && onOpenDashboard && (
        <div className="flex items-center justify-between rounded-2xl border border-[var(--border-gold)]/50 bg-[var(--accent-gold-soft)] px-4 py-2.5 text-xs text-[var(--accent-gold-text)]">
          <span className="font-medium">
            Loaded: {activeVillage?.name ?? activeVillage?.tag ?? 'Your village'} (TH
            {activeVillage?.townHall.value}
            {hasBuilderBase && activeVillage?.builderHall
              ? ` · BH${activeVillage.builderHall.value}`
              : ''}
            )
          </span>
          <button
            type="button"
            onClick={() => onOpenDashboard('home')}
            className="press-scale inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-3 py-1.5 font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Open dashboard
          </button>
        </div>
      )}

      {/* Hero section */}
      <section
        aria-label="EiClash overview"
        className="animate-panel-enter relative overflow-hidden rounded-3xl border border-[var(--border-subtle)] p-6 shadow-[var(--shadow-card)] sm:p-10"
        style={{ backgroundImage: 'var(--hero-section-bg)' }}
      >
        {/* Subtle decorative corner glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[var(--accent-gold)]/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-[var(--accent-elixir)]/8 blur-3xl"
        />

        <div className="relative grid items-center gap-8 lg:grid-cols-12">
          {/* Left column: concise copy + 3 CTAs */}
          <div className="space-y-5 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-gold)]/60 bg-[var(--accent-gold-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent-gold-text)]">
              <GameAsset
                src={BRAND_ICON_URL}
                alt=""
                width={20}
                height={20}
                category="troop"
                decorative
                priority
              />
              <span>In-game JSON export + Official API sync</span>
            </div>

            <div className="space-y-3">
              <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl lg:text-[2.75rem] lg:leading-[1.12]">
                Every upgrade, timer &amp; boost in one view.
              </h2>
              <p className="max-w-xl text-sm text-[var(--text-secondary)] sm:text-base">
                Import your Clash of Clans export for buildings, walls and live timers — then sync
                heroes, lab and equipment straight from the official API.
              </p>
            </div>

            {/* Primary CTAs */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {hasActiveVillage && onOpenDashboard ? (
                <button
                  type="button"
                  onClick={() => onOpenDashboard('home')}
                  className="shimmer press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent-gold)] px-5 py-2.5 text-sm font-bold text-[var(--text-on-accent)] shadow-[var(--shadow-accent)] transition-colors hover:bg-[var(--accent-gold-hover)]"
                >
                  Open dashboard
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={scrollToImport}
                  className="shimmer press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent-gold)] px-5 py-2.5 text-sm font-bold text-[var(--text-on-accent)] shadow-[var(--shadow-accent)] transition-colors hover:bg-[var(--accent-gold-hover)]"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  Import village
                  <ArrowDown className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                </button>
              )}

              {hasActiveVillage && (
                <button
                  type="button"
                  onClick={scrollToImport}
                  className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border-gold)]/70 bg-[var(--bg-surface-raised)] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-gold)] hover:bg-[var(--bg-well)]"
                >
                  <Upload className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
                  Import another village
                </button>
              )}

              {onOpenBaseBuilder && (
                <button
                  type="button"
                  onClick={onOpenBaseBuilder}
                  className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--accent-primary)]/60 bg-[var(--accent-primary-soft)] px-4 py-2.5 text-sm font-bold text-[var(--accent-primary-text)] transition-colors hover:bg-[var(--accent-primary)] hover:text-[var(--text-on-primary)]"
                >
                  <Grid3X3 className="h-4 w-4" aria-hidden="true" />
                  3D Base Builder
                </button>
              )}

              <button
                type="button"
                onClick={onStartTour}
                className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-4 py-2.5 text-sm font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              >
                <Compass className="h-4 w-4 text-[var(--accent-gold-text)]" aria-hidden="true" />
                Interactive tour
              </button>
            </div>

            {/* Resource micro-strip */}
            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[var(--text-muted)]">
              {(['Gold', 'Elixir', 'Dark Elixir'] as const).map((res) => (
                <span
                  key={res}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)]/80 bg-[var(--bg-surface-sunken)]/80 px-2.5 py-1 text-[var(--text-secondary)]"
                >
                  <GameAsset
                    src={getResourceAssetUrl(res)}
                    alt=""
                    width={16}
                    height={16}
                    decorative
                    priority
                  />
                  {res}
                </span>
              ))}
            </div>
          </div>

          {/* Right column: real imported village preview OR clean capability cards (zero fake stats) */}
          <div className="relative lg:col-span-5">
            {hasActiveVillage && activeVillage && homeProgress ? (
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                {/* Real Home Village card */}
                <button
                  type="button"
                  onClick={() => onOpenDashboard?.('home')}
                  className="hover-lift col-span-2 flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-[var(--border-gold)]/65 p-4 text-left shadow-[var(--shadow-card)]"
                  style={{ backgroundImage: 'var(--hero-card-bg)' }}
                >
                  <div className="flex items-center gap-3.5">
                    <div className="animate-float">
                      <GameAsset
                        src={getTownHallAssetUrl(activeVillage.townHall.value)}
                        alt={`Town Hall ${activeVillage.townHall.value}`}
                        width={72}
                        height={72}
                        category="townhall"
                        heroPedestal
                        priority
                      />
                    </div>
                    <div>
                      <div className="font-display text-base font-bold text-[var(--text-primary)]">
                        Town Hall {activeVillage.townHall.value}
                      </div>
                      <div className="mt-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
                        {formatPercent(homeProgress.percent)} complete ·{' '}
                        {homeProgress.remainingUpgrades.toLocaleString('en-US')} left
                      </div>
                      <div className="mt-2 h-1.5 w-36 overflow-hidden rounded-full bg-[var(--bg-surface-sunken)]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, Math.max(0, homeProgress.percent))}%`,
                            backgroundImage: 'var(--progress-gradient)',
                          }}
                        />
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[var(--accent-gold-text)]" />
                </button>

                {/* Real Builder Base card */}
                <button
                  type="button"
                  onClick={() => onOpenDashboard?.('builderBase')}
                  className="hover-lift col-span-2 flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-raised)]/90 p-3.5 text-left shadow-lg shadow-black/25"
                >
                  <div className="flex items-center gap-3">
                    <GameAsset
                      src={getBuilderHallAssetUrl(activeVillage.builderHall?.value ?? 1)}
                      alt={`Builder Hall ${activeVillage.builderHall?.value ?? 1}`}
                      width={48}
                      height={48}
                      category="townhall"
                      pedestal
                      priority
                    />
                    <div>
                      <div className="font-display text-sm font-bold text-[var(--text-primary)]">
                        Builder Base
                        {hasBuilderBase && activeVillage.builderHall
                          ? ` · BH${activeVillage.builderHall.value}`
                          : ''}
                      </div>
                      <div className="mt-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
                        {hasBuilderBase && builderBaseProgress
                          ? `${formatPercent(builderBaseProgress.percent)} complete · ${builderBaseProgress.remainingUpgrades.toLocaleString('en-US')} left`
                          : 'Import an export with Builder Base data to track'}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                </button>

                {/* Real Active Timers status */}
                <div className="col-span-2 flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]/95 px-3.5 py-2.5 text-xs">
                  <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                    <Clock className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
                    Active timers tracked
                  </span>
                  <span className="rounded-lg border border-[var(--border-gold)]/55 bg-[var(--accent-gold-soft)] px-2.5 py-1 font-display font-bold text-[var(--accent-gold-text)] tabular-nums">
                    {activeTimersCount} running
                  </span>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                {/* Home Village capability card */}
                <div
                  className="hover-lift col-span-2 flex items-center gap-3.5 rounded-2xl border border-[var(--border-gold)]/65 p-4 shadow-[var(--shadow-card)]"
                  style={{ backgroundImage: 'var(--hero-card-bg)' }}
                >
                  <div className="animate-float">
                    <GameAsset
                      src={getTownHallAssetUrl(17)}
                      alt="Home Village Town Hall"
                      width={68}
                      height={68}
                      category="townhall"
                      heroPedestal
                      priority
                    />
                  </div>
                  <div>
                    <div className="font-display text-base font-bold text-[var(--text-primary)]">
                      Home Village
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Defenses, walls, traps, supercharges, heroes &amp; lab timers from your export.
                    </p>
                  </div>
                </div>

                {/* Builder Base capability card */}
                <div className="hover-lift flex items-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-raised)]/90 p-3 shadow-lg shadow-black/25">
                  <GameAsset
                    src={getBuilderHallAssetUrl(10)}
                    alt="Builder Hall"
                    width={46}
                    height={46}
                    category="townhall"
                    pedestal
                    priority
                  />
                  <div className="min-w-0">
                    <div className="truncate font-display text-xs font-bold text-[var(--text-primary)]">
                      Builder Base
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      BH 1–10 &amp; Star Lab
                    </div>
                  </div>
                </div>

                {/* Official API Sync capability card */}
                <div className="hover-lift flex items-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-raised)]/90 p-3 shadow-lg shadow-black/25">
                  <GameAsset
                    src={`${ASSETS_BASE_URL}/heroes/archer_queen/portrait.webp`}
                    alt="Archer Queen"
                    width={46}
                    height={46}
                    category="hero"
                    pedestal
                    priority
                  />
                  <div className="min-w-0">
                    <div className="truncate font-display text-xs font-bold text-[var(--text-primary)]">
                      Official API Sync
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--accent-api-text)]">
                      Heroes, lab &amp; gear
                    </div>
                  </div>
                </div>

                {/* Live countdown & alerts capability card */}
                <div className="col-span-2 flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]/95 px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-2 font-medium text-[var(--text-primary)]">
                    <Clock className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
                    Import your village JSON below to see live stats
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3-step visual guide (scroll-revealed) */}
      <section
        ref={stepsReveal.ref}
        data-revealed={stepsReveal.revealed ? 'true' : 'false'}
        aria-label="How EiClash works"
        className="reveal space-y-4"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-[var(--text-primary)] sm:text-xl">
            How it works
          </h3>
          <span className="text-xs text-[var(--text-muted)]">3 quick steps</span>
        </div>

        <ol className="grid gap-4 sm:grid-cols-3">
          {GUIDE_STEPS.map((step, i) => (
            <li
              key={step.num}
              className="hover-lift flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-md shadow-black/25"
              style={{ ['--reveal-delay' as string]: `${i * 90}ms` }}
            >
              <div className="flex items-center justify-between gap-3">
                <GameAsset
                  src={step.sprite}
                  alt={step.alt}
                  width={56}
                  height={56}
                  category={step.category}
                  heroPedestal={step.category === 'townhall' || step.category === 'hero'}
                  pedestal={step.category === 'building'}
                />
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-gold)]/70 bg-[var(--accent-gold-soft)] font-display text-sm font-bold text-[var(--accent-gold-text)] tabular-nums">
                  {step.num}
                </span>
              </div>
              <div>
                <h4 className="font-display text-base font-bold text-[var(--text-primary)]">
                  {step.title}
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {step.caption}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Embedded Import Panel */}
      <section
        id="import-section"
        ref={importReveal.ref}
        data-revealed={importReveal.revealed ? 'true' : 'false'}
        aria-label="Import your village"
        className="reveal"
      >
        <ImportPanel
          mode="onboarding"
          dataset={dataset}
          idMap={idMap}
          isSignedIn={isSignedIn}
          onImport={onImport}
        />
      </section>
    </div>
  );
}
