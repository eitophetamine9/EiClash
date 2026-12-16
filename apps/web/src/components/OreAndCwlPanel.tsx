import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Gem, Shield, Swords } from 'lucide-react';
import {
  LEAGUE_ORE_PRESETS,
  calculateOreEconomy,
  evaluateCwlReadiness,
  formatDuration,
  formatPercent,
  getItem,
  type Dataset,
  type DiscountConfig,
  type DiscountSelection,
  type LeagueTierId,
  type Village,
  type VillageProgress,
} from '@eiclashtracker/core';
import { getItemAssetUrl, getResourceAssetUrl } from '../assets';
import { GameAsset } from './GameAsset';

interface OreAndCwlPanelProps {
  village: Village;
  progress: VillageProgress;
  dataset: Dataset;
  discounts: DiscountConfig;
  discountSelection: DiscountSelection;
  now: number;
}

export function OreAndCwlPanel({
  village,
  progress,
  dataset,
  discounts,
  discountSelection,
  now,
}: OreAndCwlPanelProps) {
  const [league, setLeague] = useState<LeagueTierId>('titan_1');
  const [warsPerWeek, setWarsPerWeek] = useState<number>(3);
  const [windowHours, setWindowHours] = useState<number>(24);

  const ore = useMemo(
    () =>
      calculateOreEconomy(village, {
        dataset,
        league,
        warsPerWeek,
        warWinRate: 0.55,
      }),
    [village, dataset, league, warsPerWeek],
  );

  const cwl = useMemo(
    () =>
      evaluateCwlReadiness(village, {
        dataset,
        discounts,
        discountSelection,
        now,
        windowHours,
        progress,
      }),
    [village, dataset, discounts, discountSelection, now, windowHours, progress],
  );

  const oreRows: {
    label: 'Shiny Ore' | 'Glowy Ore' | 'Starry Ore';
    remaining: number;
    daily: number;
    days: number;
  }[] = [
    {
      label: 'Shiny Ore',
      remaining: ore.remaining.shiny,
      daily: ore.dailyIncome.shiny,
      days: ore.daysToMax.shiny,
    },
    {
      label: 'Glowy Ore',
      remaining: ore.remaining.glowy,
      daily: ore.dailyIncome.glowy,
      days: ore.daysToMax.glowy,
    },
    {
      label: 'Starry Ore',
      remaining: ore.remaining.starry,
      daily: ore.dailyIncome.starry,
      days: ore.daysToMax.starry,
    },
  ];

  const verdictBadge =
    cwl.verdict === 'ready'
      ? {
          label: 'War Ready',
          cls: 'border-[var(--status-success)]/40 bg-[var(--status-success)]/15 text-[var(--status-success-text)]',
        }
      : cwl.verdict === 'caution'
        ? {
            label: 'Caution',
            cls: 'border-[var(--status-warning)]/40 bg-[var(--status-warning)]/15 text-[var(--status-warning-text)]',
          }
        : {
            label: 'Heroes Down',
            cls: 'border-[var(--status-danger)]/40 bg-[var(--status-danger)]/15 text-[var(--status-danger-text)]',
          };

  return (
    <section
      aria-label="Ore economy and War/CWL readiness"
      className="animate-panel-enter grid gap-5 lg:grid-cols-2"
    >
      {/* 1. Ore & Owned Equipment Economy */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Gem className="h-4.5 w-4.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Ore &amp; Equipment Economy
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Tracks only your {ore.ownedCount} owned Hero Equipment ({ore.maxedCount} maxed).
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Trophy League for Star Bonus"
              value={league}
              onChange={(e) => setLeague(e.target.value as LeagueTierId)}
              className="min-h-[36px] cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)]"
            >
              {LEAGUE_ORE_PRESETS.map((p) => (
                <option key={p.id} value={p.id} className="bg-[var(--bg-surface)]">
                  {p.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Clan Wars per week"
              value={warsPerWeek}
              onChange={(e) => setWarsPerWeek(Number(e.target.value))}
              className="min-h-[36px] cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)]"
            >
              <option value={3.5} className="bg-[var(--bg-surface)]">
                B2B Wars (3.5/wk)
              </option>
              <option value={3} className="bg-[var(--bg-surface)]">
                3 Wars/wk
              </option>
              <option value={2} className="bg-[var(--bg-surface)]">
                2 Wars/wk
              </option>
              <option value={1} className="bg-[var(--bg-surface)]">
                1 War/wk
              </option>
              <option value={0} className="bg-[var(--bg-surface)]">
                No Wars
              </option>
            </select>
          </div>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
          {oreRows.map((row) => {
            const isBottleneck = ore.bottleneck === row.label;
            const icon = getResourceAssetUrl(row.label);
            return (
              <div
                key={row.label}
                className={`rounded-xl border p-3 ${
                  isBottleneck
                    ? 'border-[var(--border-gold)] bg-[var(--accent-gold-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    {icon && <img src={icon} alt="" width={18} height={18} aria-hidden="true" />}
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {row.label.replace(' Ore', '')}
                    </span>
                  </div>
                  {isBottleneck && (
                    <span className="rounded bg-[var(--accent-gold)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-on-accent)]">
                      Bottleneck
                    </span>
                  )}
                </div>
                <div className="mt-1.5 font-display text-base font-bold text-[var(--text-primary)] tabular-nums">
                  {row.remaining.toLocaleString('en-US')}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                  +{row.daily}/day ·{' '}
                  {row.remaining === 0
                    ? 'Maxed'
                    : row.days < 0
                      ? 'Needs Wars'
                      : `~${row.days}d`}
                </div>
              </div>
            );
          })}
        </div>

        {ore.equipment.length === 0 ? (
          <p className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3.5 py-4 text-center text-xs text-[var(--text-secondary)]">
            No owned Hero Equipment detected yet — sync from API or import a recent village JSON.
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {ore.equipment.slice(0, 6).map((eq) => {
              const dsItem = getItem(dataset, eq.itemId);
              const icon = dsItem ? getItemAssetUrl(dsItem) : null;
              return (
                <li
                  key={eq.itemId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <GameAsset src={icon} alt={eq.name} width={28} height={28} category="equipment" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-semibold text-[var(--text-primary)]">
                          {eq.name}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            eq.rarity === 'Epic'
                              ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary-text)]'
                              : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                          }`}
                        >
                          {eq.rarity}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        {eq.hero} · Lv {eq.level} / {eq.targetMax}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-[11px] text-[var(--text-secondary)] tabular-nums">
                    {eq.maxed ? (
                      <span className="font-semibold text-[var(--status-success-text)]">Maxed</span>
                    ) : (
                      <span>
                        {eq.remainingShiny.toLocaleString('en-US')} S · {eq.remainingGlowy} G
                        {eq.remainingStarry > 0 ? ` · ${eq.remainingStarry} ★` : ''}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* 2. War & CWL Readiness */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Swords className="h-4.5 w-4.5 text-[var(--accent-gold)]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                War &amp; CWL Readiness
              </h2>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${verdictBadge.cls}`}
              >
                {verdictBadge.label}
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
              Offense completion: <strong className="text-[var(--text-primary)]">{formatPercent(cwl.offensePercent)}</strong> ·{' '}
              {cwl.heroesReady}/{cwl.heroesTotal} heroes available
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-1">
            {[
              { hours: 24, label: '24h War' },
              { hours: 168, label: '7d CWL' },
            ].map((opt) => (
              <button
                key={opt.hours}
                type="button"
                onClick={() => setWindowHours(opt.hours)}
                className={`min-h-[34px] cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  windowHours === opt.hours
                    ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Hero availability grid */}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {cwl.heroes.map((h) => {
            const dsItem = getItem(dataset, h.itemId);
            const portrait = dsItem ? getItemAssetUrl(dsItem, { variant: 'portrait' }) : null;
            return (
              <div
                key={h.itemId}
                className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 ${
                  h.status === 'ready'
                    ? 'border-[var(--status-success)]/35 bg-[var(--status-success)]/8'
                    : h.status === 'finishing_soon'
                      ? 'border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10'
                      : 'border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <GameAsset
                    src={portrait}
                    alt={h.name}
                    width={38}
                    height={38}
                    category="hero"
                    heroPedestal
                  />
                  <div className="min-w-0">
                    <div className="truncate font-display text-xs font-bold text-[var(--text-primary)]">
                      {h.name}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                      Lv {h.level} / {h.targetMax}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 text-right text-[11px] font-semibold tabular-nums">
                  {h.status === 'ready' ? (
                    <span className="inline-flex items-center gap-1 text-[var(--status-success-text)]">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Ready
                    </span>
                  ) : (
                    <span
                      className={
                        h.status === 'finishing_soon'
                          ? 'text-[var(--status-warning-text)]'
                          : 'text-[var(--status-danger-text)]'
                      }
                    >
                      {formatDuration(h.remainingSec, { maxParts: 2, showSeconds: false })} left
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {cwl.alerts.length > 0 ? (
          <ul className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-3">
            {cwl.alerts.map((alert, i) => (
              <li
                key={i}
                className="flex items-start gap-2 rounded-lg border border-[var(--status-warning)]/35 bg-[var(--status-warning)]/10 px-3 py-2 text-xs text-[var(--status-warning-text)]"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{alert}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-[var(--status-success)]/35 bg-[var(--status-success)]/10 px-3 py-2.5 text-xs font-medium text-[var(--status-success-text)]">
            <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>All heroes are awake and ready for your {windowHours}h war window!</span>
          </div>
        )}
      </div>
    </section>
  );
}
