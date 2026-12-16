import type { BaseLayoutData, CombatDataset, PlacedBuilding } from './types';
import { getCombatProfile, getCombatStats } from './grid';
import { edgeTileGap, findFireballTargets, findZapQuakeClusters } from './analysis';

export type AttackArchetypeId =
  | 'super_bowler_smash'
  | 'fireball_qc'
  | 'edrag_chain'
  | 'lavaloon'
  | 'hybrid'
  | 'sarch_blimp';

export interface AttackArchetypePreset {
  id: AttackArchetypeId;
  name: string;
  shortLabel: string;
  description: string;
  featuredMechanics: string[];
}

export const ATTACK_ARCHETYPES: AttackArchetypePreset[] = [
  {
    id: 'super_bowler_smash',
    name: 'Root Rider + Super Bowler Smash',
    shortLabel: 'Super Bowler',
    description: 'Root Riders open walls while Super Bowlers throw 3-bounce boulders with Log Launcher & Rage.',
    featuredMechanics: ['Super Bowler 3-Bounce', 'Log Launcher', 'Rage & Freeze'],
  },
  {
    id: 'fireball_qc',
    name: 'Warden Fireball + Queen Charge',
    shortLabel: 'Fireball QC',
    description: 'Grand Warden Fireball nukes a 5.5-tile defense cluster, followed by Queen Charge & Spiky Ball.',
    featuredMechanics: ['Fireball 5.5t Blast', 'Spiky Ball Ricochet', 'Earthquake & Rage'],
  },
  {
    id: 'edrag_chain',
    name: 'Electro Dragon Chain',
    shortLabel: 'E-Drag Chain',
    description: 'Electro Dragons chain lightning across ≤1-tile gaps with Zap clusters and Battle Blimp.',
    featuredMechanics: ['E-Drag Chain Arcs', 'Lightning Spells', 'Battle Blimp'],
  },
  {
    id: 'lavaloon',
    name: 'Giant Arrow LavaLoon',
    shortLabel: 'LavaLoon',
    description: 'Queen opens with a map-wide Giant Arrow corridor before Lava Hounds tank for Balloons.',
    featuredMechanics: ['Giant Arrow Corridor', 'Air Defense Tanking', 'Freeze & Haste'],
  },
  {
    id: 'hybrid',
    name: 'Queen Charge Hybrid (Hog-Miner)',
    shortLabel: 'Hybrid',
    description: 'Queen carves the flank while Hog Riders jump walls onto defenses and Miners sweep under Heal.',
    featuredMechanics: ['Wall-Jumping Hogs', 'Heal Spell Rings', 'Trap Triggers'],
  },
  {
    id: 'sarch_blimp',
    name: 'Super Archer Blimp + Hydra',
    shortLabel: 'SArch Blimp',
    description: 'Battle Blimp flies straight to the core, dropping Super Archers under Invisibility rings.',
    featuredMechanics: ['Battle Blimp Core Drop', 'Invisibility Rings', 'Piercing Arrows'],
  },
];

export type SimEffect =
  | {
      kind: 'super_bowler_bounce';
      fromX: number;
      fromY: number;
      bounces: { x: number; y: number; radius: number }[];
    }
  | {
      kind: 'fireball_explosion';
      fromX: number;
      fromY: number;
      targetX: number;
      targetY: number;
      radius: number;
      phase: 'flight' | 'impact';
    }
  | {
      kind: 'giant_arrow';
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      width: number;
    }
  | {
      kind: 'spiky_ball';
      path: { x: number; y: number }[];
    }
  | {
      kind: 'chain_lightning';
      hops: { x: number; y: number }[];
    }
  | {
      kind: 'spell_ring';
      spell: 'rage' | 'freeze' | 'heal' | 'invis' | 'lightning' | 'earthquake';
      x: number;
      y: number;
      radius: number;
    }
  | {
      kind: 'siege_path';
      siege: 'log_launcher' | 'battle_blimp';
      fromX: number;
      fromY: number;
      x: number;
      y: number;
      targetX: number;
      targetY: number;
    }
  | {
      kind: 'defense_fire';
      style: 'eagle' | 'scattershot' | 'beam' | 'shot';
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      splashRadius?: number;
    }
  | {
      kind: 'trap_trigger';
      trapName: string;
      x: number;
      y: number;
      radius: number;
    };

export interface SimUnitSnapshot {
  id: string;
  label: string;
  role: 'tank' | 'dps' | 'hero' | 'siege';
  isAir: boolean;
  x: number;
  y: number;
  hpRatio: number;
  alive: boolean;
}

export interface SimBuildingSnapshot {
  uid: string;
  hpRatio: number;
  destroyed: boolean;
}

export interface SimulationFrame {
  timeSec: number;
  destructionPct: number;
  stars: number;
  townHallDestroyed: boolean;
  units: SimUnitSnapshot[];
  buildings: SimBuildingSnapshot[];
  effects: SimEffect[];
}

export interface SimulationOptions {
  archetype: AttackArchetypeId;
  /** Entry angle in degrees (0 = East, 90 = South, 180 = West, 270 = North). */
  entryAngleDeg: number;
  /** Optional custom drop coordinate override (in tile units). */
  dropPoint?: { x: number; y: number };
}

export interface SimulationResult {
  archetype: AttackArchetypeId;
  entryAngleDeg: number;
  finalDestructionPct: number;
  stars: number;
  townHallDestroyed: boolean;
  durationSec: number;
  warnings: string[];
  frames: SimulationFrame[];
}

interface LiveBuilding {
  b: PlacedBuilding;
  name: string;
  category: string;
  type: string;
  cx: number;
  cy: number;
  hp: number;
  maxHp: number;
  dps: number;
  range: number;
  minRange: number;
  airTargeting: boolean;
  groundTargeting: boolean;
  isTrap: boolean;
  trapTriggered: boolean;
  triggerRadius: number;
  damageRadius: number;
  trapDamage: number;
  destroyed: boolean;
  frozenUntil: number;
  defenseStyle: 'eagle' | 'scattershot' | 'beam' | 'shot';
}

interface LiveUnit {
  id: string;
  label: string;
  role: 'tank' | 'dps' | 'hero' | 'siege';
  isAir: boolean;
  prefersDefense: boolean;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  dps: number;
  range: number;
  speed: number; // tiles per simulated second
  mechanic?: 'super_bowler' | 'edrag' | 'sarch' | 'blimp' | 'log_launcher';
  alive: boolean;
  invisibleUntil: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function entryCoordinate(gridSize: number, angleDeg: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  const half = gridSize / 2;
  const r = half - 2;
  return {
    x: clamp(half + Math.cos(rad) * r, 1.5, gridSize - 1.5),
    y: clamp(half + Math.sin(rad) * r, 1.5, gridSize - 1.5),
  };
}

function spawnSquad(
  archetype: AttackArchetypeId,
  drop: { x: number; y: number },
  gridSize: number,
  thLevel: number,
): LiveUnit[] {
  // Scale army stats cleanly with Town Hall level so TH9..TH19 simulate realistically
  const scale = 0.55 + Math.min(19, Math.max(7, thLevel)) * 0.055;
  const offset = (i: number, spread: number) => {
    const a = (i * 2.39996) % (Math.PI * 2);
    return {
      x: clamp(drop.x + Math.cos(a) * spread, 1, gridSize - 1),
      y: clamp(drop.y + Math.sin(a) * spread, 1, gridSize - 1),
    };
  };

  const units: LiveUnit[] = [];
  const push = (
    count: number,
    spread: number,
    spec: Omit<LiveUnit, 'id' | 'x' | 'y' | 'alive' | 'invisibleUntil'>,
    prefix: string,
  ) => {
    for (let i = 0; i < count; i++) {
      const p = offset(units.length + i, spread);
      units.push({
        ...spec,
        id: `${prefix}-${i + 1}`,
        x: p.x,
        y: p.y,
        hp: Math.round(spec.hp * scale),
        maxHp: Math.round(spec.maxHp * scale),
        dps: Math.round(spec.dps * scale),
        alive: true,
        invisibleUntil: 0,
      });
    }
  };

  switch (archetype) {
    case 'super_bowler_smash':
      push(3, 2.2, { label: 'Root Rider', role: 'tank', isAir: false, prefersDefense: true, hp: 6400, maxHp: 6400, dps: 135, range: 1.2, speed: 2.0 }, 'rr');
      push(4, 2.8, { label: 'Super Bowler', role: 'dps', isAir: false, prefersDefense: false, hp: 2100, maxHp: 2100, dps: 220, range: 3.4, speed: 1.9, mechanic: 'super_bowler' }, 'sb');
      push(1, 0.8, { label: 'Log Launcher', role: 'siege', isAir: false, prefersDefense: false, hp: 4600, maxHp: 4600, dps: 190, range: 2.2, speed: 1.5, mechanic: 'log_launcher' }, 'll');
      push(1, 1.5, { label: 'Grand Warden', role: 'hero', isAir: false, prefersDefense: false, hp: 2700, maxHp: 2700, dps: 280, range: 6.5, speed: 2.0 }, 'gw');
      push(1, 1.8, { label: 'Barbarian King', role: 'hero', isAir: false, prefersDefense: false, hp: 9600, maxHp: 9600, dps: 520, range: 1.3, speed: 2.1 }, 'bk');
      break;

    case 'fireball_qc':
      push(1, 0.8, { label: 'Grand Warden', role: 'hero', isAir: false, prefersDefense: false, hp: 3100, maxHp: 3100, dps: 310, range: 6.8, speed: 2.0 }, 'gw');
      push(1, 1.6, { label: 'Archer Queen', role: 'hero', isAir: false, prefersDefense: false, hp: 4200, maxHp: 4200, dps: 760, range: 5.0, speed: 2.3 }, 'aq');
      push(1, 2.2, { label: 'Barbarian King', role: 'hero', isAir: false, prefersDefense: false, hp: 9800, maxHp: 9800, dps: 540, range: 1.3, speed: 2.1 }, 'bk');
      push(3, 2.5, { label: 'Root Rider', role: 'tank', isAir: false, prefersDefense: true, hp: 6200, maxHp: 6200, dps: 150, range: 1.2, speed: 2.0 }, 'rr');
      push(3, 3.0, { label: 'Super Witch', role: 'dps', isAir: false, prefersDefense: false, hp: 3400, maxHp: 3400, dps: 330, range: 4.0, speed: 1.8 }, 'sw');
      break;

    case 'edrag_chain':
      push(6, 3.8, { label: 'Electro Dragon', role: 'dps', isAir: true, prefersDefense: false, hp: 4800, maxHp: 4800, dps: 350, range: 3.2, speed: 1.8, mechanic: 'edrag' }, 'ed');
      push(6, 3.2, { label: 'Balloon', role: 'tank', isAir: true, prefersDefense: true, hp: 1150, maxHp: 1150, dps: 260, range: 1.0, speed: 1.9 }, 'loon');
      push(1, 1.0, { label: 'Battle Blimp', role: 'siege', isAir: true, prefersDefense: false, hp: 4300, maxHp: 4300, dps: 150, range: 1.5, speed: 2.8, mechanic: 'blimp' }, 'blimp');
      push(1, 1.4, { label: 'Grand Warden', role: 'hero', isAir: true, prefersDefense: false, hp: 2800, maxHp: 2800, dps: 280, range: 6.5, speed: 2.0 }, 'gw');
      break;

    case 'lavaloon':
      push(3, 3.2, { label: 'Lava Hound', role: 'tank', isAir: true, prefersDefense: true, hp: 8200, maxHp: 8200, dps: 75, range: 1.2, speed: 2.4 }, 'lh');
      push(10, 4.0, { label: 'Balloon', role: 'dps', isAir: true, prefersDefense: true, hp: 1200, maxHp: 1200, dps: 290, range: 1.0, speed: 2.1 }, 'loon');
      push(1, 1.5, { label: 'Archer Queen', role: 'hero', isAir: false, prefersDefense: false, hp: 3900, maxHp: 3900, dps: 720, range: 5.0, speed: 2.3 }, 'aq');
      push(1, 1.8, { label: 'Royal Champion', role: 'hero', isAir: false, prefersDefense: true, hp: 4400, maxHp: 4400, dps: 560, range: 3.0, speed: 2.6 }, 'rc');
      break;

    case 'hybrid':
      push(1, 1.0, { label: 'Archer Queen', role: 'hero', isAir: false, prefersDefense: false, hp: 4100, maxHp: 4100, dps: 750, range: 5.0, speed: 2.3 }, 'aq');
      push(7, 3.2, { label: 'Hog Rider', role: 'tank', isAir: false, prefersDefense: true, hp: 1350, maxHp: 1350, dps: 215, range: 1.0, speed: 2.8 }, 'hog');
      push(7, 3.4, { label: 'Miner', role: 'dps', isAir: false, prefersDefense: false, hp: 1300, maxHp: 1300, dps: 195, range: 1.0, speed: 2.6 }, 'miner');
      push(1, 1.5, { label: 'Royal Champion', role: 'hero', isAir: false, prefersDefense: true, hp: 4400, maxHp: 4400, dps: 560, range: 3.0, speed: 2.6 }, 'rc');
      break;

    case 'sarch_blimp':
      push(1, 0.5, { label: 'Battle Blimp', role: 'siege', isAir: true, prefersDefense: false, hp: 4700, maxHp: 4700, dps: 210, range: 1.5, speed: 3.2, mechanic: 'blimp' }, 'blimp');
      push(4, 1.2, { label: 'Super Archer', role: 'dps', isAir: false, prefersDefense: false, hp: 950, maxHp: 950, dps: 360, range: 6.0, speed: 2.4, mechanic: 'sarch' }, 'sarch');
      push(6, 3.8, { label: 'Dragon', role: 'tank', isAir: true, prefersDefense: false, hp: 4600, maxHp: 4600, dps: 330, range: 3.0, speed: 2.1 }, 'drag');
      push(1, 1.6, { label: 'Grand Warden', role: 'hero', isAir: true, prefersDefense: false, hp: 2800, maxHp: 2800, dps: 280, range: 6.5, speed: 2.1 }, 'gw');
      break;
  }

  return units;
}

/**
 * Deterministic 2D Clash of Clans Attack Simulator with animated projectile trajectories,
 * AoE spell rings, Super Bowler 3-bounce rocks, Fireball explosions, Giant Arrow corridors,
 * E-Drag chain arcs, Spiky Ball ricochets, and defense/trap fire.
 */
export function simulateAttack(
  layout: BaseLayoutData,
  combat: CombatDataset,
  opts: SimulationOptions,
): SimulationResult {
  const gridSize = layout.gridSize;
  const drop = opts.dropPoint ?? entryCoordinate(gridSize, opts.entryAngleDeg);

  // Build mutable combat state for all non-wall buildings and traps
  const liveBuildings: LiveBuilding[] = [];
  for (const b of layout.buildings) {
    const profile = getCombatProfile(combat, b.itemId);
    if (!profile || profile.category === 'wall') continue;
    const stats = getCombatStats(combat, b.itemId, b.level);
    const isTrap = profile.category === 'trap';
    const maxHp = isTrap ? 0 : Math.max(250, stats?.hp ?? 800);
    const name = profile.name;
    let defenseStyle: LiveBuilding['defenseStyle'] = 'shot';
    if (name.includes('Eagle')) defenseStyle = 'eagle';
    else if (name.includes('Scattershot') || name.includes('Mortar') || name.includes('Wizard'))
      defenseStyle = 'scattershot';
    else if (name.includes('Inferno') || name.includes('Monolith') || name.includes('X-Bow'))
      defenseStyle = 'beam';

    liveBuildings.push({
      b,
      name,
      category: profile.category,
      type: profile.type,
      cx: b.x + b.width / 2,
      cy: b.y + b.width / 2,
      hp: maxHp,
      maxHp,
      dps: stats?.dps ?? 0,
      range: stats?.range ?? 0,
      minRange: stats?.minRange ?? 0,
      airTargeting: b.mode === 'air_ground' ? true : b.mode === 'ground' ? false : profile.airTargeting,
      groundTargeting: profile.groundTargeting || b.mode === 'ground' || b.mode === 'air_ground',
      isTrap,
      trapTriggered: false,
      triggerRadius: profile.triggerRadius ?? 2,
      damageRadius: profile.damageRadius ?? 3,
      trapDamage: stats?.damage ?? 200,
      destroyed: false,
      frozenUntil: 0,
      defenseStyle,
    });
  }

  const targetableBuildings = liveBuildings.filter((lb) => !lb.isTrap);
  const totalStructureCount = targetableBuildings.length;
  const thBuilding = targetableBuildings.find((lb) => lb.category === 'townhall') ?? null;

  const units = spawnSquad(opts.archetype, drop, gridSize, layout.townHallLevel);
  // Pre-compute high-value tactical targets for opener abilities
  const fireballHotspot = findFireballTargets(layout, combat, 5.5)[0] ?? null;
  const zapCluster = findZapQuakeClusters(layout, combat)[0] ?? null;

  // For sarch_blimp, keep Super Archers tucked inside the Blimp until it reaches core/pops
  let blimpDropped = opts.archetype !== 'sarch_blimp';
  if (!blimpDropped) {
    for (const u of units) {
      if (u.mechanic === 'sarch') {
        u.alive = false; // deployed when Blimp reaches TH or pops
      }
    }
  }

  const warnings: string[] = [];
  if (fireballHotspot && fireballHotspot.affectedCount >= 4) {
    warnings.push(
      `High Fireball value: ${fireballHotspot.affectedCount} buildings (${fireballHotspot.totalDps} DPS) sit inside a single 5.5-tile blast around ${fireballHotspot.targetName}.`,
    );
  }
  if (zapCluster && zapCluster.buildingNames.length >= 2) {
    warnings.push(
      `Zap/EQ cluster: ${zapCluster.buildingNames.slice(0, 3).join(' + ')} can be hit together (${zapCluster.combinedDps} combined DPS).`,
    );
  }

  const DT = 0.25; // 4 simulated ticks/sec (fast, crisp 28-second tactical battle = 112 ticks)
  const MAX_TICKS = 112;
  const frames: SimulationFrame[] = [];
  let chainTriggeredCount = 0;

  const damageBuilding = (lb: LiveBuilding, amount: number) => {
    if (lb.destroyed || lb.isTrap) return;
    lb.hp = Math.max(0, lb.hp - amount);
    if (lb.hp <= 0) lb.destroyed = true;
  };

  for (let tick = 0; tick <= MAX_TICKS; tick++) {
    const t = Number((tick * DT).toFixed(2));
    const tickEffects: SimEffect[] = [];

    // --- Opener hero equipment & spell plays (archetype-defining visual moments!) ---
    if (opts.archetype === 'fireball_qc') {
      const targetX = fireballHotspot?.centerX ?? thBuilding?.cx ?? gridSize / 2;
      const targetY = fireballHotspot?.centerY ?? thBuilding?.cy ?? gridSize / 2;
      if (tick >= 4 && tick <= 8) {
        tickEffects.push({
          kind: 'fireball_explosion',
          fromX: drop.x,
          fromY: drop.y,
          targetX,
          targetY,
          radius: 5.5,
          phase: tick < 7 ? 'flight' : 'impact',
        });
      }
      if (tick === 7) {
        // Grand Warden Fireball blast (5.5-tile radius) + Earthquake follow-up
        for (const lb of targetableBuildings) {
          if (Math.hypot(lb.cx - targetX, lb.cy - targetY) <= 5.5) {
            damageBuilding(lb, 3600);
          }
        }
      }
      if (tick >= 9 && tick <= 13) {
        tickEffects.push({ kind: 'spell_ring', spell: 'earthquake', x: targetX, y: targetY, radius: 4.7 });
      }
      if (tick === 9) {
        for (const lb of targetableBuildings) {
          if (Math.hypot(lb.cx - targetX, lb.cy - targetY) <= 4.7) {
            damageBuilding(lb, lb.maxHp * 0.29);
          }
        }
      }
      // Barbarian King Spiky Ball ricochet (bounces across 6 nearby buildings)
      if (tick >= 22 && tick <= 26) {
        const bk = units.find((u) => u.label === 'Barbarian King' && u.alive);
        if (bk) {
          const nearby = targetableBuildings
            .filter((lb) => !lb.destroyed)
            .sort((a, b) => Math.hypot(a.cx - bk.x, a.cy - bk.y) - Math.hypot(b.cx - bk.x, b.cy - bk.y))
            .slice(0, 6);
          if (nearby.length > 0) {
            tickEffects.push({
              kind: 'spiky_ball',
              path: [{ x: bk.x, y: bk.y }, ...nearby.map((n) => ({ x: n.cx, y: n.cy }))],
            });
            if (tick === 23) {
              for (const n of nearby) damageBuilding(n, 2400);
            }
          }
        }
      }
    }

    if (opts.archetype === 'lavaloon') {
      // Archer Queen Giant Arrow corridor straight through map center
      const rad = ((opts.entryAngleDeg + 180) * Math.PI) / 180;
      const toX = clamp(drop.x + Math.cos(rad) * gridSize * 1.15, 0, gridSize);
      const toY = clamp(drop.y + Math.sin(rad) * gridSize * 1.15, 0, gridSize);
      if (tick >= 3 && tick <= 9) {
        tickEffects.push({
          kind: 'giant_arrow',
          fromX: drop.x,
          fromY: drop.y,
          toX,
          toY,
          width: 1.6,
        });
      }
      if (tick === 5) {
        const dx = toX - drop.x;
        const dy = toY - drop.y;
        const lenSq = dx * dx + dy * dy || 1;
        for (const lb of targetableBuildings) {
          const proj = clamp(((lb.cx - drop.x) * dx + (lb.cy - drop.y) * dy) / lenSq, 0, 1);
          const px = drop.x + proj * dx;
          const py = drop.y + proj * dy;
          if (Math.hypot(lb.cx - px, lb.cy - py) <= 1.8) {
            damageBuilding(lb, 1950);
          }
        }
      }
    }

    if (opts.archetype === 'edrag_chain' && zapCluster && tick >= 2 && tick <= 7) {
      tickEffects.push({
        kind: 'spell_ring',
        spell: 'lightning',
        x: zapCluster.centerX,
        y: zapCluster.centerY,
        radius: 2.2,
      });
      if (tick === 4) {
        for (const lb of targetableBuildings) {
          if (Math.hypot(lb.cx - zapCluster.centerX, lb.cy - zapCluster.centerY) <= 2.4) {
            damageBuilding(lb, 2400);
          }
        }
      }
    }

    // Periodic tactical Rage / Heal / Freeze spell rings near frontline
    const aliveUnits = units.filter((u) => u.alive);
    if (aliveUnits.length > 0) {
      const lead = aliveUnits[0]!;
      if (
        (opts.archetype === 'super_bowler_smash' || opts.archetype === 'edrag_chain' || opts.archetype === 'lavaloon') &&
        tick >= 16 &&
        tick <= 34
      ) {
        tickEffects.push({ kind: 'spell_ring', spell: 'rage', x: lead.x, y: lead.y, radius: 5.0 });
      }
      if (opts.archetype === 'hybrid' && tick >= 18 && tick <= 36) {
        tickEffects.push({ kind: 'spell_ring', spell: 'heal', x: lead.x, y: lead.y, radius: 5.0 });
        for (const u of aliveUnits) {
          if (Math.hypot(u.x - lead.x, u.y - lead.y) <= 5.0) {
            u.hp = Math.min(u.maxHp, u.hp + 140 * DT);
          }
        }
      }
      if (tick === 24 && thBuilding && !thBuilding.destroyed) {
        thBuilding.frozenUntil = t + 4.5;
      }
      if (thBuilding && thBuilding.frozenUntil > t) {
        tickEffects.push({
          kind: 'spell_ring',
          spell: 'freeze',
          x: thBuilding.cx,
          y: thBuilding.cy,
          radius: 3.5,
        });
      }
    }

    // --- Unit movement, targeting & special projectiles ---
    for (const u of units) {
      if (!u.alive) continue;

      // Blimp heads straight for Town Hall and deploys Super Archers under Invisibility!
      if (u.mechanic === 'blimp' && thBuilding) {
        const distTh = Math.hypot(thBuilding.cx - u.x, thBuilding.cy - u.y);
        tickEffects.push({
          kind: 'siege_path',
          siege: 'battle_blimp',
          fromX: drop.x,
          fromY: drop.y,
          x: u.x,
          y: u.y,
          targetX: thBuilding.cx,
          targetY: thBuilding.cy,
        });
        if (distTh > 2.2) {
          const step = Math.min(distTh, u.speed * DT);
          u.x += ((thBuilding.cx - u.x) / distTh) * step;
          u.y += ((thBuilding.cy - u.y) / distTh) * step;
        } else if (!blimpDropped) {
          blimpDropped = true;
          u.alive = false;
          for (const sa of units) {
            if (sa.mechanic === 'sarch') {
              sa.alive = true;
              sa.x = clamp(u.x + (Math.cos(units.indexOf(sa)) * 0.8), 1, gridSize - 1);
              sa.y = clamp(u.y + (Math.sin(units.indexOf(sa)) * 0.8), 1, gridSize - 1);
              sa.invisibleUntil = t + 6.5;
            }
          }
        }
        continue;
      }

      if (u.mechanic === 'sarch' && u.invisibleUntil > t) {
        tickEffects.push({ kind: 'spell_ring', spell: 'invis', x: u.x, y: u.y, radius: 3.6 });
      }

      // Pick nearest valid building (defense-targeting troops prioritize defenses)
      let pool = targetableBuildings.filter((lb) => !lb.destroyed);
      if (pool.length === 0) break;
      if (u.prefersDefense) {
        const defs = pool.filter((lb) => lb.type === 'Defense' || (lb.category === 'townhall' && lb.dps > 0));
        if (defs.length > 0) pool = defs;
      }

      let nearest = pool[0]!;
      let bestDist = Math.hypot(nearest.cx - u.x, nearest.cy - u.y);
      for (let i = 1; i < pool.length; i++) {
        const cand = pool[i]!;
        const d = Math.hypot(cand.cx - u.x, cand.cy - u.y);
        if (d < bestDist) {
          bestDist = d;
          nearest = cand;
        }
      }

      if (u.mechanic === 'log_launcher' && thBuilding) {
        tickEffects.push({
          kind: 'siege_path',
          siege: 'log_launcher',
          fromX: drop.x,
          fromY: drop.y,
          x: u.x,
          y: u.y,
          targetX: thBuilding.cx,
          targetY: thBuilding.cy,
        });
      }

      if (bestDist > u.range) {
        const step = Math.min(bestDist - u.range * 0.8, u.speed * DT);
        u.x += ((nearest.cx - u.x) / bestDist) * step;
        u.y += ((nearest.cy - u.y) / bestDist) * step;
      } else {
        // Attack target! Apply rage multiplier when active
        const rageMult =
          (opts.archetype === 'super_bowler_smash' || opts.archetype === 'edrag_chain') &&
          tick >= 16 &&
          tick <= 34
            ? 1.65
            : 1.0;
        const dmg = u.dps * DT * rageMult;
        damageBuilding(nearest, dmg);

        // Super Bowler 3-bounce projectile trajectory & splash circles
        if (u.mechanic === 'super_bowler' && tick % 4 === 0) {
          const dx = nearest.cx - u.x;
          const dy = nearest.cy - u.y;
          const dist = Math.hypot(dx, dy) || 1;
          const ux = dx / dist;
          const uy = dy / dist;
          const b1 = { x: nearest.cx, y: nearest.cy, radius: 1.5 };
          const b2 = { x: clamp(nearest.cx + ux * 3.0, 0, gridSize), y: clamp(nearest.cy + uy * 3.0, 0, gridSize), radius: 1.5 };
          const b3 = { x: clamp(nearest.cx + ux * 6.0, 0, gridSize), y: clamp(nearest.cy + uy * 6.0, 0, gridSize), radius: 1.5 };
          tickEffects.push({
            kind: 'super_bowler_bounce',
            fromX: u.x,
            fromY: u.y,
            bounces: [b1, b2, b3],
          });
          // Splash damage on bounces 2 & 3
          for (const bp of [b2, b3]) {
            for (const lb of targetableBuildings) {
              if (!lb.destroyed && Math.hypot(lb.cx - bp.x, lb.cy - bp.y) <= bp.radius + lb.b.width * 0.4) {
                damageBuilding(lb, dmg * 0.85);
              }
            }
          }
        }

        // Electro Dragon lightning chain across <= 1 tile gaps (up to 5 hops!)
        if (u.mechanic === 'edrag' && tick % 5 === 0) {
          const hops: { x: number; y: number }[] = [{ x: u.x, y: u.y }, { x: nearest.cx, y: nearest.cy }];
          const visited = new Set<string>([nearest.b.uid]);
          let cur = nearest;
          for (let h = 0; h < 4; h++) {
            const nextHop = targetableBuildings.find(
              (cand) => !cand.destroyed && !visited.has(cand.b.uid) && edgeTileGap(cur.b, cand.b) <= 1,
            );
            if (!nextHop) break;
            visited.add(nextHop.b.uid);
            hops.push({ x: nextHop.cx, y: nextHop.cy });
            damageBuilding(nextHop, dmg * Math.pow(0.8, h + 1));
            cur = nextHop;
            chainTriggeredCount += 1;
          }
          if (hops.length >= 3) {
            tickEffects.push({ kind: 'chain_lightning', hops });
          }
        }
      }
    }

    // --- Traps & Defenses fire back ---
    for (const lb of liveBuildings) {
      if (lb.isTrap) {
        if (lb.trapTriggered) continue;
        const victim = units.find(
          (u) =>
            u.alive &&
            u.invisibleUntil <= t &&
            ((u.isAir && lb.airTargeting) || (!u.isAir && lb.groundTargeting)) &&
            Math.hypot(u.x - lb.cx, u.y - lb.cy) <= lb.triggerRadius,
        );
        if (victim) {
          lb.trapTriggered = true;
          tickEffects.push({
            kind: 'trap_trigger',
            trapName: lb.name,
            x: lb.cx,
            y: lb.cy,
            radius: Math.max(2, lb.damageRadius),
          });
          for (const u of units) {
            if (u.alive && Math.hypot(u.x - lb.cx, u.y - lb.cy) <= Math.max(2, lb.damageRadius)) {
              u.hp -= lb.trapDamage;
              if (u.hp <= 0) {
                u.hp = 0;
                u.alive = false;
              }
            }
          }
        }
        continue;
      }

      if (lb.destroyed || lb.dps <= 0 || lb.range <= 0 || lb.frozenUntil > t) continue;
      let target: LiveUnit | null = null;
      let bestDist = Infinity;
      for (const u of units) {
        if (!u.alive || u.invisibleUntil > t) continue;
        if (u.isAir && !lb.airTargeting) continue;
        if (!u.isAir && !lb.groundTargeting) continue;
        const d = Math.hypot(u.x - lb.cx, u.y - lb.cy);
        if (d <= lb.range && d >= lb.minRange && d < bestDist) {
          bestDist = d;
          target = u;
        }
      }

      if (target) {
        const dmg = lb.dps * DT;
        target.hp -= dmg;
        if (target.hp <= 0) {
          target.hp = 0;
          target.alive = false;
        }
        if (tick % 3 === 0 && tickEffects.length < 28) {
          tickEffects.push({
            kind: 'defense_fire',
            style: lb.defenseStyle,
            fromX: lb.cx,
            fromY: lb.cy,
            toX: target.x,
            toY: target.y,
            ...(lb.defenseStyle === 'eagle' || lb.defenseStyle === 'scattershot'
              ? { splashRadius: lb.defenseStyle === 'eagle' ? 2.4 : 1.8 }
              : {}),
          });
        }
      }
    }

    const destroyedCount = targetableBuildings.filter((lb) => lb.destroyed).length;
    const destructionPct =
      totalStructureCount > 0 ? Math.round((destroyedCount / totalStructureCount) * 100) : 0;
    const thDown = Boolean(thBuilding?.destroyed);
    let stars = 0;
    if (destructionPct >= 50) stars += 1;
    if (thDown) stars += 1;
    if (destructionPct === 100) stars = 3;

    // Sample every 2nd tick (0.5s) or on final/key ticks to keep replay silky smooth & lightweight
    const allUnitsDead = units.every((u) => !u.alive) && blimpDropped;
    const allBuildingsDown = totalStructureCount > 0 && destroyedCount === totalStructureCount;
    if (tick % 2 === 0 || allUnitsDead || allBuildingsDown || tick === MAX_TICKS) {
      frames.push({
        timeSec: t,
        destructionPct,
        stars,
        townHallDestroyed: thDown,
        units: units.map((u) => ({
          id: u.id,
          label: u.label,
          role: u.role,
          isAir: u.isAir,
          x: Number(u.x.toFixed(2)),
          y: Number(u.y.toFixed(2)),
          hpRatio: u.maxHp > 0 ? Number(Math.max(0, u.hp / u.maxHp).toFixed(2)) : 0,
          alive: u.alive,
        })),
        buildings: targetableBuildings.map((lb) => ({
          uid: lb.b.uid,
          hpRatio: lb.maxHp > 0 ? Number(Math.max(0, lb.hp / lb.maxHp).toFixed(2)) : 0,
          destroyed: lb.destroyed,
        })),
        effects: tickEffects,
      });
    }

    if (allUnitsDead || allBuildingsDown) break;
  }

  if (chainTriggeredCount >= 4) {
    warnings.push(
      `Electro Dragon chains triggered ${chainTriggeredCount} times — increase spacing to 2 tiles between key buildings.`,
    );
  }

  const last = frames[frames.length - 1];
  return {
    archetype: opts.archetype,
    entryAngleDeg: opts.entryAngleDeg,
    finalDestructionPct: last?.destructionPct ?? 0,
    stars: last?.stars ?? 0,
    townHallDestroyed: last?.townHallDestroyed ?? false,
    durationSec: last?.timeSec ?? 0,
    warnings,
    frames,
  };
}
