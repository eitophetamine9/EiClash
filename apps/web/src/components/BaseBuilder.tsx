import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FlipHorizontal2,
  Flame,
  Grid3X3,
  Link2,
  Pause,
  Play,
  Plus,
  QrCode,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Sparkles,
  Star,
  Swords,
  Trash2,
  Undo2,
  Wand2,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ATTACK_ARCHETYPES,
  analyzeBaseLayout,
  autoPopulateLayout,
  computeDpsHeatmap,
  computeLayoutInventory,
  createEmptyLayout,
  getCombatProfile,
  getCombatStats,
  getItem,
  mirrorLayout,
  moveBuilding,
  placeBuilding,
  placeWallLine,
  removeBuilding,
  rotateLayout90,
  simulateAttack,
  validateCocLayoutUrl,
  type AttackArchetypeId,
  type BaseLayoutCategory,
  type BaseLayoutData,
  type BaseLayoutRecord,
  type CombatDataset,
  type Dataset,
  type DpsHeatmapMode,
  type PlacedBuilding,
  type SimulationResult,
  type Village,
  type VillageType,
} from '@eiclashtracker/core';
import {
  createVillageLayout,
  deleteVillageLayout,
  fetchVillageLayouts,
  updateVillageLayout,
} from '../api';
import { getItemAssetUrl } from '../assets';
import { AttackSimulatorOverlay } from './AttackSimulatorOverlay';
import { GameAsset } from './GameAsset';
import { QrCodeCard } from './QrCodeCanvas';

const LOCAL_LAYOUTS_KEY = 'eiclash:base-layouts:v1';
const TILE_PX = 18;

const CATEGORY_OPTIONS: { id: BaseLayoutCategory; label: string }[] = [
  { id: 'war', label: 'War' },
  { id: 'farming', label: 'Farming' },
  { id: 'trophy', label: 'Trophy' },
  { id: 'builderBase', label: 'Builder Base' },
];

type PaletteFilter = 'all' | 'defense' | 'resource' | 'army' | 'wall' | 'trap';

function loadLocalLayouts(villageId: string): BaseLayoutRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_LAYOUTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, BaseLayoutRecord[]>;
    return Array.isArray(parsed[villageId]) ? parsed[villageId]! : [];
  } catch {
    return [];
  }
}

function saveLocalLayouts(villageId: string, records: BaseLayoutRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(LOCAL_LAYOUTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, BaseLayoutRecord[]>) : {};
    parsed[villageId] = records;
    window.localStorage.setItem(LOCAL_LAYOUTS_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage quota errors
  }
}

function buildingColor(type: string, category: string): string {
  if (category === 'townhall') return 'rgba(245, 185, 66, 0.35)';
  if (category === 'wall') return 'rgba(148, 163, 184, 0.55)';
  if (category === 'trap') return 'rgba(244, 102, 116, 0.28)';
  if (type === 'Defense') return 'rgba(192, 132, 252, 0.28)';
  if (type === 'Resource') return 'rgba(45, 212, 191, 0.22)';
  return 'rgba(125, 211, 252, 0.22)';
}

interface BaseBuilderProps {
  village: Village;
  dataset: Dataset;
  combat: CombatDataset;
  villageType: VillageType;
  isSignedIn: boolean;
  onNotice?: (message: string) => void;
}

export function BaseBuilder({
  village,
  dataset,
  combat,
  villageType,
  isSignedIn,
  onNotice,
}: BaseBuilderProps) {
  const hallLevel =
    villageType === 'builderBase' ? (village.builderHall?.value ?? 1) : village.townHall.value;

  const [savedLayouts, setSavedLayouts] = useState<BaseLayoutRecord[]>(() =>
    loadLocalLayouts(village.id),
  );
  const [activeLayoutId, setActiveLayoutId] = useState<string | null>(null);
  const [layoutName, setLayoutName] = useState<string>(
    villageType === 'builderBase' ? `BH${hallLevel} Layout` : `TH${hallLevel} War Base`,
  );
  const [layoutCategory, setLayoutCategory] = useState<BaseLayoutCategory>(
    villageType === 'builderBase' ? 'builderBase' : 'war',
  );
  const [cocUrlInput, setCocUrlInput] = useState<string>('');
  const [cocUrlError, setCocUrlError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [layout, setLayout] = useState<BaseLayoutData>(() =>
    autoPopulateLayout(village, dataset, combat, villageType),
  );
  const [undoStack, setUndoStack] = useState<BaseLayoutData[]>([]);
  const [redoStack, setRedoStack] = useState<BaseLayoutData[]>([]);

  // Selection & placement interaction state
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [placingItemId, setPlacingItemId] = useState<number | null>(null);
  const [wallAnchor, setWallAnchor] = useState<{ x: number; y: number } | null>(null);
  const [hoverTile, setHoverTile] = useState<{ x: number; y: number } | null>(null);
  const [paletteFilter, setPaletteFilter] = useState<PaletteFilter>('all');
  const [zoom, setZoom] = useState<number>(1);

  // Tactical overlays
  const [heatmapMode, setHeatmapMode] = useState<DpsHeatmapMode | 'off'>('off');
  const [showRanges, setShowRanges] = useState(true);
  const [showZapClusters, setShowZapClusters] = useState(false);
  const [showChainGaps, setShowChainGaps] = useState(false);
  const [showFireball, setShowFireball] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Milestone C: Deterministic Attack Simulator state
  const [simMode, setSimMode] = useState(false);
  const [archetype, setArchetype] = useState<AttackArchetypeId>('super_bowler_smash');
  const [entryAngleDeg, setEntryAngleDeg] = useState<number>(225);
  const [customDrop, setCustomDrop] = useState<{ x: number; y: number } | null>(null);
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [simSpeed, setSimSpeed] = useState<1 | 2 | 4>(2);
  const [showSimProjectiles, setShowSimProjectiles] = useState(true);
  const [showSimSpells, setShowSimSpells] = useState(true);
  const [showSimDefenseFire, setShowSimDefenseFire] = useState(true);

  const svgRef = useRef<SVGSVGElement | null>(null);

  // Re-run deterministic simulation whenever simMode, layout, archetype, or entry changes
  useEffect(() => {
    if (!simMode) {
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
  }, [simMode, layout, combat, archetype, entryAngleDeg, customDrop]);

  // Playback timer loop
  useEffect(() => {
    if (!simMode || !playing || !simResult || simResult.frames.length === 0) return;
    const intervalMs = Math.round(280 / simSpeed);
    const id = window.setInterval(() => {
      setFrameIndex((prev) => {
        if (prev + 1 >= simResult.frames.length) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [simMode, playing, simResult, simSpeed]);

  const currentSimFrame =
    simMode && simResult ? (simResult.frames[Math.min(frameIndex, simResult.frames.length - 1)] ?? null) : null;

  const simBuildingStatusMap = useMemo(() => {
    const map = new Map<string, { hpRatio: number; destroyed: boolean }>();
    if (!currentSimFrame) return map;
    for (const b of currentSimFrame.buildings) {
      map.set(b.uid, { hpRatio: b.hpRatio, destroyed: b.destroyed });
    }
    return map;
  }, [currentSimFrame]);

  // Load saved layouts from server (when signed in) or localStorage on village/mode switch
  useEffect(() => {
    let active = true;
    const local = loadLocalLayouts(village.id);
    const matchingLocal = local.filter((l) => l.villageType === villageType);

    if (matchingLocal.length > 0) {
      const first = matchingLocal[0]!;
      setSavedLayouts(local);
      setActiveLayoutId(first.id);
      setLayoutName(first.name);
      setLayoutCategory(first.category);
      setCocUrlInput(first.cocLayoutUrl ?? '');
      setLayout(first.layout);
      setUndoStack([]);
      setRedoStack([]);
    } else {
      setSavedLayouts(local);
      setActiveLayoutId(null);
      setLayoutName(villageType === 'builderBase' ? `BH${hallLevel} Layout` : `TH${hallLevel} War Base`);
      setLayoutCategory(villageType === 'builderBase' ? 'builderBase' : 'war');
      setCocUrlInput('');
      setLayout(autoPopulateLayout(village, dataset, combat, villageType));
      setUndoStack([]);
      setRedoStack([]);
    }

    if (isSignedIn) {
      void fetchVillageLayouts(village.id)
        .then((remote) => {
          if (!active) return;
          setSavedLayouts(remote);
          saveLocalLayouts(village.id, remote);
          const match = remote.find((r) => r.villageType === villageType);
          if (match) {
            setActiveLayoutId(match.id);
            setLayoutName(match.name);
            setLayoutCategory(match.category);
            setCocUrlInput(match.cocLayoutUrl ?? '');
            setLayout(match.layout);
          }
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [village.id, villageType, isSignedIn, dataset, combat, hallLevel, village]);

  const commitLayoutChange = useCallback((next: BaseLayoutData) => {
    setLayout((prev) => {
      setUndoStack((u) => [...u.slice(-29), prev]);
      setRedoStack([]);
      return next;
    });
  }, []);

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1]!;
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, layout]);
    setLayout(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1]!;
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, layout]);
    setLayout(next);
  };

  const inventory = useMemo(
    () => computeLayoutInventory(village, dataset, combat, layout),
    [village, dataset, combat, layout],
  );

  const filteredInventory = useMemo(() => {
    return inventory.filter((entry) => {
      if (paletteFilter === 'all') return true;
      if (paletteFilter === 'defense') return entry.type === 'Defense' || entry.category === 'townhall';
      if (paletteFilter === 'resource') return entry.type === 'Resource';
      if (paletteFilter === 'army') return entry.type === 'Army' || entry.type === 'Other';
      if (paletteFilter === 'wall') return entry.category === 'wall';
      if (paletteFilter === 'trap') return entry.category === 'trap';
      return true;
    });
  }, [inventory, paletteFilter]);

  const analysis = useMemo(() => analyzeBaseLayout(layout, combat), [layout, combat]);

  const heatmap = useMemo(
    () => (heatmapMode === 'off' ? null : computeDpsHeatmap(layout, combat, heatmapMode)),
    [layout, combat, heatmapMode],
  );

  const selectedBuilding: PlacedBuilding | null = useMemo(
    () => (selectedUid ? (layout.buildings.find((b) => b.uid === selectedUid) ?? null) : null),
    [layout.buildings, selectedUid],
  );

  const activeRecord = useMemo(
    () => (activeLayoutId ? (savedLayouts.find((r) => r.id === activeLayoutId) ?? null) : null),
    [savedLayouts, activeLayoutId],
  );

  const validatedCocUrl = useMemo(() => {
    if (!cocUrlInput.trim()) return null;
    const res = validateCocLayoutUrl(cocUrlInput);
    return res.ok ? res.parsed : null;
  }, [cocUrlInput]);

  const sharePageUrl = useMemo(() => {
    if (!activeRecord?.shareToken || typeof window === 'undefined') return null;
    return `${window.location.origin}/share/layout/${activeRecord.shareToken}`;
  }, [activeRecord]);

  const tileFromPointer = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * layout.gridSize;
    const relY = ((clientY - rect.top) / rect.height) * layout.gridSize;
    const x = Math.floor(relX);
    const y = Math.floor(relY);
    if (x < 0 || y < 0 || x >= layout.gridSize || y >= layout.gridSize) return null;
    return { x, y };
  };

  const handleGridClick = (tile: { x: number; y: number }) => {
    if (simMode) {
      setCustomDrop({ x: tile.x + 0.5, y: tile.y + 0.5 });
      return;
    }
    // 1. Placing from palette
    if (placingItemId !== null) {
      const entry = inventory.find((e) => e.itemId === placingItemId);
      if (!entry || entry.remainingCount <= 0) {
        setPlacingItemId(null);
        return;
      }

      if (entry.category === 'wall') {
        if (!wallAnchor) {
          const single = placeBuilding(layout, combat, {
            itemId: entry.itemId,
            level: entry.defaultLevel,
            x: tile.x,
            y: tile.y,
          });
          if (single.ok) commitLayoutChange(single.layout);
          setWallAnchor(tile);
          return;
        }
        const drawn = placeWallLine(layout, combat, {
          wallItemId: entry.itemId,
          fromX: wallAnchor.x,
          fromY: wallAnchor.y,
          toX: tile.x,
          toY: tile.y,
          level: entry.defaultLevel,
          maxWalls: entry.remainingCount,
        });
        if (drawn.placedCount > 0) commitLayoutChange(drawn.layout);
        setWallAnchor(null);
        return;
      }

      const startX = Math.max(0, Math.min(layout.gridSize - entry.width, tile.x - Math.floor(entry.width / 2)));
      const startY = Math.max(0, Math.min(layout.gridSize - entry.width, tile.y - Math.floor(entry.width / 2)));
      const res = placeBuilding(layout, combat, {
        itemId: entry.itemId,
        level: entry.defaultLevel,
        x: startX,
        y: startY,
      });
      if (res.ok) {
        commitLayoutChange(res.layout);
        setSelectedUid(res.placed?.uid ?? null);
        if (entry.remainingCount <= 1) setPlacingItemId(null);
      } else {
        onNotice?.(res.error);
      }
      return;
    }

    // 2. Check if user clicked an existing building
    const hit = layout.buildings.find(
      (b) => tile.x >= b.x && tile.x < b.x + b.width && tile.y >= b.y && tile.y < b.y + b.width,
    );
    if (hit) {
      setSelectedUid(hit.uid === selectedUid ? null : hit.uid);
      return;
    }

    // 3. Move currently selected building to clicked empty tile
    if (selectedBuilding) {
      const targetX = Math.max(
        0,
        Math.min(layout.gridSize - selectedBuilding.width, tile.x - Math.floor(selectedBuilding.width / 2)),
      );
      const targetY = Math.max(
        0,
        Math.min(layout.gridSize - selectedBuilding.width, tile.y - Math.floor(selectedBuilding.width / 2)),
      );
      const moved = moveBuilding(layout, selectedBuilding.uid, targetX, targetY);
      if (moved.ok) {
        commitLayoutChange(moved.layout);
      } else {
        onNotice?.(moved.error);
      }
    }
  };

  const handleSaveLayout = async () => {
    const trimmedName = layoutName.trim() || `${villageType === 'builderBase' ? 'BH' : 'TH'}${hallLevel} Layout`;
    let cleanCocUrl: string | null = null;
    if (cocUrlInput.trim()) {
      const check = validateCocLayoutUrl(cocUrlInput);
      if (!check.ok) {
        setCocUrlError(check.error);
        return;
      }
      cleanCocUrl = check.parsed.url;
    }
    setCocUrlError(null);
    setSaving(true);

    try {
      if (isSignedIn) {
        const saved = activeLayoutId && !activeLayoutId.startsWith('local-')
          ? await updateVillageLayout(village.id, activeLayoutId, {
              name: trimmedName,
              category: layoutCategory,
              villageType,
              layout,
              cocLayoutUrl: cleanCocUrl,
            })
          : await createVillageLayout(village.id, {
              name: trimmedName,
              category: layoutCategory,
              villageType,
              layout,
              cocLayoutUrl: cleanCocUrl,
            });
        const nextList = [saved, ...savedLayouts.filter((l) => l.id !== saved.id)];
        setSavedLayouts(nextList);
        saveLocalLayouts(village.id, nextList);
        setActiveLayoutId(saved.id);
        onNotice?.(`Saved "${saved.name}" to your account.`);
      } else {
        const localId = activeLayoutId ?? `local-${Date.now()}`;
        const localRecord: BaseLayoutRecord = {
          id: localId,
          villageId: village.id,
          name: trimmedName,
          category: layoutCategory,
          villageType,
          layout,
          cocLayoutUrl: cleanCocUrl,
          shareToken: null,
          updatedAt: new Date().toISOString(),
        };
        const nextList = [localRecord, ...savedLayouts.filter((l) => l.id !== localId)];
        setSavedLayouts(nextList);
        saveLocalLayouts(village.id, nextList);
        setActiveLayoutId(localId);
        onNotice?.(`Saved "${localRecord.name}" in this browser. Sign in to sync & share online.`);
      }
    } catch {
      onNotice?.('Could not save layout right now.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSaved = async (record: BaseLayoutRecord) => {
    if (isSignedIn && !record.id.startsWith('local-')) {
      try {
        await deleteVillageLayout(village.id, record.id);
      } catch {
        onNotice?.('Failed to delete layout from server.');
        return;
      }
    }
    const nextList = savedLayouts.filter((l) => l.id !== record.id);
    setSavedLayouts(nextList);
    saveLocalLayouts(village.id, nextList);
    if (activeLayoutId === record.id) setActiveLayoutId(null);
    onNotice?.(`Deleted "${record.name}".`);
  };

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onNotice?.('Could not copy to clipboard.');
    }
  };

  const viewBoxSize = layout.gridSize * TILE_PX;
  const visibleSavedSlots = savedLayouts.filter((l) => l.villageType === villageType);

  return (
    <section
      id="section-base-builder"
      aria-label="Interactive Clash of Clans Base Builder"
      className="animate-panel-enter space-y-5"
    >
      {/* Top control bar: Layout slot, name, save, transforms */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Grid3X3 className="h-5 w-5 text-[var(--accent-gold)]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Base Builder
            </h2>
            <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2 py-0.5 text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
              {layout.gridSize}×{layout.gridSize} · {analysis.totalBuildings} placed
            </span>
            <button
              type="button"
              onClick={() => {
                setSimMode((v) => !v);
                setPlacingItemId(null);
                setSelectedUid(null);
              }}
              className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-bold transition-colors ${
                simMode
                  ? 'border-[var(--status-danger)] bg-[var(--status-danger)] text-white'
                  : 'border-[var(--border-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)] hover:bg-[var(--accent-gold)] hover:text-[var(--text-on-accent)]'
              }`}
            >
              <Swords className="h-3.5 w-3.5" aria-hidden="true" />
              {simMode ? 'Exit Attack Sim' : 'Simulate Attack'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={layoutName}
              onChange={(e) => setLayoutName(e.target.value)}
              maxLength={80}
              aria-label="Base layout name"
              placeholder="Layout name..."
              className="min-h-[40px] w-44 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent-gold)] focus:outline-none sm:w-52"
            />
            <select
              aria-label="Layout category"
              value={layoutCategory}
              onChange={(e) => setLayoutCategory(e.target.value as BaseLayoutCategory)}
              className="min-h-[40px] cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent-gold)] focus:outline-none"
            >
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c.id} value={c.id} className="bg-[var(--bg-surface)]">
                  {c.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveLayout()}
              className="press-scale inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent-gold)] px-3.5 py-1.5 text-xs font-bold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? 'Saving…' : 'Save Layout'}
            </button>
          </div>
        </div>

        {/* Saved slots strip */}
        {visibleSavedSlots.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Saved slots:
            </span>
            {visibleSavedSlots.map((slot) => {
              const active = slot.id === activeLayoutId;
              return (
                <div
                  key={slot.id}
                  className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-semibold ${
                    active
                      ? 'border-[var(--border-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveLayoutId(slot.id);
                      setLayoutName(slot.name);
                      setLayoutCategory(slot.category);
                      setCocUrlInput(slot.cocLayoutUrl ?? '');
                      setLayout(slot.layout);
                      setUndoStack([]);
                      setRedoStack([]);
                    }}
                    className="cursor-pointer pr-1 hover:text-[var(--text-primary)]"
                  >
                    {slot.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSaved(slot)}
                    aria-label={`Delete ${slot.name}`}
                    className="cursor-pointer rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--status-danger-text)]"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setActiveLayoutId(null);
                setLayoutName(`New ${villageType === 'builderBase' ? 'BH' : 'TH'}${hallLevel} Base`);
                setCocUrlInput('');
                commitLayoutChange(createEmptyLayout(villageType, hallLevel));
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-dashed border-[var(--border-strong)] px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              New Blank
            </button>
          </div>
        )}

        {/* Transform + Tactical overlay controls */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--border-subtle)] pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => commitLayoutChange(autoPopulateLayout(village, dataset, combat, villageType))}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-gold-text)]"
            >
              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
              Auto-Fill Village
            </button>
            <button
              type="button"
              onClick={() => commitLayoutChange(mirrorLayout(layout, 'horizontal'))}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              title="Mirror horizontally"
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
              Mirror
            </button>
            <button
              type="button"
              onClick={() => commitLayoutChange(rotateLayout90(layout))}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              title="Rotate 90° clockwise"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              Rotate
            </button>
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              aria-label="Undo"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              aria-label="Redo"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
              aria-label="Zoom out"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
              aria-label="Zoom in"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Tactical Overlay toggles */}
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="DPS heatmap overlay mode"
              value={heatmapMode}
              onChange={(e) => setHeatmapMode(e.target.value as DpsHeatmapMode | 'off')}
              className="min-h-[36px] cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)]"
            >
              <option value="off">DPS Map: Off</option>
              <option value="combined">DPS Map: All</option>
              <option value="ground">DPS Map: Ground</option>
              <option value="air">DPS Map: Air</option>
            </select>

            <button
              type="button"
              aria-pressed={showRanges}
              onClick={() => setShowRanges((s) => !s)}
              className={`min-h-[36px] cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                showRanges
                  ? 'border-[var(--border-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)]'
              }`}
            >
              Range
            </button>

            <button
              type="button"
              aria-pressed={showZapClusters}
              onClick={() => setShowZapClusters((s) => !s)}
              className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                showZapClusters
                  ? 'border-[var(--accent-helper-text)]/50 bg-[var(--accent-helper-bg)] text-[var(--accent-helper-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)]'
              }`}
            >
              <Zap className="h-3 w-3" aria-hidden="true" />
              Zap ({analysis.zapClusters.length})
            </button>

            <button
              type="button"
              aria-pressed={showChainGaps}
              onClick={() => setShowChainGaps((s) => !s)}
              className={`min-h-[36px] cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                showChainGaps
                  ? 'border-[var(--accent-api-border)] bg-[var(--accent-api-bg)] text-[var(--accent-api-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)]'
              }`}
            >
              Chains ({analysis.chainLinks.length})
            </button>

            <button
              type="button"
              aria-pressed={showFireball}
              onClick={() => setShowFireball((s) => !s)}
              className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                showFireball
                  ? 'border-[var(--status-danger)]/50 bg-[var(--status-danger)]/15 text-[var(--status-danger-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)]'
              }`}
            >
              <Flame className="h-3 w-3" aria-hidden="true" />
              Fireball ({analysis.fireballHotspots.length})
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-column workspace: Grid Canvas + Real Village Inventory */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Interactive 44×44 Grid Canvas */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-card)] lg:col-span-8">
          {simMode && simResult && currentSimFrame && (
            <div className="mb-3 space-y-2.5 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-surface-sunken)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {ATTACK_ARCHETYPES.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setArchetype(preset.id)}
                      className={`min-h-[34px] cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                        archetype === preset.id
                          ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                          : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 text-xs font-bold tabular-nums">
                  <span className="inline-flex items-center gap-0.5 text-[var(--accent-gold)]">
                    {[1, 2, 3].map((s) => (
                      <Star
                        key={s}
                        className={`h-4 w-4 ${
                          currentSimFrame.stars >= s ? 'fill-current' : 'opacity-25'
                        }`}
                      />
                    ))}
                  </span>
                  <span className="font-display text-sm text-[var(--text-primary)]">
                    {currentSimFrame.destructionPct}%
                  </span>
                </div>
              </div>

              {/* Playback controls & timeline scrubber */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (frameIndex + 1 >= simResult.frames.length) setFrameIndex(0);
                    setPlaying((p) => !p);
                  }}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-3 py-1 text-xs font-bold text-[var(--text-on-primary)]"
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
                  aria-label="Replay simulation"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSimSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
                  className="min-h-[36px] cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-bold text-[var(--text-primary)] tabular-nums"
                >
                  {simSpeed}×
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
                  aria-label="Attack replay timeline"
                  className="min-w-[120px] flex-1 accent-[var(--accent-gold)]"
                />

                <span className="text-xs font-semibold text-[var(--text-muted)] tabular-nums">
                  {currentSimFrame.timeSec.toFixed(1)}s / {simResult.durationSec.toFixed(1)}s
                </span>
              </div>

              {/* Entry angle & visual effect toggles */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 text-xs">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">Entry:</span>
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
                      className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-semibold ${
                        !customDrop && entryAngleDeg === deg
                          ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  {customDrop && (
                    <span className="rounded bg-[var(--accent-api-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-api-text)]">
                      Custom drop ({Math.round(customDrop.x)},{Math.round(customDrop.y)})
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={showSimProjectiles}
                      onChange={(e) => setShowSimProjectiles(e.target.checked)}
                      className="accent-[var(--accent-gold)]"
                    />
                    Projectiles &amp; AoE
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={showSimSpells}
                      onChange={(e) => setShowSimSpells(e.target.checked)}
                      className="accent-[var(--accent-gold)]"
                    />
                    Spells
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={showSimDefenseFire}
                      onChange={(e) => setShowSimDefenseFire(e.target.checked)}
                      className="accent-[var(--accent-gold)]"
                    />
                    Defense Fire
                  </label>
                </div>
              </div>

              {simResult.warnings.length > 0 && (
                <ul className="space-y-1 border-t border-[var(--border-subtle)] pt-2 text-xs text-[var(--status-warning-text)]">
                  {simResult.warnings.map((w, i) => (
                    <li key={i}>• {w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span>
              {simMode
                ? 'Click any tile on the map to set a custom troop drop point.'
                : placingItemId !== null
                ? wallAnchor
                  ? 'Click end tile to draw wall line (or click item again to stop).'
                  : `Placing ${getItem(dataset, placingItemId)?.name ?? 'item'} — click any open tile.`
                : selectedBuilding
                  ? `Selected ${getItem(dataset, selectedBuilding.itemId)?.name ?? 'building'} (Lv ${selectedBuilding.level}) — click an empty tile to move.`
                  : 'Click a building to inspect/move, or pick from your real inventory to place.'}
            </span>
            {selectedBuilding && (
              <button
                type="button"
                onClick={() => {
                  commitLayoutChange(removeBuilding(layout, selectedBuilding.uid));
                  setSelectedUid(null);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/15 px-2 py-1 text-[11px] font-semibold text-[var(--status-danger-text)]"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                Remove
              </button>
            )}
          </div>

          <div className="max-h-[620px] overflow-auto rounded-xl border border-[var(--border-subtle)] bg-[#142019]">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
              style={{ width: `${Math.round(zoom * 100)}%`, minWidth: '520px' }}
              className="block select-none touch-manipulation"
              onMouseMove={(e) => setHoverTile(tileFromPointer(e.clientX, e.clientY))}
              onMouseLeave={() => setHoverTile(null)}
              onClick={(e) => {
                const tile = tileFromPointer(e.clientX, e.clientY);
                if (tile) handleGridClick(tile);
              }}
            >
              {/* Subtle checkerboard lawn grid */}
              <defs>
                <pattern
                  id="coc-grid-pattern"
                  width={TILE_PX * 2}
                  height={TILE_PX * 2}
                  patternUnits="userSpaceOnUse"
                >
                  <rect width={TILE_PX * 2} height={TILE_PX * 2} fill="#182b20" />
                  <rect width={TILE_PX} height={TILE_PX} fill="#1d3326" />
                  <rect x={TILE_PX} y={TILE_PX} width={TILE_PX} height={TILE_PX} fill="#1d3326" />
                </pattern>
              </defs>
              <rect width={viewBoxSize} height={viewBoxSize} fill="url(#coc-grid-pattern)" />

              {/* DPS Heatmap overlay */}
              {heatmap &&
                heatmap.maxDps > 0 &&
                heatmap.cells.map((dps, idx) => {
                  if (dps <= 0) return null;
                  const gx = idx % layout.gridSize;
                  const gy = Math.floor(idx / layout.gridSize);
                  const ratio = Math.min(1, dps / heatmap.maxDps);
                  return (
                    <rect
                      key={`hm-${idx}`}
                      x={gx * TILE_PX}
                      y={gy * TILE_PX}
                      width={TILE_PX}
                      height={TILE_PX}
                      fill={`rgba(239, 68, 68, ${(0.12 + ratio * 0.48).toFixed(2)})`}
                      pointerEvents="none"
                    />
                  );
                })}

              {/* Placed buildings, walls, and traps */}
              {layout.buildings.map((b) => {
                const profile = getCombatProfile(combat, b.itemId);
                const dsItem = getItem(dataset, b.itemId);
                const isSelected = b.uid === selectedUid;
                const px = b.x * TILE_PX;
                const py = b.y * TILE_PX;
                const size = b.width * TILE_PX;
                const isWall = profile?.category === 'wall';
                const spriteUrl =
                  !isWall && dsItem ? getItemAssetUrl(dsItem, { level: b.level }) : null;
                const simState = simMode ? simBuildingStatusMap.get(b.uid) : undefined;
                const isDestroyed = Boolean(simState?.destroyed);

                return (
                  <g key={b.uid} className="cursor-pointer" opacity={isDestroyed ? 0.25 : 1}>
                    <rect
                      x={px + 0.5}
                      y={py + 0.5}
                      width={size - 1}
                      height={size - 1}
                      rx={isWall ? 2 : 4}
                      fill={buildingColor(profile?.type ?? 'Other', profile?.category ?? 'building')}
                      stroke={isSelected ? '#f5b942' : isWall ? '#cbd5e1' : 'rgba(255,255,255,0.28)'}
                      strokeWidth={isSelected ? 2 : 0.8}
                    />
                    {spriteUrl && (
                      <image
                        href={spriteUrl}
                        x={px + 2}
                        y={py + 2}
                        width={size - 4}
                        height={size - 4}
                        preserveAspectRatio="xMidYMid meet"
                        pointerEvents="none"
                      />
                    )}
                    {simState && !isDestroyed && simState.hpRatio < 1 && (
                      <g pointerEvents="none">
                        <rect x={px + 2} y={py + 2} width={size - 4} height={3} rx={1} fill="#0f172a" />
                        <rect
                          x={px + 2}
                          y={py + 2}
                          width={Math.max(1, (size - 4) * simState.hpRatio)}
                          height={3}
                          rx={1}
                          fill={simState.hpRatio > 0.45 ? '#2dd4bf' : '#f46674'}
                        />
                      </g>
                    )}
                    {!isWall && (
                      <text
                        x={px + size - 3}
                        y={py + size - 3}
                        textAnchor="end"
                        fontSize={8}
                        fontWeight="700"
                        fill="#ffffff"
                        stroke="#000000"
                        strokeWidth={2}
                        paintOrder="stroke"
                        pointerEvents="none"
                      >
                        {b.level}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Selected defense attack range & blind spot ring */}
              {showRanges &&
                selectedBuilding &&
                (() => {
                  const st = getCombatStats(combat, selectedBuilding.itemId, selectedBuilding.level);
                  if (!st || st.range <= 0) return null;
                  const cx = (selectedBuilding.x + selectedBuilding.width / 2) * TILE_PX;
                  const cy = (selectedBuilding.y + selectedBuilding.width / 2) * TILE_PX;
                  return (
                    <g pointerEvents="none">
                      <circle
                        cx={cx}
                        cy={cy}
                        r={st.range * TILE_PX}
                        fill="rgba(245, 185, 66, 0.08)"
                        stroke="#f5b942"
                        strokeWidth={1.6}
                        strokeDasharray="6 4"
                      />
                      {st.minRange && st.minRange > 0 && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={st.minRange * TILE_PX}
                          fill="rgba(244, 102, 116, 0.14)"
                          stroke="#f46674"
                          strokeWidth={1.2}
                          strokeDasharray="3 3"
                        />
                      )}
                    </g>
                  );
                })()}

              {/* Zap/EQ cluster overlay */}
              {showZapClusters &&
                analysis.zapClusters.map((z, i) => (
                  <circle
                    key={`zap-${i}`}
                    cx={z.centerX * TILE_PX}
                    cy={z.centerY * TILE_PX}
                    r={z.radius * TILE_PX}
                    fill="rgba(56, 189, 248, 0.16)"
                    stroke="#38bdf8"
                    strokeWidth={1.6}
                    strokeDasharray="4 3"
                    pointerEvents="none"
                  />
                ))}

              {/* 1-Tile E-Drag Chain gap overlay */}
              {showChainGaps &&
                analysis.chainLinks.map((c, i) => (
                  <line
                    key={`ch-${i}`}
                    x1={c.fromX * TILE_PX}
                    y1={c.fromY * TILE_PX}
                    x2={c.toX * TILE_PX}
                    y2={c.toY * TILE_PX}
                    stroke="#2dd4bf"
                    strokeWidth={1.5}
                    strokeOpacity={0.75}
                    pointerEvents="none"
                  />
                ))}

              {/* Grand Warden Fireball (5.5-tile blast radius) hotspots */}
              {showFireball &&
                analysis.fireballHotspots.slice(0, 3).map((fb, i) => (
                  <g key={`fb-${i}`} pointerEvents="none">
                    <circle
                      cx={fb.centerX * TILE_PX}
                      cy={fb.centerY * TILE_PX}
                      r={fb.radius * TILE_PX}
                      fill="rgba(249, 115, 22, 0.14)"
                      stroke="#fb923c"
                      strokeWidth={1.8}
                      strokeDasharray="5 3"
                    />
                  </g>
                ))}

              {/* Milestone C: Live Attack Simulator overlay (projectiles, AoE, spells, units) */}
              {currentSimFrame && (
                <AttackSimulatorOverlay
                  frame={currentSimFrame}
                  tilePx={TILE_PX}
                  showProjectiles={showSimProjectiles}
                  showSpells={showSimSpells}
                  showDefenseFire={showSimDefenseFire}
                />
              )}

              {/* Placement hover ghost */}
              {hoverTile && placingItemId !== null && (
                <rect
                  x={hoverTile.x * TILE_PX}
                  y={hoverTile.y * TILE_PX}
                  width={(getCombatProfile(combat, placingItemId)?.width ?? 1) * TILE_PX}
                  height={(getCombatProfile(combat, placingItemId)?.width ?? 1) * TILE_PX}
                  fill="rgba(245, 185, 66, 0.28)"
                  stroke="#f5b942"
                  strokeWidth={1.5}
                  pointerEvents="none"
                />
              )}
            </svg>
          </div>

          {/* Live tactical summary bar */}
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-2">
              <div className="text-[11px] text-[var(--text-muted)]">Ground DPS</div>
              <div className="font-display text-sm font-bold text-[var(--text-primary)] tabular-nums">
                {analysis.totalGroundDps.toLocaleString('en-US')}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-2">
              <div className="text-[11px] text-[var(--text-muted)]">Air DPS</div>
              <div className="font-display text-sm font-bold text-[var(--text-primary)] tabular-nums">
                {analysis.totalAirDps.toLocaleString('en-US')}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-2">
              <div className="text-[11px] text-[var(--text-muted)]">Zap Clusters</div>
              <div className="font-display text-sm font-bold text-[var(--accent-helper-text)] tabular-nums">
                {analysis.zapClusters.length}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-2">
              <div className="text-[11px] text-[var(--text-muted)]">Chain Links (≤1t)</div>
              <div className="font-display text-sm font-bold text-[var(--accent-api-text)] tabular-nums">
                {analysis.chainLinks.length}
              </div>
            </div>
          </div>
        </div>

        {/* Right column: Real Village Inventory Palette + QR & CoC Base Copy Link */}
        <div className="space-y-4 lg:col-span-4">
          {/* Inventory Palette */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Your Village Inventory
              </h3>
              {placingItemId !== null && (
                <button
                  type="button"
                  onClick={() => {
                    setPlacingItemId(null);
                    setWallAnchor(null);
                  }}
                  className="cursor-pointer text-xs font-semibold text-[var(--accent-gold-text)]"
                >
                  Done placing
                </button>
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1">
              {(
                [
                  ['all', 'All'],
                  ['defense', 'Defenses'],
                  ['resource', 'Resources'],
                  ['army', 'Army'],
                  ['wall', 'Walls'],
                  ['trap', 'Traps'],
                ] as [PaletteFilter, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPaletteFilter(id)}
                  className={`cursor-pointer rounded-lg px-2 py-1 text-[11px] font-semibold ${
                    paletteFilter === id
                      ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                      : 'bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="mt-3 grid max-h-[290px] grid-cols-2 gap-2 overflow-y-auto pr-1">
              {filteredInventory.map((entry) => {
                const dsItem = getItem(dataset, entry.itemId);
                const sprite = dsItem ? getItemAssetUrl(dsItem, { level: entry.defaultLevel }) : null;
                const active = placingItemId === entry.itemId;
                const exhausted = entry.remainingCount <= 0;

                return (
                  <button
                    key={entry.itemId}
                    type="button"
                    disabled={exhausted}
                    onClick={() => {
                      setSelectedUid(null);
                      setWallAnchor(null);
                      setPlacingItemId(active ? null : entry.itemId);
                    }}
                    className={`flex min-h-[54px] cursor-pointer items-center gap-2 rounded-xl border px-2 py-1.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                      active
                        ? 'border-[var(--border-gold)] bg-[var(--accent-gold-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <GameAsset
                      src={sprite}
                      alt={entry.name}
                      width={30}
                      height={30}
                      category={entry.category}
                      decorative
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
                        {entry.name}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
                        {entry.remainingCount} left · {entry.width}×{entry.width}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Official CoC Copy Link & Scannable QR Code Panel */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-2">
              <QrCode className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                CoC Base Copy Link &amp; QR
              </h3>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Attach your official in-game{' '}
              <code className="text-[var(--text-primary)]">link.clashofclans.com</code> Share Link
              to generate a scannable Clash of Clans QR code, or share your saved EiClash layout
              directly.
            </p>

            <div className="mt-3 space-y-2">
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                Official Clash of Clans Base Link (optional)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="url"
                  value={cocUrlInput}
                  onChange={(e) => {
                    setCocUrlInput(e.target.value);
                    setCocUrlError(null);
                  }}
                  placeholder="https://link.clashofclans.com/en?action=OpenLayout&id=..."
                  className="min-h-[38px] min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent-gold)] focus:outline-none"
                />
              </div>
              {cocUrlError && (
                <p className="text-xs font-medium text-[var(--status-danger-text)]">{cocUrlError}</p>
              )}
            </div>

            {validatedCocUrl && (
              <div className="mt-3 flex flex-col items-center gap-2.5 rounded-xl border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] p-3">
                <QrCodeCard
                  value={validatedCocUrl.url}
                  label="Scan to copy in Clash of Clans"
                  size={152}
                />
                <div className="flex flex-wrap justify-center gap-2">
                  <a
                    href={validatedCocUrl.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--accent-gold)] px-3 py-1.5 text-xs font-bold text-[var(--text-on-accent)]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Open in Clash of Clans
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyText('coc', validatedCocUrl.url)}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
                  >
                    {copiedKey === 'coc' ? (
                      <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy Link
                  </button>
                </div>
              </div>
            )}

            {sharePageUrl ? (
              <div className="mt-3 flex flex-col items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3">
                <QrCodeCard value={sharePageUrl} label="EiClash Layout Share QR" size={140} />
                <button
                  type="button"
                  onClick={() => void handleCopyText('share', sharePageUrl)}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
                >
                  {copiedKey === 'share' ? (
                    <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" />
                  )}
                  Copy EiClash Layout Link
                </button>
              </div>
            ) : (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3 py-2 text-xs text-[var(--text-muted)]">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent-gold)]" />
                <span>
                  {isSignedIn
                    ? 'Click Save Layout to generate a shareable EiClash layout link & QR code.'
                    : 'Sign in and click Save Layout to generate a cloud-synced EiClash QR link.'}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
