import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Flame,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Shield,
  Star,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import type { Village } from '@eiclashtracker/core';
import {
  ApiError,
  fetchClanCurrentWar,
  fetchClanProfile,
  type ClanProfileResponse,
  type ClanWarResponse,
} from '../api';
import { getTownHallAssetUrl } from '../assets';
import { GameAsset } from './GameAsset';

interface ClanHubProps {
  village: Village;
}

type RosterSort = 'rank' | 'th' | 'trophies' | 'donations';

function formatRole(role: string): string {
  if (role === 'leader') return 'Leader';
  if (role === 'coLeader') return 'Co-Leader';
  if (role === 'admin') return 'Elder';
  return 'Member';
}

export function ClanHub({ village }: ClanHubProps) {
  const detectedTag = village.playerProfile?.clan?.tag ?? '';
  const [tagInput, setTagInput] = useState(detectedTag);
  const [activeTag, setActiveTag] = useState(detectedTag);
  const [clanData, setClanData] = useState<ClanProfileResponse['clan'] | null>(null);
  const [warData, setWarData] = useState<ClanWarResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<RosterSort>('th');

  useEffect(() => {
    if (detectedTag && !activeTag) {
      setTagInput(detectedTag);
      setActiveTag(detectedTag);
    }
  }, [detectedTag, activeTag]);

  const loadClan = useCallback(async (tag: string) => {
    const cleaned = tag.trim();
    if (!cleaned) return;
    setLoading(true);
    setError(null);
    try {
      const [profileRes, warRes] = await Promise.all([
        fetchClanProfile(cleaned),
        fetchClanCurrentWar(cleaned).catch(() => null),
      ]);
      setClanData(profileRes.clan);
      setWarData(warRes);
    } catch (err) {
      setClanData(null);
      setWarData(null);
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Could not load clan details right now.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTag) void loadClan(activeTag);
  }, [activeTag, loadClan]);

  const sortedMembers = useMemo(() => {
    if (!clanData?.memberList) return [];
    const list = [...clanData.memberList];
    if (sortBy === 'th') {
      list.sort((a, b) => b.townHallLevel - a.townHallLevel || b.trophies - a.trophies);
    } else if (sortBy === 'trophies') {
      list.sort((a, b) => b.trophies - a.trophies);
    } else if (sortBy === 'donations') {
      list.sort((a, b) => b.donations - a.donations);
    } else {
      list.sort((a, b) => a.clanRank - b.clanRank);
    }
    return list;
  }, [clanData, sortBy]);

  return (
    <section aria-label="Clan Dashboard and War Tracker" className="animate-panel-enter space-y-5">
      {/* Clan Tag Search Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const next = tagInput.trim();
          if (next) {
            setActiveTag(next);
            void loadClan(next);
          }
        }}
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]"
      >
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <label htmlFor="clan-tag-search" className="sr-only">
            Clash of Clans Clan Tag
          </label>
          <input
            id="clan-tag-search"
            type="text"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            placeholder="Enter Clan Tag (e.g. #2PP8YQ9V)…"
            className="min-h-[40px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] py-2 pr-3 pl-9 font-mono text-xs uppercase text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-gold)] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !tagInput.trim()}
          className="press-scale inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-4 text-xs font-bold text-[var(--text-on-accent)] hover:bg-[var(--accent-gold-hover)] disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Load Clan
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 px-4 py-3 text-xs font-medium text-[var(--status-danger-text)]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!clanData && !loading && !error && (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-10 text-center text-xs text-[var(--text-secondary)]">
          Sync your village from the official API to auto-load your Clan, or enter any Clan Tag above
          to inspect its CWL league, War scoreboard, and member roster.
        </div>
      )}

      {clanData && (
        <>
          {/* Clan Header Overview */}
          <div className="rounded-2xl border border-[var(--border-gold)]/55 bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                {clanData.badgeUrls?.medium ? (
                  <img
                    src={clanData.badgeUrls.medium}
                    alt={clanData.name}
                    width={56}
                    height={56}
                    className="h-14 w-14 shrink-0 object-contain"
                  />
                ) : (
                  <Shield className="h-12 w-12 text-[var(--accent-gold)]" />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                      {clanData.name}
                    </h3>
                    <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-muted)]">
                      {clanData.tag}
                    </span>
                    <span className="rounded-full bg-[var(--accent-gold-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-gold-text)]">
                      Lv {clanData.clanLevel}
                    </span>
                  </div>
                  {clanData.description && (
                    <p className="mt-1 max-w-xl text-xs text-[var(--text-secondary)]">
                      {clanData.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-xs tabular-nums">
                {clanData.warLeague && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                      CWL League
                    </div>
                    <div className="font-bold text-[var(--accent-gold-text)]">
                      {clanData.warLeague.name}
                    </div>
                  </div>
                )}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                    War Wins / Streak
                  </div>
                  <div className="flex items-center gap-1 font-bold text-[var(--text-primary)]">
                    <span>{clanData.warWins}</span>
                    {clanData.warWinStreak > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-amber-400">
                        <Flame className="h-3.5 w-3.5" />
                        {clanData.warWinStreak}
                      </span>
                    )}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                    Members
                  </div>
                  <div className="font-bold text-[var(--text-primary)]">{clanData.members} / 50</div>
                </div>
              </div>
            </div>
          </div>

          {/* Live War Scoreboard */}
          {warData && (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Swords className="h-4 w-4 text-[var(--accent-gold)]" />
                  <h4 className="font-display text-sm font-bold text-[var(--text-primary)]">
                    Current Clan War
                  </h4>
                </div>
                {warData.war?.state && (
                  <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                    {warData.war.state}
                  </span>
                )}
              </div>

              {warData.privateWarLog ? (
                <div className="flex items-center gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-4 py-4 text-xs text-[var(--text-muted)]">
                  <Lock className="h-4 w-4 shrink-0" />
                  <span>
                    This clan’s War Log is set to private in Clash of Clans. Clan Leaders can enable
                    Public War Log in Clan Settings to view live war scoreboards.
                  </span>
                </div>
              ) : !warData.war || warData.war.state === 'notInWar' || !warData.war.clan ? (
                <p className="text-xs text-[var(--text-muted)]">
                  This clan is not currently in a classic Clan War (or is in CWL rounds).
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-[var(--border-gold)]/50 bg-[var(--accent-gold-soft)] p-3">
                      <div className="font-display text-sm font-bold text-[var(--text-primary)]">
                        {warData.war.clan.name}
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-xs font-semibold tabular-nums">
                        <span className="inline-flex items-center gap-1 text-[var(--accent-gold-text)]">
                          <Star className="h-3.5 w-3.5 fill-current" />
                          {warData.war.clan.stars}
                        </span>
                        <span className="text-[var(--text-secondary)]">
                          {warData.war.clan.destructionPercentage.toFixed(1)}%
                        </span>
                        <span className="text-[var(--text-muted)]">
                          {warData.war.clan.attacks}/
                          {(warData.war.teamSize ?? 0) * (warData.war.attacksPerMember ?? 2)} atks
                        </span>
                      </div>
                    </div>

                    {warData.war.opponent && (
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3">
                        <div className="font-display text-sm font-bold text-[var(--text-primary)]">
                          {warData.war.opponent.name}
                        </div>
                        <div className="mt-1 flex items-center gap-3 text-xs font-semibold tabular-nums">
                          <span className="inline-flex items-center gap-1 text-rose-400">
                            <Star className="h-3.5 w-3.5 fill-current" />
                            {warData.war.opponent.stars}
                          </span>
                          <span className="text-[var(--text-secondary)]">
                            {warData.war.opponent.destructionPercentage.toFixed(1)}%
                          </span>
                          <span className="text-[var(--text-muted)]">
                            {warData.war.opponent.attacks}/
                            {(warData.war.teamSize ?? 0) * (warData.war.attacksPerMember ?? 2)} atks
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {warData.war.clan.members && warData.war.clan.members.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {[...warData.war.clan.members]
                        .sort((a, b) => a.mapPosition - b.mapPosition)
                        .map((m) => {
                          const used = m.attacks?.length ?? 0;
                          const maxAtk = warData.war?.attacksPerMember ?? 2;
                          const rem = Math.max(0, maxAtk - used);
                          return (
                            <span
                              key={m.tag}
                              className={`rounded-lg border px-2 py-1 font-medium tabular-nums ${
                                rem === 0
                                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)]'
                              }`}
                            >
                              #{m.mapPosition} {m.name} (TH{m.townhallLevel}) · {used}/{maxAtk}
                            </span>
                          );
                        })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Member Roster */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[var(--accent-gold)]" />
                <h4 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  Member Roster ({sortedMembers.length})
                </h4>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ['th', 'Town Hall'],
                    ['trophies', 'Trophies'],
                    ['donations', 'Donations'],
                    ['rank', 'Rank'],
                  ] as [RosterSort, string][]
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSortBy(k)}
                    className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      sortBy === k
                        ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                        : 'border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                    <th className="py-2 pr-3 font-semibold">#</th>
                    <th className="py-2 pr-3 font-semibold">Player</th>
                    <th className="py-2 pr-3 font-semibold">TH</th>
                    <th className="py-2 pr-3 font-semibold">Trophies</th>
                    <th className="py-2 pr-3 font-semibold">Donated / Recv</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]/50">
                  {sortedMembers.map((m) => (
                    <tr key={m.tag} className="hover:bg-[var(--bg-surface-sunken)]/60">
                      <td className="py-2 pr-3 font-mono text-[var(--text-muted)] tabular-nums">
                        {m.clanRank}
                      </td>
                      <td className="py-2 pr-3">
                        <div className="font-semibold text-[var(--text-primary)]">{m.name}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {formatRole(m.role)} · {m.tag}
                        </div>
                      </td>
                      <td className="py-2 pr-3">
                        <div className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
                          <GameAsset
                            src={getTownHallAssetUrl(m.townHallLevel)}
                            alt={`TH${m.townHallLevel}`}
                            width={24}
                            height={24}
                            category="townhall"
                            decorative
                          />
                          <span>TH{m.townHallLevel}</span>
                        </div>
                      </td>
                      <td className="py-2 pr-3 font-semibold tabular-nums">
                        <span className="inline-flex items-center gap-1 text-[var(--accent-gold-text)]">
                          <Trophy className="h-3 w-3" />
                          {m.trophies.toLocaleString()}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-[var(--text-secondary)] tabular-nums">
                        <strong className="text-[var(--text-primary)]">
                          {m.donations.toLocaleString()}
                        </strong>{' '}
                        / {m.donationsReceived.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
