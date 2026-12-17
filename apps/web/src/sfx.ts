import { ASSETS_BASE_URL } from './assets';

export const SFX_STORAGE_KEY = 'eiclash:sfx:v1';

export type SfxId =
  | 'pickup'
  | 'place'
  | 'wall'
  | 'erase'
  | 'invalid'
  | 'save'
  | 'fireball'
  | 'bowler'
  | 'arrow'
  | 'edrag'
  | 'spell_lightning'
  | 'spell_rage'
  | 'spell_heal'
  | 'spell_invis'
  | 'trap_bomb'
  | 'star';

export interface SfxEntry {
  url: string;
  volume: number;
  cooldownMs: number;
  fallback: {
    freq: number;
    endFreq?: number;
    durationMs: number;
    type: OscillatorType;
  };
}

const SFX_BASE = `${ASSETS_BASE_URL}/sfx`;

export const SFX_CATALOG: Record<SfxId, SfxEntry> = {
  pickup: {
    url: `${SFX_BASE}/build_pickup_05.ogg`,
    volume: 0.42,
    cooldownMs: 70,
    fallback: { freq: 420, endFreq: 560, durationMs: 65, type: 'triangle' },
  },
  place: {
    url: `${SFX_BASE}/Defence_Wooden_PutDown.ogg`,
    volume: 0.48,
    cooldownMs: 75,
    fallback: { freq: 240, endFreq: 140, durationMs: 85, type: 'triangle' },
  },
  wall: {
    url: `${SFX_BASE}/wall_place_01.ogg`,
    volume: 0.44,
    cooldownMs: 80,
    fallback: { freq: 310, endFreq: 200, durationMs: 55, type: 'square' },
  },
  erase: {
    url: `${SFX_BASE}/rock_pickup3.ogg`,
    volume: 0.38,
    cooldownMs: 75,
    fallback: { freq: 280, endFreq: 110, durationMs: 75, type: 'sawtooth' },
  },
  invalid: {
    url: `${SFX_BASE}/arrow_hit_07.ogg`,
    volume: 0.28,
    cooldownMs: 140,
    fallback: { freq: 165, endFreq: 115, durationMs: 120, type: 'sawtooth' },
  },
  save: {
    url: `${SFX_BASE}/BbStarBonus_StarHit_SFX.ogg`,
    volume: 0.42,
    cooldownMs: 250,
    fallback: { freq: 523, endFreq: 784, durationMs: 160, type: 'sine' },
  },
  fireball: {
    url: `${SFX_BASE}/Defence_GigaBomb_Blast.ogg`,
    volume: 0.55,
    cooldownMs: 260,
    fallback: { freq: 140, endFreq: 42, durationMs: 280, type: 'sawtooth' },
  },
  bowler: {
    url: `${SFX_BASE}/ApprenticeBuilder_Hammering1.ogg`,
    volume: 0.42,
    cooldownMs: 180,
    fallback: { freq: 190, endFreq: 95, durationMs: 120, type: 'triangle' },
  },
  arrow: {
    url: `${SFX_BASE}/arrow_hit_07.ogg`,
    volume: 0.42,
    cooldownMs: 180,
    fallback: { freq: 680, endFreq: 320, durationMs: 110, type: 'triangle' },
  },
  edrag: {
    url: `${SFX_BASE}/electro_dragon_sfx_atk_01.ogg`,
    volume: 0.45,
    cooldownMs: 220,
    fallback: { freq: 540, endFreq: 210, durationMs: 180, type: 'sawtooth' },
  },
  spell_lightning: {
    url: `${SFX_BASE}/bottle_break_04_lightning_01.ogg`,
    volume: 0.45,
    cooldownMs: 200,
    fallback: { freq: 880, endFreq: 220, durationMs: 160, type: 'sawtooth' },
  },
  spell_rage: {
    url: `${SFX_BASE}/bottle_rage_magic_07v2.ogg`,
    volume: 0.42,
    cooldownMs: 250,
    fallback: { freq: 340, endFreq: 520, durationMs: 190, type: 'sine' },
  },
  spell_heal: {
    url: `${SFX_BASE}/bottle_heal_magic_03.ogg`,
    volume: 0.42,
    cooldownMs: 250,
    fallback: { freq: 520, endFreq: 740, durationMs: 190, type: 'sine' },
  },
  spell_invis: {
    url: `${SFX_BASE}/archer_invis_01v2.ogg`,
    volume: 0.4,
    cooldownMs: 220,
    fallback: { freq: 620, endFreq: 480, durationMs: 140, type: 'sine' },
  },
  trap_bomb: {
    url: `${SFX_BASE}/Defence_GigaBomb_Blast.ogg`,
    volume: 0.48,
    cooldownMs: 220,
    fallback: { freq: 120, endFreq: 45, durationMs: 220, type: 'sawtooth' },
  },
  star: {
    url: `${SFX_BASE}/BbStarBonus_StarHit_SFX.ogg`,
    volume: 0.55,
    cooldownMs: 320,
    fallback: { freq: 587, endFreq: 880, durationMs: 200, type: 'triangle' },
  },
};

export interface BuildingSfxPair {
  pickup: string;
  place: string;
}

interface BuildingSfxRule {
  match: RegExp;
  pickup: string;
  place: string;
}

/**
 * Exact verified ClashKingAssets building pickup & placement `.ogg` mappings
 * matching in-game Clash of Clans building audio.
 */
const BUILDING_SFX_RULES: BuildingSfxRule[] = [
  { match: /\bwall\b/i, pickup: 'wall_pickup_01.ogg', place: 'wall_place_01.ogg' },
  { match: /\btown hall\b/i, pickup: 'build_pickup_05.ogg', place: 'town_hall_placing_04.ogg' },
  { match: /\bbuilder hall\b/i, pickup: 'builder_hall_tap_01.ogg', place: 'town_hall_placing_04.ogg' },
  { match: /\bclan castle\b/i, pickup: 'alliance_build_pickup_03.ogg', place: 'alliance_build_drop_04.ogg' },
  { match: /\bdouble cannon\b/i, pickup: 'double_canon_pickup_01.ogg', place: 'cannon_drop2.ogg' },
  { match: /\b(ricochet cannon|giant cannon|cannon)\b/i, pickup: 'cannon_pickup3.ogg', place: 'cannon_drop2.ogg' },
  { match: /\b(multi-?archer|archer tower)\b/i, pickup: 'archer_tower_pick_01.ogg', place: 'archer_tower_place_02.ogg' },
  { match: /\bmulti mortar\b/i, pickup: 'multi_mortar_pickup_01.ogg', place: 'multi_mortar_place_01.ogg' },
  { match: /\bmortar\b/i, pickup: 'mortar_pickup_01.ogg', place: 'mortar_place_02.ogg' },
  { match: /\bair sweeper\b/i, pickup: 'air_cannon_pickup_03.ogg', place: 'air_cannon_place_02.ogg' },
  { match: /\b(air defense|firecrackers)\b/i, pickup: 'air_def_pickup_03.ogg', place: 'air_defense_place_01.ogg' },
  { match: /\bwizard tower\b/i, pickup: 'wizard_tower_pickup_02.ogg', place: 'wizard_tower_drop_01.ogg' },
  { match: /\b(hidden tesla|mega tesla|tesla)\b/i, pickup: 'tesla_pickup_11.ogg', place: 'tesla_drop_09.ogg' },
  { match: /\bx-?bow\b/i, pickup: 'bow_pickup.ogg', place: 'bow_place.ogg' },
  { match: /\binferno\b/i, pickup: 'darktower_pickup_01.ogg', place: 'darktower_place_01.ogg' },
  { match: /\beagle artillery\b/i, pickup: 'build_pickup_05.ogg', place: 'ancient_place_mecha_eagle_01.ogg' },
  { match: /\b(scattershot|lava launcher|firespitter)\b/i, pickup: 'scattershot_pickup_01.ogg', place: 'scattershot_place_01.ogg' },
  { match: /\bspell tower\b/i, pickup: 'spell_tower_pickup_01.ogg', place: 'spell_tower_place_01.ogg' },
  { match: /\bmonolith\b/i, pickup: 'monolith_pickup_01.ogg', place: 'monolith_place_01.ogg' },
  { match: /\b(builder'?s hut|b\.?o\.?b|o\.?t\.?t\.?o|helper hut)\b/i, pickup: 'builder_hut_pickup_02.ogg', place: 'builder_hut_place_02.ogg' },
  { match: /\bblacksmith\b/i, pickup: 'blacksmith_build_tap_01.ogg', place: 'blacksmith_build_place_01.ogg' },
  { match: /\b(gold mine|gem mine)\b/i, pickup: 'goldmine_pickup4.ogg', place: 'goldmine_drop4.ogg' },
  { match: /\bgold storage\b/i, pickup: 'golden_haus_04.ogg', place: 'golden_haus_drop_02.ogg' },
  { match: /\belixir collector\b/i, pickup: 'elixir_pump_pickup_07.ogg', place: 'elixir_pump_drop_03.ogg' },
  { match: /\belixir storage\b/i, pickup: 'elixir_storage_pickup_04.ogg', place: 'elixir_storage_drop_02.ogg' },
  { match: /\bdark elixir drill\b/i, pickup: 'dark_drill_pickup_02.ogg', place: 'dark_drill_place_07.ogg' },
  { match: /\bdark elixir storage\b/i, pickup: 'dark_storage_pickup.ogg', place: 'dark_storage_place.ogg' },
  { match: /\bspell factory\b/i, pickup: 'spellfactory_pickup_01.ogg', place: 'spellfactory_place_01.ogg' },
  { match: /\b(laboratory|star laboratory)\b/i, pickup: 'observatory_pickup_01.ogg', place: 'observatory_place_01.ogg' },
  { match: /\bclock tower\b/i, pickup: 'clock_tower_pickup_04.ogg', place: 'clock_tower_place_04.ogg' },
  { match: /\b(hero hall|hero banner|altar)\b/i, pickup: 'hero_altar_pickup_02.ogg', place: 'hero_altar_place.ogg' },
  { match: /\b(army camp|barracks|workshop|pet house|squad barracks|reinforcement camp)\b/i, pickup: 'troop_housing_pickup_06.ogg', place: 'troop_housing_pickup_09.ogg' },
  { match: /\bskeleton trap\b/i, pickup: 'coffin_pickup_01.ogg', place: 'coffin_place_01.ogg' },
  { match: /\b(air bomb|seeking air mine)\b/i, pickup: 'Defence_Wooden_PickUp.ogg', place: 'air_trap.ogg' },
  { match: /\b(bomb tower|giga bomb|giant bomb|bomb|spring trap|tornado|push trap|mine)\b/i, pickup: 'Defence_Wooden_PickUp.ogg', place: 'Defence_Wooden_PutDown.ogg' },
];

export function resolveBuildingSfxUrl(
  name: string,
  action: 'pickup' | 'place',
  category?: string,
): string {
  for (const rule of BUILDING_SFX_RULES) {
    if (rule.match.test(name)) {
      return `${SFX_BASE}/${action === 'pickup' ? rule.pickup : rule.place}`;
    }
  }
  if (category === 'wall') {
    return `${SFX_BASE}/${action === 'pickup' ? 'wall_pickup_01.ogg' : 'wall_place_01.ogg'}`;
  }
  if (category === 'trap') {
    return `${SFX_BASE}/${action === 'pickup' ? 'Defence_Wooden_PickUp.ogg' : 'Defence_Wooden_PutDown.ogg'}`;
  }
  return `${SFX_BASE}/${action === 'pickup' ? 'build_pickup_05.ogg' : 'Defence_Wooden_PutDown.ogg'}`;
}

interface SfxStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): SfxStorage | null {
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

export function isSfxMuted(storage: SfxStorage | null = defaultStorage()): boolean {
  try {
    return storage?.getItem(SFX_STORAGE_KEY) === 'muted';
  } catch {
    return false;
  }
}

export function setSfxMuted(muted: boolean, storage: SfxStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(SFX_STORAGE_KEY, muted ? 'muted' : 'on');
  } catch {
    // Ignore storage errors
  }
}

let audioCtx: AudioContext | null = null;
let oggSupported: boolean | null = null;
const lastPlayedAt = new Map<string, number>();
const audioPool = new Map<string, HTMLAudioElement[]>();

function canPlayOgg(): boolean {
  if (oggSupported !== null) return oggSupported;
  if (typeof Audio === 'undefined') {
    oggSupported = false;
    return false;
  }
  try {
    const test = new Audio();
    oggSupported = test.canPlayType('audio/ogg; codecs="vorbis"') !== '';
  } catch {
    oggSupported = false;
  }
  return oggSupported;
}

function playSynthFallback(entry: SfxEntry): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
    const now = audioCtx.currentTime;
    const durSec = entry.fallback.durationMs / 1000;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = entry.fallback.type;
    osc.frequency.setValueAtTime(entry.fallback.freq, now);
    if (entry.fallback.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, entry.fallback.endFreq),
        now + durSec,
      );
    }
    gain.gain.setValueAtTime(entry.volume * 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + durSec);
  } catch {
    // Non-fatal audio error
  }
}

function playUrlWithPool(url: string, volume: number, fallback: SfxEntry): void {
  if (typeof window === 'undefined') return;
  if (canPlayOgg()) {
    try {
      let pool = audioPool.get(url);
      if (!pool) {
        pool = [];
        audioPool.set(url, pool);
      }
      let el = pool.find((a) => a.paused || a.ended);
      if (!el && pool.length < 3) {
        el = new Audio(url);
        el.preload = 'auto';
        pool.push(el);
      }
      if (!el) el = pool[0]!;
      el.volume = volume;
      el.currentTime = 0;
      const promise = el.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          playSynthFallback(fallback);
        });
      }
      return;
    } catch {
      playSynthFallback(fallback);
      return;
    }
  }
  playSynthFallback(fallback);
}

export function shouldThrottleSfx(key: string, cooldownMs: number, nowMs = Date.now()): boolean {
  const prev = lastPlayedAt.get(key) ?? 0;
  if (nowMs - prev < cooldownMs) return true;
  lastPlayedAt.set(key, nowMs);
  return false;
}

export function resetSfxThrottle(): void {
  lastPlayedAt.clear();
}

/**
 * Play a general Clash of Clans sound effect by id with cooldown throttling,
 * mute check, `.ogg` playback pooling, and automatic Web Audio fallback.
 */
export function playSfx(id: SfxId, opts?: { muted?: boolean; nowMs?: number }): boolean {
  const muted = opts?.muted ?? isSfxMuted();
  if (muted) return false;
  const entry = SFX_CATALOG[id];
  if (shouldThrottleSfx(id, entry.cooldownMs, opts?.nowMs)) return false;
  playUrlWithPool(entry.url, entry.volume, entry);
  return true;
}

/**
 * Play the authentic per-building Clash of Clans pickup or placement SFX
 * (e.g. Cannon, Archer Tower, Inferno Tower, Monolith, Gold Storage, Wall, Town Hall).
 */
export function playBuildingSfx(
  name: string,
  action: 'pickup' | 'place',
  opts?: { category?: string; muted?: boolean; nowMs?: number },
): boolean {
  const muted = opts?.muted ?? isSfxMuted();
  if (muted) return false;
  const url = resolveBuildingSfxUrl(name, action, opts?.category);
  const key = `bldg:${action}:${url}`;
  const cooldownMs = opts?.category === 'wall' ? 65 : 70;
  if (shouldThrottleSfx(key, cooldownMs, opts?.nowMs)) return false;
  const fallback = action === 'pickup' ? SFX_CATALOG.pickup : SFX_CATALOG.place;
  playUrlWithPool(url, action === 'pickup' ? 0.44 : 0.52, fallback);
  return true;
}
