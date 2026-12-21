import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  BookOpen,
  Check,
  ClipboardList,
  Clock,
  Cloud,
  CloudOff,
  Compass,
  Grid3X3,
  LayoutDashboard,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Share2,
  Swords,
  Trash2,
  Trophy,
  Undo2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  autoAdvanceFinishedUpgrades,
  calculateProgress,
  cancelUpgrade,
  completeUpgrade,
  dismissUpgrade,
  formatPercent,
  formatRelativeTime,
  assignHelperToUpgrade,
  countBuilders,
  getItem,
  getItemMultipliers,
  looksLikeVillageExport,
  normalizeTag,
  parseExport,
  reconcileReimport,
  setHelperLevel,
  startUpgrade,
  type Category,
  type DiscountSelection,
  type UpgradeKind,
  type Village,
  type VillageType,
} from '@eiclashtracker/core';
import {
  ApiError,
  buildStoreFromServerRecords,
  deleteServerVillage,
  describeSyncError,
  fetchCurrentUser,
  fetchNotificationPreferences,
  fetchServerVillages,
  fetchSyncStatus,
  findLocalVillagesToMigrate,
  loadGameDataWithFallback,
  logoutAccount,
  migrateLocalVillages,
  saveServerVillage,
  syncVillageFromApi,
  toEpochMs,
  updateVillageTag,
  type ApiSyncedVillage,
  type ApiUser,
  type DatasetSource,
  type MigratePayloadItem,
  type SyncStatus,
} from './api';
import { BRAND_ICON_URL, getBuilderHallAssetUrl, getTownHallAssetUrl } from './assets';
import {
  combatDataset as bundledCombatDataset,
  dataset as bundledDataset,
  discountConfig as bundledDiscountConfig,
  idMap as bundledIdMap,
} from './data';
import {
  loadAutoSyncPrefs,
  saveAutoSyncPrefs,
  type AutoSyncPrefs,
} from './autoSyncPrefs';
import { useScrollProgress } from './hooks/useScrollReveal';
import {
  dismissStaleNudgeFor24h,
  evaluateStaleStatus,
  isStaleNudgeDismissed,
} from './stale';
import {
  loadStore,
  removeVillage,
  saveStore,
  updateDiscountSelection,
  upsertVillage,
  type LocalStoreState,
} from './storage';
import { markTourSeen } from './tutorialSteps';
import {
  applyScenery,
  loadStoredSceneries,
  saveStoredSceneries,
  type SceneryId,
  type StoredSceneryMap,
} from './sceneries';
import { applyTheme, nextTheme, resolveInitialTheme, saveTheme, type ThemeMode } from './theme';
import {
  applyPerfMode,
  loadPerfModePreference,
  resolvePerfMode,
  savePerfModePreference,
  type PerfModePreference,
} from './perfMode';
import { ActiveTimers } from './components/ActiveTimers';
import { ApiSyncBar } from './components/ApiSyncBar';
import { AuthModal } from './components/AuthModal';
import { DiscountBar } from './components/DiscountBar';
import { Footer } from './components/Footer';
import { GameAsset } from './components/GameAsset';
import { HelperHutBar } from './components/HelperHutBar';
import { ImportPanel } from './components/ImportModal';
import { LandingPage } from './components/LandingPage';
import { MigrationBanner } from './components/MigrationBanner';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ProgressOverview } from './components/ProgressOverview';
import { SceneryPicker } from './components/SceneryPicker';
import { detectShareRoute, SharedVillageView, type ShareRoute } from './components/SharedVillageView';
import { ThemeToggle } from './components/ThemeToggle';
import { TimelinePlanner } from './components/TimelinePlanner';
import { UnknownIdsPanel } from './components/UnknownIdsPanel';
import { UpgradeBrowser } from './components/UpgradeBrowser';

const AccountStatsPanel = lazy(() =>
  import('./components/AccountStatsPanel').then((m) => ({ default: m.AccountStatsPanel })),
);
const ArmyComposer = lazy(() =>
  import('./components/ArmyComposer').then((m) => ({ default: m.ArmyComposer })),
);
const AutoSyncModal = lazy(() =>
  import('./components/AutoSyncModal').then((m) => ({ default: m.AutoSyncModal })),
);
const BobChecklist = lazy(() =>
  import('./components/BobChecklist').then((m) => ({ default: m.BobChecklist })),
);
const ClanHub = lazy(() =>
  import('./components/ClanHub').then((m) => ({ default: m.ClanHub })),
);
const CustomPlannerPanel = lazy(() =>
  import('./components/CustomPlannerPanel').then((m) => ({ default: m.CustomPlannerPanel })),
);
const InteractiveTutorial = lazy(() =>
  import('./components/InteractiveTutorial').then((m) => ({ default: m.InteractiveTutorial })),
);
const IsometricBaseStudio = lazy(() =>
  import('./components/IsometricBaseStudio').then((m) => ({ default: m.IsometricBaseStudio })),
);
const MagicItemAdvisor = lazy(() =>
  import('./components/MagicItemAdvisor').then((m) => ({ default: m.MagicItemAdvisor })),
);
const NotificationsModal = lazy(() =>
  import('./components/NotificationsModal').then((m) => ({ default: m.NotificationsModal })),
);
const OreAndCwlPanel = lazy(() =>
  import('./components/OreAndCwlPanel').then((m) => ({ default: m.OreAndCwlPanel })),
);
const ShareModal = lazy(() =>
  import('./components/ShareModal').then((m) => ({ default: m.ShareModal })),
);
const SharedLayoutView = lazy(() =>
  import('./components/SharedLayoutView').then((m) => ({ default: m.SharedLayoutView })),
);
const UpgradeAdvisor = lazy(() =>
  import('./components/UpgradeAdvisor').then((m) => ({ default: m.UpgradeAdvisor })),
);
const VillagEirChat = lazy(() =>
  import('./components/VillagEirChat').then((m) => ({ default: m.VillagEirChat })),
);

function LazyPanelFallback({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex min-h-[140px] items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-muted)]">
      <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent-gold)]" aria-hidden="true" />
      {label}
    </div>
  );
}

type SyncState = 'idle' | 'saving' | 'saved' | 'error';
type DashboardTab = 'tracker' | 'planner' | 'advisor' | 'account' | 'army' | 'clan';

export default function App() {
  const [shareRoute, setShareRoute] = useState<ShareRoute | null>(() =>
    typeof window !== 'undefined' ? detectShareRoute(window.location) : null,
  );
  const [boot] = useState(() => loadStore());
  const [store, setStore] = useState<LocalStoreState>(boot.state);
  const [now, setNow] = useState(() => Date.now());
  const [modalMode, setModalMode] = useState<'reimport' | 'add' | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [autoSyncModalOpen, setAutoSyncModalOpen] = useState(false);
  const [autoSyncPrefs, setAutoSyncPrefs] = useState<AutoSyncPrefs>(() => loadAutoSyncPrefs());
  const [undoAutoAdvance, setUndoAutoAdvance] = useState<Village | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [alertsActive, setAlertsActive] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() => resolveInitialTheme());
  const [sceneries, setSceneries] = useState<StoredSceneryMap>(() => loadStoredSceneries());
  const [perfPref, setPerfPref] = useState<PerfModePreference>(() => loadPerfModePreference());
  const resolvedPerf = useMemo(() => resolvePerfMode(perfPref), [perfPref]);
  const [villageType, setVillageType] = useState<VillageType>('home');
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('tracker');
  const [selectedCategory, setSelectedCategory] = useState<Category | 'all'>('all');
  const [targetHallOverride, setTargetHallOverride] = useState<number | null>(null);
  const [staleDismissTick, setStaleDismissTick] = useState(0);
  const [notice, setNotice] = useState<string | null>(boot.recoveredFromError ?? null);
  const [showLanding, setShowLanding] = useState(true);
  const [studioOpen, setStudioOpen] = useState<boolean>(
    () => typeof window !== 'undefined' && window.location.pathname.startsWith('/base-builder'),
  );
  const [tourOpen, setTourOpen] = useState(false);

  // Phase 3 official CoC API sync state
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [serverOffline, setServerOffline] = useState(false);
  const [apiSyncing, setApiSyncing] = useState(false);
  const [savingTag, setSavingTag] = useState(false);
  const [apiSyncError, setApiSyncError] = useState<string | null>(null);
  const [syncCacheUntil, setSyncCacheUntil] = useState<Record<string, number>>({});

  const scrollProgressRef = useScrollProgress<HTMLDivElement>();

  // Live API game data with seamless fallback to bundled @eiclashtracker/data
  const [gameData, setGameData] = useState<{
    dataset: typeof bundledDataset;
    idMap: typeof bundledIdMap;
    discountConfig: typeof bundledDiscountConfig;
    source: DatasetSource;
  }>({
    dataset: bundledDataset,
    idMap: bundledIdMap,
    discountConfig: bundledDiscountConfig,
    source: 'bundled',
  });

  // Phase 2 authentication & server sync state
  const [user, setUser] = useState<ApiUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const [pendingMigration, setPendingMigration] = useState<MigratePayloadItem[]>([]);
  const [migrationDismissed, setMigrationDismissed] = useState(false);
  const [migrating, setMigrating] = useState(false);

  const userRef = useRef<ApiUser | null>(null);
  userRef.current = user;
  const lastAutoApiAttemptRef = useRef<Record<string, number>>({});
  const lastCloudRefreshRef = useRef<number>(0);
  const apiSyncingRef = useRef(false);
  apiSyncingRef.current = apiSyncing;
  const villageWriteEpochRef = useRef<Record<string, number>>({});
  const pendingSaveCountRef = useRef(0);
  const saveChainRef = useRef<Record<string, Promise<void>>>({});

  const bumpVillageWriteEpoch = useCallback((villageId: string) => {
    villageWriteEpochRef.current[villageId] = (villageWriteEpochRef.current[villageId] ?? 0) + 1;
  }, []);

  const handleChangeAutoSyncPrefs = (next: AutoSyncPrefs) => {
    setAutoSyncPrefs(next);
    saveAutoSyncPrefs(next);
  };

  // Apply active theme & matching official Clash of Clans scenery to <html>
  useEffect(() => {
    applyTheme(theme);
    applyScenery(sceneries[theme], theme);
  }, [theme, sceneries]);

  // Apply Performance / Lite Mode attribute to <html>
  useEffect(() => {
    applyPerfMode(resolvedPerf);
  }, [resolvedPerf]);

  const handleChangePerfPref = (next: PerfModePreference) => {
    setPerfPref(next);
    savePerfModePreference(next);
  };

  const handleSelectScenery = (sceneryId: SceneryId) => {
    setSceneries((prev) => {
      const next = { ...prev, [theme]: sceneryId };
      saveStoredSceneries(next);
      return next;
    });
  };

  const handleToggleTheme = () => {
    setTheme((prev) => {
      const next = nextTheme(prev);
      saveTheme(next);
      return next;
    });
  };

  // Coarse 30-second clock for progress summaries & "last synced X ago" (pauses when hidden or in Base Studio).
  // Per-second live countdowns run isolated inside ActiveTimers so the whole app never recalculates every second.
  useEffect(() => {
    if (studioOpen) return;
    let id: number | undefined;
    const start = () => {
      if (id !== undefined) return;
      id = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          setNow(Date.now());
        }
      }, 30_000);
    };
    const stop = () => {
      if (id !== undefined) {
        window.clearInterval(id);
        id = undefined;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNow(Date.now());
        start();
      } else {
        stop();
      }
    };

    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      start();
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [studioOpen]);

  // Load versioned dataset from backend /api/* with seamless bundled fallback
  useEffect(() => {
    let active = true;
    void loadGameDataWithFallback({
      dataset: bundledDataset,
      idMap: bundledIdMap,
      discountConfig: bundledDiscountConfig,
    }).then((loaded) => {
      if (active) setGameData(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  // Check active session on startup
  const hydrateSignedInSession = useCallback(async (signedInUser: ApiUser) => {
    setUser(signedInUser);
    try {
      const serverRecords = await fetchServerVillages();
      const localSnapshot = loadStore().state;
      const toMigrate = findLocalVillagesToMigrate(localSnapshot, serverRecords);
      setPendingMigration(toMigrate);
      setMigrationDismissed(false);
      setStore(buildStoreFromServerRecords(serverRecords, localSnapshot.activeVillageId));
      setSyncState('saved');
      void fetchNotificationPreferences()
        .then((res) => {
          const p = res.preferences;
          setAlertsActive(
            Boolean(
              (p.webPushEnabled && res.pushSubscriptionCount > 0) ||
                p.discordEnabled ||
                p.emailEnabled,
            ),
          );
        })
        .catch(() => {});
    } catch {
      setSyncState('error');
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetchCurrentUser()
      .then(async (me) => {
        if (!active) return;
        setServerOffline(false);
        if (me) {
          await hydrateSignedInSession(me);
        }
      })
      .catch(() => {
        if (active) setServerOffline(true);
      })
      .finally(() => {
        if (active) setAuthChecked(true);
      });

    void fetchSyncStatus()
      .then((status) => {
        if (active) {
          setSyncStatus(status);
          setServerOffline(false);
        }
      })
      .catch((err) => {
        if (active && err instanceof ApiError && err.isNetworkError) {
          setServerOffline(true);
        }
      });

    return () => {
      active = false;
    };
  }, [hydrateSignedInSession]);

  // Persist to localStorage ONLY in guest (signed-out) mode so Phase 1 local data stays intact until migrated
  useEffect(() => {
    if (user) return;
    saveStore(store);
  }, [store, user]);

  // Auto-dismiss transient toast notices after 5s (longer when Undo is offered)
  useEffect(() => {
    if (!notice) return;
    const ms = undoAutoAdvance ? 9000 : 5000;
    const id = window.setTimeout(() => {
      setNotice(null);
      setUndoAutoAdvance(null);
    }, ms);
    return () => window.clearTimeout(id);
  }, [notice, undoAutoAdvance]);

  // Sync a single village + discount selection to the server sequentially per village when signed in
  const syncVillageToServer = useCallback(
    (village: Village, discounts: DiscountSelection) => {
      if (!userRef.current) return Promise.resolve();
      const villageId = village.id;
      pendingSaveCountRef.current += 1;
      setSyncState('saving');

      const prevChain = saveChainRef.current[villageId] ?? Promise.resolve();
      const nextChain = prevChain
        .catch(() => {})
        .then(async () => {
          if (!userRef.current) return;
          try {
            await saveServerVillage(villageId, village, discounts);
            lastCloudRefreshRef.current = Date.now();
            setSyncState('saved');
          } catch (err) {
            setSyncState('error');
            const msg = err instanceof ApiError ? err.message : 'Failed to sync village to server.';
            setNotice(`Sync warning: ${msg}`);
          } finally {
            pendingSaveCountRef.current = Math.max(0, pendingSaveCountRef.current - 1);
          }
        });

      saveChainRef.current[villageId] = nextChain;
      return nextChain;
    },
    [],
  );

  const villagesList = useMemo(() => Object.values(store.villages), [store.villages]);
  const activeVillage: Village | null =
    store.activeVillageId ? (store.villages[store.activeVillageId] ?? null) : null;

  const activeDiscounts: DiscountSelection = activeVillage
    ? (store.discounts[activeVillage.id] ?? {})
    : {};

  const currentHallForMode =
    villageType === 'builderBase'
      ? (activeVillage?.builderHall?.value ?? 1)
      : (activeVillage?.townHall.value ?? 1);
  const selectedHall = targetHallOverride ?? currentHallForMode;

  const hasBuilderBase = useMemo(() => {
    if (!activeVillage) return false;
    return (
      activeVillage.builderHall !== undefined ||
      activeVillage.groups.some((g) => g.village === 'builderBase') ||
      activeVillage.upgrades.some((u) => u.village === 'builderBase')
    );
  }, [activeVillage]);

  const homeProgress = useMemo(() => {
    if (!activeVillage) return null;
    return calculateProgress(activeVillage, {
      dataset: gameData.dataset,
      discounts: gameData.discountConfig,
      discountSelection: activeDiscounts,
      now,
      villageType: 'home',
      targetHall: villageType === 'home' ? selectedHall : activeVillage.townHall.value,
    });
  }, [
    activeVillage,
    activeDiscounts,
    gameData.dataset,
    gameData.discountConfig,
    now,
    villageType,
    selectedHall,
  ]);

  const builderBaseProgress = useMemo(() => {
    if (!activeVillage || !hasBuilderBase) return null;
    return calculateProgress(activeVillage, {
      dataset: gameData.dataset,
      discounts: gameData.discountConfig,
      discountSelection: activeDiscounts,
      now,
      villageType: 'builderBase',
      targetHall:
        villageType === 'builderBase' ? selectedHall : (activeVillage.builderHall?.value ?? 1),
    });
  }, [
    activeVillage,
    hasBuilderBase,
    activeDiscounts,
    gameData.dataset,
    gameData.discountConfig,
    now,
    villageType,
    selectedHall,
  ]);

  const progress = villageType === 'builderBase' ? builderBaseProgress : homeProgress;

  const staleEval = useMemo(
    () => (activeVillage ? evaluateStaleStatus(activeVillage, now) : null),
    [activeVillage, now],
  );

  const staleNudgeVisible = useMemo(() => {
    if (!activeVillage || !staleEval || !staleEval.shouldNudge) return false;
    void staleDismissTick;
    return !isStaleNudgeDismissed(activeVillage.id, now);
  }, [activeVillage, staleEval, staleDismissTick, now]);

  const isSyncStale = Boolean(staleEval && staleEval.severity !== 'fresh');
  const hasProbablyFinished = Boolean(staleEval && staleEval.probablyFinishedCount > 0);

  const handleSwitchVillageType = (next: VillageType) => {
    setVillageType(next);
    setTargetHallOverride(null);
    setSelectedCategory('all');
  };

  const handleDismissStaleNudge = () => {
    if (!activeVillage) return;
    dismissStaleNudgeFor24h(activeVillage.id, Date.now());
    setStaleDismissTick((t) => t + 1);
  };

  const handleExitShareView = () => {
    if (typeof window !== 'undefined') {
      window.history.pushState(null, '', '/');
    }
    setShareRoute(null);
  };

  const handleOpenBaseStudio = () => {
    setMenuOpen(false);
    setStudioOpen(true);
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/base-builder')) {
      window.history.pushState(null, '', '/base-builder');
    }
  };

  const handleExitBaseStudio = () => {
    setStudioOpen(false);
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/base-builder')) {
      window.history.pushState(null, '', '/');
    }
  };

  const handleAuthSuccess = async (authenticatedUser: ApiUser, mode: 'login' | 'register') => {
    setAuthModalOpen(false);
    await hydrateSignedInSession(authenticatedUser);
    const label = authenticatedUser.displayName || authenticatedUser.email;
    setNotice(mode === 'register' ? `Welcome, ${label}! Account created.` : `Signed in as ${label}.`);
  };

  const handleSignOut = async () => {
    try {
      await logoutAccount();
    } catch {
      // Proceed with local sign-out even if server is unreachable
    }
    setUser(null);
    setAlertsActive(false);
    setPendingMigration([]);
    setMigrationDismissed(false);
    setSyncState('idle');
    setTargetHallOverride(null);
    setStore(loadStore().state);
    setNotice('Signed out. Switched back to browser-saved guest villages.');
  };

  const handleMigrateLocal = async () => {
    if (!user || pendingMigration.length === 0) return;
    setMigrating(true);
    try {
      const res = await migrateLocalVillages(pendingMigration);
      const preferredId = store.activeVillageId ?? pendingMigration[0]?.village.id ?? null;
      setStore(buildStoreFromServerRecords(res.villages, preferredId));
      setPendingMigration([]);
      setSyncState('saved');

      // Remove migrated villages from guest localStorage so they aren't prompted again
      let localAfter = loadStore().state;
      for (const item of pendingMigration) {
        localAfter = removeVillage(localAfter, item.village.id);
      }
      saveStore(localAfter);

      const skippedPart = res.skipped > 0 ? `, ${res.skipped} already up to date` : '';
      setNotice(
        `Migrated ${res.imported} local ${res.imported === 1 ? 'village' : 'villages'} to your account${skippedPart}.`,
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Migration failed. Please try again.';
      setNotice(msg);
    } finally {
      setMigrating(false);
    }
  };

  const handleImport = (incoming: Village, mode: 'onboarding' | 'reimport' | 'add') => {
    const currentNow = Date.now();
    setNow(currentNow);
    const existing =
      mode === 'reimport' && activeVillage ? activeVillage : store.villages[incoming.id];

    if (existing) {
      const { village: reconciled, changes } = reconcileReimport(existing, incoming, currentNow);
      const confirmed = changes.filter((c) => c.result === 'confirmed_finished').length;
      const stale = changes.filter((c) => c.result === 'stale').length;
      const discountsForVillage = store.discounts[reconciled.id] ?? {};
      bumpVillageWriteEpoch(reconciled.id);
      lastCloudRefreshRef.current = currentNow;
      setStore((prev) => upsertVillage(prev, reconciled));
      setTargetHallOverride(null);
      setModalMode(null);
      void syncVillageToServer(reconciled, discountsForVillage);

      const summaryParts = ['Village updated from export'];
      if (confirmed > 0) summaryParts.push(`${confirmed} finished`);
      if (stale > 0) summaryParts.push(`${stale} cancelled/stale`);
      setNotice(summaryParts.join(' · '));
      return;
    }

    const discountsForVillage = store.discounts[incoming.id] ?? {};
    bumpVillageWriteEpoch(incoming.id);
    lastCloudRefreshRef.current = currentNow;
    setStore((prev) => upsertVillage(prev, incoming));
    setTargetHallOverride(null);
    setModalMode(null);
    setShowLanding(false);
    void syncVillageToServer(incoming, discountsForVillage);
    setNotice(`Imported ${incoming.name ?? incoming.id} (TH${incoming.townHall.value})`);
  };

  const handleStartTour = () => {
    if (!activeVillage) {
      setShowLanding(true);
      setNotice('Import your village JSON export first to start the interactive tour.');
      window.setTimeout(() => {
        document.getElementById('import-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return;
    }
    setShowLanding(false);
    setTourOpen(true);
  };

  const handleCloseTour = (completed: boolean) => {
    markTourSeen();
    setTourOpen(false);
    if (completed) {
      setNotice('Tour complete — replay anytime from the Tour button.');
    }
  };

  const handleSaveTag = async (normalizedTag: string | null): Promise<boolean> => {
    if (!activeVillage) return false;
    setSavingTag(true);
    setApiSyncError(null);
    try {
      if (user) {
        const record = await updateVillageTag(activeVillage.id, normalizedTag);
        setStore((prev) => upsertVillage(prev, record.village));
      } else {
        updateActiveVillage({
          ...activeVillage,
          tag: normalizedTag ?? undefined,
        });
      }
      setNotice(normalizedTag ? `Player Tag set to ${normalizedTag}.` : 'Player Tag cleared.');
      return true;
    } catch (err) {
      const info = describeSyncError(err);
      setApiSyncError(info.message);
      if (info.kind === 'offline') setServerOffline(true);
      return false;
    } finally {
      setSavingTag(false);
    }
  };

  const handleSyncFromApi = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!activeVillage || !user) return;
      if (apiSyncingRef.current) return;
      const silent = Boolean(opts?.silent);
      if (silent && pendingSaveCountRef.current > 0) return;

      const villageId = activeVillage.id;
      // Wait for any queued save on this village so the server merges against the latest export
      const inFlightSave = saveChainRef.current[villageId];
      if (inFlightSave) {
        await inFlightSave.catch(() => {});
      }

      const epochAtStart = villageWriteEpochRef.current[villageId] ?? 0;
      setApiSyncing(true);
      if (!silent) setApiSyncError(null);
      try {
        const res = await syncVillageFromApi(villageId);
        const updatedVillage: Village = {
          ...res.record.village,
          lastApiSyncAt: toEpochMs(res.syncedAt) ?? Date.now(),
          lastApiError: undefined,
        };
        let applied = false;
        setStore((prev) => {
          // Never overwrite if a newer local mutation or re-import happened while API sync was in flight
          if ((villageWriteEpochRef.current[villageId] ?? 0) !== epochAtStart) {
            return prev;
          }
          const cur = prev.villages[villageId];
          if (cur && (updatedVillage.importedAt ?? 0) < (cur.importedAt ?? 0)) {
            return prev;
          }
          applied = true;
          return upsertVillage(prev, updatedVillage);
        });
        const expiresMs = toEpochMs(res.cacheExpiresAt);
        if (expiresMs) {
          setSyncCacheUntil((prev) => ({ ...prev, [villageId]: expiresMs }));
        }
        const totalChanges =
          res.summary.updatedItems + res.summary.confirmedUpgrades + res.summary.staleUpgrades;
        if (applied && (!silent || totalChanges > 0)) {
          const parts = [
            silent
              ? 'Auto-synced via API'
              : res.cached
                ? 'Synced via API (cached)'
                : 'Synced via API',
          ];
          if (res.summary.updatedItems > 0) parts.push(`${res.summary.updatedItems} updated`);
          if (res.summary.confirmedUpgrades > 0)
            parts.push(`${res.summary.confirmedUpgrades} confirmed`);
          if (res.summary.staleUpgrades > 0) parts.push(`${res.summary.staleUpgrades} stale`);
          setNotice(parts.join(' · '));
        }
      } catch (err) {
        const info = describeSyncError(err);
        if (info.kind === 'offline') setServerOffline(true);
        if (!silent) {
          setApiSyncError(info.message);
        }
      } finally {
        setApiSyncing(false);
      }
    },
    [activeVillage, user],
  );

  // Automatic Official API sync on village open / switch (throttled to Supercell cache TTL or 2 min)
  useEffect(() => {
    if (!user || !activeVillage || !autoSyncPrefs.autoApiSync || serverOffline) return;
    const validTag = normalizeTag(activeVillage.tag);
    if (!validTag) return;
    if (syncStatus && (!syncStatus.configured || !syncStatus.healthy)) return;

    const currentMs = Date.now();
    const cacheUntil = syncCacheUntil[activeVillage.id] ?? 0;
    const lastAttempt = lastAutoApiAttemptRef.current[activeVillage.id] ?? 0;
    if (currentMs < cacheUntil || currentMs - lastAttempt < 120_000) return;

    lastAutoApiAttemptRef.current[activeVillage.id] = currentMs;
    void handleSyncFromApi({ silent: true });
  }, [
    user,
    activeVillage?.id,
    activeVillage?.tag,
    autoSyncPrefs.autoApiSync,
    serverOffline,
    syncStatus,
    syncCacheUntil,
    handleSyncFromApi,
  ]);

  // Background Cloud Refresh (picks up iPhone Shortcuts / Android MacroDroid webhook pushes) + quiet API sync on tab return
  useEffect(() => {
    if (!user) return;
    const refreshOnReturn = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (pendingSaveCountRef.current > 0) return;
      const currentMs = Date.now();
      if (currentMs - lastCloudRefreshRef.current < 30_000) return;
      lastCloudRefreshRef.current = currentMs;
      const epochsAtFetch = { ...villageWriteEpochRef.current };

      void fetchServerVillages()
        .then((serverRecords) => {
          if (serverRecords.length === 0 || pendingSaveCountRef.current > 0) return;
          setStore((prev) => {
            let receivedNewerSync = false;
            const nextVillages = { ...prev.villages };
            const nextDiscounts = { ...prev.discounts };
            for (const rec of serverRecords) {
              const id = rec.village?.id ?? rec.id;
              if ((villageWriteEpochRef.current[id] ?? 0) !== (epochsAtFetch[id] ?? 0)) {
                continue;
              }
              const local = prev.villages[id];
              const remoteImported = rec.village?.importedAt ?? 0;
              const localImported = local?.importedAt ?? 0;
              const remoteApi = toEpochMs((rec.village as ApiSyncedVillage)?.lastApiSyncAt) ?? 0;
              const localApi = toEpochMs((local as ApiSyncedVillage | undefined)?.lastApiSyncAt) ?? 0;
              const isNewerExport = remoteImported > localImported;
              const isSameExportNewerApi =
                remoteImported === localImported && remoteApi > localApi;
              if (!local || isNewerExport || isSameExportNewerApi) {
                nextVillages[id] = rec.village;
                nextDiscounts[id] = rec.discounts ?? nextDiscounts[id] ?? {};
                if (local && (isNewerExport || isSameExportNewerApi)) {
                  receivedNewerSync = true;
                }
              }
            }
            if (receivedNewerSync) {
              setNotice('Village updated automatically from cloud sync.');
              return { ...prev, villages: nextVillages, discounts: nextDiscounts };
            }
            return prev;
          });
        })
        .catch(() => {});

      if (activeVillage && autoSyncPrefs.autoApiSync && !serverOffline) {
        const validTag = normalizeTag(activeVillage.tag);
        const cacheUntil = syncCacheUntil[activeVillage.id] ?? 0;
        const lastAttempt = lastAutoApiAttemptRef.current[activeVillage.id] ?? 0;
        if (validTag && currentMs >= cacheUntil && currentMs - lastAttempt >= 120_000) {
          lastAutoApiAttemptRef.current[activeVillage.id] = currentMs;
          void handleSyncFromApi({ silent: true });
        }
      }
    };

    document.addEventListener('visibilitychange', refreshOnReturn);
    window.addEventListener('focus', refreshOnReturn);
    return () => {
      document.removeEventListener('visibilitychange', refreshOnReturn);
      window.removeEventListener('focus', refreshOnReturn);
    };
  }, [user, activeVillage, autoSyncPrefs.autoApiSync, serverOffline, syncCacheUntil, handleSyncFromApi]);

  const updateActiveVillage = useCallback(
    (next: Village) => {
      const discountsForVillage = store.discounts[next.id] ?? {};
      bumpVillageWriteEpoch(next.id);
      setStore((prev) => upsertVillage(prev, next));
      void syncVillageToServer(next, discountsForVillage);
    },
    [store.discounts, bumpVillageWriteEpoch, syncVillageToServer],
  );

  // Opt-in Auto-Advance of elapsed timers (with 1-click Undo)
  const autoAdvanceBucket = Math.floor(now / 15_000);
  useEffect(() => {
    if (!activeVillage || !autoSyncPrefs.autoAdvanceFinished) return;
    const res = autoAdvanceFinishedUpgrades(activeVillage, gameData.dataset, now, {
      applyHelperSpeedup: autoSyncPrefs.helperSpeedupTimers,
    });
    if (res.completed.length === 0) return;

    setUndoAutoAdvance(activeVillage);
    updateActiveVillage(res.village);
    setNotice(
      `Auto-completed ${res.completed.length} finished ${
        res.completed.length === 1 ? 'upgrade' : 'upgrades'
      }.`,
    );
    // Intentionally evaluated on 15s buckets & village changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeVillage?.id,
    activeVillage?.upgrades,
    autoSyncPrefs.autoAdvanceFinished,
    autoSyncPrefs.helperSpeedupTimers,
    autoAdvanceBucket,
  ]);

  const handleCompleteAllFinished = () => {
    if (!activeVillage) return;
    const ts = Date.now();
    setNow(ts);
    const res = autoAdvanceFinishedUpgrades(activeVillage, gameData.dataset, ts, {
      applyHelperSpeedup: autoSyncPrefs.helperSpeedupTimers,
    });
    if (res.completed.length === 0) return;
    setUndoAutoAdvance(activeVillage);
    updateActiveVillage(res.village);
    setNotice(
      `Completed ${res.completed.length} finished ${
        res.completed.length === 1 ? 'upgrade' : 'upgrades'
      }.`,
    );
  };

  const handleUndoAutoAdvance = () => {
    if (!undoAutoAdvance) return;
    updateActiveVillage(undoAutoAdvance);
    setUndoAutoAdvance(null);
    setNotice('Restored previous timer state.');
  };

  // 1-Tap Clipboard Sync & Global Paste-Anywhere (Ctrl+V / Cmd+V)
  const tryImportRawExportText = useCallback(
    (rawText: string, sourceLabel: 'clipboard' | 'paste'): boolean => {
      if (!looksLikeVillageExport(rawText)) return false;
      const parsed = parseExport(rawText, {
        dataset: gameData.dataset,
        idMap: gameData.idMap,
        now: Date.now(),
        fallbackVillageId: activeVillage?.id,
      });
      if (!parsed.ok) {
        setNotice(`Could not sync from ${sourceLabel}: ${parsed.errors[0]?.message ?? 'Invalid JSON'}`);
        return true;
      }
      handleImport(parsed.village, activeVillage ? 'reimport' : 'onboarding');
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gameData.idMap, gameData.dataset, activeVillage, store.discounts, store.villages],
  );

  const handleClipboardSync = async () => {
    try {
      if (!navigator.clipboard?.readText) {
        setModalMode(activeVillage ? 'reimport' : 'add');
        setNotice('Paste your Clash of Clans village JSON below (Ctrl+V).');
        return;
      }
      const clipText = await navigator.clipboard.readText();
      if (tryImportRawExportText(clipText, 'clipboard')) {
        return;
      }
      setModalMode(activeVillage ? 'reimport' : 'add');
      setNotice('Clipboard did not contain a Clash of Clans export — copy it in-game first or paste below.');
    } catch {
      setModalMode(activeVillage ? 'reimport' : 'add');
      setNotice('Clipboard access blocked by browser — press Ctrl+V below to sync.');
    }
  };

  useEffect(() => {
    const onWindowPaste = (e: ClipboardEvent) => {
      if (modalMode || authModalOpen || studioOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const text = e.clipboardData?.getData('text/plain');
      if (text && looksLikeVillageExport(text)) {
        e.preventDefault();
        tryImportRawExportText(text, 'paste');
      }
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [modalMode, authModalOpen, studioOpen, tryImportRawExportText]);

  const handleDiscountChange = (sel: DiscountSelection) => {
    if (!activeVillage) return;
    setStore((prev) => updateDiscountSelection(prev, activeVillage.id, sel));
    void syncVillageToServer(activeVillage, sel);
  };

  const handleSetHelperLevel = (helperId: number, level: number) => {
    if (!activeVillage) return;
    const ts = Date.now();
    const res = setHelperLevel(activeVillage, gameData.dataset, helperId, level, ts);
    if (!res.ok) {
      setNotice(res.error);
      return;
    }
    updateActiveVillage(res.village);
  };

  const handleAssignHelper = (helperId: number, upgradeId: string | null, recurrent: boolean) => {
    if (!activeVillage) return;
    const ts = Date.now();
    const res = assignHelperToUpgrade(
      activeVillage,
      gameData.dataset,
      helperId,
      upgradeId,
      recurrent,
      ts,
    );
    if (!res.ok) {
      setNotice(res.error);
      return;
    }
    updateActiveVillage(res.village);
  };

  const handleStartUpgrade = (
    groupUid: string,
    itemId: number,
    instant: boolean,
    kind: UpgradeKind = 'level',
  ) => {
    if (!activeVillage) return;
    const item = getItem(gameData.dataset, itemId);
    const mult = item
      ? getItemMultipliers(gameData.discountConfig, activeDiscounts, item)
      : { cost: 1, time: 1 };
    const ts = Date.now();
    setNow(ts);

    const started = startUpgrade(activeVillage, gameData.dataset, {
      groupUid,
      now: ts,
      kind,
      timeMultiplier: mult.time,
    });
    if (!started.ok || !started.upgrade) {
      setNotice(started.ok ? 'Could not start upgrade.' : started.error);
      return;
    }

    const stepLabel =
      started.upgrade.kind === 'supercharge'
        ? `Supercharge ${started.upgrade.fromLevel} → ${started.upgrade.toLevel}`
        : `Lv ${started.upgrade.fromLevel} → ${started.upgrade.toLevel}`;

    if (instant) {
      const done = completeUpgrade(started.village, started.upgrade.id, ts, 'manual');
      if (done.ok) {
        updateActiveVillage(done.village);
        setNotice(`Upgraded ${item?.name ?? 'item'} (${stepLabel})`);
        return;
      }
    }

    updateActiveVillage(started.village);
    setNotice(`Started ${item?.name ?? 'item'} ${stepLabel}`);
  };

  const handleCompleteUpgrade = (upgradeId: string) => {
    if (!activeVillage) return;
    const ts = Date.now();
    setNow(ts);
    const res = completeUpgrade(activeVillage, upgradeId, ts, 'manual');
    if (!res.ok) {
      setNotice(res.error);
      return;
    }
    updateActiveVillage(res.village);
    setNotice('Upgrade marked completed.');
  };

  const handleCancelUpgrade = (upgradeId: string) => {
    if (!activeVillage) return;
    const ts = Date.now();
    setNow(ts);
    const res = cancelUpgrade(activeVillage, upgradeId, ts, 'manual');
    if (!res.ok) {
      setNotice(res.error);
      return;
    }
    updateActiveVillage(res.village);
    setNotice('Upgrade cancelled and flagged stale.');
  };

  const handleDismissUpgrade = (upgradeId: string) => {
    if (!activeVillage) return;
    updateActiveVillage(dismissUpgrade(activeVillage, upgradeId));
  };

  const handleDeleteVillage = async () => {
    if (!activeVillage) return;
    const label = activeVillage.name ?? activeVillage.id;
    const scope = user ? 'from your account' : 'from this browser';
    if (!window.confirm(`Remove "${label}" ${scope}?`)) return;
    const idToDelete = activeVillage.id;
    setStore((prev) => removeVillage(prev, idToDelete));
    setTargetHallOverride(null);

    if (user) {
      setSyncState('saving');
      try {
        await deleteServerVillage(idToDelete);
        setSyncState('saved');
      } catch (err) {
        setSyncState('error');
        setNotice(err instanceof ApiError ? err.message : `Failed to delete ${label} on server.`);
        return;
      }
    }
    setNotice(`Removed ${label}.`);
  };

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const userInitial = (user?.displayName || user?.email || '?').charAt(0).toUpperCase();

  // Read-only shared layout (/share/layout/:token) or shared village (/share/:token)
  if (shareRoute) {
    if (shareRoute.kind === 'layout') {
      return (
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-[#090d16] text-xs font-semibold text-slate-300">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-amber-400" />
              Loading 3D layout…
            </div>
          }
        >
          <SharedLayoutView
            token={shareRoute.value}
            dataset={gameData.dataset}
            combat={bundledCombatDataset}
            onBack={handleExitShareView}
          />
        </Suspense>
      );
    }
    return (
      <SharedVillageView
        route={shareRoute}
        dataset={gameData.dataset}
        discountConfig={gameData.discountConfig}
        datasetSource={gameData.source}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onTrackOwn={handleExitShareView}
      />
    );
  }

  // Standalone 3D Isometric Base Builder Studio (completely separate from Tracker!)
  if (studioOpen) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#090d16] text-xs font-semibold text-slate-300">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-amber-400" />
            Launching 3D Base Studio…
          </div>
        }
      >
        <IsometricBaseStudio
          village={activeVillage}
          dataset={gameData.dataset}
          combat={bundledCombatDataset}
          isSignedIn={Boolean(user)}
          activeScenery={sceneries[theme]}
          onSelectScenery={handleSelectScenery}
          onExit={handleExitBaseStudio}
          onNotice={setNotice}
        />
      </Suspense>
    );
  }

  const homeActiveTimers = activeVillage
    ? activeVillage.upgrades.filter((u) => u.village === 'home' && u.status === 'in_progress').length
    : 0;
  const builderActiveTimers = activeVillage
    ? activeVillage.upgrades.filter(
        (u) => u.village === 'builderBase' && u.status === 'in_progress',
      ).length
    : 0;

  return (
    <div className="hearth-backdrop flex min-h-dvh flex-col">
      <div ref={scrollProgressRef} className="scroll-progress" aria-hidden="true" />
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Top navigation bar — clean single row: Brand + Tour (left), Dashboard, Resync, Burger Menu (right) */}
      <header className="pt-safe sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                if (activeVillage) setShowLanding((v) => !v);
              }}
              className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-xl text-left focus-visible:outline-none"
              aria-label={activeVillage ? 'Toggle EiClash home' : 'EiClash home'}
            >
              <GameAsset
                src={BRAND_ICON_URL}
                alt="EiClash Healer Squad icon"
                width={40}
                height={40}
                category="troop"
                pedestal
                priority
                decorative
              />
              <div className="min-w-0">
                <h1 className="truncate font-display text-base font-bold leading-tight tracking-wide text-[var(--text-primary)] sm:text-lg">
                  EiClash
                </h1>
                <p className="hidden truncate text-[11px] text-[var(--text-muted)] sm:block">
                  Clash of Clans companion
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                handleStartTour();
              }}
              className="press-scale inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-gold)] hover:text-[var(--accent-gold-text)] sm:min-h-[36px] sm:px-3"
              title="Start interactive tour"
            >
              <Compass className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
              <span>Tour</span>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Dashboard shortcut */}
            {activeVillage && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setShowLanding(false);
                }}
                aria-current={!showLanding ? 'page' : undefined}
                className={`press-scale inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors sm:min-h-[38px] ${
                  !showLanding
                    ? 'border-[var(--border-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Dashboard</span>
              </button>
            )}

            {/* Resync / Re-import pill */}
            {activeVillage && (
              <div
                data-tour="import"
                className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-2 py-1 text-xs sm:min-h-[38px] sm:px-2.5 ${
                  isSyncStale || hasProbablyFinished
                    ? 'border-[var(--status-warning)]/55 bg-[var(--status-warning)]/12 text-[var(--status-warning-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                <span className="hidden tabular-nums md:inline">
                  Synced {formatRelativeTime(activeVillage.importedAt, now)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setModalMode('reimport');
                  }}
                  className="press-scale inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg bg-[var(--accent-gold)] px-2.5 py-1 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Resync</span>
                </button>
              </div>
            )}

            {/* Burger menu containing village switcher, share, guide, tour, alerts, theme & account */}
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                className="press-scale relative inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors hover:border-[var(--border-accent)] hover:bg-[var(--bg-surface-raised)] sm:h-[38px] sm:w-[38px]"
              >
                {menuOpen ? (
                  <X className="h-4.5 w-4.5" aria-hidden="true" />
                ) : (
                  <Menu className="h-4.5 w-4.5" aria-hidden="true" />
                )}
                {!menuOpen && (alertsActive || syncState === 'error') && (
                  <span
                    className={`absolute top-1.5 right-1.5 h-2 w-2 rounded-full ring-2 ring-[var(--bg-surface)] ${
                      syncState === 'error' ? 'bg-[var(--status-danger)]' : 'bg-[var(--accent-api)]'
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="panel-enter absolute right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] origin-top-right divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl shadow-black/40"
                >
                  {/* Village switcher section */}
                  {activeVillage && (
                    <div className="p-3">
                      <div className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                        Active village
                      </div>
                      <div className="flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-well)] px-2.5 py-1.5">
                        <select
                          aria-label="Select village"
                          value={activeVillage.id}
                          onChange={(e) => {
                            setStore((prev) => ({ ...prev, activeVillageId: e.target.value }));
                            setTargetHallOverride(null);
                            setApiSyncError(null);
                            setShowLanding(false);
                            setMenuOpen(false);
                          }}
                          className="min-w-0 flex-1 cursor-pointer truncate bg-transparent text-xs font-semibold text-[var(--text-primary)] focus:outline-none"
                        >
                          {villagesList.map((v) => (
                            <option
                              key={v.id}
                              value={v.id}
                              className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                            >
                              {v.name ?? v.tag ?? v.id} (TH{v.townHall.value})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            setModalMode('add');
                          }}
                          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--accent-gold-text)]"
                          title="Add another village"
                          aria-label="Add another village"
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            void handleDeleteVillage();
                          }}
                          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--status-danger-text)]"
                          title="Remove current village"
                          aria-label="Remove current village"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Quick navigation & tools */}
                  <div className="space-y-0.5 p-2">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleOpenBaseStudio}
                      className="flex min-h-[40px] w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-raised)]"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Grid3X3 className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                        <span>3D Base Builder</span>
                      </span>
                      <span className="rounded-md bg-[var(--accent-primary-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-primary-text)]">
                        Studio
                      </span>
                    </button>

                    {activeVillage && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          setShowLanding(false);
                          handleSwitchVillageType('builderBase');
                        }}
                        className="flex min-h-[40px] w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-raised)]"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <GameAsset
                            src={getBuilderHallAssetUrl(activeVillage.builderHall?.value ?? 1)}
                            alt=""
                            width={18}
                            height={18}
                            category="townhall"
                            decorative
                          />
                          <span>Builder Base</span>
                        </span>
                        <span className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                          {hasBuilderBase && activeVillage.builderHall
                            ? `BH${activeVillage.builderHall.value}`
                            : 'Setup'}
                        </span>
                      </button>
                    )}

                    {activeVillage && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          setShowLanding((v) => !v);
                        }}
                        className="flex min-h-[40px] w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-raised)]"
                      >
                        <BookOpen className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
                        <span>{showLanding ? 'Back to dashboard' : 'Home guide'}</span>
                      </button>
                    )}

                    {activeVillage && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          setShareModalOpen(true);
                        }}
                        className="flex min-h-[40px] w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-raised)]"
                      >
                        <Share2 className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
                        <span>Share progress link</span>
                      </button>
                    )}

                    {activeVillage && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          setAutoSyncModalOpen(true);
                        }}
                        className="flex min-h-[40px] w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-raised)]"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Zap className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
                          <span>Auto-Sync &amp; Shortcuts</span>
                        </span>
                        {autoSyncPrefs.autoApiSync && (
                          <span className="rounded-full bg-[var(--status-success)]/15 px-2 py-0.5 text-[10px] font-semibold text-[var(--status-success-text)]">
                            On
                          </span>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setNotificationsOpen(true);
                      }}
                      className="flex min-h-[40px] w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-raised)]"
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Bell className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                        <span>Upgrade alerts</span>
                      </span>
                      {alertsActive && (
                        <span className="rounded-full bg-[var(--accent-api-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-api-text)]">
                          On
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        handleStartTour();
                      }}
                      className="flex min-h-[40px] w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-raised)]"
                    >
                      <Compass className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
                      <span>Interactive tour</span>
                    </button>
                  </div>

                  {/* Appearance: Theme + Official Scenery Picker */}
                  <div className="space-y-3 px-3 py-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[var(--text-secondary)]">Theme</span>
                      <ThemeToggle theme={theme} onToggle={handleToggleTheme} />
                    </div>
                    <SceneryPicker
                      theme={theme}
                      activeScenery={sceneries[theme]}
                      onSelect={handleSelectScenery}
                    />
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div>
                        <span className="text-xs font-medium text-[var(--text-secondary)]">
                          Performance
                        </span>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {resolvedPerf === 'lite' ? 'Lite (low-spec)' : 'Full visuals'}
                        </div>
                      </div>
                      <div
                        role="radiogroup"
                        aria-label="Performance mode"
                        className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-well)] p-0.5 text-[11px] font-semibold"
                      >
                        {(['auto', 'lite', 'full'] as PerfModePreference[]).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            role="radio"
                            aria-checked={perfPref === mode}
                            onClick={() => handleChangePerfPref(mode)}
                            className={`cursor-pointer rounded-md px-2 py-0.5 capitalize transition-colors ${
                              perfPref === mode
                                ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Account section */}
                  <div className="p-3">
                    {user ? (
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-gold-soft)] font-display text-xs font-bold text-[var(--accent-gold-text)] ring-1 ring-[var(--border-gold)]"
                            aria-hidden="true"
                          >
                            {userInitial}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                              {user.displayName || user.email}
                            </div>
                            <div className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                              {syncState === 'saving' ? (
                                <>
                                  <Loader2 className="h-3 w-3 animate-spin text-[var(--accent-gold)]" />
                                  <span>Saving…</span>
                                </>
                              ) : syncState === 'error' ? (
                                <>
                                  <CloudOff className="h-3 w-3 text-[var(--status-danger-text)]" />
                                  <span>Sync error</span>
                                </>
                              ) : (
                                <>
                                  <Cloud className="h-3 w-3 text-[var(--status-success-text)]" />
                                  <span>Account synced</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            void handleSignOut();
                          }}
                          className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-well)] px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--status-danger)]/50 hover:text-[var(--status-danger-text)]"
                        >
                          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Sign out</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setAuthModalOpen(true);
                        }}
                        disabled={!authChecked && false}
                        className="flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent-gold-text)] transition-colors hover:bg-[var(--accent-gold)] hover:text-[var(--text-on-accent)]"
                      >
                        <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Sign in / Create account</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
        {notice && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-4 py-2.5 text-sm text-[var(--accent-gold-text)]"
          >
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{notice}</span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {undoAutoAdvance && (
                <button
                  type="button"
                  onClick={handleUndoAutoAdvance}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--border-gold)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-surface-raised)]"
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Undo
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setUndoAutoAdvance(null);
                }}
                className="cursor-pointer rounded-md px-2 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-raised)]"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Phase 1 localStorage -> Account migration banner */}
        {user && !migrationDismissed && pendingMigration.length > 0 && (
          <div className="mb-5">
            <MigrationBanner
              pending={pendingMigration}
              migrating={migrating}
              onMigrate={() => void handleMigrateLocal()}
              onDismiss={() => setMigrationDismissed(true)}
            />
          </div>
        )}

        {!activeVillage || !homeProgress || showLanding ? (
          <LandingPage
            dataset={gameData.dataset}
            idMap={gameData.idMap}
            isSignedIn={Boolean(user)}
            activeVillage={activeVillage}
            homeProgress={homeProgress}
            builderBaseProgress={builderBaseProgress}
            hasBuilderBase={hasBuilderBase}
            onImport={handleImport}
            onStartTour={handleStartTour}
            onOpenBaseBuilder={handleOpenBaseStudio}
            onOpenDashboard={(vt) => {
              if (vt) handleSwitchVillageType(vt);
              setShowLanding(false);
            }}
          />
        ) : (
          <div className="space-y-6">
            {/* Stale-data inactivity & finished-timer nudge banner */}
            {staleNudgeVisible && staleEval && (
              <div
                className={`flex flex-col gap-3 rounded-2xl border px-4 py-3.5 text-sm sm:flex-row sm:items-center sm:justify-between ${
                  staleEval.severity === 'stale'
                    ? 'border-[var(--status-danger)]/50 bg-[var(--status-danger)]/10 text-[var(--status-danger-text)]'
                    : 'border-[var(--status-warning)]/45 bg-[var(--status-warning)]/12 text-[var(--status-warning-text)]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {staleEval.severity === 'stale' ? (
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-danger)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]"
                      aria-hidden="true"
                    />
                  )}
                  <div>
                    <div className="font-display font-bold">{staleEval.headline}</div>
                    <p className="mt-0.5 text-xs opacity-90">{staleEval.detail}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={handleDismissStaleNudge}
                    className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-current/25 bg-[var(--bg-surface)]/70 px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-[var(--bg-surface)] sm:min-h-[36px]"
                  >
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Remind me tomorrow
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalMode('reimport')}
                    className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors sm:min-h-[36px] ${
                      staleEval.severity === 'stale'
                        ? 'bg-[var(--status-danger)] hover:opacity-90'
                        : 'bg-[var(--status-warning)] hover:bg-[var(--status-warning-hover)]'
                    }`}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Re-import now
                  </button>
                </div>
              </div>
            )}

            {/* Home Village <-> Builder Base segmented toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Switch between Home Village and Builder Base"
                className="inline-flex rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-[var(--shadow-card)]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={villageType === 'home'}
                  onClick={() => handleSwitchVillageType('home')}
                  className={`inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors sm:min-h-[38px] ${
                    villageType === 'home'
                      ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <GameAsset
                    src={getTownHallAssetUrl(activeVillage.townHall.value)}
                    alt=""
                    width={24}
                    height={24}
                    category="townhall"
                    decorative
                  />
                  <span>Home Village</span>
                  <span className="opacity-85 tabular-nums">
                    TH{activeVillage.townHall.value} · {formatPercent(homeProgress.percent)}
                  </span>
                  {homeActiveTimers > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold tabular-nums ${
                        villageType === 'home'
                          ? 'bg-black/20 text-[var(--text-on-accent)]'
                          : 'bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)]'
                      }`}
                    >
                      {homeActiveTimers}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={villageType === 'builderBase'}
                  onClick={() => handleSwitchVillageType('builderBase')}
                  className={`inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors sm:min-h-[38px] ${
                    villageType === 'builderBase'
                      ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <GameAsset
                    src={getBuilderHallAssetUrl(activeVillage.builderHall?.value ?? 1)}
                    alt=""
                    width={24}
                    height={24}
                    category="townhall"
                    decorative
                  />
                  <span>Builder Base</span>
                  <span className="opacity-85 tabular-nums">
                    {hasBuilderBase && builderBaseProgress
                      ? `BH${activeVillage.builderHall?.value ?? 1} · ${formatPercent(builderBaseProgress.percent)}`
                      : 'Not unlocked'}
                  </span>
                  {builderActiveTimers > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold tabular-nums ${
                        villageType === 'builderBase'
                          ? 'bg-black/20 text-[var(--text-on-accent)]'
                          : 'bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)]'
                      }`}
                    >
                      {builderActiveTimers}
                    </span>
                  )}
                </button>
              </div>

              {/* Dashboard workspace mode toggle */}
              <div
                role="tablist"
                aria-label="Dashboard workspace view"
                className="inline-flex flex-wrap gap-0.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-[var(--shadow-card)]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={dashboardTab === 'tracker'}
                  onClick={() => setDashboardTab('tracker')}
                  className={`inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors sm:min-h-[38px] ${
                    dashboardTab === 'tracker'
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tracker</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={dashboardTab === 'planner'}
                  onClick={() => setDashboardTab('planner')}
                  className={`inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors sm:min-h-[38px] ${
                    dashboardTab === 'planner'
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Custom Planner</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={dashboardTab === 'advisor'}
                  onClick={() => setDashboardTab('advisor')}
                  className={`inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors sm:min-h-[38px] ${
                    dashboardTab === 'advisor'
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Advisor &amp; Magic Items</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={dashboardTab === 'account'}
                  onClick={() => setDashboardTab('account')}
                  className={`inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors sm:min-h-[38px] ${
                    dashboardTab === 'account'
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Rank &amp; Loadout</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={dashboardTab === 'army'}
                  onClick={() => setDashboardTab('army')}
                  className={`inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors sm:min-h-[38px] ${
                    dashboardTab === 'army'
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Army Composer</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={dashboardTab === 'clan'}
                  onClick={() => setDashboardTab('clan')}
                  className={`inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors sm:min-h-[38px] ${
                    dashboardTab === 'clan'
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clan &amp; War</span>
                </button>
              </div>
            </div>

            {villageType === 'builderBase' && (!hasBuilderBase || !progress) ? (
              <section
                aria-label="Builder Base section"
                className="flex flex-col items-center gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-10 text-center shadow-[var(--shadow-card)]"
              >
                <GameAsset
                  src={getBuilderHallAssetUrl(1)}
                  alt="Builder Hall"
                  width={72}
                  height={72}
                  category="townhall"
                  heroPedestal
                />
                <div className="max-w-md space-y-1.5">
                  <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                    No Builder Base data in this export yet
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] sm:text-sm">
                    Builder Base unlocks at Town Hall 4 and is included automatically in your
                    in-game JSON export (<code>buildings2</code>, <code>units2</code>,{' '}
                    <code>heroes2</code>). Re-import once unlocked to track Builder Hall, Star Lab,
                    Battle Machine, Battle Copter, and Builder Base timers.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalMode('reimport')}
                  className="press-scale inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-[var(--accent-gold)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-gold-hover)]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Re-import village export
                </button>
              </section>
            ) : progress ? (
              <>
                <ProgressOverview
                  progress={progress}
                  maxHall={
                    villageType === 'builderBase'
                      ? gameData.dataset.maxHall.builderBase
                      : gameData.dataset.maxHall.home
                  }
                  selectedHall={selectedHall}
                  onSelectHall={setTargetHallOverride}
                  selectedCategory={selectedCategory}
                  onSelectCategory={(cat) => setSelectedCategory(cat)}
                />

                {villageType === 'builderBase' && (
                  <Suspense fallback={<LazyPanelFallback label="Loading B.O.B checklist…" />}>
                    <BobChecklist village={activeVillage} dataset={gameData.dataset} />
                  </Suspense>
                )}

                {dashboardTab === 'planner' ? (
                  <Suspense fallback={<LazyPanelFallback label="Loading Custom Planner…" />}>
                    <CustomPlannerPanel
                      village={activeVillage}
                      dataset={gameData.dataset}
                      discounts={gameData.discountConfig}
                      discountSelection={activeDiscounts}
                      villageType={villageType}
                      now={now}
                      onNotice={setNotice}
                    />
                  </Suspense>
                ) : dashboardTab === 'clan' ? (
                  <Suspense fallback={<LazyPanelFallback label="Loading Clan & War Hub…" />}>
                    <ClanHub village={activeVillage} />
                  </Suspense>
                ) : dashboardTab === 'army' ? (
                  <Suspense fallback={<LazyPanelFallback label="Loading Army Composer…" />}>
                    <ArmyComposer village={activeVillage} onNotice={setNotice} />
                  </Suspense>
                ) : dashboardTab === 'account' ? (
                  <Suspense fallback={<LazyPanelFallback label="Loading Rank & Loadout…" />}>
                    <AccountStatsPanel
                      village={activeVillage}
                      isSignedIn={Boolean(user)}
                      now={now}
                      syncing={apiSyncing}
                      onSyncFromApi={() => void handleSyncFromApi()}
                      onOpenAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                ) : dashboardTab === 'advisor' ? (
                  <Suspense fallback={<LazyPanelFallback label="Loading Advisors…" />}>
                    <UpgradeAdvisor
                      village={activeVillage}
                      progress={progress}
                      dataset={gameData.dataset}
                      discounts={gameData.discountConfig}
                      discountSelection={activeDiscounts}
                      villageType={villageType}
                      now={now}
                      onStartUpgrade={handleStartUpgrade}
                    />

                    <MagicItemAdvisor
                      village={activeVillage}
                      progress={progress}
                      dataset={gameData.dataset}
                      discounts={gameData.discountConfig}
                      discountSelection={activeDiscounts}
                      villageType={villageType}
                      now={now}
                    />

                    {villageType === 'home' && (
                      <OreAndCwlPanel
                        village={activeVillage}
                        progress={progress}
                        dataset={gameData.dataset}
                        discounts={gameData.discountConfig}
                        discountSelection={activeDiscounts}
                        now={now}
                      />
                    )}
                  </Suspense>
                ) : (
                  <>
                    <ApiSyncBar
                      village={activeVillage as ApiSyncedVillage}
                      now={now}
                      isSignedIn={Boolean(user)}
                      syncStatus={syncStatus}
                      serverOffline={serverOffline}
                      syncing={apiSyncing}
                      savingTag={savingTag}
                      cacheExpiresAt={syncCacheUntil[activeVillage.id] ?? null}
                      syncError={apiSyncError}
                      autoApiSyncEnabled={autoSyncPrefs.autoApiSync}
                      onSaveTag={handleSaveTag}
                      onSyncFromApi={() => void handleSyncFromApi()}
                      onReimport={() => setModalMode('reimport')}
                      onClipboardSync={() => void handleClipboardSync()}
                      onOpenAutoSync={() => setAutoSyncModalOpen(true)}
                      onOpenAuth={() => setAuthModalOpen(true)}
                    />

                    <DiscountBar
                      config={gameData.discountConfig}
                      selection={activeDiscounts}
                      villageType={villageType}
                      onChange={handleDiscountChange}
                    />

                    {villageType === 'home' && (
                      <HelperHutBar
                        helpers={progress.helpers}
                        onChangeLevel={handleSetHelperLevel}
                        upgrades={activeVillage.upgrades}
                        dataset={gameData.dataset}
                        assignments={activeVillage.helperAssignments}
                        onAssignHelper={handleAssignHelper}
                      />
                    )}

                    <ActiveTimers
                      upgrades={activeVillage.upgrades}
                      dataset={gameData.dataset}
                      now={now}
                      village={activeVillage}
                      villageType={villageType}
                      helpers={progress.helpers}
                      helperAssignments={activeVillage.helperAssignments}
                      applyHelperSpeedup={autoSyncPrefs.helperSpeedupTimers}
                      onComplete={handleCompleteUpgrade}
                      onCompleteAllFinished={handleCompleteAllFinished}
                      onCancel={handleCancelUpgrade}
                      onDismiss={handleDismissUpgrade}
                      onReimport={() => setModalMode('reimport')}
                    />

                    <TimelinePlanner
                      village={activeVillage}
                      progress={progress}
                      dataset={gameData.dataset}
                      discounts={gameData.discountConfig}
                      discountSelection={activeDiscounts}
                      villageType={villageType}
                      now={now}
                    />

                    <UpgradeBrowser
                      items={progress.items}
                      selectedCategory={selectedCategory}
                      onSelectCategory={setSelectedCategory}
                      onStartUpgrade={handleStartUpgrade}
                      villageGroups={activeVillage.groups}
                      activeUpgrades={activeVillage.upgrades}
                    />
                  </>
                )}
              </>
            ) : null}

            <UnknownIdsPanel
              unknownIds={activeVillage.unknownIds}
              warnings={activeVillage.warnings}
            />
          </div>
        )}
      </main>

      <Footer
        dataset={gameData.dataset}
        discounts={gameData.discountConfig}
        datasetSource={gameData.source}
        hasMobileNav={Boolean(activeVillage && progress && !showLanding)}
      />

      {activeVillage && progress && !showLanding && (
        <MobileBottomNav
          activeTimersCount={
            villageType === 'builderBase' ? builderActiveTimers : homeActiveTimers
          }
          alertsActive={alertsActive}
          onOpenAlerts={() => setNotificationsOpen(true)}
        />
      )}

      {modalMode && (
        <ImportPanel
          mode={modalMode}
          dataset={gameData.dataset}
          idMap={gameData.idMap}
          isSignedIn={Boolean(user)}
          targetVillage={activeVillage ?? undefined}
          onImport={handleImport}
          onClose={() => setModalMode(null)}
        />
      )}

      {authModalOpen && (
        <AuthModal
          onSuccess={(u, m) => void handleAuthSuccess(u, m)}
          onClose={() => setAuthModalOpen(false)}
        />
      )}

      {autoSyncModalOpen && activeVillage && (
        <Suspense fallback={null}>
          <AutoSyncModal
            village={activeVillage}
            isSignedIn={Boolean(user)}
            now={now}
            prefs={autoSyncPrefs}
            onChangePrefs={handleChangeAutoSyncPrefs}
            onClipboardSync={() => void handleClipboardSync()}
            onOpenAuth={() => setAuthModalOpen(true)}
            onClose={() => setAutoSyncModalOpen(false)}
          />
        </Suspense>
      )}

      {notificationsOpen && (
        <Suspense fallback={null}>
          <NotificationsModal
            isSignedIn={Boolean(user)}
            userEmail={user?.email}
            now={now}
            onClose={() => setNotificationsOpen(false)}
            onOpenAuth={() => setAuthModalOpen(true)}
            onActiveChange={setAlertsActive}
          />
        </Suspense>
      )}

      {shareModalOpen && activeVillage && (
        <Suspense fallback={null}>
          <ShareModal
            village={activeVillage}
            discounts={activeDiscounts}
            isSignedIn={Boolean(user)}
            onClose={() => setShareModalOpen(false)}
          />
        </Suspense>
      )}

      {tourOpen && (
        <Suspense fallback={null}>
          <InteractiveTutorial onClose={handleCloseTour} />
        </Suspense>
      )}

      <Suspense fallback={null}>
        <VillagEirChat
          hasMobileNav={Boolean(activeVillage && progress && !showLanding)}
          villageContext={
            activeVillage
              ? {
                  townHall: activeVillage.townHall.value,
                  builderHall: activeVillage.builderHall?.value,
                  percent: homeProgress?.percent,
                  activeTimers: homeActiveTimers + builderActiveTimers,
                  leagueTierName: activeVillage.playerProfile?.leagueTier?.name,
                  legacyLeagueName: activeVillage.playerProfile?.league?.name,
                  trophies: activeVillage.playerProfile?.trophies,
                  warStars: activeVillage.playerProfile?.warStars,
                  builderCount: countBuilders(activeVillage, 'home'),
                  heroesSummary: activeVillage.groups
                    .filter((g) => g.village === 'home' && getItem(gameData.dataset, g.itemId)?.category === 'hero')
                    .map((g) => `${getItem(gameData.dataset, g.itemId)?.name ?? 'Hero'} ${g.level.value}`)
                    .slice(0, 5)
                    .join(', '),
                }
              : undefined
          }
        />
      </Suspense>
    </div>
  );
}
