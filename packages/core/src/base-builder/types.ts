import type { Category, VillageType } from '../types';

export interface CombatLevelStats {
  hp: number;
  dps: number;
  damage: number;
  attackSpeedMs: number;
  range: number;
  minRange?: number;
}

export interface CombatItemProfile {
  id: number;
  name: string;
  category: Category;
  village: VillageType;
  type: string;
  width: number;
  airTargeting: boolean;
  groundTargeting: boolean;
  triggerRadius?: number;
  damageRadius?: number;
  levels: Record<string, CombatLevelStats>;
}

export interface CombatDataset {
  schemaVersion: number;
  datasetVersion: string;
  source: string;
  items: Record<string, CombatItemProfile>;
}

export type BaseLayoutCategory = 'war' | 'farming' | 'trophy' | 'builderBase';

export interface PlacedBuilding {
  uid: string;
  itemId: number;
  level: number;
  /** Top-left grid tile X coordinate (0 .. gridSize - width). */
  x: number;
  /** Top-left grid tile Y coordinate (0 .. gridSize - width). */
  y: number;
  /** Square tile footprint width (1..5). */
  width: number;
  /** Optional defensive toggle (e.g. X-Bow ground vs air_ground, Inferno single vs multi). */
  mode?: 'ground' | 'air_ground' | 'single' | 'multi';
}

export interface BaseLayoutData {
  gridSize: number;
  villageType: VillageType;
  townHallLevel: number;
  buildings: PlacedBuilding[];
}

export interface BaseLayoutRecord {
  id: string;
  villageId: string;
  name: string;
  category: BaseLayoutCategory;
  villageType: VillageType;
  layout: BaseLayoutData;
  cocLayoutUrl: string | null;
  shareToken: string | null;
  isPublic?: boolean;
  tags?: string[];
  cloneCount?: number;
  updatedAt: string;
}

export interface LayoutInventoryEntry {
  itemId: number;
  name: string;
  category: Category;
  type: string;
  width: number;
  ownedCount: number;
  placedCount: number;
  remainingCount: number;
  defaultLevel: number;
}
