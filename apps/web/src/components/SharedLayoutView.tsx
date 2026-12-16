import { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, ExternalLink, Loader2 } from 'lucide-react';
import {
  ISO_TILE_H,
  ISO_TILE_W,
  analyzeBaseLayout,
  buildingFootprintCorners,
  cornersToSvgPoints,
  getCombatProfile,
  getItem,
  sortBuildingsByDepth,
  tileToIso,
  type CombatDataset,
  type Dataset,
} from '@eiclashtracker/core';
import { fetchSharedLayout, type PublicSharedLayoutResponse } from '../api';
import { BRAND_ICON_URL, getItemAssetUrl } from '../assets';
import { GameAsset } from './GameAsset';
import { QrCodeCard } from './QrCodeCanvas';

interface SharedLayoutViewProps {
  token: string;
  dataset: Dataset;
  combat: CombatDataset;
  onBack: () => void;
}

export function SharedLayoutView({ token, dataset, combat, onBack }: SharedLayoutViewProps) {
  const [data, setData] = useState<PublicSharedLayoutResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchSharedLayout(token)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        if (active) setError('This shared base layout was not found or has been deleted.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const analysis = data ? analyzeBaseLayout(data.layout, combat) : null;
  const gridN = data?.layout.gridSize ?? 44;
  const halfBoardW = (gridN * ISO_TILE_W) / 2;
  const boardH = gridN * ISO_TILE_H;
  const vbMinX = -halfBoardW - 70;
  const vbMinY = -60;
  const vbW = halfBoardW * 2 + 140;
  const vbH = boardH + 120;
  const sorted = data ? sortBuildingsByDepth(data.layout.buildings) : [];

  return (
    <div className="hearth-backdrop flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <GameAsset src={BRAND_ICON_URL} alt="EiClash" width={34} height={34} category="troop" />
            <span className="font-display text-base font-bold text-[var(--text-primary)]">
              EiClash · Shared 3D Layout
            </span>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Open EiClash
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-20 text-sm text-[var(--text-secondary)]">
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading shared layout…
          </div>
        ) : error || !data || !analysis ? (
          <div className="flex items-center gap-3 rounded-2xl border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 p-6 text-sm text-[var(--status-danger-text)]">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{error ?? 'Layout unavailable.'}</span>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <div>
                <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">
                  {data.name}
                </h1>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {data.villageType === 'builderBase' ? 'Builder Base' : 'Home Village'} ·{' '}
                  {data.villageType === 'builderBase' ? 'BH' : 'TH'}
                  {data.layout.townHallLevel} · {analysis.defenseCount} defenses ·{' '}
                  {analysis.wallCount} walls
                </p>
              </div>
              {data.cocLayoutUrl && (
                <a
                  href={data.cocLayoutUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-4 py-2 text-xs font-bold text-[var(--text-on-accent)]"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  Copy Base in Clash of Clans
                </a>
              )}
            </div>

            <div className="grid gap-4 lg:grid-cols-12">
              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#090d16] p-2 lg:col-span-8">
                <svg viewBox={`${vbMinX} ${vbMinY} ${vbW} ${vbH}`} className="block w-full">
                  <polygon
                    points={cornersToSvgPoints(buildingFootprintCorners(0, 0, gridN))}
                    fill="#0d1424"
                    stroke="rgba(45, 212, 191, 0.45)"
                    strokeWidth={1.6}
                  />
                  {Array.from({ length: gridN + 1 }, (_, i) => {
                    const a1 = tileToIso(i, 0);
                    const b1 = tileToIso(i, gridN);
                    const a2 = tileToIso(0, i);
                    const b2 = tileToIso(gridN, i);
                    return (
                      <g key={i} stroke="rgba(148,163,184,0.1)" strokeWidth={0.6}>
                        <line x1={a1.sx} y1={a1.sy} x2={b1.sx} y2={b1.sy} />
                        <line x1={a2.sx} y1={a2.sy} x2={b2.sx} y2={b2.sy} />
                      </g>
                    );
                  })}
                  {sorted.map((b) => {
                    const p = getCombatProfile(combat, b.itemId);
                    const ds = getItem(dataset, b.itemId);
                    const isWall = p?.category === 'wall';
                    const corners = buildingFootprintCorners(b.x, b.y, b.width);
                    const cx = (corners[3].sx + corners[1].sx) / 2;
                    const cy = (corners[0].sy + corners[2].sy) / 2;
                    if (isWall) {
                      return (
                        <polygon
                          key={b.uid}
                          points={cornersToSvgPoints(corners)}
                          fill="#94a3b8"
                          stroke="#cbd5e1"
                          strokeWidth={0.4}
                        />
                      );
                    }
                    const sprite = ds ? getItemAssetUrl(ds, { level: b.level }) : null;
                    const sz = b.width * ISO_TILE_W * 0.96;
                    return (
                      <g key={b.uid}>
                        <polygon
                          points={cornersToSvgPoints(corners)}
                          fill="rgba(148, 163, 184, 0.14)"
                          stroke="rgba(148, 163, 184, 0.45)"
                          strokeWidth={0.8}
                        />
                        {sprite && (
                          <image
                            href={sprite}
                            x={cx - sz / 2}
                            y={cy - sz * 0.64}
                            width={sz}
                            height={sz}
                          />
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="space-y-4 lg:col-span-4">
                {data.cocLayoutUrl && (
                  <div className="flex flex-col items-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                    <QrCodeCard
                      value={data.cocLayoutUrl}
                      label="Scan to open in Clash of Clans"
                      size={170}
                    />
                  </div>
                )}
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--text-secondary)]">
                  <div className="font-display text-sm font-bold text-[var(--text-primary)]">
                    Tactical Summary
                  </div>
                  <ul className="mt-2 space-y-1.5 tabular-nums">
                    <li>Ground DPS: {analysis.totalGroundDps.toLocaleString('en-US')}</li>
                    <li>Air DPS: {analysis.totalAirDps.toLocaleString('en-US')}</li>
                    <li>Zap/EQ clusters: {analysis.zapClusters.length}</li>
                    <li>E-Drag chain links (≤1 tile): {analysis.chainLinks.length}</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
