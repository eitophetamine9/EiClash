import type { Dataset, Village } from './types';
import { getItem, getLevel, maxLevelAt } from './dataset';

export type LeagueTierId =
  | 'legend'
  | 'titan_1'
  | 'champion_1'
  | 'master_1'
  | 'crystal_1'
  | 'gold_1';

export interface LeagueOrePreset {
  id: LeagueTierId;
  label: string;
  dailyShiny: number;
  dailyGlowy: number;
}

export const LEAGUE_ORE_PRESETS: LeagueOrePreset[] = [
  { id: 'legend', label: 'Legend League', dailyShiny: 1000, dailyGlowy: 54 },
  { id: 'titan_1', label: 'Titan I', dailyShiny: 925, dailyGlowy: 50 },
  { id: 'champion_1', label: 'Champion I', dailyShiny: 725, dailyGlowy: 42 },
  { id: 'master_1', label: 'Master I', dailyShiny: 550, dailyGlowy: 34 },
  { id: 'crystal_1', label: 'Crystal I', dailyShiny: 450, dailyGlowy: 26 },
  { id: 'gold_1', label: 'Gold I', dailyShiny: 350, dailyGlowy: 18 },
];

export interface OreEconomyOptions {
  dataset: Dataset;
  league: LeagueTierId;
  /** Wars fought per week (e.g. 3.5 = back-to-back wars, 2 = casual, 0 = none). */
  warsPerWeek: number;
  /** Expected war win rate 0..1 (default 0.5). */
  warWinRate?: number;
  /** Optional target Town Hall override (defaults to current TH). */
  targetHall?: number;
}

export interface OwnedEquipmentOreRow {
  itemId: number;
  name: string;
  hero: string;
  rarity: 'Common' | 'Epic';
  level: number;
  targetMax: number;
  remainingShiny: number;
  remainingGlowy: number;
  remainingStarry: number;
  maxed: boolean;
}

export interface OreEconomyReport {
  ownedCount: number;
  maxedCount: number;
  dailyIncome: {
    shiny: number;
    glowy: number;
    starry: number;
  };
  remaining: {
    shiny: number;
    glowy: number;
    starry: number;
  };
  daysToMax: {
    shiny: number;
    glowy: number;
    starry: number;
    overall: number;
  };
  bottleneck: 'Shiny Ore' | 'Glowy Ore' | 'Starry Ore' | 'None';
  equipment: OwnedEquipmentOreRow[];
}

/**
 * Calculate remaining Shiny, Glowy, and Starry Ore across ONLY owned Hero Equipment
 * and project days to max based on daily Star Bonus + Clan War Ore income.
 */
export function calculateOreEconomy(village: Village, opts: OreEconomyOptions): OreEconomyReport {
  const { dataset, league } = opts;
  const targetHall = opts.targetHall ?? village.townHall.value;
  const winRate = Math.max(0, Math.min(1, opts.warWinRate ?? 0.5));
  const warsPerWeek = Math.max(0, Math.min(3.5, opts.warsPerWeek));

  const preset = LEAGUE_ORE_PRESETS.find((p) => p.id === league) ?? LEAGUE_ORE_PRESETS[1]!;

  // Per-war win payout scales with Town Hall (two attacks per war; loss gives 50% of win payout)
  const thFactor = targetHall >= 16 ? 1 : targetHall >= 14 ? 0.85 : targetHall >= 12 ? 0.72 : 0.58;
  const winShinyPerWar = Math.round(2220 * thFactor);
  const winGlowyPerWar = Math.round(78 * thFactor);
  const winStarryPerWar = targetHall >= 16 ? 12 : targetHall >= 14 ? 10 : targetHall >= 12 ? 8 : 6;

  const expectedMult = winRate * 1 + (1 - winRate) * 0.5;
  const warsPerDay = warsPerWeek / 7;

  const dailyShiny = Math.round(preset.dailyShiny + winShinyPerWar * expectedMult * warsPerDay);
  const dailyGlowy = Number((preset.dailyGlowy + winGlowyPerWar * expectedMult * warsPerDay).toFixed(1));
  const dailyStarry = Number((winStarryPerWar * expectedMult * warsPerDay).toFixed(2));

  const equipment: OwnedEquipmentOreRow[] = [];
  let remShiny = 0;
  let remGlowy = 0;
  let remStarry = 0;

  for (const g of village.groups) {
    if (g.village !== 'home') continue;
    const item = getItem(dataset, g.itemId);
    if (!item || item.category !== 'equipment') continue;

    const targetMax = maxLevelAt(dataset, item, targetHall);
    if (targetMax <= 0) continue;

    const curLvl = g.level.value;
    let s = 0;
    let gl = 0;
    let st = 0;
    for (let lvl = curLvl + 1; lvl <= targetMax; lvl++) {
      const row = getLevel(item, lvl);
      if (!row) continue;
      s += row.cost['Shiny Ore'] ?? 0;
      gl += row.cost['Glowy Ore'] ?? 0;
      st += row.cost['Starry Ore'] ?? 0;
    }

    remShiny += s;
    remGlowy += gl;
    remStarry += st;

    equipment.push({
      itemId: item.id,
      name: item.name,
      hero: item.hero ?? 'Hero',
      rarity: item.rarity === 'Epic' ? 'Epic' : 'Common',
      level: curLvl,
      targetMax,
      remainingShiny: s,
      remainingGlowy: gl,
      remainingStarry: st,
      maxed: curLvl >= targetMax,
    });
  }

  equipment.sort((a, b) => {
    if (a.maxed !== b.maxed) return a.maxed ? 1 : -1;
    if (a.rarity !== b.rarity) return a.rarity === 'Epic' ? -1 : 1;
    return b.remainingStarry - a.remainingStarry || b.remainingGlowy - a.remainingGlowy || a.name.localeCompare(b.name);
  });

  const daysShiny = remShiny > 0 && dailyShiny > 0 ? Math.ceil(remShiny / dailyShiny) : 0;
  const daysGlowy = remGlowy > 0 && dailyGlowy > 0 ? Math.ceil(remGlowy / dailyGlowy) : 0;
  const daysStarry =
    remStarry > 0 ? (dailyStarry > 0 ? Math.ceil(remStarry / dailyStarry) : Infinity) : 0;

  let bottleneck: OreEconomyReport['bottleneck'] = 'None';
  const maxDays = Math.max(daysShiny, daysGlowy, daysStarry);
  if (maxDays > 0) {
    if (daysStarry >= daysGlowy && daysStarry >= daysShiny && remStarry > 0) bottleneck = 'Starry Ore';
    else if (daysGlowy >= daysShiny && remGlowy > 0) bottleneck = 'Glowy Ore';
    else if (remShiny > 0) bottleneck = 'Shiny Ore';
  }

  return {
    ownedCount: equipment.length,
    maxedCount: equipment.filter((e) => e.maxed).length,
    dailyIncome: { shiny: dailyShiny, glowy: dailyGlowy, starry: dailyStarry },
    remaining: { shiny: remShiny, glowy: remGlowy, starry: remStarry },
    daysToMax: {
      shiny: daysShiny,
      glowy: daysGlowy,
      starry: Number.isFinite(daysStarry) ? daysStarry : -1,
      overall: Number.isFinite(maxDays) ? maxDays : -1,
    },
    bottleneck,
    equipment,
  };
}
