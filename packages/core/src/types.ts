// ============================================================================
// EiClashTracker core types
// ============================================================================

export type VillageType = 'home' | 'builderBase';

export type Category =
  | 'townhall'
  | 'building'
  | 'wall'
  | 'trap'
  | 'troop'
  | 'siege'
  | 'spell'
  | 'hero'
  | 'pet'
  | 'equipment'
  | 'helper'
  | 'guardian';

export type Queue = 'builder' | 'lab' | 'pet' | 'blacksmith' | 'none';

/** Map of resource name -> amount, e.g. { Gold: 1000 } */
export type Cost = Record<string, number>;

// ---------------------------------------------------------------- dataset ---

export interface DatasetLevel {
  level: number;
  /** Cost to REACH this level from the previous one. */
  cost: Cost;
  /** Seconds to REACH this level from the previous one (undiscounted). */
  time: number;
  /** Hall level required to REACH this level. */
  hall: number | null;
  altResource?: string;
  /** Daily active boost window in seconds (Helper Hut helpers). */
  boostTimeSec?: number;
  /** Daily speedup multiplier during boost window (Helper Hut helpers). */
  boostMultiplier?: number;
}

export interface DatasetItem {
  id: number;
  name: string;
  category: Category;
  village: VillageType;
  queue: Queue;
  resource: string;
  superchargeable: boolean;
  levels: DatasetLevel[];
  supercharge?: {
    resource: string;
    baseLevel: number;
    hall: number | null;
    levels: { level: number; cost: Cost; time: number }[];
  };
  merge?: { atLevel: number; consumes: { id: number; level: number; gearedUp: boolean }[] };
  unlock?: { buildingId: number; buildingLevel: number; hall: number | null };
  excludeFromTotals?: boolean;
  excludeReason?: string;
  placeholder?: boolean;
  hero?: string;
  rarity?: string;
}

export interface HallLevel {
  unlocks: Record<string, number>;
  mergeConsumes?: { id: number; level: number; gearedUp: boolean }[];
  weapon?: { name: string; resource: string; levels: { level: number; cost: Cost; time: number }[] };
}

export interface Dataset {
  schemaVersion: number;
  datasetVersion: string;
  generatedAt: string;
  source: { name: string; url: string; commit: string; commitDate: string; license: string; notes: string };
  maxHall: Record<VillageType, number>;
  placeholders: { path: string; note: string }[];
  items: Record<string, DatasetItem>;
  halls: Record<VillageType, Record<string, HallLevel>>;
}

export interface IdMapEntry {
  name: string;
  category: Category;
  village: VillageType;
}

export interface IdMap {
  schemaVersion: number;
  datasetVersion: string;
  ids: Record<string, IdMapEntry>;
}

// -------------------------------------------------------------- discounts ---

export interface DiscountEffect {
  queues: Queue[];
  cost: number;
  time: number;
}

export interface DiscountTier {
  id: string;
  label: string;
  placeholder?: boolean;
  effects: DiscountEffect[];
}

export interface DiscountRule {
  id: string;
  label: string;
  description?: string;
  verified: boolean;
  placeholder: boolean;
  source?: string;
  villages: VillageType[];
  excludeCategories: Category[];
  excludeItemIds?: number[];
  defaultTier: string;
  tiers: DiscountTier[];
}

export interface DiscountConfig {
  schemaVersion: number;
  version: string;
  stacking: 'multiply' | 'add';
  rounding: { cost: 'round' | 'floor' | 'ceil'; time: 'round' | 'floor' | 'ceil' };
  rules: DiscountRule[];
}

/** User selection: ruleId -> tierId, or null/absent when that discount is off. */
export type DiscountSelection = Record<string, string | null | undefined>;

// ----------------------------------------------------------- village model ---

/** Where a value came from. `manual` = user pressed start/cancel/complete in the UI. */
export type ValueSource = 'export' | 'api' | 'manual';

export interface Sourced<T> {
  value: T;
  source: ValueSource;
  /** Epoch milliseconds when this value was observed. */
  at: number;
}

export interface ItemGroup {
  /** Stable within a village. */
  uid: string;
  itemId: number;
  village: VillageType;
  level: Sourced<number>;
  /** Number of identical instances (walls, cannons...). */
  count: number;
  supercharge?: Sourced<number>;
  /** Town Hall weapon level (Town Hall group only). */
  weapon?: Sourced<number>;
  gearedUp?: boolean;
}

export type UpgradeKind = 'level' | 'supercharge' | 'weapon';
export type StoredUpgradeStatus = 'in_progress' | 'confirmed_finished' | 'stale';
/** `probably_finished` is derived: in_progress and the end time has passed. */
export type UpgradeStatus = StoredUpgradeStatus | 'probably_finished';
export type StaleReason = 'cancelled' | 'not_confirmed' | 'missing_from_export';

export interface ActiveUpgrade {
  id: string;
  groupUid: string;
  itemId: number;
  village: VillageType;
  kind: UpgradeKind;
  fromLevel: number;
  toLevel: number;
  /** Absolute end time, epoch ms = timer base + seconds remaining. */
  endsAt: number;
  /** Full (undiscounted) duration of this step from the dataset, if known. */
  durationSec?: number;
  source: ValueSource;
  createdAt: number;
  status: StoredUpgradeStatus;
  statusAt?: number;
  staleReason?: StaleReason;
  helperActive?: boolean;
  /** Export flag `extra` – upgrade done by the temporary/extra builder. */
  extraBuilder?: boolean;
  /** Set when the parser had to guess what the timer belongs to. */
  ambiguous?: string;
}

export interface UnknownId {
  section: string;
  id: number;
  level?: number;
  count: number;
  hasTimer: boolean;
}

export type HistoryAction = 'import' | 'start' | 'cancel' | 'complete' | 'confirm' | 'stale';

export interface HistoryEntry {
  at: number;
  action: HistoryAction;
  source: ValueSource;
  itemId?: number;
  upgradeId?: string;
  detail?: string;
}

export interface PlayerLeagueInfo {
  id?: number;
  name: string;
  iconUrl?: string;
}

export interface PlayerClanInfo {
  tag: string;
  name: string;
  clanLevel?: number;
  badgeUrl?: string;
  role?: string;
}

export interface HeroEquippedGear {
  heroName: string;
  heroLevel: number;
  equipment: { name: string; level: number; maxLevel: number }[];
}

export interface PlayerProfileStats {
  syncedAt: number;
  expLevel?: number;
  trophies?: number;
  bestTrophies?: number;
  builderBaseTrophies?: number;
  bestBuilderBaseTrophies?: number;
  warStars?: number;
  attackWins?: number;
  defenseWins?: number;
  donations?: number;
  donationsReceived?: number;
  /** Current Ranked Battles league tier (2025/2026 system: Skeleton -> Electro -> Legend). */
  leagueTier?: PlayerLeagueInfo;
  /** Legacy trophy-based league (Bronze -> Titan -> Legend). Preserved for history. */
  league?: PlayerLeagueInfo;
  builderBaseLeague?: PlayerLeagueInfo;
  legendTrophies?: number;
  legendCurrentSeasonRank?: number;
  legendCurrentSeasonTrophies?: number;
  legendBestSeasonTrophies?: number;
  clan?: PlayerClanInfo;
  equippedGear: HeroEquippedGear[];
  activeSuperTroops: string[];
}

export interface PlayerSnapshot {
  id: string;
  villageId: string;
  recordedAt: string;
  townHall: number;
  trophies: number;
  bestTrophies: number;
  builderBaseTrophies: number;
  warStars: number;
  attackWins: number;
  defenseWins: number;
  donations: number;
  leagueName: string | null;
  activeSuperTroops: string[];
  equippedGear: HeroEquippedGear[];
}

export interface HelperAssignments {
  /** Active Home Village builder/hero upgrade id assigned to the Builder's Apprentice. */
  builderApprenticeUpgradeId?: string | null;
  /** Whether the Builder's Apprentice is set to keep working on the upgrade daily. */
  builderApprenticeRecurrent?: boolean;
  /** Active Home Village laboratory upgrade id assigned to the Lab Assistant. */
  labAssistantUpgradeId?: string | null;
  /** Whether the Lab Assistant is set to keep working on the upgrade daily. */
  labAssistantRecurrent?: boolean;
}

export interface Village {
  /** Normalised player tag (e.g. "#2PP") or "local-xxxx" when no tag is known. */
  id: string;
  tag?: string;
  name?: string;
  townHall: Sourced<number>;
  builderHall?: Sourced<number>;
  groups: ItemGroup[];
  upgrades: ActiveUpgrade[];
  history: HistoryEntry[];
  unknownIds: UnknownId[];
  /** Epoch ms of the most recent export import. */
  importedAt: number;
  /** Epoch ms from the export's own `timestamp` field, when present. */
  exportTimestamp?: number;
  /** Epoch ms that export timers were measured from. */
  timerBase: number;
  datasetVersion: string;
  warnings: string[];
  boosts?: Record<string, number>;
  /** Active Helper Hut assignments (Builder's Apprentice & Lab Assistant). */
  helperAssignments?: HelperAssignments;
  /** Latest player rank, clan, equipped gear & super-troop profile from the official API. */
  playerProfile?: PlayerProfileStats;
  /** Epoch ms of the last successful official-API sync (server-owned). */
  lastApiSyncAt?: number;
  /** Error code/message from the last failed official-API sync, cleared on success (server-owned). */
  lastApiError?: string;
}

// ------------------------------------------------------------ raw export ---

export interface RawExportEntry {
  data: number;
  lvl?: number;
  cnt?: number;
  timer?: number;
  helper_timer?: number;
  extra?: boolean | number;
  recurrent_helper?: boolean | number;
  weapon?: number;
  supercharge?: number;
  gear_up?: number;
  [k: string]: unknown;
}
