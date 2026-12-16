import type { Dataset, Village } from './types';
import { BOB_HUT_ID, getItem } from './dataset';

export const BOB_CONTROL_ID = 1000065;
export const BATTLE_MACHINE_ID = 28000003;
export const BATTLE_COPTER_ID = 28000005;

const GEAR_UP_HOME_IDS = [1000008, 1000009, 1000013] as const; // Cannon, Archer Tower, Mortar

// Builder Base defensive buildings eligible for the "Any Defense to Level 9" B.O.B milestone
const BB_DEFENSE_IDS = new Set<number>([
  1000041, // Double Cannon
  1000043, // Hidden Tesla
  1000044, // Cannon
  1000045, // Multi Mortar
  1000048, // Archer Tower
  1000050, // Firecrackers
  1000051, // Guard Post
  1000052, // Mega Tesla
  1000054, // Air Bombs
  1000055, // Crusher
  1000056, // Roaster
  1000057, // Giant Cannon
  1000063, // Lava Launcher
  1000081, // X-Bow
]);

export interface BobMilestone {
  id: 'gear_ups' | 'troop_18' | 'defense_9' | 'heroes_45';
  title: string;
  current: number;
  target: number;
  completed: boolean;
  percent: number;
  detail: string;
}

export interface BobChecklistReport {
  unlocked: boolean;
  builderHall: number;
  completedCount: number;
  totalCount: number;
  overallPercent: number;
  milestones: BobMilestone[];
}

/**
 * Evaluate the 4 official 6th Builder (B.O.B Control Level 5) unlock milestones:
 * 1. Complete 3 Gear-Ups in Home Village (Cannon, Archer Tower, Mortar)
 * 2. Upgrade any Builder Base Troop to Level 18
 * 3. Upgrade any Builder Base Defense to Level 9
 * 4. Reach 45 combined Hero levels (Battle Machine + Battle Copter)
 */
export function evaluateBobChecklist(village: Village, dataset: Dataset): BobChecklistReport {
  const builderHall = village.builderHall?.value ?? 1;
  const hasBobHut = village.groups.some((g) => g.village === 'home' && g.itemId === BOB_HUT_ID);
  const bobControlLevel = village.groups
    .filter((g) => g.village === 'builderBase' && g.itemId === BOB_CONTROL_ID)
    .reduce((m, g) => Math.max(m, g.level.value), 0);

  // 1. Gear-Ups (Cannon, Archer Tower, Mortar)
  const gearedNames: string[] = [];
  const missingNames: string[] = [];
  for (const id of GEAR_UP_HOME_IDS) {
    const isGeared = village.groups.some((g) => g.village === 'home' && g.itemId === id && g.gearedUp);
    const name = getItem(dataset, id)?.name ?? `Defense ${id}`;
    if (isGeared) gearedNames.push(name);
    else missingNames.push(name);
  }
  const gearUpCurrent = hasBobHut || bobControlLevel >= 5 ? 3 : gearedNames.length;

  // 2. Highest Builder Base Troop (target Lv 18)
  let bestTroopLvl = 0;
  let bestTroopName = 'None yet';
  for (const g of village.groups) {
    if (g.village !== 'builderBase') continue;
    const item = getItem(dataset, g.itemId);
    if (item?.category === 'troop' && g.level.value > bestTroopLvl) {
      bestTroopLvl = g.level.value;
      bestTroopName = item.name;
    }
  }

  // 3. Highest Builder Base Defense (target Lv 9)
  let bestDefenseLvl = 0;
  let bestDefenseName = 'None yet';
  for (const g of village.groups) {
    if (g.village !== 'builderBase') continue;
    if (!BB_DEFENSE_IDS.has(g.itemId)) continue;
    const item = getItem(dataset, g.itemId);
    if (g.level.value > bestDefenseLvl) {
      bestDefenseLvl = g.level.value;
      bestDefenseName = item?.name ?? `Defense ${g.itemId}`;
    }
  }

  // 4. Combined Builder Base Hero Levels (Battle Machine + Battle Copter >= 45)
  const bmLevel = village.groups
    .filter((g) => g.village === 'builderBase' && g.itemId === BATTLE_MACHINE_ID)
    .reduce((m, g) => Math.max(m, g.level.value), 0);
  const bcLevel = village.groups
    .filter((g) => g.village === 'builderBase' && g.itemId === BATTLE_COPTER_ID)
    .reduce((m, g) => Math.max(m, g.level.value), 0);
  const combinedHeroes = bmLevel + bcLevel;

  const milestones: BobMilestone[] = [
    {
      id: 'gear_ups',
      title: '3 Home Village Gear-Ups',
      current: Math.min(3, gearUpCurrent),
      target: 3,
      completed: gearUpCurrent >= 3,
      percent: Math.min(100, (gearUpCurrent / 3) * 100),
      detail:
        gearUpCurrent >= 3
          ? 'Cannon, Archer Tower, and Mortar geared up.'
          : `Remaining: ${missingNames.join(', ')}.`,
    },
    {
      id: 'troop_18',
      title: 'Any Builder Base Troop Lv 18',
      current: Math.min(18, bestTroopLvl),
      target: 18,
      completed: bestTroopLvl >= 18,
      percent: Math.min(100, (bestTroopLvl / 18) * 100),
      detail:
        bestTroopLvl > 0
          ? `Highest: ${bestTroopName} (Lv ${bestTroopLvl} / 18).`
          : 'No Builder Base troops detected yet.',
    },
    {
      id: 'defense_9',
      title: 'Any Builder Base Defense Lv 9',
      current: Math.min(9, bestDefenseLvl),
      target: 9,
      completed: bestDefenseLvl >= 9,
      percent: Math.min(100, (bestDefenseLvl / 9) * 100),
      detail:
        bestDefenseLvl > 0
          ? `Highest: ${bestDefenseName} (Lv ${bestDefenseLvl} / 9).`
          : 'No Builder Base defenses detected yet.',
    },
    {
      id: 'heroes_45',
      title: '45 Combined Hero Levels',
      current: Math.min(45, combinedHeroes),
      target: 45,
      completed: combinedHeroes >= 45,
      percent: Math.min(100, (combinedHeroes / 45) * 100),
      detail: `Battle Machine Lv ${bmLevel} + Battle Copter Lv ${bcLevel} = ${combinedHeroes} / 45.`,
    },
  ];

  const completedCount = milestones.filter((m) => m.completed).length;
  const unlocked = hasBobHut || bobControlLevel >= 5 || (builderHall >= 9 && completedCount === 4);
  const overallPercent = unlocked
    ? 100
    : milestones.reduce((sum, m) => sum + m.percent, 0) / milestones.length;

  return {
    unlocked,
    builderHall,
    completedCount,
    totalCount: milestones.length,
    overallPercent,
    milestones,
  };
}
