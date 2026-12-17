import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Flame,
  Link2,
  Minus,
  Plus,
  QrCode,
  Save,
  Sparkles,
  Swords,
  Trash2,
} from 'lucide-react';
import {
  ARMY_CATALOG,
  HERO_NAMES,
  PET_NAMES,
  SUPER_TROOP_DE_COST,
  buildCocArmyLink,
  computeArmyTotals,
  findCatalogUnit,
  getArmyCapsForTh,
  parseCocArmyLink,
  summarizeFavoriteUsage,
  type ArmyEntry,
  type ArmyUnitKind,
  type HeroPetPair,
  type SavedArmy,
  type Village,
} from '@eiclashtracker/core';
import { getAssetUrlByName } from '../assets';
import { GameAsset } from './GameAsset';
import { QrCodeCard } from './QrCodeCanvas';

const ARMIES_STORAGE_KEY = 'eiclash:armies:v1';

interface ArmyComposerProps {
  village: Village;
  onNotice?: (message: string) => void;
}

type PickerTab = 'troop' | 'super_troop' | 'spell' | 'siege' | 'heroes';

function loadSavedArmies(villageId: string): SavedArmy[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(ARMIES_STORAGE_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, SavedArmy[]>;
    return Array.isArray(map[villageId]) ? map[villageId]! : [];
  } catch {
    return [];
  }
}

function persistSavedArmies(villageId: string, armies: SavedArmy[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(ARMIES_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, SavedArmy[]>) : {};
    map[villageId] = armies;
    window.localStorage.setItem(ARMIES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

function defaultHeroPets(): HeroPetPair[] {
  return [
    { heroName: 'Barbarian King', petName: 'Phoenix' },
    { heroName: 'Archer Queen', petName: 'Unicorn' },
    { heroName: 'Grand Warden', petName: 'Diggy' },
    { heroName: 'Royal Champion', petName: 'Spirit Fox' },
  ];
}

export function ArmyComposer({ village, onNotice }: ArmyComposerProps) {
  const th = village.townHall.value;
  const caps = useMemo(() => getArmyCapsForTh(th), [th]);

  const [savedArmies, setSavedArmies] = useState<SavedArmy[]>(() => loadSavedArmies(village.id));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [armyName, setArmyName] = useState('War Army');
  const [armyTag, setArmyTag] = useState<SavedArmy['tag']>('war');
  const [entries, setEntries] = useState<ArmyEntry[]>([]);
  const [heroPets, setHeroPets] = useState<HeroPetPair[]>(defaultHeroPets);
  const [pickerTab, setPickerTab] = useState<PickerTab>('troop');
  const [importLink, setImportLink] = useState('');
  const [showQr, setShowQr] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSavedArmies(loadSavedArmies(village.id));
  }, [village.id]);

  const totals = useMemo(() => computeArmyTotals(entries, th), [entries, th]);
  const copyLink = useMemo(() => buildCocArmyLink(entries), [entries]);
  const usageSummary = useMemo(() => summarizeFavoriteUsage(savedArmies), [savedArmies]);

  const adjustUnit = (kind: ArmyUnitKind, armyId: number, delta: number) => {
    setEntries((prev) => {
      const idx = prev.findIndex((e) => e.kind === kind && e.armyId === armyId);
      if (idx === -1) {
        if (delta <= 0) return prev;
        return [...prev, { kind, armyId, count: delta }];
      }
      const nextCount = prev[idx]!.count + delta;
      if (nextCount <= 0) return prev.filter((_, i) => i !== idx);
      return prev.map((e, i) => (i === idx ? { ...e, count: nextCount } : e));
    });
  };

  const handleSaveArmy = () => {
    if (entries.length === 0) {
      onNotice?.('Add at least one troop or spell before saving.');
      return;
    }
    const superTroops = entries
      .filter((e) => e.kind === 'super_troop')
      .map((e) => findCatalogUnit(e.kind, e.armyId)?.name)
      .filter((n): n is string => Boolean(n));

    const existing = editingId ? savedArmies.find((a) => a.id === editingId) : null;
    const record: SavedArmy = {
      id: existing?.id ?? `army-${Date.now()}`,
      name: armyName.trim() || 'Untitled Army',
      tag: armyTag,
      townHall: th,
      entries,
      heroPets,
      superTroops,
      uses: existing?.uses ?? 0,
      updatedAt: new Date().toISOString(),
    };
    const next = [record, ...savedArmies.filter((a) => a.id !== record.id)];
    setSavedArmies(next);
    persistSavedArmies(village.id, next);
    setEditingId(record.id);
    onNotice?.(`Saved army "${record.name}".`);
  };

  const handleLogAttack = (id: string) => {
    const next = savedArmies.map((a) =>
      a.id === id ? { ...a, uses: a.uses + 1, updatedAt: new Date().toISOString() } : a,
    );
    setSavedArmies(next);
    persistSavedArmies(village.id, next);
  };

  const handleDeleteArmy = (id: string) => {
    const next = savedArmies.filter((a) => a.id !== id);
    setSavedArmies(next);
    persistSavedArmies(village.id, next);
    if (editingId === id) setEditingId(null);
  };

  const handleImportLink = () => {
    const parsed = parseCocArmyLink(importLink);
    if (!parsed) {
      onNotice?.('Invalid Clash of Clans CopyArmy link.');
      return;
    }
    setEntries(parsed);
    setImportLink('');
    onNotice?.(`Imported ${parsed.length} unit/spell groups from CoC link.`);
  };

  const handleCopyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotice?.('Could not copy army link.');
    }
  };

  const catalogForTab = useMemo(
    () =>
      pickerTab === 'heroes'
        ? []
        : ARMY_CATALOG.filter((u) => u.kind === pickerTab && u.minTh <= Math.max(th, 12)),
    [pickerTab, th],
  );

  const countOf = (kind: ArmyUnitKind, armyId: number) =>
    entries.find((e) => e.kind === kind && e.armyId === armyId)?.count ?? 0;

  return (
    <section aria-label="Army Composer and Super Troop Planner" className="animate-panel-enter space-y-5">
      {/* Header & Housing Space Bars */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Swords className="h-5 w-5 text-[var(--accent-gold)]" aria-hidden="true" />
            <input
              type="text"
              value={armyName}
              onChange={(e) => setArmyName(e.target.value)}
              maxLength={60}
              aria-label="Army name"
              className="w-44 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-1.5 font-display text-sm font-bold text-[var(--text-primary)] focus:border-[var(--accent-gold)] focus:outline-none sm:w-56"
            />
            <select
              aria-label="Army category"
              value={armyTag}
              onChange={(e) => setArmyTag(e.target.value as SavedArmy['tag'])}
              className="min-h-[36px] cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2.5 text-xs font-semibold text-[var(--text-primary)]"
            >
              <option value="war">War</option>
              <option value="cwl">CWL</option>
              <option value="farming">Farming</option>
              <option value="legend">Legend</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveArmy}
              className="press-scale inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-3.5 py-1.5 text-xs font-bold text-[var(--text-on-accent)] hover:bg-[var(--accent-gold-hover)]"
            >
              <Save className="h-3.5 w-3.5" />
              Save Army
            </button>
            <button
              type="button"
              onClick={() => {
                setEntries([]);
                setEditingId(null);
              }}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Clear
            </button>
          </div>
        </div>

        {/* Live Capacity Bars */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-[var(--text-muted)]">Army Camps (TH{th})</span>
              <span className={totals.overTroopCap ? 'text-[var(--status-danger-text)]' : 'text-[var(--text-primary)]'}>
                {totals.troopSpace} / {caps.troopSpace}
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--bg-surface)]">
              <div
                className={`h-full rounded-full transition-all ${totals.overTroopCap ? 'bg-rose-500' : 'bg-[var(--accent-gold)]'}`}
                style={{ width: `${Math.min(100, (totals.troopSpace / Math.max(1, caps.troopSpace)) * 100)}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-[var(--text-muted)]">Spell Capacity</span>
              <span className={totals.overSpellCap ? 'text-[var(--status-danger-text)]' : 'text-[var(--text-primary)]'}>
                {totals.spellSpace} / {caps.spellSpace}
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--bg-surface)]">
              <div
                className={`h-full rounded-full transition-all ${totals.overSpellCap ? 'bg-rose-500' : 'bg-sky-400'}`}
                style={{ width: `${Math.min(100, (totals.spellSpace / Math.max(1, caps.spellSpace)) * 100)}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-[var(--text-muted)]">Siege Machines</span>
              <span className={totals.overSiegeCap ? 'text-[var(--status-danger-text)]' : 'text-[var(--text-primary)]'}>
                {totals.siegeCount} / {caps.siegeSlots}
              </span>
            </div>
            <div className="mt-1.5 text-[11px] text-[var(--text-muted)]">
              {caps.siegeSlots === 0 ? 'Unlocks at TH12' : '1 active Siege per attack'}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                Super Slots
              </span>
              <span className={totals.superTroopCount > caps.superTroopSlots ? 'text-[var(--status-danger-text)]' : 'text-[var(--text-primary)]'}>
                {totals.superTroopCount} / {caps.superTroopSlots}
              </span>
            </div>
            <div className="mt-1.5 text-[11px] text-[var(--text-muted)] tabular-nums">
              {totals.superTroopCount > 0
                ? `${(totals.superTroopDarkElixirCost / 1000).toFixed(0)}k DE or ${totals.superTroopCount} Super Potion(s)`
                : `${SUPER_TROOP_DE_COST / 1000}k DE / 3-day boost`}
            </div>
          </div>
        </div>

        {/* Active composition strip + CoC CopyArmy actions */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3">
          {entries.length === 0 ? (
            <span className="text-xs text-[var(--text-muted)]">
              Pick troops, spells, and a siege machine below to build your army &amp; generate a Clash of Clans CopyArmy QR code.
            </span>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {entries.map((e) => {
                const unit = findCatalogUnit(e.kind, e.armyId);
                if (!unit) return null;
                return (
                  <button
                    key={`${e.kind}-${e.armyId}`}
                    type="button"
                    onClick={() => adjustUnit(e.kind, e.armyId, -1)}
                    title="Click to remove 1"
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-rose-400"
                  >
                    <GameAsset
                      src={getAssetUrlByName(unit.assetCategory, unit.name)}
                      alt={unit.name}
                      width={20}
                      height={20}
                      category={unit.assetCategory}
                      decorative
                    />
                    <span>{unit.name}</span>
                    <span className="text-[var(--accent-gold-text)] tabular-nums">×{e.count}</span>
                  </button>
                );
              })}
            </div>
          )}

          {copyLink && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopyLink(copyLink)}
                className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-2.5 text-xs font-bold text-[var(--accent-gold-text)]"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied!' : 'Copy CoC Link'}
              </button>
              <a
                href={copyLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open in Game
              </a>
              <button
                type="button"
                onClick={() => setShowQr((s) => !s)}
                className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
              >
                <QrCode className="h-3.5 w-3.5" />
                QR
              </button>
            </div>
          )}
        </div>

        {showQr && copyLink && (
          <div className="mt-3 max-w-xs">
            <QrCodeCard
              url={copyLink}
              title={armyName || 'Clash of Clans Army'}
              subtitle="Scan with your phone camera to copy directly into Clash of Clans"
            />
          </div>
        )}

        {/* Paste official CopyArmy link */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Link2 className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="url"
              value={importLink}
              onChange={(e) => setImportLink(e.target.value)}
              placeholder="Paste an official Clash of Clans CopyArmy link to import…"
              className="min-h-[36px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-gold)] focus:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={!importLink.trim()}
            onClick={handleImportLink}
            className="min-h-[36px] cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-raised)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-45"
          >
            Import Link
          </button>
        </div>
      </div>

      {/* Unit / Spell / Hero-Pet Picker */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
        <div className="mb-3 flex flex-wrap gap-1.5">
          {(
            [
              ['troop', 'Troops'],
              ['super_troop', 'Super Troops'],
              ['spell', 'Spells'],
              ['siege', 'Siege Machines'],
              ['heroes', 'Heroes & Pets'],
            ] as [PickerTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPickerTab(id)}
              className={`min-h-[34px] cursor-pointer rounded-xl px-3 text-xs font-semibold transition-colors ${
                pickerTab === id
                  ? 'bg-[var(--accent-primary)] text-[var(--text-on-primary)]'
                  : 'border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {pickerTab === 'heroes' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {HERO_NAMES.map((hero) => {
              const pair = heroPets.find((hp) => hp.heroName === hero);
              const enabled = Boolean(pair);
              return (
                <div
                  key={hero}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${
                    enabled
                      ? 'border-[var(--border-gold)] bg-[var(--accent-gold-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] opacity-75'
                  }`}
                >
                  <label className="flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setHeroPets((prev) => [...prev, { heroName: hero, petName: null }]);
                        } else {
                          setHeroPets((prev) => prev.filter((hp) => hp.heroName !== hero));
                        }
                      }}
                      className="h-4 w-4 accent-[var(--accent-gold)]"
                    />
                    <GameAsset
                      src={getAssetUrlByName('hero', hero)}
                      alt={hero}
                      width={34}
                      height={34}
                      category="hero"
                      heroPedestal
                    />
                    <span className="font-display text-xs font-bold text-[var(--text-primary)]">
                      {hero}
                    </span>
                  </label>

                  {enabled && (
                    <select
                      aria-label={`Pet for ${hero}`}
                      value={pair?.petName ?? ''}
                      onChange={(e) => {
                        const val = e.target.value || null;
                        setHeroPets((prev) =>
                          prev.map((hp) => (hp.heroName === hero ? { ...hp, petName: val } : hp)),
                        );
                      }}
                      className="min-h-[34px] cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs font-medium text-[var(--text-primary)]"
                    >
                      <option value="">No Pet</option>
                      {PET_NAMES.map((pet) => (
                        <option key={pet} value={pet}>
                          {pet}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {catalogForTab.map((unit) => {
              const cnt = countOf(unit.kind, unit.armyId);
              return (
                <div
                  key={`${unit.kind}-${unit.armyId}`}
                  className={`flex flex-col justify-between rounded-xl border p-2.5 transition-colors ${
                    cnt > 0
                      ? 'border-[var(--border-gold)] bg-[var(--accent-gold-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <GameAsset
                      src={getAssetUrlByName(unit.assetCategory, unit.name)}
                      alt={unit.name}
                      width={32}
                      height={32}
                      category={unit.assetCategory}
                      pedestal
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                        {unit.name}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
                        {unit.housingSpace} space
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-1">
                    <button
                      type="button"
                      disabled={cnt <= 0}
                      onClick={() => adjustUnit(unit.kind, unit.armyId, -1)}
                      aria-label={`Remove ${unit.name}`}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] disabled:opacity-35"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="text-xs font-bold text-[var(--text-primary)] tabular-nums">
                      {cnt}
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustUnit(unit.kind, unit.armyId, 1)}
                      aria-label={`Add ${unit.name}`}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-[var(--accent-gold)] text-[var(--text-on-accent)]"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Saved Favorite Armies + Most-Used Troops, Heroes & Pets */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
          <h3 className="mb-3 font-display text-sm font-bold text-[var(--text-primary)]">
            Saved Go-To Armies ({savedArmies.length})
          </h3>
          {savedArmies.length === 0 ? (
            <p className="py-4 text-xs text-[var(--text-muted)]">
              Save your War, CWL, or Farming armies above, then click <strong>+1 Used</strong> after
              attacks to track your most-used troops, heroes, and pets.
            </p>
          ) : (
            <div className="space-y-2">
              {savedArmies.map((a) => {
                const url = buildCocArmyLink(a.entries);
                return (
                  <div
                    key={a.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(a.id);
                        setArmyName(a.name);
                        setArmyTag(a.tag);
                        setEntries(a.entries);
                        setHeroPets(a.heroPets);
                      }}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="truncate font-bold text-[var(--text-primary)]">{a.name}</span>
                        <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                          {a.tag}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                        {a.entries.length} groups · Logged {a.uses}×
                      </div>
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleLogAttack(a.id)}
                        className="cursor-pointer rounded-lg border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-2 py-1 text-[11px] font-bold text-[var(--accent-gold-text)]"
                      >
                        +1 Used
                      </button>
                      {url && (
                        <button
                          type="button"
                          onClick={() => void handleCopyLink(url)}
                          title="Copy CoC Army Link"
                          className="cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteArmy(a.id)}
                        aria-label={`Delete ${a.name}`}
                        className="cursor-pointer rounded-lg p-1.5 text-[var(--text-muted)] hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--accent-gold)]" />
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Most Used Troops, Heroes &amp; Pets
              </h3>
            </div>
            <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {usageSummary.totalLoggedAttacks} attacks logged
            </span>
          </div>

          {usageSummary.totalLoggedAttacks === 0 ? (
            <p className="py-4 text-xs text-[var(--text-muted)]">
              Log attacks with <strong>+1 Used</strong> on your saved armies to see your top Troops,
              Heroes, and Pets here.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {usageSummary.topTroops.length > 0 && (
                <div>
                  <div className="mb-1 text-[10px] font-bold tracking-wider uppercase text-[var(--text-muted)]">
                    Top Troops &amp; Spells
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {usageSummary.topTroops.map((t) => (
                      <span
                        key={t.name}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2 py-1 font-semibold text-[var(--text-primary)] tabular-nums"
                      >
                        {t.name} <span className="text-[var(--accent-gold-text)]">({t.totalUses}×)</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {usageSummary.topHeroes.length > 0 && (
                <div>
                  <div className="mb-1 text-[10px] font-bold tracking-wider uppercase text-[var(--text-muted)]">
                    Most Used Heroes
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {usageSummary.topHeroes.map((h) => (
                      <span
                        key={h.name}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2 py-1 font-semibold text-[var(--text-primary)] tabular-nums"
                      >
                        {h.name} <span className="text-[var(--accent-gold-text)]">({h.totalUses}×)</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {usageSummary.topPets.length > 0 && (
                <div>
                  <div className="mb-1 text-[10px] font-bold tracking-wider uppercase text-[var(--text-muted)]">
                    Most Used Pets
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {usageSummary.topPets.map((p) => (
                      <span
                        key={p.name}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2 py-1 font-semibold text-[var(--text-primary)] tabular-nums"
                      >
                        {p.name} <span className="text-[var(--accent-gold-text)]">({p.totalUses}×)</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
