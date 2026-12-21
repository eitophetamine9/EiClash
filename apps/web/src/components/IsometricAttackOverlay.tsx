import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Star, X } from 'lucide-react';
import {
  ATTACK_ARCHETYPES,
  ISO_TILE_H,
  ISO_TILE_W,
  simulateAttack,
  tileToIso,
  type AttackArchetypeId,
  type BaseLayoutData,
  type CombatDataset,
  type SimulationFrame,
  type SimulationResult,
} from '@eiclashtracker/core';
import { playSfx } from '../sfx';
import { isLitePerfActive } from '../perfMode';

const SPELL_COLORS: Record<string, { fill: string; stroke: string }> = {
  rage: { fill: 'rgba(168, 85, 247, 0.24)', stroke: '#c084fc' },
  freeze: { fill: 'rgba(56, 189, 248, 0.28)', stroke: '#38bdf8' },
  heal: { fill: 'rgba(250, 204, 21, 0.24)', stroke: '#facc15' },
  invis: { fill: 'rgba(45, 212, 191, 0.24)', stroke: '#2dd4bf' },
  lightning: { fill: 'rgba(56, 189, 248, 0.34)', stroke: '#7dd3fc' },
  earthquake: { fill: 'rgba(217, 119, 6, 0.24)', stroke: '#f59e0b' },
};

function isoRadii(radiusTiles: number): { rx: number; ry: number } {
  return {
    rx: radiusTiles * (ISO_TILE_W / Math.SQRT2),
    ry: radiusTiles * (ISO_TILE_H / Math.SQRT2),
  };
}

/** Build a quadratic arcing SVG path between two isometric screen points with vertical lift `arcHeight`. */
function arcPath(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  arcHeight: number,
): string {
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2 - arcHeight;
  return `M ${ax.toFixed(1)} ${ay.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`;
}

export function IsometricAttackSvgLayer({
  frame,
  showProjectiles,
  showSpells,
  showDefenseFire,
}: {
  frame: SimulationFrame;
  showProjectiles: boolean;
  showSpells: boolean;
  showDefenseFire: boolean;
}) {
  return (
    <g pointerEvents="none">
      {/* 1. Isometric Spell AoE Ellipses */}
      {showSpells &&
        frame.effects.map((eff, idx) => {
          if (eff.kind !== 'spell_ring') return null;
          const c = tileToIso(eff.x, eff.y);
          const r = isoRadii(eff.radius);
          const col = SPELL_COLORS[eff.spell] ?? SPELL_COLORS.rage!;
          return (
            <ellipse
              key={`sp-${idx}`}
              cx={c.sx}
              cy={c.sy}
              rx={r.rx}
              ry={r.ry}
              fill={col.fill}
              stroke={col.stroke}
              strokeWidth={1.6}
              strokeDasharray={eff.spell === 'invis' ? '4 3' : undefined}
            />
          );
        })}

      {/* 2. Special 3D Arcing Projectiles & Hero Equipment AoE */}
      {showProjectiles &&
        frame.effects.map((eff, idx) => {
          if (eff.kind === 'super_bowler_bounce') {
            const origin = tileToIso(eff.fromX, eff.fromY);
            const pts = eff.bounces.map((b) => ({ ...tileToIso(b.x, b.y), radius: b.radius }));
            const arcs: string[] = [];
            let prev = origin;
            for (const bp of pts) {
              arcs.push(arcPath(prev.sx, prev.sy - 6, bp.sx, bp.sy, 22));
              prev = bp;
            }
            return (
              <g key={`sb-${idx}`}>
                {arcs.map((d, ai) => (
                  <path
                    key={ai}
                    d={d}
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                  />
                ))}
                {pts.map((bp, bi) => {
                  const r = isoRadii(bp.radius);
                  return (
                    <g key={bi}>
                      <ellipse
                        cx={bp.sx}
                        cy={bp.sy}
                        rx={r.rx}
                        ry={r.ry}
                        fill="rgba(245, 158, 11, 0.26)"
                        stroke="#fbbf24"
                        strokeWidth={1.4}
                      />
                      <circle cx={bp.sx} cy={bp.sy - 2} r={4} fill="#fef3c7" stroke="#b45309" strokeWidth={1} />
                    </g>
                  );
                })}
              </g>
            );
          }

          if (eff.kind === 'fireball_explosion') {
            const from = tileToIso(eff.fromX, eff.fromY);
            const to = tileToIso(eff.targetX, eff.targetY);
            const r = isoRadii(eff.radius);
            return (
              <g key={`fb-${idx}`}>
                <path
                  d={arcPath(from.sx, from.sy - 14, to.sx, to.sy, 68)}
                  fill="none"
                  stroke="#fb923c"
                  strokeWidth={2.6}
                  strokeDasharray="6 4"
                />
                <ellipse
                  cx={to.sx}
                  cy={to.sy}
                  rx={r.rx}
                  ry={r.ry}
                  fill={eff.phase === 'impact' ? 'rgba(249, 115, 22, 0.36)' : 'rgba(249, 115, 22, 0.14)'}
                  stroke="#f97316"
                  strokeWidth={2.2}
                />
                {eff.phase === 'impact' && (
                  <ellipse
                    cx={to.sx}
                    cy={to.sy}
                    rx={r.rx * 0.45}
                    ry={r.ry * 0.45}
                    fill="rgba(254, 215, 170, 0.55)"
                  />
                )}
              </g>
            );
          }

          if (eff.kind === 'giant_arrow') {
            const a = tileToIso(eff.fromX, eff.fromY);
            const b = tileToIso(eff.toX, eff.toY);
            return (
              <g key={`ga-${idx}`}>
                <line
                  x1={a.sx}
                  y1={a.sy - 8}
                  x2={b.sx}
                  y2={b.sy - 8}
                  stroke="rgba(56, 189, 248, 0.38)"
                  strokeWidth={18}
                  strokeLinecap="round"
                />
                <line
                  x1={a.sx}
                  y1={a.sy - 8}
                  x2={b.sx}
                  y2={b.sy - 8}
                  stroke="#e0f2fe"
                  strokeWidth={2.5}
                />
              </g>
            );
          }

          if (eff.kind === 'spiky_ball') {
            const isoPts = eff.path.map((p) => tileToIso(p.x, p.y));
            const poly = isoPts.map((p) => `${p.sx.toFixed(1)},${(p.sy - 8).toFixed(1)}`).join(' ');
            return (
              <g key={`spiky-${idx}`}>
                <polyline points={poly} fill="none" stroke="#f43f5e" strokeWidth={2.4} />
                {isoPts.slice(1).map((p, pi) => (
                  <circle
                    key={pi}
                    cx={p.sx}
                    cy={p.sy - 8}
                    r={5}
                    fill="#fb7185"
                    stroke="#fff1f2"
                    strokeWidth={1.2}
                  />
                ))}
              </g>
            );
          }

          if (eff.kind === 'chain_lightning') {
            const isoPts = eff.hops.map((p) => tileToIso(p.x, p.y));
            const poly = isoPts.map((p) => `${p.sx.toFixed(1)},${(p.sy - 14).toFixed(1)}`).join(' ');
            return (
              <polyline
                key={`chain-${idx}`}
                points={poly}
                fill="none"
                stroke="#22d3ee"
                strokeWidth={2.4}
                strokeLinejoin="round"
              />
            );
          }

          if (eff.kind === 'siege_path') {
            const a = tileToIso(eff.fromX, eff.fromY);
            const b = tileToIso(eff.targetX, eff.targetY);
            const lift = eff.siege === 'battle_blimp' ? 18 : 4;
            return (
              <line
                key={`siege-${idx}`}
                x1={a.sx}
                y1={a.sy - lift}
                x2={b.sx}
                y2={b.sy - lift}
                stroke="#fcd34d"
                strokeWidth={1.6}
                strokeDasharray="5 4"
                strokeOpacity={0.75}
              />
            );
          }
          return null;
        })}

      {/* 3. Defense Fire & Trap Detonations */}
      {showDefenseFire &&
        frame.effects.map((eff, idx) => {
          if (eff.kind === 'defense_fire') {
            const a = tileToIso(eff.fromX, eff.fromY);
            const b = tileToIso(eff.toX, eff.toY);
            const stroke =
              eff.style === 'beam'
                ? '#f43f5e'
                : eff.style === 'eagle'
                  ? '#fb923c'
                  : eff.style === 'scattershot'
                    ? '#fbbf24'
                    : '#e2e8f0';
            return (
              <g key={`df-${idx}`}>
                {eff.style === 'eagle' || eff.style === 'scattershot' ? (
                  <path
                    d={arcPath(a.sx, a.sy - 14, b.sx, b.sy - 6, eff.style === 'eagle' ? 75 : 32)}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={1.8}
                    strokeOpacity={0.85}
                  />
                ) : (
                  <line
                    x1={a.sx}
                    y1={a.sy - 14}
                    x2={b.sx}
                    y2={b.sy - 6}
                    stroke={stroke}
                    strokeWidth={eff.style === 'beam' ? 2.2 : 1.3}
                    strokeOpacity={0.85}
                  />
                )}
                {eff.splashRadius && (
                  <ellipse
                    cx={b.sx}
                    cy={b.sy}
                    rx={isoRadii(eff.splashRadius).rx}
                    ry={isoRadii(eff.splashRadius).ry}
                    fill="rgba(251, 146, 60, 0.2)"
                    stroke={stroke}
                    strokeWidth={1.2}
                  />
                )}
              </g>
            );
          }

          if (eff.kind === 'trap_trigger') {
            const c = tileToIso(eff.x, eff.y);
            const r = isoRadii(eff.radius);
            return (
              <ellipse
                key={`trap-${idx}`}
                cx={c.sx}
                cy={c.sy}
                rx={r.rx}
                ry={r.ry}
                fill="rgba(244, 63, 94, 0.30)"
                stroke="#fb7185"
                strokeWidth={1.8}
                strokeDasharray="3 2"
              />
            );
          }
          return null;
        })}

      {/* 4. 3D Elevated Attacking Squad Units (air units float above ground shadows!) */}
      {frame.units
        .filter((u) => u.alive)
        .map((u) => {
          const ground = tileToIso(u.x, u.y);
          const altitude = u.isAir ? 16 : 4;
          const fill =
            u.role === 'hero'
              ? '#f5b942'
              : u.role === 'siege'
                ? '#fb923c'
                : u.role === 'tank'
                  ? '#a855f7'
                  : '#38bdf8';
          const r = u.role === 'hero' || u.role === 'siege' ? 7 : 5;
          return (
            <g key={u.id}>
              {/* Ground shadow ellipse */}
              <ellipse
                cx={ground.sx}
                cy={ground.sy}
                rx={r * 1.15}
                ry={r * 0.55}
                fill="rgba(0, 0, 0, 0.45)"
              />
              {/* Elevated unit orb */}
              <circle
                cx={ground.sx}
                cy={ground.sy - altitude}
                r={r}
                fill={fill}
                stroke="#0f172a"
                strokeWidth={1.4}
              />
              {/* Mini HP bar */}
              <rect
                x={ground.sx - 8}
                y={ground.sy - altitude - r - 5}
                width={16}
                height={2.6}
                rx={1}
                fill="#0f172a"
              />
              <rect
                x={ground.sx - 8}
                y={ground.sy - altitude - r - 5}
                width={Math.max(1, 16 * u.hpRatio)}
                height={2.6}
                rx={1}
                fill={u.hpRatio > 0.45 ? '#2dd4bf' : '#f46674'}
              />
            </g>
          );
        })}
    </g>
  );
}

export function useIsometricAttackSim(
  layout: BaseLayoutData,
  combat: CombatDataset,
  simOpen: boolean,
  onCloseSim: () => void,
  sfxMuted = false,
) {
  const [archetype, setArchetype] = useState<AttackArchetypeId>('super_bowler_smash');
  const [entryAngleDeg, setEntryAngleDeg] = useState<number>(225);
  const [customDrop, setCustomDrop] = useState<{ x: number; y: number } | null>(null);
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(2);
  const [showProjectiles, setShowProjectiles] = useState(true);
  const [showSpells, setShowSpells] = useState(true);
  const [showDefenseFire, setShowDefenseFire] = useState(true);

  useEffect(() => {
    if (!simOpen) {
      setPlaying(false);
      return;
    }
    const res = simulateAttack(layout, combat, {
      archetype,
      entryAngleDeg,
      ...(customDrop ? { dropPoint: customDrop } : {}),
    });
    setSimResult(res);
    setFrameIndex(0);
    setPlaying(true);
  }, [simOpen, layout, combat, archetype, entryAngleDeg, customDrop]);

  useEffect(() => {
    if (!simOpen || !playing || !simResult || simResult.frames.length === 0) return;
    const baseMs = Math.round(280 / speed);
    const ms = isLitePerfActive() ? Math.max(110, baseMs) : baseMs;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setFrameIndex((prev) => {
        if (prev + 1 >= simResult.frames.length) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, ms);
    return () => window.clearInterval(id);
  }, [simOpen, playing, simResult, speed]);

  const currentFrame =
    simOpen && simResult
      ? (simResult.frames[Math.min(frameIndex, simResult.frames.length - 1)] ?? null)
      : null;

  // Frame-synced battle SFX during active playback (silent while scrubbing)
  const prevStarsRef = useRef<number>(0);
  const lastAudioFrameRef = useRef<number>(-1);

  useEffect(() => {
    prevStarsRef.current = 0;
    lastAudioFrameRef.current = -1;
  }, [simResult]);

  useEffect(() => {
    if (!simOpen || !playing || !currentFrame || sfxMuted) return;
    if (frameIndex <= lastAudioFrameRef.current) return;
    lastAudioFrameRef.current = frameIndex;

    if (currentFrame.stars > prevStarsRef.current) {
      prevStarsRef.current = currentFrame.stars;
      playSfx('star', { muted: sfxMuted });
    }

    for (const eff of currentFrame.effects) {
      if (eff.kind === 'fireball_explosion' && eff.phase === 'impact') {
        playSfx('fireball', { muted: sfxMuted });
      } else if (eff.kind === 'super_bowler_bounce') {
        playSfx('bowler', { muted: sfxMuted });
      } else if (eff.kind === 'giant_arrow') {
        playSfx('arrow', { muted: sfxMuted });
      } else if (eff.kind === 'chain_lightning') {
        playSfx('edrag', { muted: sfxMuted });
      } else if (eff.kind === 'trap_trigger') {
        playSfx('trap_bomb', { muted: sfxMuted });
      } else if (eff.kind === 'spell_ring') {
        if (eff.spell === 'lightning' || eff.spell === 'earthquake') {
          playSfx('spell_lightning', { muted: sfxMuted });
        } else if (eff.spell === 'rage') {
          playSfx('spell_rage', { muted: sfxMuted });
        } else if (eff.spell === 'heal') {
          playSfx('spell_heal', { muted: sfxMuted });
        } else if (eff.spell === 'invis') {
          playSfx('spell_invis', { muted: sfxMuted });
        }
      }
    }
  }, [simOpen, playing, frameIndex, currentFrame, sfxMuted]);

  const buildingStatusMap = useMemo(() => {
    const map = new Map<string, { hpRatio: number; destroyed: boolean }>();
    if (!currentFrame) return map;
    for (const b of currentFrame.buildings) {
      map.set(b.uid, { hpRatio: b.hpRatio, destroyed: b.destroyed });
    }
    return map;
  }, [currentFrame]);

  if (!simOpen || !simResult || !currentFrame) return null;

  const svgLayer = (
    <IsometricAttackSvgLayer
      frame={currentFrame}
      showProjectiles={showProjectiles}
      showSpells={showSpells}
      showDefenseFire={showDefenseFire}
    />
  );

  const controlsBar = (
    <div className="pointer-events-auto absolute top-3 right-3 left-3 z-20 mx-auto max-w-3xl space-y-2 rounded-2xl border border-amber-400/40 bg-[#0d1322]/95 p-3 text-slate-100 shadow-2xl backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {ATTACK_ARCHETYPES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setArchetype(p.id)}
              className={`min-h-[30px] cursor-pointer rounded-lg px-2 py-1 text-[11px] font-bold transition-colors ${
                archetype === p.id
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {p.shortLabel}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-0.5 text-amber-400">
            {[1, 2, 3].map((s) => (
              <Star
                key={s}
                className={`h-4 w-4 ${currentFrame.stars >= s ? 'fill-current' : 'opacity-25'}`}
              />
            ))}
          </span>
          <span className="font-display text-sm font-bold text-white tabular-nums">
            {currentFrame.destructionPct}%
          </span>
          <button
            type="button"
            onClick={onCloseSim}
            aria-label="Close attack simulator"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Play/Pause + Scrubber + Speed */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (frameIndex + 1 >= simResult.frames.length) setFrameIndex(0);
            setPlaying((p) => !p);
          }}
          className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg bg-teal-400 px-2.5 py-1 text-xs font-bold text-slate-950"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          onClick={() => {
            setFrameIndex(0);
            setPlaying(true);
          }}
          aria-label="Restart replay"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
          className="min-h-[32px] cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-bold text-white tabular-nums"
        >
          {speed}×
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0, simResult.frames.length - 1)}
          value={frameIndex}
          onChange={(e) => {
            setPlaying(false);
            setFrameIndex(Number(e.target.value));
          }}
          aria-label="Attack replay scrubber"
          className="min-w-[110px] flex-1 accent-amber-400"
        />
        <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
          {currentFrame.timeSec.toFixed(1)}s / {simResult.durationSec.toFixed(1)}s
        </span>
      </div>

      {/* Entry angle + layer toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-1">
          <span className="font-semibold text-slate-400">Entry (or tap grid):</span>
          {(
            [
              [270, 'N'],
              [315, 'NE'],
              [0, 'E'],
              [45, 'SE'],
              [90, 'S'],
              [135, 'SW'],
              [180, 'W'],
              [225, 'NW'],
            ] as [number, string][]
          ).map(([deg, label]) => (
            <button
              key={deg}
              type="button"
              onClick={() => {
                setCustomDrop(null);
                setEntryAngleDeg(deg);
              }}
              className={`cursor-pointer rounded px-1.5 py-0.5 font-semibold ${
                !customDrop && entryAngleDeg === deg
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-slate-300">
          <label className="inline-flex cursor-pointer items-center gap-1">
            <input
              type="checkbox"
              checked={showProjectiles}
              onChange={(e) => setShowProjectiles(e.target.checked)}
              className="accent-amber-400"
            />
            Projectiles
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1">
            <input
              type="checkbox"
              checked={showSpells}
              onChange={(e) => setShowSpells(e.target.checked)}
              className="accent-amber-400"
            />
            Spells
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1">
            <input
              type="checkbox"
              checked={showDefenseFire}
              onChange={(e) => setShowDefenseFire(e.target.checked)}
              className="accent-amber-400"
            />
            Defenses
          </label>
        </div>
      </div>

      {simResult.warnings.length > 0 && (
        <div className="border-t border-slate-800 pt-1.5 text-[11px] text-amber-300">
          {simResult.warnings.join(' · ')}
        </div>
      )}
    </div>
  );

  return {
    svgLayer,
    controlsBar,
    buildingStatusMap,
    onTileClick: (tile: { x: number; y: number }) => setCustomDrop({ x: tile.x + 0.5, y: tile.y + 0.5 }),
  };
}
