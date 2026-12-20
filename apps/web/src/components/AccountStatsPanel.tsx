import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CloudDownload,
  Flame,
  Loader2,
  Shield,
  Sparkles,
  Swords,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import {
  LEGACY_LEAGUE_FAMILIES,
  MAX_RANKED_TIER,
  RANKED_LEAGUE_FAMILIES,
  formatRelativeTime,
  resolveLegacyLeague,
  resolveRankedLeague,
  type PlayerSnapshot,
  type Village,
} from '@eiclashtracker/core';
import { fetchPlayerSnapshots } from '../api';
import { getAssetUrlByName } from '../assets';
import { GameAsset } from './GameAsset';

interface AccountStatsPanelProps {
  village: Village;
  isSignedIn: boolean;
  now: number;
  syncing?: boolean;
  onSyncFromApi?: () => void;
  onOpenAuth?: () => void;
}

type ChartMetric = 'trophies' | 'builderBaseTrophies' | 'warStars';

const METRIC_LABELS: Record<ChartMetric, { label: string; color: string }> = {
  trophies: { label: 'Home Trophies', color: '#f5b942' },
  builderBaseTrophies: { label: 'Builder Trophies', color: '#38bdf8' },
  warStars: { label: 'War Stars', color: '#c084fc' },
};

function SnapshotChart({
  snapshots,
  metric,
}: {
  snapshots: PlayerSnapshot[];
  metric: ChartMetric;
}) {
  const { label, color } = METRIC_LABELS[metric];
  const values = snapshots.map((s) => s[metric]);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(10, maxVal - minVal);
  const firstVal = values[0] ?? 0;
  const lastVal = values[values.length - 1] ?? 0;
  const delta = lastVal - firstVal;

  const w = 520;
  const h = 150;
  const padX = 28;
  const padY = 18;
  const plotW = w - padX * 2;
  const plotH = h - padY * 2;

  const points = snapshots.map((s, i) => {
    const x =
      snapshots.length <= 1 ? padX + plotW / 2 : padX + (i / (snapshots.length - 1)) * plotW;
    const norm = (s[metric] - minVal) / span;
    const y = padY + plotH - norm * plotH;
    return { x, y, val: s[metric], date: s.recordedAt.slice(5, 10) };
  });

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1]!.x.toFixed(1)} ${(h - padY).toFixed(1)} L ${points[0]!.x.toFixed(1)} ${(h - padY).toFixed(1)} Z`
      : '';

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--text-secondary)]">
          {label} ({snapshots.length} {snapshots.length === 1 ? 'snapshot' : 'snapshots'})
        </span>
        {snapshots.length > 1 && (
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
              delta >= 0
                ? 'bg-[var(--status-success)]/15 text-[var(--status-success-text)]'
                : 'bg-[var(--status-danger)]/15 text-[var(--status-danger-text)]'
            }`}
          >
            {delta >= 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString()} change
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`${label} progression chart`}
        className="h-36 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]"
      >
        {/* Subtle horizontal guide lines */}
        {[0.25, 0.5, 0.75].map((frac) => (
          <line
            key={frac}
            x1={padX}
            y1={padY + plotH * frac}
            x2={w - padX}
            y2={padY + plotH * frac}
            stroke="currentColor"
            strokeOpacity={0.08}
            strokeDasharray="4 4"
          />
        ))}
        {areaPath && <path d={areaPath} fill={color} fillOpacity={0.14} />}
        {points.length > 1 && (
          <path d={linePath} fill="none" stroke={color} strokeWidth={2.4} strokeLinejoin="round" />
        )}
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r={3.5} fill={color} />
            {(i === 0 || i === points.length - 1) && (
              <text
                x={p.x}
                y={h - 4}
                textAnchor={i === 0 ? 'start' : 'end'}
                fill="currentColor"
                opacity={0.55}
                fontSize={10}
              >
                {p.date}
              </text>
            )}
          </g>
        ))}
        <text x={padX} y={13} fill="currentColor" opacity={0.6} fontSize={10}>
          Max: {maxVal.toLocaleString()}
        </text>
        <text x={w - padX} y={13} textAnchor="end" fill="currentColor" opacity={0.6} fontSize={10}>
          Now: {lastVal.toLocaleString()}
        </text>
      </svg>
    </div>
  );
}

export function AccountStatsPanel({
  village,
  isSignedIn,
  now,
  syncing = false,
  onSyncFromApi,
  onOpenAuth,
}: AccountStatsPanelProps) {
  const [snapshots, setSnapshots] = useState<PlayerSnapshot[]>([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [metric, setMetric] = useState<ChartMetric>('trophies');
  const [rankTab, setRankTab] = useState<'ranked' | 'legacy'>('ranked');

  const profile = village.playerProfile;
  const rankedLeague = useMemo(() => (profile ? resolveRankedLeague(profile) : null), [profile]);
  const legacyLeague = useMemo(() => (profile ? resolveLegacyLeague(profile) : null), [profile]);

  useEffect(() => {
    if (!isSignedIn) {
      setSnapshots([]);
      return;
    }
    let active = true;
    setLoadingSnapshots(true);
    void fetchPlayerSnapshots(village.id)
      .then((list) => {
        if (active) setSnapshots(list);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingSnapshots(false);
      });
    return () => {
      active = false;
    };
  }, [isSignedIn, village.id, profile?.syncedAt]);

  const chartSnapshots = useMemo(() => {
    if (snapshots.length > 0) return snapshots;
    if (!profile) return [];
    return [
      {
        id: 'current',
        villageId: village.id,
        recordedAt: new Date(profile.syncedAt).toISOString(),
        townHall: village.townHall.value,
        trophies: profile.trophies ?? 0,
        bestTrophies: profile.bestTrophies ?? profile.trophies ?? 0,
        builderBaseTrophies: profile.builderBaseTrophies ?? 0,
        warStars: profile.warStars ?? 0,
        attackWins: profile.attackWins ?? 0,
        defenseWins: profile.defenseWins ?? 0,
        donations: profile.donations ?? 0,
        leagueName: profile.leagueTier?.name ?? profile.league?.name ?? null,
        activeSuperTroops: profile.activeSuperTroops,
        equippedGear: profile.equippedGear,
      },
    ];
  }, [snapshots, profile, village.id, village.townHall.value]);

  if (!profile) {
    return (
      <section
        aria-label="Account rank and loadout tracker"
        className="animate-panel-enter flex flex-col items-center gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-10 text-center shadow-[var(--shadow-card)]"
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]">
          <Trophy className="h-7 w-7" aria-hidden="true" />
        </div>
        <div className="max-w-md space-y-1.5">
          <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
            Sync from Official API to unlock Rank &amp; Loadout Tracking
          </h3>
          <p className="text-xs text-[var(--text-secondary)] sm:text-sm">
            Pull your live Trophies, League badge, Legend stats, War Stars, daily Rank history,
            currently equipped Hero Equipment, and active Super Troops straight from Clash of Clans.
          </p>
        </div>
        {isSignedIn ? (
          <button
            type="button"
            disabled={syncing || !village.tag}
            onClick={onSyncFromApi}
            className="press-scale inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-gold)] px-4 py-2 text-xs font-bold text-[var(--text-on-accent)] hover:bg-[var(--accent-gold-hover)] disabled:opacity-50"
          >
            {syncing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <CloudDownload className="h-4 w-4" aria-hidden="true" />
            )}
            {village.tag ? 'Sync from API now' : 'Add your Player Tag above first'}
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="press-scale inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-gold)] px-4 py-2 text-xs font-bold text-[var(--text-on-accent)] hover:bg-[var(--accent-gold-hover)]"
          >
            Sign in to Sync from API
          </button>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label="Account rank progression and active loadout"
      className="animate-panel-enter space-y-5"
    >
      {/* Top 4 KPI Cards: Ranked League + Legacy Rank, Builder Rank, War & Battles, Clan & Donations */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {/* Ranked Battles League (Current) + Legacy Rank */}
        <div className="rounded-2xl border border-[var(--border-gold)]/55 bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-muted)]">Ranked League</span>
            {rankedLeague?.iconUrl ? (
              <img
                src={rankedLeague.iconUrl}
                alt={rankedLeague.name}
                width={34}
                height={34}
                className="h-8.5 w-8.5 object-contain"
              />
            ) : legacyLeague?.iconUrl ? (
              <img
                src={legacyLeague.iconUrl}
                alt={legacyLeague.currentName}
                width={32}
                height={32}
                className="h-8 w-8 object-contain"
              />
            ) : (
              <Trophy className="h-5 w-5 text-[var(--accent-gold)]" aria-hidden="true" />
            )}
          </div>
          <div className="mt-1 truncate font-display text-lg font-bold text-[var(--text-primary)]">
            {rankedLeague?.placed ? rankedLeague.name : 'Unranked'}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-secondary)] tabular-nums">
            {rankedLeague?.tierNumber ? (
              <span className="rounded-md bg-[var(--accent-gold-soft)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--accent-gold-text)]">
                Tier {rankedLeague.tierNumber}/{MAX_RANKED_TIER}
              </span>
            ) : null}
            <span>{(profile.trophies ?? 0).toLocaleString()} trophies</span>
          </div>
          {legacyLeague && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-1.5 py-0.5 font-semibold text-[var(--text-secondary)]">
                Legacy: {legacyLeague.currentName}
              </span>
              <span className="tabular-nums">
                Best{' '}
                <strong className="text-[var(--text-primary)]">
                  {legacyLeague.bestTrophies.toLocaleString()}
                </strong>
              </span>
            </div>
          )}
          {profile.legendTrophies !== undefined && profile.legendTrophies > 0 && (
            <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[var(--accent-gold-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-gold-text)] tabular-nums">
              <Award className="h-3 w-3" aria-hidden="true" />
              Legend: {profile.legendTrophies.toLocaleString()}
              {profile.legendCurrentSeasonRank ? ` (#${profile.legendCurrentSeasonRank.toLocaleString()})` : ''}
            </div>
          )}
        </div>

        {/* Builder Base Rank */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-muted)]">Builder Base</span>
            <Shield className="h-5 w-5 text-sky-400" aria-hidden="true" />
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums">
            {(profile.builderBaseTrophies ?? 0).toLocaleString()}
          </div>
          <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {profile.builderBaseLeague?.name ?? 'Builder League'} · Best{' '}
            <strong className="text-[var(--text-primary)] tabular-nums">
              {(profile.bestBuilderBaseTrophies ?? 0).toLocaleString()}
            </strong>
          </div>
          {profile.expLevel !== undefined && (
            <div className="mt-1.5 text-[11px] text-[var(--text-muted)] tabular-nums">
              XP Level {profile.expLevel}
            </div>
          )}
        </div>

        {/* War Stars & Season Wins */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-muted)]">War &amp; Battles</span>
            <Swords className="h-5 w-5 text-purple-400" aria-hidden="true" />
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums">
            {(profile.warStars ?? 0).toLocaleString()}{' '}
            <span className="text-xs font-normal text-[var(--text-muted)]">War Stars</span>
          </div>
          <div className="mt-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
            Season: <strong>{profile.attackWins ?? 0}</strong> Atk ·{' '}
            <strong>{profile.defenseWins ?? 0}</strong> Def wins
          </div>
          <div className="mt-1.5 text-[11px] text-[var(--text-muted)]">
            Synced {formatRelativeTime(profile.syncedAt, now)}
          </div>
        </div>

        {/* Clan & Donations */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-muted)]">Clan &amp; Donations</span>
            {profile.clan?.badgeUrl ? (
              <img
                src={profile.clan.badgeUrl}
                alt={profile.clan.name}
                width={30}
                height={30}
                className="h-7.5 w-7.5 object-contain"
              />
            ) : (
              <Users className="h-5 w-5 text-emerald-400" aria-hidden="true" />
            )}
          </div>
          <div className="mt-1 truncate font-display text-base font-bold text-[var(--text-primary)]">
            {profile.clan ? profile.clan.name : 'No Clan'}
          </div>
          <div className="mt-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
            {profile.clan ? `${profile.clan.tag} · Lv ${profile.clan.clanLevel ?? '?'}` : 'Join a clan for War & CWL'}
          </div>
          <div className="mt-1.5 text-[11px] text-[var(--text-muted)] tabular-nums">
            Donated <strong className="text-[var(--text-primary)]">{(profile.donations ?? 0).toLocaleString()}</strong> · Received{' '}
            <strong className="text-[var(--text-primary)]">{(profile.donationsReceived ?? 0).toLocaleString()}</strong>
          </div>
        </div>
      </div>

      {/* Ranked Battles Ladder (Current) + Legacy Ranks (Preserved) */}
      {rankedLeague && legacyLeague && (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Ranked Battles Ladder &amp; Legacy Ranks
              </h3>
            </div>
            <div
              role="tablist"
              aria-label="Switch between Ranked Battles Ladder and Legacy Ranks"
              className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-0.5 text-[11px] font-semibold"
            >
              <button
                type="button"
                role="tab"
                aria-selected={rankTab === 'ranked'}
                onClick={() => setRankTab('ranked')}
                className={`cursor-pointer rounded-lg px-3 py-1 transition-colors ${
                  rankTab === 'ranked'
                    ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Ranked Battles (Current)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rankTab === 'legacy'}
                onClick={() => setRankTab('legacy')}
                className={`cursor-pointer rounded-lg px-3 py-1 transition-colors ${
                  rankTab === 'legacy'
                    ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Legacy Ranks (Classic)
              </button>
            </div>
          </div>

          {rankTab === 'ranked' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  {rankedLeague.iconUrl && (
                    <img
                      src={rankedLeague.iconUrl}
                      alt={rankedLeague.name}
                      width={26}
                      height={26}
                      className="h-6.5 w-6.5 object-contain"
                    />
                  )}
                  <span className="font-bold text-[var(--text-primary)]">
                    {rankedLeague.placed ? rankedLeague.name : 'Not placed in Ranked Battles yet'}
                  </span>
                  {rankedLeague.tierNumber && (
                    <span className="text-[var(--text-muted)] tabular-nums">
                      · {rankedLeague.progressPercent}% of 34-tier ladder
                    </span>
                  )}
                </div>
                {rankedLeague.nextTierName ? (
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Next promotion:{' '}
                    <strong className="text-[var(--accent-gold-text)]">
                      {rankedLeague.nextTierName}
                    </strong>
                  </span>
                ) : rankedLeague.placed ? (
                  <span className="rounded-full bg-[var(--accent-gold-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-gold-text)]">
                    Max Ladder Tier!
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
                {RANKED_LEAGUE_FAMILIES.map((fam, idx) => {
                  const isCurrent = rankedLeague.familyIndex === idx;
                  const isPassed = rankedLeague.familyIndex > idx;
                  return (
                    <div
                      key={fam.id}
                      className={`rounded-xl border px-2.5 py-2 text-center transition-colors ${
                        isCurrent
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] shadow-sm'
                          : isPassed
                            ? 'border-[var(--status-success)]/35 bg-[var(--status-success)]/8'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: fam.accent }}
                          aria-hidden="true"
                        />
                        <span
                          className={`truncate text-[11px] font-bold ${
                            isCurrent ? 'text-[var(--accent-gold-text)]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {fam.shortName}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-[var(--text-muted)] tabular-nums">
                        {fam.id === 'legend'
                          ? 'Legend III–I'
                          : `Tiers ${fam.minTier}–${fam.maxTier}`}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Live Ranked Battles tier is synced from Supercell&apos;s official{' '}
                <code>leagueTier</code> field. Click <strong>Sync from API</strong> if your account
                recently promoted in weekly tournaments.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-2.5 sm:grid-cols-3">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3">
                  <div className="text-[11px] text-[var(--text-muted)]">Current Legacy Bracket</div>
                  <div className="mt-0.5 flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                    {legacyLeague.iconUrl && (
                      <img
                        src={legacyLeague.iconUrl}
                        alt={legacyLeague.currentName}
                        width={22}
                        height={22}
                        className="h-5.5 w-5.5 object-contain"
                      />
                    )}
                    <span>{legacyLeague.currentName}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                    {(profile.trophies ?? 0).toLocaleString()} current trophies
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border-gold)]/45 bg-[var(--bg-surface-sunken)] p-3">
                  <div className="text-[11px] text-[var(--text-muted)]">All-Time Best Legacy Rank</div>
                  <div className="mt-0.5 font-display text-sm font-bold text-[var(--accent-gold-text)]">
                    {legacyLeague.bestName}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                    Peak {legacyLeague.bestTrophies.toLocaleString()} trophies
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3">
                  <div className="text-[11px] text-[var(--text-muted)]">Legend Archive</div>
                  <div className="mt-0.5 font-display text-sm font-bold text-[var(--text-primary)] tabular-nums">
                    {(profile.legendTrophies ?? 0).toLocaleString()} Legend Trophies
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                    {profile.legendBestSeasonTrophies
                      ? `Best season: ${profile.legendBestSeasonTrophies.toLocaleString()}`
                      : 'Reach 5,000+ to earn Legend Trophies'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
                {LEGACY_LEAGUE_FAMILIES.map((fam) => {
                  const isBest = legacyLeague.bestFamily === fam.family;
                  const isCurrent = legacyLeague.currentFamily === fam.family;
                  const reached = legacyLeague.bestTrophies >= fam.minTrophies;
                  return (
                    <div
                      key={fam.family}
                      className={`rounded-xl border px-2 py-1.5 text-center ${
                        isCurrent || isBest
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]'
                          : reached
                            ? 'border-[var(--status-success)]/30 bg-[var(--status-success)]/8'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] opacity-70'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: fam.accent }}
                          aria-hidden="true"
                        />
                        <span className="truncate text-[10.5px] font-bold text-[var(--text-primary)]">
                          {fam.family}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[9.5px] text-[var(--text-muted)] tabular-nums">
                        {fam.minTrophies.toLocaleString()}+
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Preserves the classic Bronze → Legend trophy system alongside your all-time peak
                trophy bracket and Legend League archive.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Rank & Trophy Progression History Chart */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
              Rank Progression History
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['trophies', 'builderBaseTrophies', 'warStars'] as ChartMetric[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMetric(m)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  metric === m
                    ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {METRIC_LABELS[m].label}
              </button>
            ))}
          </div>
        </div>

        {loadingSnapshots ? (
          <div className="flex h-36 items-center justify-center text-xs text-[var(--text-muted)]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading progression history…
          </div>
        ) : (
          <SnapshotChart snapshots={chartSnapshots} metric={metric} />
        )}
        <p className="mt-2 text-[11px] text-[var(--text-muted)]">
          Each time you sync from the official API on a new day, EiClash saves a snapshot to track
          your Trophy, Builder Base, and War Star climb.
        </p>
      </div>

      {/* Currently Equipped Hero Equipment + Active Super Troops */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] lg:col-span-2">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Currently Equipped Hero Gear
              </h3>
            </div>
            <span className="text-[11px] text-[var(--text-muted)]">Live from official API</span>
          </div>

          {profile.equippedGear.length === 0 ? (
            <p className="py-4 text-xs text-[var(--text-muted)]">
              No equipped Hero Equipment reported in your latest API sync.
            </p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {profile.equippedGear.map((h) => (
                <div
                  key={h.heroName}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3"
                >
                  <div className="flex items-center gap-2.5">
                    <GameAsset
                      src={getAssetUrlByName('hero', h.heroName)}
                      alt={h.heroName}
                      width={36}
                      height={36}
                      category="hero"
                      heroPedestal
                    />
                    <div className="min-w-0">
                      <div className="truncate font-display text-xs font-bold text-[var(--text-primary)]">
                        {h.heroName}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        Lv {h.heroLevel}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {h.equipment.map((eq) => (
                      <div
                        key={eq.name}
                        className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px]"
                      >
                        <GameAsset
                          src={getAssetUrlByName('equipment', eq.name)}
                          alt={eq.name}
                          width={20}
                          height={20}
                          category="equipment"
                          decorative
                        />
                        <span className="font-medium text-[var(--text-primary)]">{eq.name}</span>
                        <span className="font-bold text-[var(--accent-gold-text)] tabular-nums">
                          Lv {eq.level}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Active Super Troops */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
          <div className="mb-3 flex items-center gap-2">
            <Flame className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
              Active Super Troops
            </h3>
          </div>

          {profile.activeSuperTroops.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-5 text-center text-xs text-[var(--text-muted)]">
              No Super Troops boosted right now.
            </p>
          ) : (
            <div className="space-y-2">
              {profile.activeSuperTroops.map((troop) => (
                <div
                  key={troop}
                  className="flex items-center gap-2.5 rounded-xl border border-[var(--border-gold)]/50 bg-[var(--accent-gold-soft)] px-3 py-2"
                >
                  <GameAsset
                    src={getAssetUrlByName('troop', troop)}
                    alt={troop}
                    width={32}
                    height={32}
                    category="troop"
                    pedestal
                  />
                  <span className="text-xs font-bold text-[var(--text-primary)]">{troop}</span>
                </div>
              ))}
            </div>
          )}

          <p className="mt-3 text-[11px] text-[var(--text-muted)]">
            Supercell’s official API does not expose past battle logs — use the{' '}
            <strong className="text-[var(--text-primary)]">Army Composer</strong> tab to save &amp;
            log your most-used War and Farming armies, Heroes, and Pets.
          </p>
        </div>
      </div>
    </section>
  );
}
