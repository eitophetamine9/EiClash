import { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, ExternalLink, Loader2 } from 'lucide-react';
import {
  analyzeBaseLayout,
  getCombatProfile,
  getItem,
  type CombatDataset,
  type Dataset,
} from '@eiclashtracker/core';
import { fetchSharedLayout, type PublicSharedLayoutResponse } from '../api';
import { BRAND_ICON_URL, getItemAssetUrl } from '../assets';
import { GameAsset } from './GameAsset';
import { QrCodeCard } from './QrCodeCanvas';

const TILE_PX = 16;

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
  const viewBoxSize = (data?.layout.gridSize ?? 44) * TILE_PX;

  return (
    <div className="hearth-backdrop flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <GameAsset src={BRAND_ICON_URL} alt="EiClash" width={34} height={34} category="troop" />
            <span className="font-display text-base font-bold text-[var(--text-primary)]">
              EiClash · Shared Layout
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

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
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
              <div className="overflow-auto rounded-2xl border border-[var(--border-subtle)] bg-[#142019] p-2 lg:col-span-8">
                <svg viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`} className="block w-full min-w-[460px]">
                  <rect width={viewBoxSize} height={viewBoxSize} fill="#182b20" />
                  {data.layout.buildings.map((b) => {
                    const p = getCombatProfile(combat, b.itemId);
                    const ds = getItem(dataset, b.itemId);
                    const isWall = p?.category === 'wall';
                    const sprite = !isWall && ds ? getItemAssetUrl(ds, { level: b.level }) : null;
                    return (
                      <g key={b.uid}>
                        <rect
                          x={b.x * TILE_PX + 0.5}
                          y={b.y * TILE_PX + 0.5}
                          width={b.width * TILE_PX - 1}
                          height={b.width * TILE_PX - 1}
                          rx={isWall ? 2 : 3}
                          fill={isWall ? 'rgba(148,163,184,0.55)' : 'rgba(192,132,252,0.24)'}
                          stroke="rgba(255,255,255,0.28)"
                          strokeWidth={0.8}
                        />
                        {sprite && (
                          <image
                            href={sprite}
                            x={b.x * TILE_PX + 1.5}
                            y={b.y * TILE_PX + 1.5}
                            width={b.width * TILE_PX - 3}
                            height={b.width * TILE_PX - 3}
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
