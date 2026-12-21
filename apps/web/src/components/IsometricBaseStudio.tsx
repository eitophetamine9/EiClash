import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  Eraser,
  ExternalLink,
  Flame,
  FlipHorizontal2,
  FolderOpen,
  Globe,
  Grid3X3,
  Hand,
  Image as ImageIcon,
  Link2,
  Maximize2,
  MousePointer2,
  Package,
  Plus,
  QrCode,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  Share2,
  Sparkles,
  Swords,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  Wand2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  ISO_TILE_H,
  ISO_TILE_W,
  analyzeBaseLayout,
  autoPopulateForHall,
  autoPopulateLayout,
  buildingFootprintCorners,
  computeDpsHeatmap,
  computeHallInventory,
  computeLayoutInventory,
  cornersToSvgPoints,
  createEmptyLayout,
  getCombatProfile,
  getCombatStats,
  getItem,
  hasCollision,
  isWithinBounds,
  isoToTile,
  mirrorLayout,
  moveBuilding,
  placeBuilding,
  placeWallLine,
  removeBuilding,
  rotateLayout90,
  sortBuildingsByDepth,
  tileToIso,
  validateCocLayoutUrl,
  type BaseLayoutCategory,
  type BaseLayoutData,
  type BaseLayoutRecord,
  type CombatDataset,
  type Dataset,
  type DpsHeatmapMode,
  type LayoutInventoryEntry,
  type PlacedBuilding,
  type Village,
  type VillageType,
} from '@eiclashtracker/core';
import {
  clonePublicLayout,
  createVillageLayout,
  deleteVillageLayout,
  fetchPublicLayouts,
  fetchVillageLayouts,
  updateVillageLayout,
  type PublicSharedLayoutResponse,
} from '../api';
import {
  BRAND_ICON_URL,
  getBuilderHallAssetUrl,
  getItemAssetUrl,
  getTownHallAssetUrl,
} from '../assets';
import { SCENERY_PRESETS, getSceneryPreset, type SceneryId } from '../sceneries';
import { isLitePerfActive } from '../perfMode';

interface StaticGridLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  major: boolean;
}

/** Memoized static 44×44 diamond board + gridlines + clipped in-grid scenery so drag/replay never re-reconciles it. */
const StaticIsometricGridLayer = memo(function StaticIsometricGridLayer({
  thumbnailUrl,
  halfBoardW,
  islandMargin,
  gridN,
  islandPoints,
  outerDiamondPoints,
  gridLines,
  boardTheme,
}: {
  thumbnailUrl: string | null | undefined;
  halfBoardW: number;
  islandMargin: number;
  gridN: number;
  islandPoints: string;
  outerDiamondPoints: string;
  gridLines: StaticGridLine[];
  boardTheme: {
    textureOpacity: number;
    boardTint: string;
    boardFallback: string;
    borderStroke: string;
    gridMajor: string;
    gridMinor: string;
  };
}) {
  return (
    <>
      {thumbnailUrl && (
        <g clipPath="url(#studio-island-clip)" pointerEvents="none">
          <image
            href={thumbnailUrl}
            x={-halfBoardW - islandMargin * ISO_TILE_W}
            y={-islandMargin * ISO_TILE_H}
            width={(gridN + islandMargin * 2) * ISO_TILE_W}
            height={(gridN + islandMargin * 2) * ISO_TILE_H}
            preserveAspectRatio="xMidYMid slice"
            opacity={boardTheme.textureOpacity}
          />
          <polygon points={islandPoints} fill="rgba(5, 8, 16, 0.28)" />
        </g>
      )}

      <polygon
        points={outerDiamondPoints}
        fill={thumbnailUrl ? boardTheme.boardTint : boardTheme.boardFallback}
        stroke={boardTheme.borderStroke}
        strokeWidth={1.8}
      />

      {gridLines.map((ln, idx) => (
        <line
          key={idx}
          x1={ln.x1}
          y1={ln.y1}
          x2={ln.x2}
          y2={ln.y2}
          stroke={ln.major ? boardTheme.gridMajor : boardTheme.gridMinor}
          strokeWidth={ln.major ? 0.95 : 0.6}
          pointerEvents="none"
        />
      ))}
    </>
  );
});
import { isSfxMuted, playBuildingSfx, playSfx, setSfxMuted } from '../sfx';
import { GameAsset } from './GameAsset';
import { useIsometricAttackSim } from './IsometricAttackOverlay';
import { QrCodeCard } from './QrCodeCanvas';

const STANDALONE_LAYOUTS_KEY = 'eiclash:studio-layouts:v1';

type StudioTool = 'select' | 'place' | 'wall' | 'erase' | 'pan';

function loadStudioLayouts(storageKey: string): BaseLayoutRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STANDALONE_LAYOUTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, BaseLayoutRecord[]>;
    return Array.isArray(parsed[storageKey]) ? parsed[storageKey]! : [];
  } catch {
    return [];
  }
}

function saveStudioLayouts(storageKey: string, records: BaseLayoutRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(STANDALONE_LAYOUTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, BaseLayoutRecord[]>) : {};
    parsed[storageKey] = records;
    window.localStorage.setItem(STANDALONE_LAYOUTS_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage quota errors
  }
}

/** Exact isometric ellipse radii for a ground circle of tile radius R in 2:1 projection. */
function isoCircleRadii(radiusTiles: number): { rx: number; ry: number } {
  return {
    rx: radiusTiles * (ISO_TILE_W / Math.SQRT2),
    ry: radiusTiles * (ISO_TILE_H / Math.SQRT2),
  };
}

export interface IsometricBaseStudioProps {
  village: Village | null;
  dataset: Dataset;
  combat: CombatDataset;
  isSignedIn: boolean;
  activeScenery?: SceneryId;
  onSelectScenery?: (sceneryId: SceneryId) => void;
  onExit: () => void;
  onNotice?: (message: string) => void;
  /** Optional Milestone 3 attack simulation slot rendered on top of the 3D isometric canvas. */
  renderAttackOverlay?: (ctx: {
    layout: BaseLayoutData;
    simOpen: boolean;
    onCloseSim: () => void;
    tileToIso: typeof tileToIso;
    isoCircleRadii: typeof isoCircleRadii;
  }) => {
    svgLayer: React.ReactNode;
    controlsBar: React.ReactNode;
    buildingStatusMap?: Map<string, { hpRatio: number; destroyed: boolean }>;
    onTileClick?: (tile: { x: number; y: number }) => void;
  } | null;
}

export function IsometricBaseStudio({
  village,
  dataset,
  combat,
  isSignedIn,
  activeScenery = 'default',
  onSelectScenery,
  onExit,
  onNotice,
  renderAttackOverlay,
}: IsometricBaseStudioProps) {
  const storageScope = village?.id ?? 'standalone';
  const [villageType, setVillageType] = useState<VillageType>('home');
  const [hallLevel, setHallLevel] = useState<number>(() => village?.townHall.value ?? 18);
  const [useMyVillage, setUseMyVillage] = useState<boolean>(Boolean(village));

  const [savedLayouts, setSavedLayouts] = useState<BaseLayoutRecord[]>(() =>
    loadStudioLayouts(storageScope),
  );
  const [activeLayoutId, setActiveLayoutId] = useState<string | null>(null);
  const [layoutName, setLayoutName] = useState<string>('Untitled base');
  const [layoutCategory, setLayoutCategory] = useState<BaseLayoutCategory>('war');
  const [dirty, setDirty] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [cocUrlInput, setCocUrlInput] = useState<string>('');
  const [cocUrlError, setCocUrlError] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState<boolean>(false);

  // Community Base Gallery state
  const [galleryOpen, setGalleryOpen] = useState<boolean>(false);
  const [galleryLayouts, setGalleryLayouts] = useState<PublicSharedLayoutResponse[]>([]);
  const [galleryLoading, setGalleryLoading] = useState<boolean>(false);
  const [galleryCategory, setGalleryCategory] = useState<BaseLayoutCategory | 'all'>('all');
  const [galleryThFilter, setGalleryThFilter] = useState<number | 'all'>('all');

  const [layout, setLayout] = useState<BaseLayoutData>(() =>
    createEmptyLayout('home', village?.townHall.value ?? 18),
  );
  const [undoStack, setUndoStack] = useState<BaseLayoutData[]>([]);
  const [redoStack, setRedoStack] = useState<BaseLayoutData[]>([]);

  // Active tool & selection
  const [tool, setTool] = useState<StudioTool>('select');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [placingItemId, setPlacingItemId] = useState<number | null>(null);
  const [wallAnchor, setWallAnchor] = useState<{ x: number; y: number } | null>(null);
  const [hoverTile, setHoverTile] = useState<{ x: number; y: number } | null>(null);

  // Live dynamic 3D building drag state (no teleporting!)
  const [buildingDrag, setBuildingDrag] = useState<{
    uid: string;
    itemId: number;
    level: number;
    width: number;
    origX: number;
    origY: number;
    targetX: number;
    targetY: number;
    valid: boolean;
  } | null>(null);
  const pendingDragRef = useRef<{
    building: PlacedBuilding;
    startClientX: number;
    startClientY: number;
    offsetTileX: number;
    offsetTileY: number;
  } | null>(null);
  const suppressClickRef = useRef<boolean>(false);

  // Camera pan & zoom
  const [zoom, setZoom] = useState<number>(1.05);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
  }>({ active: false, moved: false, startClientX: 0, startClientY: 0, startPanX: 0, startPanY: 0 });
  const pinchDistRef = useRef<number | null>(null);

  // Tactical overlays
  const [heatmapMode, setHeatmapMode] = useState<DpsHeatmapMode | 'off'>('off');
  const [showRanges, setShowRanges] = useState<boolean>(true);
  const [showZapClusters, setShowZapClusters] = useState<boolean>(false);
  const [showChainGaps, setShowChainGaps] = useState<boolean>(false);
  const [showFireball, setShowFireball] = useState<boolean>(false);

  // UI drawers & modals
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showPlacedToo, setShowPlacedToo] = useState<boolean>(false);
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState<boolean>(false);
  const [loadMenuOpen, setLoadMenuOpen] = useState<boolean>(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState<boolean>(false);
  const [shareModalOpen, setShareModalOpen] = useState<boolean>(false);
  const [simOpen, setSimOpen] = useState<boolean>(false);
  const [sfxMuted, setSfxMutedState] = useState<boolean>(() => isSfxMuted());
  const [studioScenery, setStudioScenery] = useState<SceneryId>(activeScenery);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setStudioScenery(activeScenery);
  }, [activeScenery]);

  const handleStudioSceneryChange = useCallback(
    (nextId: SceneryId) => {
      setStudioScenery(nextId);
      onSelectScenery?.(nextId);
    },
    [onSelectScenery],
  );

  const toggleSfxMute = useCallback(() => {
    setSfxMutedState((prev) => {
      const next = !prev;
      setSfxMuted(next);
      if (!next) playSfx('pickup', { muted: false });
      return next;
    });
  }, []);

  const triggerBuildingSound = useCallback(
    (itemId: number, action: 'pickup' | 'place') => {
      const dsItem = getItem(dataset, itemId);
      const profile = getCombatProfile(combat, itemId);
      const name = dsItem?.name ?? profile?.name ?? 'Building';
      const category = dsItem?.category ?? profile?.category;
      playBuildingSfx(name, action, { category, muted: sfxMuted });
    },
    [dataset, combat, sfxMuted],
  );

  const svgRef = useRef<SVGSVGElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const maxHall = dataset.maxHall[villageType];
  const sceneryPreset = useMemo(() => getSceneryPreset(studioScenery), [studioScenery]);
  const boardTheme = sceneryPreset.boardTheme;
  const litePerf = isLitePerfActive();
  const pointerRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pointerRafRef.current !== null) {
        window.cancelAnimationFrame(pointerRafRef.current);
      }
    };
  }, []);

  // Load saved layouts from cloud (if signed in + village loaded) or browser localStorage
  useEffect(() => {
    let active = true;
    const local = loadStudioLayouts(storageScope);
    setSavedLayouts(local);

    if (isSignedIn && village) {
      void fetchVillageLayouts(village.id)
        .then((remote) => {
          if (!active) return;
          setSavedLayouts(remote);
          saveStudioLayouts(storageScope, remote);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [storageScope, isSignedIn, village]);

  const commitLayoutChange = useCallback((next: BaseLayoutData) => {
    setLayout((prev) => {
      setUndoStack((u) => [...u.slice(-39), prev]);
      setRedoStack([]);
      return next;
    });
    setDirty(true);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const prev = u[u.length - 1]!;
      setRedoStack((r) => [...r, layout]);
      setLayout(prev);
      setDirty(true);
      return u.slice(0, -1);
    });
  }, [layout]);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1]!;
      setUndoStack((u) => [...u, layout]);
      setLayout(next);
      setDirty(true);
      return r.slice(0, -1);
    });
  }, [layout]);

  const resetCamera = useCallback(() => {
    setZoom(1.05);
    setPan({ x: 0, y: 0 });
  }, []);

  // Inventory: either exact player village OR standalone Hall N caps (on-the-go!)
  const inventory = useMemo<LayoutInventoryEntry[]>(() => {
    if (useMyVillage && village) {
      return computeLayoutInventory(village, dataset, combat, layout);
    }
    return computeHallInventory(dataset, combat, villageType, hallLevel, layout);
  }, [useMyVillage, village, dataset, combat, villageType, hallLevel, layout]);

  const wallEntry = useMemo(
    () => inventory.find((e) => e.category === 'wall') ?? null,
    [inventory],
  );

  const remainingBuildingsCount = useMemo(
    () =>
      inventory
        .filter((e) => e.category === 'townhall' || e.category === 'building')
        .reduce((n, e) => n + e.remainingCount, 0),
    [inventory],
  );
  const remainingTrapsCount = useMemo(
    () =>
      inventory
        .filter((e) => e.category === 'trap')
        .reduce((n, e) => n + e.remainingCount, 0),
    [inventory],
  );

  const groupedInventory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = inventory.filter((e) => {
      if (e.category === 'wall') return false;
      if (!showPlacedToo && e.remainingCount <= 0) return false;
      if (q && !e.name.toLowerCase().includes(q)) return false;
      return true;
    });

    const groups: { title: string; items: LayoutInventoryEntry[] }[] = [
      {
        title: 'CORE',
        items: filtered.filter(
          (e) => e.category === 'townhall' || e.itemId === 1000014 || e.itemId === 1000071,
        ),
      },
      {
        title: 'DEFENSES',
        items: filtered.filter(
          (e) =>
            e.category === 'building' &&
            e.type === 'Defense' &&
            e.itemId !== 1000014 &&
            e.itemId !== 1000071,
        ),
      },
      {
        title: 'ARMY & RESOURCES',
        items: filtered.filter(
          (e) =>
            e.category === 'building' &&
            e.type !== 'Defense' &&
            e.itemId !== 1000014 &&
            e.itemId !== 1000071,
        ),
      },
      {
        title: 'TRAPS',
        items: filtered.filter((e) => e.category === 'trap'),
      },
    ];
    return groups.filter((g) => g.items.length > 0);
  }, [inventory, searchQuery, showPlacedToo]);

  const analysis = useMemo(() => analyzeBaseLayout(layout, combat), [layout, combat]);
  const heatmap = useMemo(
    () => (heatmapMode === 'off' ? null : computeDpsHeatmap(layout, combat, heatmapMode)),
    [layout, combat, heatmapMode],
  );
  const depthSortedBuildings = useMemo(
    () => sortBuildingsByDepth(layout.buildings),
    [layout.buildings],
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

  // Integrated Milestone 3 3D Isometric Attack Simulator (built-in + optional custom override)
  const builtInAttack = useIsometricAttackSim(
    layout,
    combat,
    simOpen && !renderAttackOverlay,
    () => setSimOpen(false),
    sfxMuted,
  );
  const attackHook = useMemo(() => {
    if (!simOpen) return null;
    if (renderAttackOverlay) {
      return renderAttackOverlay({
        layout,
        simOpen,
        onCloseSim: () => setSimOpen(false),
        tileToIso,
        isoCircleRadii,
      });
    }
    return builtInAttack;
  }, [renderAttackOverlay, simOpen, layout, builtInAttack]);

  // Keyboard shortcuts matching the floating bottom dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'e') {
        setTool('erase');
        setPlacingItemId(null);
        setWallAnchor(null);
      } else if (key === 'v') {
        setTool('select');
        setPlacingItemId(null);
        setWallAnchor(null);
      } else if (key === 'w' && wallEntry && wallEntry.remainingCount > 0) {
        setTool('wall');
        setPlacingItemId(wallEntry.itemId);
        setSelectedUid(null);
      } else if (key === 'l') {
        setTool((t) => (t === 'pan' ? 'select' : 'pan'));
      } else if (key === 'g') {
        setShowRanges((s) => !s);
      } else if (key === 'o') {
        setShowZapClusters((s) => !s);
      } else if (key === 's') {
        setShowChainGaps((s) => !s);
      } else if (key === 'h') {
        setHeatmapMode((m) => (m === 'off' ? 'combined' : m === 'combined' ? 'air' : m === 'air' ? 'ground' : 'off'));
      } else if (key === 'f') {
        setShowFireball((s) => !s);
      } else if (key === 'p') {
        setSimOpen((s) => !s);
      } else if (key === 'r') {
        resetCamera();
      } else if (key === 'escape') {
        setPlacingItemId(null);
        setWallAnchor(null);
        setSelectedUid(null);
        setTool('select');
        setToolsMenuOpen(false);
        setLoadMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, resetCamera, wallEntry]);

  // Isometric SVG coordinate geometry
  const gridN = layout.gridSize;
  const halfBoardW = (gridN * ISO_TILE_W) / 2;
  const boardH = gridN * ISO_TILE_H;
  const padX = 110;
  const padY = 90;
  const vbMinX = -halfBoardW - padX;
  const vbMinY = -padY;
  const vbW = halfBoardW * 2 + padX * 2;
  const vbH = boardH + padY * 2;

  // Convert client pointer to integer tile coordinate inside zoomed/panned isometric SVG
  const clientToTile = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    // Account for preserveAspectRatio="xMidYMid meet"
    const scale = Math.min(rect.width / vbW, rect.height / vbH);
    const renderedW = vbW * scale;
    const renderedH = vbH * scale;
    const offsetX = rect.left + (rect.width - renderedW) / 2;
    const offsetY = rect.top + (rect.height - renderedH) / 2;

    const svgX = vbMinX + (clientX - offsetX) / scale;
    const svgY = vbMinY + (clientY - offsetY) / scale;

    // Invert camera transform: translate(pan.x, pan.y) scale(zoom) around board center (0, boardH/2)
    const cx = 0;
    const cy = boardH / 2;
    const isoX = (svgX - cx - pan.x) / zoom + cx;
    const isoY = (svgY - cy - pan.y) / zoom + cy;

    const tile = isoToTile(isoX, isoY, ISO_TILE_W, ISO_TILE_H);
    if (tile.x < 0 || tile.y < 0 || tile.x >= gridN || tile.y >= gridN) return null;
    return tile;
  };

  const handleTileTap = (tile: { x: number; y: number }) => {
    if (simOpen && attackHook?.onTileClick) {
      attackHook.onTileClick(tile);
      return;
    }

    if (tool === 'pan') return;

    // Erase mode: remove hit building immediately
    if (tool === 'erase') {
      const hit = [...depthSortedBuildings]
        .reverse()
        .find(
          (b) => tile.x >= b.x && tile.x < b.x + b.width && tile.y >= b.y && tile.y < b.y + b.width,
        );
      if (hit) {
        commitLayoutChange(removeBuilding(layout, hit.uid));
        playSfx('erase', { muted: sfxMuted });
        if (selectedUid === hit.uid) setSelectedUid(null);
      }
      return;
    }

    // Wall brush mode: anchor -> line draw
    if (tool === 'wall' && wallEntry) {
      if (wallEntry.remainingCount <= 0) {
        setTool('select');
        setWallAnchor(null);
        return;
      }
      if (!wallAnchor) {
        const res = placeBuilding(layout, combat, {
          itemId: wallEntry.itemId,
          level: wallEntry.defaultLevel,
          x: tile.x,
          y: tile.y,
        });
        if (res.ok) {
          commitLayoutChange(res.layout);
          triggerBuildingSound(wallEntry.itemId, 'place');
        } else {
          playSfx('invalid', { muted: sfxMuted });
        }
        setWallAnchor(tile);
      } else {
        const drawn = placeWallLine(layout, combat, {
          wallItemId: wallEntry.itemId,
          fromX: wallAnchor.x,
          fromY: wallAnchor.y,
          toX: tile.x,
          toY: tile.y,
          level: wallEntry.defaultLevel,
          maxWalls: wallEntry.remainingCount,
        });
        if (drawn.placedCount > 0) {
          commitLayoutChange(drawn.layout);
          triggerBuildingSound(wallEntry.itemId, 'place');
        } else {
          playSfx('invalid', { muted: sfxMuted });
        }
        setWallAnchor(null);
      }
      return;
    }

    // Place mode from inventory palette
    if (tool === 'place' && placingItemId !== null) {
      const entry = inventory.find((e) => e.itemId === placingItemId);
      if (!entry || entry.remainingCount <= 0) {
        setPlacingItemId(null);
        setTool('select');
        return;
      }
      const startX = Math.max(
        0,
        Math.min(gridN - entry.width, tile.x - Math.floor(entry.width / 2)),
      );
      const startY = Math.max(
        0,
        Math.min(gridN - entry.width, tile.y - Math.floor(entry.width / 2)),
      );
      const res = placeBuilding(layout, combat, {
        itemId: entry.itemId,
        level: entry.defaultLevel,
        x: startX,
        y: startY,
      });
      if (res.ok) {
        commitLayoutChange(res.layout);
        triggerBuildingSound(entry.itemId, 'place');
        setSelectedUid(res.placed?.uid ?? null);
        if (entry.remainingCount <= 1) {
          setPlacingItemId(null);
          setTool('select');
        }
      } else {
        playSfx('invalid', { muted: sfxMuted });
        onNotice?.(res.error);
      }
      return;
    }

    // Select / Move mode
    const hit = [...depthSortedBuildings]
      .reverse()
      .find(
        (b) => tile.x >= b.x && tile.x < b.x + b.width && tile.y >= b.y && tile.y < b.y + b.width,
      );
    if (hit) {
      setSelectedUid(hit.uid === selectedUid ? null : hit.uid);
      triggerBuildingSound(hit.itemId, 'pickup');
      return;
    }

    if (selectedBuilding) {
      const tx = Math.max(
        0,
        Math.min(gridN - selectedBuilding.width, tile.x - Math.floor(selectedBuilding.width / 2)),
      );
      const ty = Math.max(
        0,
        Math.min(gridN - selectedBuilding.width, tile.y - Math.floor(selectedBuilding.width / 2)),
      );
      const moved = moveBuilding(layout, selectedBuilding.uid, tx, ty);
      if (moved.ok) {
        commitLayoutChange(moved.layout);
        triggerBuildingSound(selectedBuilding.itemId, 'place');
      } else {
        playSfx('invalid', { muted: sfxMuted });
        onNotice?.(moved.error);
      }
    }
  };

  const handleSave = async () => {
    const trimmedName = layoutName.trim() || 'Untitled base';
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
      const payload = {
        name: trimmedName,
        category: layoutCategory,
        villageType,
        layout: { ...layout, townHallLevel: hallLevel },
        cocLayoutUrl: cleanCocUrl,
        isPublic,
        tags: [layoutCategory],
      };
      if (isSignedIn && village) {
        const saved =
          activeLayoutId && !activeLayoutId.startsWith('local-')
            ? await updateVillageLayout(village.id, activeLayoutId, payload)
            : await createVillageLayout(village.id, payload);
        const nextList = [saved, ...savedLayouts.filter((r) => r.id !== saved.id)];
        setSavedLayouts(nextList);
        saveStudioLayouts(storageScope, nextList);
        setActiveLayoutId(saved.id);
        setDirty(false);
        playSfx('save', { muted: sfxMuted });
        onNotice?.(`Saved "${saved.name}" to your account.`);
      } else {
        const localId = activeLayoutId ?? `local-${Date.now()}`;
        const rec: BaseLayoutRecord = {
          id: localId,
          villageId: storageScope,
          name: trimmedName,
          category: layoutCategory,
          villageType,
          layout: payload.layout,
          cocLayoutUrl: cleanCocUrl,
          shareToken: null,
          isPublic: false,
          updatedAt: new Date().toISOString(),
        };
        const nextList = [rec, ...savedLayouts.filter((r) => r.id !== localId)];
        setSavedLayouts(nextList);
        saveStudioLayouts(storageScope, nextList);
        setActiveLayoutId(localId);
        setDirty(false);
        playSfx('save', { muted: sfxMuted });
        onNotice?.(`Saved "${rec.name}" locally in this browser.`);
      }
    } catch {
      onNotice?.('Failed to save layout.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSlot = async (rec: BaseLayoutRecord) => {
    if (isSignedIn && village && !rec.id.startsWith('local-')) {
      try {
        await deleteVillageLayout(village.id, rec.id);
      } catch {
        onNotice?.('Could not delete cloud layout.');
        return;
      }
    }
    const next = savedLayouts.filter((r) => r.id !== rec.id);
    setSavedLayouts(next);
    saveStudioLayouts(storageScope, next);
    if (activeLayoutId === rec.id) {
      setActiveLayoutId(null);
      setDirty(true);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onNotice?.('Could not copy to clipboard.');
    }
  };

  const refreshGallery = useCallback(
    async (cat: BaseLayoutCategory | 'all' = galleryCategory, th: number | 'all' = galleryThFilter) => {
      setGalleryLoading(true);
      try {
        const list = await fetchPublicLayouts({
          villageType,
          category: cat === 'all' ? undefined : cat,
          th: th === 'all' ? undefined : th,
        });
        setGalleryLayouts(list);
      } catch {
        setGalleryLayouts([]);
      } finally {
        setGalleryLoading(false);
      }
    },
    [villageType, galleryCategory, galleryThFilter],
  );

  useEffect(() => {
    if (galleryOpen) void refreshGallery(galleryCategory, galleryThFilter);
  }, [galleryOpen, galleryCategory, galleryThFilter, refreshGallery]);

  const handleCloneCommunityLayout = async (
    item: PublicSharedLayoutResponse,
    launchSim = false,
  ) => {
    void clonePublicLayout(item.token).catch(() => {});
    setActiveLayoutId(null);
    setLayoutName(`${item.name} (Clone)`);
    setLayoutCategory(item.category);
    setVillageType(item.villageType);
    setHallLevel(item.layout.townHallLevel);
    setCocUrlInput(item.cocLayoutUrl ?? '');
    setIsPublic(false);
    setLayout(item.layout);
    setUndoStack([]);
    setRedoStack([]);
    setDirty(true);
    setGalleryOpen(false);
    playSfx('save', { muted: sfxMuted });
    if (launchSim) setSimOpen(true);
    onNotice?.(`Cloned "${item.name}" into your 3D Studio.`);
  };

  // Precompute 44×44 isometric grid lines once per grid size
  const gridLines = useMemo(() => {
    const lines: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
    for (let i = 0; i <= gridN; i++) {
      const a1 = tileToIso(i, 0);
      const b1 = tileToIso(i, gridN);
      lines.push({ x1: a1.sx, y1: a1.sy, x2: b1.sx, y2: b1.sy, major: i % 4 === 0 });
      const a2 = tileToIso(0, i);
      const b2 = tileToIso(gridN, i);
      lines.push({ x1: a2.sx, y1: a2.sy, x2: b2.sx, y2: b2.sy, major: i % 4 === 0 });
    }
    return lines;
  }, [gridN]);

  const outerDiamondCorners = useMemo(() => buildingFootprintCorners(0, 0, gridN), [gridN]);
  const outerDiamondPoints = useMemo(
    () => cornersToSvgPoints(outerDiamondCorners),
    [outerDiamondCorners],
  );
  // Wider surrounding scenery island diamond (3-tile unbuildable scenery rim around the 44×44 grid)
  const islandMargin = 3.5;
  const islandCorners = useMemo(
    () => buildingFootprintCorners(-islandMargin, -islandMargin, gridN + islandMargin * 2),
    [gridN],
  );
  const islandPoints = useMemo(() => cornersToSvgPoints(islandCorners), [islandCorners]);
  const islandSlabLeft = useMemo(() => {
    const [, , bottom, left] = islandCorners;
    const depth = 16;
    return cornersToSvgPoints([
      left,
      bottom,
      { sx: bottom.sx, sy: bottom.sy + depth },
      { sx: left.sx, sy: left.sy + depth },
    ]);
  }, [islandCorners]);
  const islandSlabRight = useMemo(() => {
    const [, right, bottom] = islandCorners;
    const depth = 16;
    return cornersToSvgPoints([
      right,
      bottom,
      { sx: bottom.sx, sy: bottom.sy + depth },
      { sx: right.sx, sy: right.sy + depth },
    ]);
  }, [islandCorners]);

  // Hover placement ghost validation + live 3D sprite metadata
  const hoverGhost = useMemo(() => {
    if (!hoverTile || simOpen || buildingDrag) return null;
    if (tool === 'wall' && wallEntry) {
      const valid =
        isWithinBounds(hoverTile.x, hoverTile.y, 1, gridN) &&
        !hasCollision(layout.buildings, hoverTile.x, hoverTile.y, 1);
      return {
        x: hoverTile.x,
        y: hoverTile.y,
        width: 1,
        valid,
        itemId: wallEntry.itemId,
        level: wallEntry.defaultLevel,
        isWall: true,
      };
    }
    if (tool === 'place' && placingItemId !== null) {
      const entry = inventory.find((e) => e.itemId === placingItemId);
      const w = getCombatProfile(combat, placingItemId)?.width ?? 3;
      const sx = Math.max(0, Math.min(gridN - w, hoverTile.x - Math.floor(w / 2)));
      const sy = Math.max(0, Math.min(gridN - w, hoverTile.y - Math.floor(w / 2)));
      const valid = isWithinBounds(sx, sy, w, gridN) && !hasCollision(layout.buildings, sx, sy, w);
      return {
        x: sx,
        y: sy,
        width: w,
        valid,
        itemId: placingItemId,
        level: entry?.defaultLevel ?? 1,
        isWall: false,
      };
    }
    return null;
  }, [hoverTile, simOpen, buildingDrag, tool, wallEntry, placingItemId, inventory, combat, gridN, layout.buildings]);

  // Live multi-tile wall-line preview while dragging/hovering from wallAnchor
  const wallPreviewTiles = useMemo(() => {
    if (tool !== 'wall' || !wallAnchor || !hoverTile || simOpen || !wallEntry) return [];
    const dx = hoverTile.x - wallAnchor.x;
    const dy = hoverTile.y - wallAnchor.y;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const steps = horizontal ? Math.abs(dx) : Math.abs(dy);
    const stepX = horizontal ? Math.sign(dx) : 0;
    const stepY = horizontal ? 0 : Math.sign(dy);
    const out: { x: number; y: number; valid: boolean }[] = [];
    const limit = Math.min(steps + 1, Math.max(1, wallEntry.remainingCount + 1));
    for (let i = 0; i < limit; i++) {
      const tx = wallAnchor.x + stepX * i;
      const ty = wallAnchor.y + stepY * i;
      const valid =
        isWithinBounds(tx, ty, 1, gridN) && !hasCollision(layout.buildings, tx, ty, 1);
      out.push({ x: tx, y: ty, valid });
    }
    return out;
  }, [tool, wallAnchor, hoverTile, simOpen, wallEntry, gridN, layout.buildings]);

  const hallSprite =
    villageType === 'builderBase'
      ? getBuilderHallAssetUrl(hallLevel)
      : getTownHallAssetUrl(hallLevel);

  const inventoryPanel = (
    <div className="flex h-full flex-col bg-[#0d1220] text-slate-100">
      {/* < Town Hall N > stepper */}
      <div className="border-b border-slate-800/90 p-3">
        <div className="flex items-center justify-between gap-1 rounded-xl border border-slate-700/80 bg-[#12192b] px-1.5 py-1.5">
          <button
            type="button"
            disabled={hallLevel <= 1}
            onClick={() => {
              setUseMyVillage(false);
              setHallLevel((h) => Math.max(1, h - 1));
            }}
            aria-label="Previous Hall level"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-2">
            <GameAsset src={hallSprite} alt="" width={26} height={26} category="townhall" decorative />
            <span className="font-display text-xs font-bold tracking-wide text-slate-100">
              {villageType === 'builderBase' ? `Builder Hall ${hallLevel}` : `Town Hall ${hallLevel}`}
            </span>
          </div>

          <button
            type="button"
            disabled={hallLevel >= maxHall}
            onClick={() => {
              setUseMyVillage(false);
              setHallLevel((h) => Math.min(maxHall, h + 1));
            }}
            aria-label="Next Hall level"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Mode toggles: Home / Builder Base + Use My Village */}
        <div className="mt-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setVillageType('home');
              setHallLevel(village?.townHall.value ?? 18);
              setLayout(createEmptyLayout('home', village?.townHall.value ?? 18));
              setLayoutCategory('war');
              setSelectedUid(null);
            }}
            className={`flex-1 cursor-pointer rounded-lg py-1 text-[11px] font-semibold transition-colors ${
              villageType === 'home'
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'bg-slate-800/70 text-slate-400 hover:text-slate-200'
            }`}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => {
              const bh = village?.builderHall?.value ?? 10;
              setVillageType('builderBase');
              setHallLevel(bh);
              setLayout(createEmptyLayout('builderBase', bh));
              setLayoutCategory('builderBase');
              setSelectedUid(null);
            }}
            className={`flex-1 cursor-pointer rounded-lg py-1 text-[11px] font-semibold transition-colors ${
              villageType === 'builderBase'
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'bg-slate-800/70 text-slate-400 hover:text-slate-200'
            }`}
          >
            Builder Base
          </button>
          {village && (
            <button
              type="button"
              onClick={() => setUseMyVillage((v) => !v)}
              title="Sync exact building counts & levels from your imported village"
              className={`cursor-pointer rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                useMyVillage
                  ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40'
                  : 'bg-slate-800/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              My Village
            </button>
          )}
        </div>

        {/* Pinned Wall bar */}
        {wallEntry && (
          <button
            type="button"
            disabled={wallEntry.remainingCount <= 0}
            onClick={() => {
              setTool('wall');
              setPlacingItemId(wallEntry.itemId);
              setSelectedUid(null);
              setWallAnchor(null);
              setMobilePaletteOpen(false);
              triggerBuildingSound(wallEntry.itemId, 'pickup');
            }}
            className={`mt-2.5 flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-40 ${
              tool === 'wall'
                ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                : 'border-slate-700/80 bg-[#12192b] text-slate-200 hover:border-slate-600'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Grid3X3 className="h-4 w-4 text-slate-400" />
              <span>Wall</span>
            </span>
            <span className="text-slate-400 tabular-nums">{wallEntry.remainingCount} left</span>
          </button>
        )}
      </div>

      {/* LEFT TO PLACE counters + search */}
      <div className="space-y-2 border-b border-slate-800/90 px-3 py-2.5">
        <div className="flex items-center justify-between text-[11px] font-bold tracking-wider text-slate-400 uppercase">
          <span>Left to place</span>
          <div className="flex items-center gap-2.5 tabular-nums">
            <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-slate-200">
              {remainingBuildingsCount} bldg
            </span>
            <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-rose-300">
              {remainingTrapsCount} trap
            </span>
          </div>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search buildings"
            className="min-h-[36px] w-full rounded-xl border border-slate-700/80 bg-[#12192b] py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder-slate-500 focus:border-teal-400 focus:outline-none"
          />
        </div>
      </div>

      {/* Scrollable categorized building list */}
      <div className="flex-1 space-y-3 overflow-y-auto px-3 py-2.5">
        {groupedInventory.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-[#12192b] px-3 py-6 text-center text-xs text-slate-400">
            All buildings placed or no matches found.
          </div>
        ) : (
          groupedInventory.map((group) => (
            <div key={group.title} className="space-y-1">
              <div className="px-1 text-[10px] font-bold tracking-widest text-slate-500 uppercase">
                {group.title}
              </div>
              {group.items.map((entry) => {
                const dsItem = getItem(dataset, entry.itemId);
                const sprite = dsItem ? getItemAssetUrl(dsItem, { level: entry.defaultLevel }) : null;
                const active = tool === 'place' && placingItemId === entry.itemId;
                const done = entry.remainingCount <= 0;

                return (
                  <button
                    key={entry.itemId}
                    type="button"
                    disabled={done}
                    onClick={() => {
                      setSelectedUid(null);
                      setWallAnchor(null);
                      setPlacingItemId(entry.itemId);
                      setTool('place');
                      setMobilePaletteOpen(false);
                      triggerBuildingSound(entry.itemId, 'pickup');
                    }}
                    className={`flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                      active
                        ? 'border-teal-400 bg-teal-500/15 text-teal-100'
                        : 'border-slate-800/90 bg-[#12192b] text-slate-200 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <GameAsset
                        src={sprite}
                        alt={entry.name}
                        width={28}
                        height={28}
                        category={entry.category}
                        decorative
                      />
                      <span className="truncate text-xs font-semibold">{entry.name}</span>
                    </div>
                    <span className="shrink-0 text-xs font-semibold text-slate-400 tabular-nums">
                      {entry.placedCount}/{entry.ownedCount}
                    </span>
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>

      {/* Footer: Show placed buildings too */}
      <div className="border-t border-slate-800/90 p-2.5">
        <button
          type="button"
          onClick={() => setShowPlacedToo((s) => !s)}
          className={`w-full cursor-pointer rounded-xl border py-2 text-xs font-semibold transition-colors ${
            showPlacedToo
              ? 'border-teal-500/50 bg-teal-500/15 text-teal-200'
              : 'border-slate-800 bg-[#12192b] text-slate-400 hover:text-slate-200'
          }`}
        >
          {showPlacedToo ? 'Hiding placed buildings: Off' : 'Show placed buildings too'}
        </button>
      </div>
    </div>
  );

  return (
    <div
      role="region"
      aria-label="EiClash 3D Isometric Base Builder Studio"
      className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-[#090d16] text-slate-100 select-none"
    >
      {/* Official Clash of Clans scenery backdrop behind the 3D tactical studio (skipped in Lite Mode) */}
      {sceneryPreset.thumbnailUrl && !litePerf && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 -z-10 bg-cover bg-center opacity-50 transition-all duration-300"
            style={{ backgroundImage: `url("${sceneryPreset.thumbnailUrl}")` }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 -z-10"
            style={{
              background:
                'radial-gradient(circle at 46% 52%, rgba(9, 13, 22, 0.35) 0%, rgba(9, 13, 22, 0.82) 78%)',
            }}
          />
        </>
      )}

      {/* TOP STUDIO BAR (Goofy Goblins style) */}
      <header className="pt-safe flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-800/90 bg-[#0d1220]/95 px-2.5 backdrop-blur-md sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onExit}
            aria-label="Exit Base Builder"
            title="Back to EiClash"
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-700/80 bg-[#12192b] text-slate-300 hover:border-slate-500 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="hidden items-center gap-2 sm:flex">
            <GameAsset src={BRAND_ICON_URL} alt="EiClash" width={28} height={28} category="troop" decorative />
            <span className="font-display text-sm font-bold tracking-wide text-white">EiClash</span>
          </div>

          <div className="h-5 w-px bg-slate-800" aria-hidden="true" />

          {/* Inline editable base title & TH status */}
          <div className="min-w-0">
            <input
              type="text"
              value={layoutName}
              onChange={(e) => {
                setLayoutName(e.target.value);
                setDirty(true);
              }}
              maxLength={80}
              aria-label="Base layout title"
              className="w-32 truncate bg-transparent text-xs font-bold text-white focus:outline-none sm:w-44 sm:text-sm"
            />
            <div className="truncate text-[10px] text-slate-400">
              {villageType === 'builderBase' ? `Builder Hall ${hallLevel}` : `Town Hall ${hallLevel}`} ·{' '}
              {dirty ? 'not saved' : activeLayoutId ? 'saved' : 'draft'}
            </div>
          </div>

          {/* Load / Save / + New pills */}
          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLoadMenuOpen((o) => !o)}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#12192b] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-500"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Load</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving…' : 'Save'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveLayoutId(null);
                setLayoutName('Untitled base');
                setCocUrlInput('');
                commitLayoutChange(createEmptyLayout(villageType, hallLevel));
                setSelectedUid(null);
              }}
              className="hidden min-h-[36px] cursor-pointer items-center gap-1 rounded-xl border border-slate-700/80 bg-[#12192b] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-500 md:inline-flex"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>

            {/* Load saved slots popover */}
            {loadMenuOpen && (
              <div className="absolute top-full left-0 z-50 mt-2 w-72 rounded-2xl border border-slate-700 bg-[#0f1628] p-2.5 shadow-2xl">
                <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-300">
                  <span>Saved Layouts ({savedLayouts.length})</span>
                  <button
                    type="button"
                    onClick={() => setLoadMenuOpen(false)}
                    className="cursor-pointer text-slate-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {savedLayouts.length === 0 ? (
                  <p className="py-3 text-center text-xs text-slate-400">
                    No saved layouts yet. Build &amp; click Save!
                  </p>
                ) : (
                  <div className="max-h-60 space-y-1.5 overflow-y-auto">
                    {savedLayouts.map((slot) => (
                      <div
                        key={slot.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#151e34] px-2.5 py-2 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveLayoutId(slot.id);
                            setLayoutName(slot.name);
                            setLayoutCategory(slot.category);
                            setVillageType(slot.villageType);
                            setHallLevel(slot.layout.townHallLevel);
                            setCocUrlInput(slot.cocLayoutUrl ?? '');
                            setIsPublic(Boolean(slot.isPublic));
                            setLayout(slot.layout);
                            setUndoStack([]);
                            setRedoStack([]);
                            setDirty(false);
                            setLoadMenuOpen(false);
                          }}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <div className="truncate font-semibold text-white">{slot.name}</div>
                          <div className="text-[10px] text-slate-400">
                            {slot.villageType === 'builderBase' ? 'BH' : 'TH'}
                            {slot.layout.townHallLevel} · {slot.layout.buildings.length} placed
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSlot(slot)}
                          aria-label={`Delete ${slot.name}`}
                          className="cursor-pointer rounded p-1 text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right studio actions */}
        <div className="flex items-center gap-1.5">
          <div
            className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#12192b] py-1 pr-1.5 pl-1.5 sm:pr-2"
            title="Switch Official Clash of Clans Scenery"
          >
            {sceneryPreset.thumbnailUrl ? (
              <img
                src={sceneryPreset.thumbnailUrl}
                alt=""
                width={22}
                height={22}
                aria-hidden="true"
                className="h-5.5 w-5.5 shrink-0 rounded-md object-cover ring-1 ring-white/20"
              />
            ) : (
              <ImageIcon className="ml-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
            )}
            <label htmlFor="studio-top-scenery" className="sr-only">
              Studio Scenery
            </label>
            <select
              id="studio-top-scenery"
              aria-label="Studio Scenery"
              value={studioScenery}
              onChange={(e) => handleStudioSceneryChange(e.target.value as SceneryId)}
              className="max-w-[84px] cursor-pointer bg-transparent text-xs font-semibold text-slate-200 focus:outline-none sm:max-w-[130px]"
            >
              {SCENERY_PRESETS.map((preset) => (
                <option
                  key={preset.id}
                  value={preset.id}
                  className="bg-[#0f1628] text-slate-100"
                >
                  {preset.id === 'default' ? 'Scenery: Default' : preset.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={toggleSfxMute}
            aria-label={sfxMuted ? 'Unmute sound effects' : 'Mute sound effects'}
            title={sfxMuted ? 'Unmute SFX' : 'Mute SFX'}
            className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border transition-colors ${
              sfxMuted
                ? 'border-slate-700/80 bg-[#12192b] text-slate-400 hover:text-white'
                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
            }`}
          >
            {sfxMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setSimOpen((s) => !s)}
            className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-bold transition-colors ${
              simOpen
                ? 'border-rose-500 bg-rose-500 text-white'
                : 'border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500 hover:text-slate-950'
            }`}
          >
            <Swords className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{simOpen ? 'Exit Sim' : 'Simulate'}</span>
          </button>

          <button
            type="button"
            onClick={() => setGalleryOpen(true)}
            title="Browse Community Base Gallery"
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#12192b] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-500"
          >
            <Globe className="h-3.5 w-3.5 text-teal-400" />
            <span className="hidden md:inline">Gallery</span>
          </button>

          <button
            type="button"
            onClick={() => setShareModalOpen(true)}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#12192b] px-3 py-1 text-xs font-semibold text-slate-200 hover:border-slate-500"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">QR / Share</span>
          </button>

          <button
            type="button"
            onClick={() => setMobilePaletteOpen((o) => !o)}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-teal-500/50 bg-teal-500/15 px-2.5 py-1 text-xs font-bold text-teal-200 lg:hidden"
          >
            <Package className="h-3.5 w-3.5" />
            <span>Build</span>
          </button>
        </div>
      </header>

      {/* BODY: Full-bleed 3D Isometric Canvas + Right Inventory Sidebar */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* CENTER ISOMETRIC CANVAS */}
        <div
          className="relative flex-1 overflow-hidden touch-none"
          onWheel={(e) => {
            e.preventDefault();
            const delta = e.deltaY > 0 ? -0.12 : 0.12;
            setZoom((z) => Number(Math.max(0.45, Math.min(2.8, z + delta)).toFixed(2)));
          }}
          onPointerDown={(e) => {
            if (e.button === 1 || e.button === 2 || tool === 'pan') {
              dragStateRef.current = {
                active: true,
                moved: false,
                startClientX: e.clientX,
                startClientY: e.clientY,
                startPanX: pan.x,
                startPanY: pan.y,
              };
              return;
            }
            if (e.button === 0 && !simOpen && tool === 'select') {
              const tile = clientToTile(e.clientX, e.clientY);
              if (tile) {
                const hit = [...depthSortedBuildings]
                  .reverse()
                  .find(
                    (b) =>
                      tile.x >= b.x &&
                      tile.x < b.x + b.width &&
                      tile.y >= b.y &&
                      tile.y < b.y + b.width,
                  );
                if (hit) {
                  pendingDragRef.current = {
                    building: hit,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    offsetTileX: tile.x - hit.x,
                    offsetTileY: tile.y - hit.y,
                  };
                }
              }
            }
          }}
          onPointerMove={(e) => {
            const clientX = e.clientX;
            const clientY = e.clientY;
            if (pointerRafRef.current !== null) {
              window.cancelAnimationFrame(pointerRafRef.current);
            }
            pointerRafRef.current = window.requestAnimationFrame(() => {
              pointerRafRef.current = null;
              if (dragStateRef.current.active) {
                const dx = clientX - dragStateRef.current.startClientX;
                const dy = clientY - dragStateRef.current.startClientY;
                if (Math.hypot(dx, dy) > 4) dragStateRef.current.moved = true;
                setPan({
                  x: dragStateRef.current.startPanX + dx * 1.4,
                  y: dragStateRef.current.startPanY + dy * 1.4,
                });
                return;
              }

              const tile = clientToTile(clientX, clientY);

              // Promote pending building pointerdown into live 3D drag after 5px movement
              if (pendingDragRef.current && !buildingDrag) {
                const dx = clientX - pendingDragRef.current.startClientX;
                const dy = clientY - pendingDragRef.current.startClientY;
                if (Math.hypot(dx, dy) > 5) {
                  const b = pendingDragRef.current.building;
                  const tx = tile
                    ? Math.max(0, Math.min(gridN - b.width, tile.x - pendingDragRef.current.offsetTileX))
                    : b.x;
                  const ty = tile
                    ? Math.max(0, Math.min(gridN - b.width, tile.y - pendingDragRef.current.offsetTileY))
                    : b.y;
                  const valid =
                    isWithinBounds(tx, ty, b.width, gridN) &&
                    !hasCollision(layout.buildings, tx, ty, b.width, b.uid);
                  setSelectedUid(b.uid);
                  suppressClickRef.current = true;
                  triggerBuildingSound(b.itemId, 'pickup');
                  setBuildingDrag({
                    uid: b.uid,
                    itemId: b.itemId,
                    level: b.level,
                    width: b.width,
                    origX: b.x,
                    origY: b.y,
                    targetX: tx,
                    targetY: ty,
                    valid,
                  });
                  return;
                }
              }

              if (buildingDrag && tile) {
                const offX = pendingDragRef.current?.offsetTileX ?? Math.floor(buildingDrag.width / 2);
                const offY = pendingDragRef.current?.offsetTileY ?? Math.floor(buildingDrag.width / 2);
                const tx = Math.max(0, Math.min(gridN - buildingDrag.width, tile.x - offX));
                const ty = Math.max(0, Math.min(gridN - buildingDrag.width, tile.y - offY));
                if (tx !== buildingDrag.targetX || ty !== buildingDrag.targetY) {
                  const valid =
                    isWithinBounds(tx, ty, buildingDrag.width, gridN) &&
                    !hasCollision(layout.buildings, tx, ty, buildingDrag.width, buildingDrag.uid);
                  setBuildingDrag((prev) => (prev ? { ...prev, targetX: tx, targetY: ty, valid } : null));
                }
                return;
              }

              setHoverTile((prev) =>
                prev?.x === tile?.x && prev?.y === tile?.y ? prev : tile,
              );
            });
          }}
          onPointerUp={() => {
            dragStateRef.current.active = false;
            if (buildingDrag) {
              if (
                buildingDrag.valid &&
                (buildingDrag.targetX !== buildingDrag.origX ||
                  buildingDrag.targetY !== buildingDrag.origY)
              ) {
                const moved = moveBuilding(
                  layout,
                  buildingDrag.uid,
                  buildingDrag.targetX,
                  buildingDrag.targetY,
                );
                if (moved.ok) {
                  commitLayoutChange(moved.layout);
                  triggerBuildingSound(buildingDrag.itemId, 'place');
                }
              } else if (!buildingDrag.valid) {
                playSfx('invalid', { muted: sfxMuted });
                onNotice?.('Cannot drop there — space is occupied.');
              }
              setBuildingDrag(null);
            }
            pendingDragRef.current = null;
          }}
          onPointerCancel={() => {
            dragStateRef.current.active = false;
            setBuildingDrag(null);
            pendingDragRef.current = null;
          }}
          onPointerLeave={() => {
            dragStateRef.current.active = false;
            setHoverTile(null);
          }}
          onTouchMove={(e) => {
            if (e.touches.length === 2) {
              const dist = Math.hypot(
                e.touches[0]!.clientX - e.touches[1]!.clientX,
                e.touches[0]!.clientY - e.touches[1]!.clientY,
              );
              if (pinchDistRef.current !== null) {
                const factor = dist / pinchDistRef.current;
                setZoom((z) => Number(Math.max(0.45, Math.min(2.8, z * factor)).toFixed(2)));
              }
              pinchDistRef.current = dist;
            }
          }}
          onTouchEnd={() => {
            pinchDistRef.current = null;
          }}
        >
          {/* Floating Attack Simulator Playback Bar (Milestone 3) */}
          {attackHook?.controlsBar}

          {/* Selected building quick bar */}
          {selectedBuilding && !simOpen && (
            <div className="pointer-events-auto absolute top-3 left-3 z-20 flex items-center gap-2 rounded-xl border border-slate-700/90 bg-[#0d1322]/95 px-3 py-1.5 text-xs shadow-lg backdrop-blur-md">
              <span className="font-semibold text-white">
                {getItem(dataset, selectedBuilding.itemId)?.name ?? 'Building'} (Lv{' '}
                {selectedBuilding.level})
              </span>
              <span className="text-slate-400">· drag to move or tap an open tile</span>
              <button
                type="button"
                onClick={() => {
                  commitLayoutChange(removeBuilding(layout, selectedBuilding.uid));
                  playSfx('erase', { muted: sfxMuted });
                  setSelectedUid(null);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-rose-500/20 px-2 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500 hover:text-white"
              >
                <Trash2 className="h-3 w-3" />
                Remove
              </button>
            </div>
          )}

          {/* 3D Isometric Diamond SVG Viewport */}
          <svg
            ref={svgRef}
            viewBox={`${vbMinX} ${vbMinY} ${vbW} ${vbH}`}
            preserveAspectRatio="xMidYMid meet"
            className={`h-full w-full ${
              buildingDrag
                ? 'cursor-grabbing'
                : tool === 'pan'
                  ? 'cursor-grab active:cursor-grabbing'
                  : 'cursor-crosshair'
            }`}
            onClick={(e) => {
              if (dragStateRef.current.moved || suppressClickRef.current) {
                dragStateRef.current.moved = false;
                suppressClickRef.current = false;
                return;
              }
              const tile = clientToTile(e.clientX, e.clientY);
              if (tile) handleTileTap(tile);
            }}
          >
            <defs>
              <clipPath id="studio-island-clip">
                <polygon points={islandPoints} />
              </clipPath>
              <clipPath id="studio-board-clip">
                <polygon points={outerDiamondPoints} />
              </clipPath>
            </defs>

            <g
              transform={`translate(${pan.x} ${pan.y}) translate(0 ${boardH / 2}) scale(${zoom}) translate(0 ${-boardH / 2})`}
            >
              {/* 3D isometric slab bevel under the entire village island */}
              <polygon points={islandSlabLeft} fill={boardTheme.slabLeft} />
              <polygon points={islandSlabRight} fill={boardTheme.slabRight} />

              {/* Outer scenery island rim (surrounding unbuildable grass/snow/lava/obsidian) */}
              <polygon
                points={islandPoints}
                fill={boardTheme.outerTrim}
                stroke={boardTheme.borderStroke}
                strokeOpacity={0.45}
                strokeWidth={1.2}
              />

              {/* Official Clash of Clans Scenery artwork mapped directly onto the island & main grid */}
              <StaticIsometricGridLayer
                thumbnailUrl={sceneryPreset.thumbnailUrl}
                halfBoardW={halfBoardW}
                islandMargin={islandMargin}
                gridN={gridN}
                islandPoints={islandPoints}
                outerDiamondPoints={outerDiamondPoints}
                gridLines={gridLines}
                boardTheme={boardTheme}
              />

              {/* DPS Heatmap projected onto isometric diamond tiles */}
              {heatmap &&
                heatmap.maxDps > 0 &&
                heatmap.cells.map((dps, idx) => {
                  if (dps <= 0) return null;
                  const gx = idx % gridN;
                  const gy = Math.floor(idx / gridN);
                  const ratio = Math.min(1, dps / heatmap.maxDps);
                  const pts = cornersToSvgPoints(buildingFootprintCorners(gx, gy, 1));
                  return (
                    <polygon
                      key={`hm-${idx}`}
                      points={pts}
                      fill={`rgba(239, 68, 68, ${(0.12 + ratio * 0.48).toFixed(2)})`}
                      pointerEvents="none"
                    />
                  );
                })}

              {/* Depth-sorted 3D Isometric Buildings, Walls, and Traps */}
              {depthSortedBuildings.map((b) => {
                const profile = getCombatProfile(combat, b.itemId);
                const dsItem = getItem(dataset, b.itemId);
                const isWall = profile?.category === 'wall';
                const isTrap = profile?.category === 'trap';
                const isSelected = b.uid === selectedUid;
                const isBeingDragged = buildingDrag?.uid === b.uid;
                const corners = buildingFootprintCorners(b.x, b.y, b.width);
                const top = corners[0];
                const right = corners[1];
                const bottom = corners[2];
                const left = corners[3];
                const centerX = (left.sx + right.sx) / 2;
                const centerY = (top.sy + bottom.sy) / 2;
                const simState = attackHook?.buildingStatusMap?.get(b.uid);
                const isDestroyed = Boolean(simState?.destroyed);

                // 3D beveled wall block
                if (isWall) {
                  const wallH = 6;
                  const topPts = cornersToSvgPoints([
                    { sx: top.sx, sy: top.sy - wallH },
                    { sx: right.sx, sy: right.sy - wallH },
                    { sx: bottom.sx, sy: bottom.sy - wallH },
                    { sx: left.sx, sy: left.sy - wallH },
                  ]);
                  const leftFace = cornersToSvgPoints([
                    { sx: left.sx, sy: left.sy - wallH },
                    { sx: bottom.sx, sy: bottom.sy - wallH },
                    bottom,
                    left,
                  ]);
                  const rightFace = cornersToSvgPoints([
                    { sx: right.sx, sy: right.sy - wallH },
                    { sx: bottom.sx, sy: bottom.sy - wallH },
                    bottom,
                    right,
                  ]);
                  return (
                    <g key={b.uid} opacity={isBeingDragged ? 0.25 : 1}>
                      <polygon points={leftFace} fill="#475569" />
                      <polygon points={rightFace} fill="#334155" />
                      <polygon
                        points={topPts}
                        fill={isSelected ? '#fbbf24' : '#94a3b8'}
                        stroke={isBeingDragged ? '#fbbf24' : '#cbd5e1'}
                        strokeDasharray={isBeingDragged ? '3 2' : undefined}
                        strokeWidth={isBeingDragged ? 1 : 0.4}
                      />
                    </g>
                  );
                }

                // 3D elevated building pedestal + sprite anchored on diamond footprint
                const spriteUrl = dsItem ? getItemAssetUrl(dsItem, { level: b.level }) : null;
                const pedestalDepth = 3.5;
                const leftBevel = cornersToSvgPoints([
                  left,
                  bottom,
                  { sx: bottom.sx, sy: bottom.sy + pedestalDepth },
                  { sx: left.sx, sy: left.sy + pedestalDepth },
                ]);
                const rightBevel = cornersToSvgPoints([
                  right,
                  bottom,
                  { sx: bottom.sx, sy: bottom.sy + pedestalDepth },
                  { sx: right.sx, sy: right.sy + pedestalDepth },
                ]);
                const spriteSize = b.width * ISO_TILE_W * 0.96;

                return (
                  <g key={b.uid} opacity={isDestroyed ? 0.22 : isBeingDragged ? 0.26 : 1}>
                    <polygon points={leftBevel} fill="rgba(15, 23, 42, 0.9)" />
                    <polygon points={rightBevel} fill="rgba(30, 41, 59, 0.9)" />
                    <polygon
                      points={cornersToSvgPoints(corners)}
                      fill={
                        isSelected
                          ? 'rgba(245, 185, 66, 0.28)'
                          : isTrap
                            ? 'rgba(244, 63, 94, 0.18)'
                            : 'rgba(148, 163, 184, 0.14)'
                      }
                      stroke={isSelected ? '#f5b942' : 'rgba(148, 163, 184, 0.45)'}
                      strokeDasharray={isBeingDragged ? '4 3' : undefined}
                      strokeWidth={isSelected ? 1.8 : 0.8}
                    />
                    {spriteUrl && (
                      <image
                        href={spriteUrl}
                        x={centerX - spriteSize / 2}
                        y={centerY - spriteSize * 0.64}
                        width={spriteSize}
                        height={spriteSize}
                        preserveAspectRatio="xMidYMid meet"
                        pointerEvents="none"
                      />
                    )}
                    {simState && !isDestroyed && simState.hpRatio < 1 && (
                      <g pointerEvents="none">
                        <rect
                          x={centerX - 16}
                          y={top.sy - 8}
                          width={32}
                          height={4}
                          rx={1.5}
                          fill="#0f172a"
                        />
                        <rect
                          x={centerX - 16}
                          y={top.sy - 8}
                          width={Math.max(1, 32 * simState.hpRatio)}
                          height={4}
                          rx={1.5}
                          fill={simState.hpRatio > 0.45 ? '#2dd4bf' : '#f46674'}
                        />
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Isometric Range Ring + Blind Spot on selected defense */}
              {showRanges &&
                selectedBuilding &&
                !simOpen &&
                (() => {
                  const st = getCombatStats(combat, selectedBuilding.itemId, selectedBuilding.level);
                  if (!st || st.range <= 0) return null;
                  const c = tileToIso(
                    selectedBuilding.x + selectedBuilding.width / 2,
                    selectedBuilding.y + selectedBuilding.width / 2,
                  );
                  const outer = isoCircleRadii(st.range);
                  const inner = st.minRange ? isoCircleRadii(st.minRange) : null;
                  return (
                    <g pointerEvents="none">
                      <ellipse
                        cx={c.sx}
                        cy={c.sy}
                        rx={outer.rx}
                        ry={outer.ry}
                        fill="rgba(45, 212, 191, 0.08)"
                        stroke="#2dd4bf"
                        strokeWidth={1.6}
                        strokeDasharray="6 4"
                      />
                      {inner && (
                        <ellipse
                          cx={c.sx}
                          cy={c.sy}
                          rx={inner.rx}
                          ry={inner.ry}
                          fill="rgba(244, 63, 94, 0.14)"
                          stroke="#fb7185"
                          strokeWidth={1.2}
                          strokeDasharray="3 3"
                        />
                      )}
                    </g>
                  );
                })()}

              {/* Isometric Zap/EQ Clusters */}
              {showZapClusters &&
                analysis.zapClusters.map((z, i) => {
                  const c = tileToIso(z.centerX, z.centerY);
                  const r = isoCircleRadii(z.radius);
                  return (
                    <ellipse
                      key={`zap-${i}`}
                      cx={c.sx}
                      cy={c.sy}
                      rx={r.rx}
                      ry={r.ry}
                      fill="rgba(56, 189, 248, 0.18)"
                      stroke="#38bdf8"
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                      pointerEvents="none"
                    />
                  );
                })}

              {/* Isometric 1-Tile E-Drag Chain Gaps */}
              {showChainGaps &&
                analysis.chainLinks.map((ch, i) => {
                  const a = tileToIso(ch.fromX, ch.fromY);
                  const b = tileToIso(ch.toX, ch.toY);
                  return (
                    <line
                      key={`ch-${i}`}
                      x1={a.sx}
                      y1={a.sy}
                      x2={b.sx}
                      y2={b.sy}
                      stroke="#22d3ee"
                      strokeWidth={1.6}
                      strokeOpacity={0.85}
                      pointerEvents="none"
                    />
                  );
                })}

              {/* Isometric 5.5-tile Grand Warden Fireball Hotspots */}
              {showFireball &&
                analysis.fireballHotspots.slice(0, 3).map((fb, i) => {
                  const c = tileToIso(fb.centerX, fb.centerY);
                  const r = isoCircleRadii(fb.radius);
                  return (
                    <ellipse
                      key={`fb-${i}`}
                      cx={c.sx}
                      cy={c.sy}
                      rx={r.rx}
                      ry={r.ry}
                      fill="rgba(249, 115, 22, 0.15)"
                      stroke="#fb923c"
                      strokeWidth={1.8}
                      strokeDasharray="5 3"
                      pointerEvents="none"
                    />
                  );
                })}

              {/* Milestone 3 3D Isometric Attack Simulator Overlay */}
              {attackHook?.svgLayer}

              {/* Live multi-tile isometric wall-line preview */}
              {wallPreviewTiles.length > 0 &&
                wallPreviewTiles.map((wt, idx) => (
                  <polygon
                    key={`wp-${idx}`}
                    points={cornersToSvgPoints(buildingFootprintCorners(wt.x, wt.y, 1))}
                    fill={wt.valid ? 'rgba(52, 211, 153, 0.34)' : 'rgba(244, 63, 94, 0.36)'}
                    stroke={wt.valid ? '#34d399' : '#fb7185'}
                    strokeWidth={1.3}
                    pointerEvents="none"
                  />
                ))}

              {/* Live isometric placement ghost with real 3D sprite preview */}
              {hoverGhost &&
                (() => {
                  const corners = buildingFootprintCorners(
                    hoverGhost.x,
                    hoverGhost.y,
                    hoverGhost.width,
                  );
                  const top = corners[0];
                  const right = corners[1];
                  const bottom = corners[2];
                  const left = corners[3];
                  const cx = (left.sx + right.sx) / 2;
                  const cy = (top.sy + bottom.sy) / 2;
                  const dsItem = getItem(dataset, hoverGhost.itemId);
                  const spriteUrl =
                    !hoverGhost.isWall && dsItem
                      ? getItemAssetUrl(dsItem, { level: hoverGhost.level })
                      : null;
                  const spriteSize = hoverGhost.width * ISO_TILE_W * 0.96;
                  return (
                    <g pointerEvents="none">
                      <polygon
                        points={cornersToSvgPoints(corners)}
                        fill={
                          hoverGhost.valid
                            ? 'rgba(16, 185, 129, 0.30)'
                            : 'rgba(244, 63, 94, 0.34)'
                        }
                        stroke={hoverGhost.valid ? '#34d399' : '#fb7185'}
                        strokeWidth={1.8}
                      />
                      {spriteUrl && (
                        <image
                          href={spriteUrl}
                          x={cx - spriteSize / 2}
                          y={cy - spriteSize * 0.68}
                          width={spriteSize}
                          height={spriteSize}
                          opacity={hoverGhost.valid ? 0.85 : 0.45}
                          preserveAspectRatio="xMidYMid meet"
                        />
                      )}
                    </g>
                  );
                })()}

              {/* Live floating 3D dragged building following pointer in real time */}
              {buildingDrag &&
                (() => {
                  const corners = buildingFootprintCorners(
                    buildingDrag.targetX,
                    buildingDrag.targetY,
                    buildingDrag.width,
                  );
                  const top = corners[0];
                  const right = corners[1];
                  const bottom = corners[2];
                  const left = corners[3];
                  const cx = (left.sx + right.sx) / 2;
                  const cy = (top.sy + bottom.sy) / 2;
                  const profile = getCombatProfile(combat, buildingDrag.itemId);
                  const isWall = profile?.category === 'wall';
                  const dsItem = getItem(dataset, buildingDrag.itemId);
                  const spriteUrl =
                    !isWall && dsItem
                      ? getItemAssetUrl(dsItem, { level: buildingDrag.level })
                      : null;
                  const spriteSize = buildingDrag.width * ISO_TILE_W * 0.98;
                  const lift = 6;

                  return (
                    <g pointerEvents="none">
                      {/* Ground footprint highlight */}
                      <polygon
                        points={cornersToSvgPoints(corners)}
                        fill={
                          buildingDrag.valid
                            ? 'rgba(16, 185, 129, 0.32)'
                            : 'rgba(244, 63, 94, 0.36)'
                        }
                        stroke={buildingDrag.valid ? '#34d399' : '#fb7185'}
                        strokeWidth={2.2}
                      />
                      {isWall ? (
                        <polygon
                          points={cornersToSvgPoints([
                            { sx: top.sx, sy: top.sy - 6 - lift },
                            { sx: right.sx, sy: right.sy - 6 - lift },
                            { sx: bottom.sx, sy: bottom.sy - 6 - lift },
                            { sx: left.sx, sy: left.sy - 6 - lift },
                          ])}
                          fill={buildingDrag.valid ? '#34d399' : '#fb7185'}
                          stroke="#ffffff"
                          strokeWidth={0.8}
                          opacity={0.9}
                        />
                      ) : spriteUrl ? (
                        <image
                          href={spriteUrl}
                          x={cx - spriteSize / 2}
                          y={cy - spriteSize * 0.64 - lift}
                          width={spriteSize}
                          height={spriteSize}
                          opacity={buildingDrag.valid ? 0.96 : 0.55}
                          preserveAspectRatio="xMidYMid meet"
                        />
                      ) : null}
                    </g>
                  );
                })()}
            </g>
          </svg>

          {/* Fit-to-screen floating button (bottom-right of canvas, matching reference) */}
          <button
            type="button"
            onClick={resetCamera}
            title="Fit grid to screen (R)"
            aria-label="Fit grid to screen"
            className="absolute right-4 bottom-20 z-20 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-700/90 bg-[#0d1322]/95 text-slate-300 shadow-lg hover:border-slate-500 hover:text-white"
          >
            <Maximize2 className="h-4 w-4" />
          </button>

          {/* FLOATING BOTTOM ACTION & OVERLAY DOCK (Goofy Goblins style) */}
          <div className="pb-safe pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
            <div className="pointer-events-auto relative flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl border border-slate-700/90 bg-[#0d1322]/95 px-2.5 py-1.5 shadow-2xl backdrop-blur-md">
              <DockBtn
                icon={Undo2}
                hint="Ctrl+Z"
                label="Undo"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
              />
              <DockBtn
                icon={Redo2}
                hint="Redo"
                label="Redo"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
              />
              <div className="mx-1 h-6 w-px shrink-0 bg-slate-800" />

              <DockBtn
                icon={Eraser}
                hint="E"
                label="Eraser"
                active={tool === 'erase'}
                onClick={() => {
                  setTool('erase');
                  setPlacingItemId(null);
                  setWallAnchor(null);
                }}
              />
              <DockBtn
                icon={MousePointer2}
                hint="V"
                label="Select"
                active={tool === 'select'}
                onClick={() => {
                  setTool('select');
                  setPlacingItemId(null);
                  setWallAnchor(null);
                }}
              />
              <DockBtn
                icon={Grid3X3}
                hint="W"
                label="Wall Brush"
                active={tool === 'wall'}
                badge={wallEntry?.remainingCount}
                onClick={() => {
                  if (!wallEntry) return;
                  setTool('wall');
                  setPlacingItemId(wallEntry.itemId);
                  setSelectedUid(null);
                  setWallAnchor(null);
                }}
              />

              {/* Tools popup trigger */}
              <DockBtn
                icon={Wrench}
                hint="Tools"
                label="Layout tools"
                active={toolsMenuOpen}
                onClick={() => setToolsMenuOpen((o) => !o)}
              />

              <div className="mx-1 h-6 w-px shrink-0 bg-slate-800" />

              <DockBtn
                icon={Crosshair}
                hint="G"
                label="Range rings"
                active={showRanges}
                onClick={() => setShowRanges((s) => !s)}
              />
              <DockBtn
                icon={Zap}
                hint="O"
                label="Zap clusters"
                active={showZapClusters}
                onClick={() => setShowZapClusters((s) => !s)}
              />
              <DockBtn
                icon={Sparkles}
                hint="S"
                label="Chain gaps"
                active={showChainGaps}
                onClick={() => setShowChainGaps((s) => !s)}
              />
              <DockBtn
                icon={Flame}
                hint="H"
                label="DPS heatmap"
                active={heatmapMode !== 'off'}
                onClick={() =>
                  setHeatmapMode((m) =>
                    m === 'off' ? 'combined' : m === 'combined' ? 'air' : m === 'air' ? 'ground' : 'off',
                  )
                }
              />
              <DockBtn
                icon={Flame}
                hint="F"
                label="Fireball hotspots"
                active={showFireball}
                accent="orange"
                onClick={() => setShowFireball((s) => !s)}
              />
              <DockBtn
                icon={Swords}
                hint="P"
                label="Attack Simulator"
                active={simOpen}
                accent="orange"
                onClick={() => setSimOpen((s) => !s)}
              />

              <div className="mx-1 h-6 w-px shrink-0 bg-slate-800" />

              <DockBtn
                icon={Hand}
                hint="L"
                label="Pan mode"
                active={tool === 'pan'}
                onClick={() => setTool((t) => (t === 'pan' ? 'select' : 'pan'))}
              />
              <DockBtn icon={RotateCcw} hint="R" label="Reset view" onClick={resetCamera} />
            </div>
          </div>

          {/* Floating Tools Popover (Auto-Fill, Mirror, Rotate, Clear) */}
          {toolsMenuOpen && (
            <div className="absolute bottom-20 left-1/2 z-30 flex -translate-x-1/2 flex-wrap items-center gap-1.5 rounded-2xl border border-slate-700 bg-[#0f1628] p-2 shadow-2xl">
              <button
                type="button"
                onClick={() => {
                  const filled =
                    useMyVillage && village
                      ? autoPopulateLayout(village, dataset, combat, villageType)
                      : autoPopulateForHall(dataset, combat, villageType, hallLevel);
                  commitLayoutChange(filled);
                  setToolsMenuOpen(false);
                }}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500 hover:text-slate-950"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Auto-Fill
              </button>
              <button
                type="button"
                onClick={() => {
                  commitLayoutChange(mirrorLayout(layout, 'horizontal'));
                  setToolsMenuOpen(false);
                }}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                Mirror
              </button>
              <button
                type="button"
                onClick={() => {
                  commitLayoutChange(rotateLayout90(layout));
                  setToolsMenuOpen(false);
                }}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate 90°
              </button>
              <button
                type="button"
                onClick={() => {
                  commitLayoutChange(createEmptyLayout(villageType, hallLevel));
                  setSelectedUid(null);
                  setToolsMenuOpen(false);
                }}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500 hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>
          )}
        </div>

        {/* RIGHT INVENTORY SIDEBAR (Desktop) */}
        <aside className="hidden w-[310px] shrink-0 border-l border-slate-800/90 lg:block">
          {inventoryPanel}
        </aside>

        {/* MOBILE INVENTORY SLIDE-OVER DRAWER */}
        {mobilePaletteOpen && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs lg:hidden">
            <div className="relative h-full w-[86vw] max-w-[320px] border-l border-slate-700 shadow-2xl">
              <button
                type="button"
                onClick={() => setMobilePaletteOpen(false)}
                aria-label="Close inventory drawer"
                className="absolute top-3 -left-11 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-[#0d1220] text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
              {inventoryPanel}
            </div>
          </div>
        )}
      </div>

      {/* SHARE / OFFICIAL COC OPENLAYOUT QR MODAL */}
      {shareModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Share layout and CoC QR code"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#0f1628] p-5 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="h-5 w-5 text-amber-400" />
                <h3 className="font-display text-base font-bold">CoC Base Copy Link &amp; QR</h3>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                aria-label="Close share dialog"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">
                Attach Official Clash of Clans Base Link
              </label>
              <input
                type="url"
                value={cocUrlInput}
                onChange={(e) => {
                  setCocUrlInput(e.target.value);
                  setCocUrlError(null);
                  setDirty(true);
                }}
                placeholder="https://link.clashofclans.com/en?action=OpenLayout&id=..."
                className="min-h-[40px] w-full rounded-xl border border-slate-700 bg-[#151e34] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
              {cocUrlError && <p className="text-xs text-rose-400">{cocUrlError}</p>}
            </div>

            {validatedCocUrl && (
              <div className="flex flex-col items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5">
                <QrCodeCard
                  value={validatedCocUrl.url}
                  label="Scan to copy in Clash of Clans"
                  size={160}
                />
                <div className="flex flex-wrap justify-center gap-2">
                  <a
                    href={validatedCocUrl.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open in Clash of Clans
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopy('coc', validatedCocUrl.url)}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-[#151e34] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    {copiedKey === 'coc' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    Copy Link
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2 rounded-xl border border-slate-800 bg-[#151e34] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-200">
                  <input
                    type="checkbox"
                    checked={isPublic}
                    disabled={!isSignedIn || !village}
                    onChange={(e) => {
                      setIsPublic(e.target.checked);
                      setDirty(true);
                    }}
                    className="h-4 w-4 accent-emerald-400"
                  />
                  <span>Publish to Community Gallery</span>
                </label>
                <select
                  aria-label="Layout category"
                  value={layoutCategory}
                  onChange={(e) => {
                    setLayoutCategory(e.target.value as BaseLayoutCategory);
                    setDirty(true);
                  }}
                  className="rounded-lg border border-slate-700 bg-[#0f1628] px-2 py-1 text-[11px] font-semibold text-slate-200"
                >
                  <option value="war">War / CWL</option>
                  <option value="trophy">Trophy / Legend</option>
                  <option value="farming">Farming</option>
                  <option value="builderBase">Builder Base</option>
                </select>
              </div>
              <p className="text-[11px] text-slate-400">
                {isSignedIn && village
                  ? 'Click Save to publish so other players can test attacks on your base or clone it.'
                  : 'Sign in with an imported village to publish layouts to the public Community Gallery.'}
              </p>
            </div>

            {sharePageUrl ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-700 bg-[#151e34] p-3.5">
                <QrCodeCard value={sharePageUrl} label="EiClash Layout Share QR" size={148} />
                <button
                  type="button"
                  onClick={() => void handleCopy('share', sharePageUrl)}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {copiedKey === 'share' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Link2 className="h-3.5 w-3.5" />}
                  Copy EiClash Layout URL
                </button>
              </div>
            ) : (
              <p className="rounded-xl border border-slate-800 bg-[#151e34] px-3 py-2.5 text-xs text-slate-400">
                Sign in with an imported village and click <strong>Save</strong> to generate a
                cloud-synced EiClash share link &amp; QR code.
              </p>
            )}
          </div>
        </div>
      )}

      {/* COMMUNITY BASE GALLERY MODAL */}
      {galleryOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Community Base Layout Gallery"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#0f1628] text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Globe className="h-5 w-5 text-teal-400" />
                <h3 className="font-display text-base font-bold">Community Base Gallery</h3>
              </div>
              <button
                type="button"
                onClick={() => setGalleryOpen(false)}
                aria-label="Close gallery"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/80 bg-[#0c1222] px-5 py-2.5 text-xs">
              <select
                aria-label="Filter gallery by Hall level"
                value={galleryThFilter}
                onChange={(e) =>
                  setGalleryThFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
                className="min-h-[34px] cursor-pointer rounded-lg border border-slate-700 bg-[#151e34] px-2.5 text-xs font-semibold text-slate-200"
              >
                <option value="all">
                  All {villageType === 'builderBase' ? 'Builder Halls' : 'Town Halls'}
                </option>
                {Array.from({ length: maxHall }, (_, i) => maxHall - i).map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {villageType === 'builderBase' ? `BH${lvl}` : `TH${lvl}`}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter gallery by category"
                value={galleryCategory}
                onChange={(e) =>
                  setGalleryCategory(e.target.value as BaseLayoutCategory | 'all')
                }
                className="min-h-[34px] cursor-pointer rounded-lg border border-slate-700 bg-[#151e34] px-2.5 text-xs font-semibold text-slate-200"
              >
                <option value="all">All Categories</option>
                <option value="war">War / CWL</option>
                <option value="trophy">Trophy / Legend</option>
                <option value="farming">Farming</option>
                <option value="builderBase">Builder Base</option>
              </select>

              <span className="ml-auto text-[11px] text-slate-400">
                {galleryLayouts.length} community {galleryLayouts.length === 1 ? 'base' : 'bases'}
              </span>
            </div>

            {/* Cards */}
            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {galleryLoading ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Loading community bases…
                </div>
              ) : galleryLayouts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 bg-[#141d33] px-4 py-10 text-center text-xs text-slate-400">
                  No public layouts match this filter yet. Be the first — build a base, open{' '}
                  <strong className="text-slate-200">QR / Share</strong>, toggle{' '}
                  <strong className="text-slate-200">Publish to Community Gallery</strong>, and click{' '}
                  <strong className="text-slate-200">Save</strong>!
                </div>
              ) : (
                galleryLayouts.map((item) => (
                  <div
                    key={item.token}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#151e34] p-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <GameAsset
                        src={
                          item.villageType === 'builderBase'
                            ? getBuilderHallAssetUrl(item.layout.townHallLevel)
                            : getTownHallAssetUrl(item.layout.townHallLevel)
                        }
                        alt=""
                        width={40}
                        height={40}
                        category="townhall"
                        decorative
                      />
                      <div className="min-w-0">
                        <div className="truncate font-display text-sm font-bold text-white">
                          {item.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400 tabular-nums">
                          <span>
                            {item.villageType === 'builderBase' ? 'BH' : 'TH'}
                            {item.layout.townHallLevel}
                          </span>
                          <span className="uppercase">{item.category}</span>
                          <span>{item.layout.buildings.length} placed</span>
                          <span>{item.cloneCount ?? 0} clones</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCloneCommunityLayout(item, true)}
                        className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 text-xs font-bold text-amber-200 hover:bg-amber-400 hover:text-slate-950"
                      >
                        <Swords className="h-3.5 w-3.5" />
                        Test Attack
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCloneCommunityLayout(item, false)}
                        className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Clone to Studio
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DockBtn({
  icon: Icon,
  hint,
  label,
  active,
  disabled,
  badge,
  accent,
  onClick,
}: {
  icon: typeof Undo2;
  hint: string;
  label: string;
  active?: boolean;
  disabled?: boolean;
  badge?: number;
  accent?: 'orange';
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      title={`${label} (${hint})`}
      className={`relative flex min-h-[42px] min-w-[44px] shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
        active
          ? accent === 'orange'
            ? 'bg-orange-500/20 text-orange-300 ring-1 ring-orange-400/50'
            : 'bg-teal-500/20 text-teal-200 ring-1 ring-teal-400/50'
          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
      }`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      <span className="text-[9px] leading-none font-semibold text-slate-400">{hint}</span>
      {badge !== undefined && badge > 0 && (
        <span className="absolute -top-1 right-0.5 rounded-full bg-rose-500 px-1 text-[9px] leading-4 font-bold text-white tabular-nums">
          {badge}
        </span>
      )}
    </button>
  );
}
