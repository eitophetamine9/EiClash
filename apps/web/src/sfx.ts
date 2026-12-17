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
    url: `${SFX_BASE}/ApprenticeBuilder_Activate.ogg`,
    volume: 0.35,
    cooldownMs: 70,
    fallback: { freq: 420, endFreq: 560, durationMs: 65, type: 'triangle' },
  },
  place: {
    url: `${SFX_BASE}/ApprenticeBuilder_Hammering1.ogg`,
    volume: 0.45,
    cooldownMs: 75,
    fallback: { freq: 240, endFreq: 140, durationMs: 85, type: 'triangle' },
  },
  wall: {
    url: `${SFX_BASE}/ApprenticeBuilder_Hammering1.ogg`,
    volume: 0.32,
    cooldownMs: 90,
    fallback: { freq: 310, endFreq: 200, durationMs: 55, type: 'square' },
  },
  erase: {
    url: `${SFX_BASE}/arrow_hit_07.ogg`,
    volume: 0.32,
    cooldownMs: 75,
    fallback: { freq: 280, endFreq: 110, durationMs: 75, type: 'sawtooth' },
  },
  invalid: {
    url: `${SFX_BASE}/arrow_hit_07.ogg`,
    volume: 0.25,
    cooldownMs: 140,
    fallback: { freq: 165, endFreq: 115, durationMs: 120, type: 'sawtooth' },
  },
  save: {
    url: `${SFX_BASE}/BbStarBonus_StarHit_SFX.ogg`,
    volume: 0.4,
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
const lastPlayedAt = new Map<SfxId, number>();
const audioPool = new Map<SfxId, HTMLAudioElement[]>();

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

export function shouldThrottleSfx(id: SfxId, nowMs = Date.now()): boolean {
  const entry = SFX_CATALOG[id];
  const prev = lastPlayedAt.get(id) ?? 0;
  if (nowMs - prev < entry.cooldownMs) return true;
  lastPlayedAt.set(id, nowMs);
  return false;
}

export function resetSfxThrottle(): void {
  lastPlayedAt.clear();
}

/**
 * Play a Clash of Clans sound effect by id with cooldown throttling,
 * mute check, `.ogg` playback pooling, and automatic Web Audio fallback.
 */
export function playSfx(id: SfxId, opts?: { muted?: boolean; nowMs?: number }): boolean {
  const muted = opts?.muted ?? isSfxMuted();
  if (muted) return false;
  if (shouldThrottleSfx(id, opts?.nowMs)) return false;

  const entry = SFX_CATALOG[id];
  if (typeof window === 'undefined') return true;

  if (canPlayOgg()) {
    try {
      let pool = audioPool.get(id);
      if (!pool) {
        pool = [];
        audioPool.set(id, pool);
      }
      let el = pool.find((a) => a.paused || a.ended);
      if (!el && pool.length < 3) {
        el = new Audio(entry.url);
        el.preload = 'auto';
        pool.push(el);
      }
      if (!el) el = pool[0]!;
      el.volume = entry.volume;
      el.currentTime = 0;
      const promise = el.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          playSynthFallback(entry);
        });
      }
      return true;
    } catch {
      playSynthFallback(entry);
      return true;
    }
  }

  playSynthFallback(entry);
  return true;
}
