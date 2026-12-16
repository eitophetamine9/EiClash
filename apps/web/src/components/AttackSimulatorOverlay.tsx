import type { SimulationFrame } from '@eiclashtracker/core';

interface AttackSimulatorOverlayProps {
  frame: SimulationFrame;
  tilePx: number;
  showProjectiles: boolean;
  showSpells: boolean;
  showDefenseFire: boolean;
}

const SPELL_COLORS: Record<string, { fill: string; stroke: string }> = {
  rage: { fill: 'rgba(168, 85, 247, 0.22)', stroke: '#c084fc' },
  freeze: { fill: 'rgba(125, 211, 252, 0.26)', stroke: '#38bdf8' },
  heal: { fill: 'rgba(250, 204, 21, 0.22)', stroke: '#facc15' },
  invis: { fill: 'rgba(45, 212, 191, 0.24)', stroke: '#2dd4bf' },
  lightning: { fill: 'rgba(56, 189, 248, 0.30)', stroke: '#7dd3fc' },
  earthquake: { fill: 'rgba(217, 119, 6, 0.22)', stroke: '#f59e0b' },
};

export function AttackSimulatorOverlay({
  frame,
  tilePx,
  showProjectiles,
  showSpells,
  showDefenseFire,
}: AttackSimulatorOverlayProps) {
  return (
    <g pointerEvents="none">
      {/* 1. Spell AoE rings */}
      {showSpells &&
        frame.effects.map((eff, idx) => {
          if (eff.kind !== 'spell_ring') return null;
          const colors = SPELL_COLORS[eff.spell] ?? SPELL_COLORS.rage!;
          return (
            <circle
              key={`spell-${idx}`}
              cx={eff.x * tilePx}
              cy={eff.y * tilePx}
              r={eff.radius * tilePx}
              fill={colors.fill}
              stroke={colors.stroke}
              strokeWidth={1.6}
              strokeDasharray={eff.spell === 'invis' ? '4 3' : undefined}
            />
          );
        })}

      {/* 2. Special Attack Projectiles & Equipment AoE */}
      {showProjectiles &&
        frame.effects.map((eff, idx) => {
          if (eff.kind === 'super_bowler_bounce') {
            const pts = [
              `${eff.fromX * tilePx},${eff.fromY * tilePx}`,
              ...eff.bounces.map((b) => `${b.x * tilePx},${b.y * tilePx}`),
            ].join(' ');
            return (
              <g key={`sb-${idx}`}>
                <polyline
                  points={pts}
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth={2}
                  strokeDasharray="5 3"
                />
                {eff.bounces.map((b, bi) => (
                  <g key={bi}>
                    <circle
                      cx={b.x * tilePx}
                      cy={b.y * tilePx}
                      r={b.radius * tilePx}
                      fill="rgba(245, 158, 11, 0.24)"
                      stroke="#fbbf24"
                      strokeWidth={1.4}
                    />
                    <circle cx={b.x * tilePx} cy={b.y * tilePx} r={3.5} fill="#fef3c7" />
                  </g>
                ))}
              </g>
            );
          }

          if (eff.kind === 'fireball_explosion') {
            return (
              <g key={`fb-${idx}`}>
                <line
                  x1={eff.fromX * tilePx}
                  y1={eff.fromY * tilePx}
                  x2={eff.targetX * tilePx}
                  y2={eff.targetY * tilePx}
                  stroke="#fb923c"
                  strokeWidth={2.4}
                  strokeDasharray="6 4"
                />
                <circle
                  cx={eff.targetX * tilePx}
                  cy={eff.targetY * tilePx}
                  r={eff.radius * tilePx}
                  fill={eff.phase === 'impact' ? 'rgba(249, 115, 22, 0.34)' : 'rgba(249, 115, 22, 0.14)'}
                  stroke="#f97316"
                  strokeWidth={2.2}
                />
                {eff.phase === 'impact' && (
                  <circle
                    cx={eff.targetX * tilePx}
                    cy={eff.targetY * tilePx}
                    r={eff.radius * 0.45 * tilePx}
                    fill="rgba(254, 215, 170, 0.45)"
                  />
                )}
              </g>
            );
          }

          if (eff.kind === 'giant_arrow') {
            return (
              <g key={`ga-${idx}`}>
                <line
                  x1={eff.fromX * tilePx}
                  y1={eff.fromY * tilePx}
                  x2={eff.toX * tilePx}
                  y2={eff.toY * tilePx}
                  stroke="rgba(56, 189, 248, 0.35)"
                  strokeWidth={eff.width * tilePx}
                  strokeLinecap="round"
                />
                <line
                  x1={eff.fromX * tilePx}
                  y1={eff.fromY * tilePx}
                  x2={eff.toX * tilePx}
                  y2={eff.toY * tilePx}
                  stroke="#e0f2fe"
                  strokeWidth={2.4}
                />
              </g>
            );
          }

          if (eff.kind === 'spiky_ball') {
            const pts = eff.path.map((p) => `${p.x * tilePx},${p.y * tilePx}`).join(' ');
            return (
              <g key={`spiky-${idx}`}>
                <polyline points={pts} fill="none" stroke="#f43f5e" strokeWidth={2.2} />
                {eff.path.slice(1).map((p, pi) => (
                  <circle
                    key={pi}
                    cx={p.x * tilePx}
                    cy={p.y * tilePx}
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
            const pts = eff.hops.map((p) => `${p.x * tilePx},${p.y * tilePx}`).join(' ');
            return (
              <polyline
                key={`chain-${idx}`}
                points={pts}
                fill="none"
                stroke="#22d3ee"
                strokeWidth={2.2}
                strokeLinejoin="round"
              />
            );
          }

          if (eff.kind === 'siege_path') {
            return (
              <line
                key={`siege-${idx}`}
                x1={eff.fromX * tilePx}
                y1={eff.fromY * tilePx}
                x2={eff.targetX * tilePx}
                y2={eff.targetY * tilePx}
                stroke="#fcd34d"
                strokeWidth={1.6}
                strokeDasharray="4 4"
                strokeOpacity={0.75}
              />
            );
          }

          return null;
        })}

      {/* 3. Defense fire & Trap triggers */}
      {showDefenseFire &&
        frame.effects.map((eff, idx) => {
          if (eff.kind === 'defense_fire') {
            const stroke =
              eff.style === 'beam'
                ? '#f43f5e'
                : eff.style === 'eagle'
                  ? '#fb923c'
                  : eff.style === 'scattershot'
                    ? '#fbbf24'
                    : '#e2e8f0';
            return (
              <g key={`def-${idx}`}>
                <line
                  x1={eff.fromX * tilePx}
                  y1={eff.fromY * tilePx}
                  x2={eff.toX * tilePx}
                  y2={eff.toY * tilePx}
                  stroke={stroke}
                  strokeWidth={eff.style === 'beam' ? 2 : 1.2}
                  strokeOpacity={0.85}
                />
                {eff.splashRadius && (
                  <circle
                    cx={eff.toX * tilePx}
                    cy={eff.toY * tilePx}
                    r={eff.splashRadius * tilePx}
                    fill="rgba(251, 146, 60, 0.18)"
                    stroke={stroke}
                    strokeWidth={1.2}
                  />
                )}
              </g>
            );
          }

          if (eff.kind === 'trap_trigger') {
            return (
              <g key={`trap-${idx}`}>
                <circle
                  cx={eff.x * tilePx}
                  cy={eff.y * tilePx}
                  r={eff.radius * tilePx}
                  fill="rgba(244, 63, 94, 0.28)"
                  stroke="#fb7185"
                  strokeWidth={1.8}
                  strokeDasharray="3 2"
                />
              </g>
            );
          }
          return null;
        })}

      {/* 4. Live attacking squad markers */}
      {frame.units
        .filter((u) => u.alive)
        .map((u) => {
          const fill =
            u.role === 'hero'
              ? '#f5b942'
              : u.role === 'siege'
                ? '#fb923c'
                : u.role === 'tank'
                  ? '#a855f7'
                  : '#38bdf8';
          const r = u.role === 'hero' || u.role === 'siege' ? 6.5 : 4.8;
          const cx = u.x * tilePx;
          const cy = u.y * tilePx;
          return (
            <g key={u.id}>
              {u.isAir && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={r + 2.5}
                  fill="none"
                  stroke="#e0f2fe"
                  strokeWidth={1}
                  strokeDasharray="2 2"
                />
              )}
              <circle cx={cx} cy={cy} r={r} fill={fill} stroke="#0f172a" strokeWidth={1.3} />
              {/* Tiny HP bar */}
              <rect x={cx - 7} y={cy - r - 4} width={14} height={2.2} rx={1} fill="#0f172a" />
              <rect
                x={cx - 7}
                y={cy - r - 4}
                width={Math.max(1, 14 * u.hpRatio)}
                height={2.2}
                rx={1}
                fill={u.hpRatio > 0.45 ? '#2dd4bf' : '#f46674'}
              />
            </g>
          );
        })}
    </g>
  );
}
