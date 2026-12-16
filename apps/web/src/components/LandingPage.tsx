import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Flame,
  Grid3X3,
  QrCode,
  Swords,
  Upload,
} from 'lucide-react';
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

type HeroSlide = 'tracker' | 'builder';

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
    title: 'Copy Your Village',
    caption: 'Open Clash of Clans → Settings → More Settings → Data Export and paste it below.',
    sprite: getTownHallAssetUrl(17),
    alt: 'Town Hall 17',
    category: 'townhall' as const,
  },
  {
    num: '2',
    title: 'Track & Plan Upgrades',
    caption: 'See live builder timers, Gold Pass discounts, Helper boosts, and what to upgrade next.',
    sprite: `${ASSETS_BASE_URL}/buildings/home-village/eagle_artillery/level_7.webp`,
    alt: 'Eagle Artillery',
    category: 'building' as const,
  },
  {
    num: '3',
    title: 'Build & Test 3D Bases',
    caption: 'Open the 3D Base Builder anytime to design layouts, replay attacks, and share QR links.',
    sprite: `${ASSETS_BASE_URL}/buildings/home-village/inferno_tower/level_12.webp`,
    alt: 'Inferno Tower',
    category: 'building' as const,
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
  const [slide, setSlide] = useState<HeroSlide>('tracker');
  const [paused, setPaused] = useState(false);

  const stepsReveal = useScrollReveal<HTMLElement>();
  const importReveal = useScrollReveal<HTMLElement>();
  const hasActiveVillage = Boolean(activeVillage && homeProgress);
  const activeTimersCount = activeVillage
    ? activeVillage.upgrades.filter((u) => u.status === 'in_progress').length
    : 0;

  // Gentle auto-slide between Village Tracker and 3D Base Builder (pauses on hover/interaction)
  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => {
      setSlide((s) => (s === 'tracker' ? 'builder' : 'tracker'));
    }, 7500);
    return () => window.clearInterval(id);
  }, [paused]);

  const scrollToImport = () => {
    const el = document.getElementById('import-section');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const selectSlide = (next: HeroSlide) => {
    setPaused(true);
    setSlide(next);
  };

  const toggleSlide = () => {
    setPaused(true);
    setSlide((s) => (s === 'tracker' ? 'builder' : 'tracker'));
  };

  return (
    <div className="space-y-12 pb-6 sm:space-y-16">
      {/* Return banner when viewing home with an existing village */}
      {hasActiveVillage && onOpenDashboard && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-gold)]/50 bg-[var(--accent-gold-soft)] px-4 py-2.5 text-xs text-[var(--accent-gold-text)]">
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

      {/* Hero Slider Section: Village Tracker <-> 3D Base Builder */}
      <section
        aria-label="EiClash highlights"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        className="animate-panel-enter relative overflow-hidden rounded-3xl border border-[var(--border-subtle)] p-6 shadow-[var(--shadow-card)] sm:p-10"
        style={{ backgroundImage: 'var(--hero-section-bg)' }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[var(--accent-gold)]/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-[var(--accent-elixir)]/8 blur-3xl"
        />

        {/* Top slider switcher bar */}
        <div className="relative mb-6 flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Feature spotlight slider"
            className="inline-flex rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]/90 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={slide === 'tracker'}
              onClick={() => selectSlide('tracker')}
              className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                slide === 'tracker'
                  ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <GameAsset
                src={BRAND_ICON_URL}
                alt=""
                width={16}
                height={16}
                category="troop"
                decorative
              />
              <span>Upgrade Tracker</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={slide === 'builder'}
              onClick={() => selectSlide('builder')}
              className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                slide === 'builder'
                  ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>3D Base Builder</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleSlide}
              aria-label="Previous slide"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]/90 text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={toggleSlide}
              aria-label="Next slide"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]/90 text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* SLIDE 1: VILLAGE UPGRADE TRACKER */}
        {slide === 'tracker' ? (
          <div key="slide-tracker" className="animate-panel-enter relative grid items-center gap-8 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <div className="space-y-3">
                <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl lg:text-[2.75rem] lg:leading-[1.12]">
                  Every upgrade, timer &amp; boost in one view.
                </h2>
                <p className="max-w-xl text-sm text-[var(--text-secondary)] sm:text-base">
                  Track your Home Village and Builder Base progress, live builder timers, Gold Pass
                  discounts, Helper boosts, and what to upgrade next.
                </p>
              </div>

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

                {hasActiveVillage && (
                  <button
                    type="button"
                    onClick={scrollToImport}
                    className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-4 py-2.5 text-sm font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  >
                    <Upload className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
                    Add village
                  </button>
                )}

                <button
                  type="button"
                  onClick={onStartTour}
                  className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-4 py-2.5 text-sm font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                >
                  <Compass className="h-4 w-4 text-[var(--accent-gold-text)]" aria-hidden="true" />
                  Quick tour
                </button>
              </div>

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

            {/* Right column: real imported village preview OR clean capability cards */}
            <div className="relative lg:col-span-5">
              {hasActiveVillage && activeVillage && homeProgress ? (
                <div className="grid grid-cols-2 gap-3 sm:gap-4">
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
                            : 'Unlock Builder Base to track here'}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                  </button>

                  <div className="col-span-2 flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]/95 px-3.5 py-2.5 text-xs">
                    <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                      <Clock className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
                      Active timers
                    </span>
                    <span className="rounded-lg border border-[var(--border-gold)]/55 bg-[var(--accent-gold-soft)] px-2.5 py-1 font-display font-bold text-[var(--accent-gold-text)] tabular-nums">
                      {activeTimersCount} running
                    </span>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:gap-4">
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
                        Defenses, walls, traps, supercharges, heroes, helpers &amp; lab timers.
                      </p>
                    </div>
                  </div>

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
                        BH 1–10 &amp; 6th Builder
                      </div>
                    </div>
                  </div>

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
                        Smart Advisor
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--accent-api-text)]">
                        Rush, Max &amp; Magic Items
                      </div>
                    </div>
                  </div>

                  <div className="col-span-2 flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]/95 px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-2 font-medium text-[var(--text-primary)]">
                      <Clock className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
                      Paste your village below to see live progress
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* SLIDE 2: 3D ISOMETRIC BASE BUILDER & ATTACK SIM */
          <div key="slide-builder" className="animate-panel-enter relative grid items-center gap-8 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <div className="space-y-3">
                <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl lg:text-[2.75rem] lg:leading-[1.12]">
                  Build 3D bases &amp; test attacks on the go.
                </h2>
                <p className="max-w-xl text-sm text-[var(--text-secondary)] sm:text-base">
                  Design layouts for any Town Hall or Builder Hall right from your phone or
                  desktop, check weak defense clusters, replay attacks, and share with a QR code.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {onOpenBaseBuilder && (
                  <button
                    type="button"
                    onClick={onOpenBaseBuilder}
                    className="shimmer press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent-gold)] px-5 py-2.5 text-sm font-bold text-[var(--text-on-accent)] shadow-[var(--shadow-accent)] transition-colors hover:bg-[var(--accent-gold-hover)]"
                  >
                    <Grid3X3 className="h-4 w-4" aria-hidden="true" />
                    Open 3D Base Builder
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}

                {hasActiveVillage && onOpenDashboard ? (
                  <button
                    type="button"
                    onClick={() => onOpenDashboard('home')}
                    className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-4 py-2.5 text-sm font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  >
                    Open tracker
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={scrollToImport}
                    className="press-scale inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-4 py-2.5 text-sm font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  >
                    <Upload className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
                    Import village
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)]/80 bg-[var(--bg-surface-sunken)]/80 px-2.5 py-1">
                  <Swords className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
                  Attack Replays
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)]/80 bg-[var(--bg-surface-sunken)]/80 px-2.5 py-1">
                  <Flame className="h-3.5 w-3.5 text-orange-400" aria-hidden="true" />
                  Fireball &amp; Zap Overlays
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)]/80 bg-[var(--bg-surface-sunken)]/80 px-2.5 py-1">
                  <QrCode className="h-3.5 w-3.5 text-[var(--accent-api)]" aria-hidden="true" />
                  CoC QR Copy Links
                </span>
              </div>
            </div>

            {/* Right column: Interactive 3D Isometric Studio Preview Card */}
            <div className="relative lg:col-span-5">
              <button
                type="button"
                onClick={onOpenBaseBuilder}
                className="hover-lift group block w-full cursor-pointer overflow-hidden rounded-2xl border border-teal-500/40 bg-[#090d16] p-4 text-left shadow-2xl"
              >
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-display font-bold text-slate-100">
                    3D Isometric Studio
                  </span>
                  <span className="rounded-md bg-teal-500/20 px-2 py-0.5 text-[10px] font-bold text-teal-300">
                    TH1–19 · BH1–10
                  </span>
                </div>

                {/* Mini 3D isometric diamond preview */}
                <svg viewBox="-160 -10 320 175" className="block w-full">
                  <polygon
                    points="0,6 146,79 0,152 -146,79"
                    fill="#0d1424"
                    stroke="rgba(45, 212, 191, 0.55)"
                    strokeWidth="1.5"
                  />
                  {/* Subtle diamond gridlines */}
                  {[-3, -2, -1, 0, 1, 2, 3].map((k) => (
                    <g key={k} stroke="rgba(148,163,184,0.12)" strokeWidth="0.7">
                      <line x1={k * 20} y1={6 + Math.abs(k) * 10} x2={k * 20} y2={152 - Math.abs(k) * 10} />
                    </g>
                  ))}
                  {/* Range ring ellipse */}
                  <ellipse
                    cx="0"
                    cy="79"
                    rx="78"
                    ry="39"
                    fill="rgba(45, 212, 191, 0.08)"
                    stroke="#2dd4bf"
                    strokeWidth="1.2"
                    strokeDasharray="5 4"
                  />
                  {/* Fireball arc preview */}
                  <path
                    d="M -98 112 Q -35 12 38 68"
                    fill="none"
                    stroke="#fb923c"
                    strokeWidth="2"
                    strokeDasharray="5 3"
                  />
                  <ellipse
                    cx="38"
                    cy="68"
                    rx="32"
                    ry="16"
                    fill="rgba(249, 115, 22, 0.22)"
                    stroke="#f97316"
                    strokeWidth="1.3"
                  />
                  {/* Real 3D ClashKing building sprites on diamond pedestals */}
                  <polygon points="0,56 32,72 0,88 -32,72" fill="rgba(245,185,66,0.22)" stroke="#f5b942" strokeWidth="1" />
                  <image
                    href={getTownHallAssetUrl(activeVillage?.townHall.value ?? 18)}
                    x="-28"
                    y="36"
                    width="56"
                    height="56"
                  />
                  <image
                    href={`${ASSETS_BASE_URL}/buildings/home-village/inferno_tower/level_12.webp`}
                    x="22"
                    y="42"
                    width="34"
                    height="34"
                  />
                  <image
                    href={`${ASSETS_BASE_URL}/buildings/home-village/air_defense/level_16.webp`}
                    x="-58"
                    y="64"
                    width="34"
                    height="34"
                  />
                </svg>

                <div className="mt-2 flex items-center justify-between text-xs text-slate-300">
                  <span>No login or import required</span>
                  <span className="inline-flex items-center gap-1 font-bold text-teal-300 group-hover:translate-x-0.5 transition-transform">
                    Launch
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Slide progress dots */}
        <div className="relative mt-6 flex items-center justify-center gap-2">
          {(['tracker', 'builder'] as HeroSlide[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => selectSlide(id)}
              aria-label={id === 'tracker' ? 'Show Upgrade Tracker slide' : 'Show 3D Base Builder slide'}
              className={`h-2 cursor-pointer rounded-full transition-all duration-200 ${
                slide === id
                  ? 'w-7 bg-[var(--accent-gold)]'
                  : 'w-2 bg-[var(--border-strong)] hover:bg-[var(--text-muted)]'
              }`}
            />
          ))}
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
                  heroPedestal={step.category === 'townhall'}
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
        className="reveal scroll-mt-20"
      >
        <ImportPanel
          dataset={dataset}
          idMap={idMap}
          mode="onboarding"
          isSignedIn={isSignedIn}
          onImport={(v) => onImport(v, 'onboarding')}
        />
      </section>
    </div>
  );
}
