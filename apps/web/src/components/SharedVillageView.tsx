import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, Eye, Loader2 } from 'lucide-react';
import {
  calculateProgress,
  formatRelativeTime,
  type Category,
  type Dataset,
  type DiscountConfig,
  type DiscountSelection,
  type Village,
  type VillageType,
} from '@eiclashtracker/core';
import {
  ApiError,
  decodeShareSnapshot,
  fetchSharedVillage,
  toEpochMs,
  type DatasetSource,
} from '../api';
import { BRAND_ICON_URL, getBuilderHallAssetUrl, getTownHallAssetUrl } from '../assets';
import type { ThemeMode } from '../theme';
import { ActiveTimers } from './ActiveTimers';
import { DiscountBar } from './DiscountBar';
import { Footer } from './Footer';
import { GameAsset } from './GameAsset';
import { ProgressOverview } from './ProgressOverview';
import { ThemeToggle } from './ThemeToggle';
import { UpgradeBrowser } from './UpgradeBrowser';

export interface ShareRoute {
  kind: 'server' | 'snapshot' | 'layout';
  value: string;
}

export function detectShareRoute(loc: Pick<Location, 'pathname' | 'hash'>): ShareRoute | null {
  if (loc.pathname.startsWith('/share/layout/')) {
    const token = decodeURIComponent(loc.pathname.slice('/share/layout/'.length).replace(/\/+$/, ''));
    if (token) return { kind: 'layout', value: token };
  }
  if (loc.pathname.startsWith('/share/')) {
    const token = decodeURIComponent(loc.pathname.slice('/share/'.length).replace(/\/+$/, ''));
    if (token) return { kind: 'server', value: token };
  }
  if (loc.hash.startsWith('#share=')) {
    const encoded = loc.hash.slice('#share='.length).trim();
    if (encoded) return { kind: 'snapshot', value: encoded };
  }
  return null;
}

interface SharedVillageViewProps {
  route: ShareRoute;
  dataset: Dataset;
  discountConfig: DiscountConfig;
  datasetSource: DatasetSource;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onTrackOwn: () => void;
}

export function SharedVillageView({
  route,
  dataset,
  discountConfig,
  datasetSource,
  theme,
  onToggleTheme,
  onTrackOwn,
}: SharedVillageViewProps) {
  const [village, setVillage] = useState<Village | null>(null);
  const [discounts, setDiscounts] = useState<DiscountSelection>({});
  const [sharedAtMs, setSharedAtMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [villageType, setVillageType] = useState<VillageType>('home');
  const [selectedCategory, setSelectedCategory] = useState<Category | 'all'>('all');
  const [targetHallOverride, setTargetHallOverride] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    if (route.kind === 'snapshot') {
      const decoded = decodeShareSnapshot(route.value);
      if (!decoded) {
        setError('This shared snapshot link is invalid or corrupted.');
      } else {
        setVillage(decoded.village);
        setDiscounts(decoded.discounts);
        setSharedAtMs(decoded.sharedAt);
      }
      setLoading(false);
      return;
    }

    void fetchSharedVillage(route.value)
      .then((res) => {
        if (!active) return;
        setVillage(res.village);
        setDiscounts(res.discounts ?? {});
        setSharedAtMs(toEpochMs(res.sharedAt));
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          setError('This share link does not exist or has been revoked by its owner.');
        } else {
          setError(
            err instanceof ApiError
              ? err.message
              : 'Could not load this shared village right now.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [route]);

  const currentHall =
    villageType === 'builderBase'
      ? (village?.builderHall?.value ?? 1)
      : (village?.townHall.value ?? 1);
  const selectedHall = targetHallOverride ?? currentHall;

  const progress = useMemo(() => {
    if (!village) return null;
    return calculateProgress(village, {
      dataset,
      discounts: discountConfig,
      discountSelection: discounts,
      now,
      villageType,
      targetHall: selectedHall,
    });
  }, [village, dataset, discountConfig, discounts, now, villageType, selectedHall]);

  const handleSwitchVillageType = (next: VillageType) => {
    setVillageType(next);
    setTargetHallOverride(null);
    setSelectedCategory('all');
  };

  return (
    <div className="hearth-backdrop flex min-h-dvh flex-col">
      <header className="pt-safe sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <GameAsset
              src={BRAND_ICON_URL}
              alt="EiClash"
              width={36}
              height={36}
              category="troop"
              pedestal
              priority
              decorative
            />
            <div>
              <h1 className="font-display text-base font-bold leading-tight text-[var(--text-primary)] sm:text-lg">
                EiClash
              </h1>
              <p className="text-[11px] text-[var(--text-muted)]">Read-only progress snapshot</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            <button
              type="button"
              onClick={onTrackOwn}
              className="press-scale inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Track your own village
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-6 sm:px-6">
        {/* Read-only banner */}
        <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-accent)] bg-[var(--accent-primary-soft)] px-4 py-3.5 text-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Eye
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <div>
              <div className="font-display font-bold text-[var(--text-primary)]">
                Shared read-only progress snapshot
                {village ? ` — ${village.name ?? village.tag ?? village.id}` : ''}
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {sharedAtMs
                  ? `Shared ${formatRelativeTime(sharedAtMs, now)}. `
                  : ''}
                You can switch between Home Village & Builder Base and preview discounts locally
                without affecting the owner&apos;s data.
              </p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-16 text-sm text-[var(--text-secondary)]">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-gold)]" aria-hidden="true" />
            Loading shared village...
          </div>
        ) : error || !village || !progress ? (
          <div className="rounded-2xl border border-[var(--status-danger)]/45 bg-[var(--bg-surface)] p-8 text-center">
            <AlertCircle
              className="mx-auto h-8 w-8 text-[var(--status-danger)]"
              aria-hidden="true"
            />
            <h2 className="mt-3 font-display text-lg font-bold text-[var(--text-primary)]">
              Unable to open shared village
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {error ?? 'The shared link is unavailable.'}
            </p>
            <button
              type="button"
              onClick={onTrackOwn}
              className="mt-5 inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)]"
            >
              Track your own village
            </button>
          </div>
        ) : (
          <>
            {/* Home Village <-> Builder Base toggle */}
            <div
              role="tablist"
              aria-label="Select village mode"
              className="inline-flex rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-[var(--shadow-card)]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={villageType === 'home'}
                onClick={() => handleSwitchVillageType('home')}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  villageType === 'home'
                    ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <GameAsset
                  src={getTownHallAssetUrl(village.townHall.value)}
                  alt=""
                  width={22}
                  height={22}
                  category="townhall"
                  decorative
                />
                <span>Home Village</span>
                <span className="opacity-80 tabular-nums">TH{village.townHall.value}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={villageType === 'builderBase'}
                onClick={() => handleSwitchVillageType('builderBase')}
                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  villageType === 'builderBase'
                    ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <GameAsset
                  src={getBuilderHallAssetUrl(village.builderHall?.value ?? 1)}
                  alt=""
                  width={22}
                  height={22}
                  category="townhall"
                  decorative
                />
                <span>Builder Base</span>
                <span className="opacity-80 tabular-nums">
                  BH{village.builderHall?.value ?? 1}
                </span>
              </button>
            </div>

            <ProgressOverview
              progress={progress}
              maxHall={
                villageType === 'builderBase'
                  ? dataset.maxHall.builderBase
                  : dataset.maxHall.home
              }
              selectedHall={selectedHall}
              onSelectHall={setTargetHallOverride}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
            />

            <DiscountBar
              config={discountConfig}
              selection={discounts}
              villageType={villageType}
              onChange={setDiscounts}
            />

            <ActiveTimers
              upgrades={village.upgrades}
              dataset={dataset}
              now={now}
              villageType={villageType}
              readOnly
            />

            <UpgradeBrowser
              items={progress.items}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              villageGroups={village.groups}
              activeUpgrades={village.upgrades}
              readOnly
            />
          </>
        )}
      </main>

      <Footer
        dataset={dataset}
        discounts={discountConfig}
        datasetSource={datasetSource}
      />
    </div>
  );
}
