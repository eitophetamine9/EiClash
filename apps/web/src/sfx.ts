import { ASSETS_BASE_URL } from './assets';

export const SFX_STORAGE_KEY = 'eiclash:sfx:v1';

export type SfxEvent =
  | 'pickup'
  | 'place'
  | 'place_wall'
  | 'erase'
  | 'invalid'
  | 'save'
  | 'fireball'
  | 'bowler_bounce'
  | 'giant_arrow'
  | 'edrag_chain'
  | 'spell_zap'
  | 'spell_rage'
  | 'spell_heal'
  | 'spell_invis'
  | 'trap_bomb'
  | 'star_earned';

export interface SfxSpec {
  url: string;
  volume: number;
  cooldownMs: number;
  /** Web Audio API synthesized fallback for Safari/iOS (no Ogg support) or offline playback. */
  synth: {
    type: OscillatorType;
    freqStart: number;
    freqEnd: number;
    durationSec: number;
    gain: number;
  };
}

const SFX_BASE = `${ASSETS_BASE_URL}/sfx`;

export const SFX_CATALOG: Record<SfxEvent, SfxSpec> = {
  pickup: {
    url: `${SFX_BASE}/ApprenticeBuilder_Activate.ogg`,
    volume: 0.42,
    cooldownMs: 90,
    synth: { type: 'triangle', freqStart: 380, freqEnd: 560, durationSec: 0.08, gain: 0.14 },
  },
  place: {
    url: `${SFX_BASE}/ApprenticeBuilder_Hammering1.ogg`,
    volume: 0.55,
    cooldownMs: 75,
    synth: { type: 'sine', freqStart: 240, freqEnd: 120, durationSec: 0.11, gain: 0.22 },
  },
  place_wall: {
    url: `${SFX_BASE}/ApprenticeBuilder_Hammering1.ogg`,
    volume: 0.4,
    cooldownMs: 65,
    synth: { type: 'triangle', freqStart: 340, freqEnd: 200, durationSec: 0.07, gain: 0.15 },
  },
  erase: {
    url: `${SFX_BASE}/arrow_hit_07.ogg`,
    volume: 0.4,
    cooldownMs: 80,
    synth: { type: 'sawtooth', freqStart: 280, freqEnd: 110, durationSec: 0.09, gain: 0.12 },
  },
  invalid: {
    url: `${SFX_BASE}/arrow_hit_07.ogg`,
    volume: 0.32,
    cooldownMs: 140,
    synth: { type: 'square', freqStart: 170, freqEnd: 115, durationSec: 0.12, gain: 0.12 },
  },
  save: {
    url: `${SFX_BASE}/BbStarBonus_StarHit_SFX.ogg`,
    volume: 0.55,
    cooldownMs: 300,
    synth: { type: 'triangle', freqStart: 523, freqEnd: 784, durationSec: 0.18, gain: 0.18 },
  },
  fireball: {
    url: `${SFX_BASE}/Defence_GigaBomb_Blast.ogg`,
    volume: 0.6,
    cooldownMs: 220,
    synth: { type: 'sawtooth', freqStart: 150, freqEnd: 42, durationSec: 0.28, gain: 0.25 },
  },
  bowler_bounce: {
    url: `${SFX_BASE}/ApprenticeBuilder_Hammering1.ogg`,
    volume: 0.45,
    cooldownMs: 160,
    synth: { type: 'sine', freqStart: 190, freqEnd: 95, durationSec: 0.13, gain: 0.18 },
  },
  giant_arrow: {
    url: `${SFX_BASE}/arrow_hit_07.ogg`,
    volume: 0.5,
    cooldownMs: 220,
    synth: { type: 'sawtooth', freqStart: 780, freqEnd: 240, durationSec: 0.16, gain: 0.14 },
  },
  edrag_chain: {
    url: `${SFX_BASE}/electro_dragon_sfx_atk_01.ogg`,
    volume: 0.45,
    cooldownMs: 180,
    synth: { type: 'square', freqStart: 620, freqEnd: 310, durationSec: 0.14, gain: 0.11 },
  },
  spell_zap: {
    url: `${SFX_BASE}/bottle_break_04_lightning_01.ogg`,
    volume: 0.5,
    cooldownMs: 180,
    synth: { type: 'square', freqStart: 920, freqEnd: 280, durationSec: 0.16, gain: 0.14 },
  },
  spell_rage: {
    url: `${SFX_BASE}/bottle_rage_magic_07v2.ogg`,
    volume: 0.45,
    cooldownMs: 240,
    synth: { type: 'triangle', freqStart: 320, freqEnd: 520, durationSec: 0.2, gain: 0.15 },
  },
  spell_heal: {
    url: `${SFX_BASE}/bottle_heal_magic_03.ogg`,
    volume: 0.45,
    cooldownMs: 240,
    synth: { type: 'sine', freqStart: 440, freqEnd: 660, durationSec: 0.2, gain: 0.15 },
  },
  spell_invis: {
    url: `${SFX_BASE}/archer_invis_01v2.ogg`,
    volume: 0.45,
    cooldownMs: 220,
    synth: { type: 'sine', freqStart: 700, freqEnd: 480, durationSec: 0.18, gain: 0.12 },
  },
  trap_bomb: {
    url: `${SFX_BASE}/Defence_GigaBomb_Blast.ogg`,
    volume: 0.52,
    cooldownMs: 180,
    synth: { type: 'sawtooth', freqStart: 130, freqEnd: 38, durationSec: 0.24, gain: 0.22 },
  },
  star_earned: {
    url: `${SFX_BASE}/BbStarBonus_StarHit_SFX.ogg`,
    volume: 0.62,
    cooldownMs: 320,
    synth: { type: 'triangle', freqStart: 587, freqEnd: 880, durationSec: 0.22, gain: 0.2 },
  },
};

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

export function loadSfxMuted(storage: StorageLike | null = defaultStorage()): boolean {
  try {
    const raw = storage?.getItem(SFX_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { muted?: unknown };
    return parsed?.muted === true;
  } catch {
    return false;
  }
}

export function saveSfxMuted(muted: boolean, storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.setItem(SFX_STORAGE_KEY, JSON.stringify({ muted }));
  } catch {
    // Ignore storage quota errors
  }
}

export class SfxEngine {
  private muted: boolean;
  private lastPlayed = new Map<SfxEvent, number>();
  private audioCtx: AudioContext | null = null;
  private oggSupported: boolean | null = null;
  private failedUrls = new Set<string>();
  private readonly storage: StorageLike | null;

  constructor(storage: StorageLike | null = defaultStorage()) {
    this.storage = storage;
    this.muted = loadSfxMuted(storage);
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    saveSfxMuted(muted, this.storage);
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private canPlayOgg(): boolean {
    if (this.oggSupported !== null) return this.oggSupported;
    if (typeof Audio === 'undefined') {
      this.oggSupported = false;
      return false;
    }
    try {
      const probe = new Audio();
      const res = probe.canPlayType('audio/ogg; codecs="vorbis"');
      this.oggSupported = res === 'probably' || res === 'maybe';
    } catch {
      this.oggSupported = false;
    }
    return this.oggSupported;
  }

  private playSynth(spec: SfxSpec): void {
    if (typeof window === 'undefined') return;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      if (!this.audioCtx) this.audioCtx = new Ctor();
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      const ctx = this.audioCtx;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = spec.synth.type;
      osc.frequency.setValueAtTime(spec.synth.freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, spec.synth.freqEnd),
        now + spec.synth.durationSec,
      );
      gain.gain.setValueAtTime(spec.synth.gain, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + spec.synth.durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + spec.synth.durationSec + 0.01);
    } catch {
      // Ignore Web Audio errors on restricted devices
    }
  }

  /**
   * Play a sound effect with cooldown throttling.
   * Returns `true` if playback was triggered, `false` if muted or throttled.
   */
  play(event: SfxEvent, nowMs: number = Date.now()): boolean {
    if (this.muted) return false;
    const spec = SFX_CATALOG[event];
    if (!spec) return false;

    const prev = this.lastPlayed.get(event) ?? -Infinity;
    if (nowMs - prev < spec.cooldownMs) return false;
    this.lastPlayed.set(event, nowMs);

    // Prefer official ClashKing .ogg when supported and reachable; otherwise Web Audio fallback
    if (this.canPlayOgg() && !this.failedUrls.has(spec.url) && typeof Audio !== 'undefined') {
      try {
        const audio = new Audio(spec.url);
        audio.volume = spec.volume;
        audio.preload = 'auto';
        audio.addEventListener(
          'error',
          () => {
            this.failedUrls.add(spec.url);
            this.playSynth(spec);
          },
          { once: true },
        );
        const promise = audio.play();
        if (promise && typeof promise.catch === 'function') {
          void promise.catch(() => {
            this.playSynth(spec);
          });
        }
        return true;
      } catch {
        this.failedUrls.add(spec.url);
      }
    }

    this.playSynth(spec);
    return true;
  }
}

export const sfxEngine = new SfxEngine();
