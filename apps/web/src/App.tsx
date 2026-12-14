import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Cloud,
  CloudOff,
  Loader2,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  calculateProgress,
  cancelUpgrade,
  completeUpgrade,
  dismissUpgrade,
  formatRelativeTime,
  getItem,
  getItemMultipliers,
  reconcileReimport,
  startUpgrade,
  upgradeStatus,
  type Category,
  type DiscountSelection,
  type Village,
} from '@eiclashtracker/core';
import {
  ApiError,
  buildStoreFromServerRecords,
  deleteServerVillage,
  fetchCurrentUser,
  fetchServerVillages,
  findLocalVillagesToMigrate,
  loadGameDataWithFallback,
  logoutAccount,
  migrateLocalVillages,
  saveServerVillage,
  type ApiUser,
  type DatasetSource,
  type MigratePayloadItem,
} from './api';
import { getTownHallAssetUrl } from './assets';
import {
  dataset as bundledDataset,
  discountConfig as bundledDiscountConfig,
  idMap as bundledIdMap,
} from './data';
import {
  loadStore,
  removeVillage,
  saveStore,
  updateDiscountSelection,
  upsertVillage,
  type LocalStoreState,
} from './storage';
import { ActiveTimers } from './components/ActiveTimers';
import { AuthModal } from './components/AuthModal';
import { DiscountBar } from './components/DiscountBar';
import { Footer } from './components/Footer';
import { GameAsset } from './components/GameAsset';
import { ImportPanel } from './components/ImportModal';
import { MigrationBanner } from './components/MigrationBanner';
import { ProgressOverview } from './components/ProgressOverview';
import { UnknownIdsPanel } from './components/UnknownIdsPanel';
import { UpgradeBrowser } from './components/UpgradeBrowser';

const STALE_SYNC_THRESHOLD_MS = 24 * 60 * 60 * 1000;

type SyncState = 'idle' | 'saving' | 'saved' | 'error';

export default function App() {
  const [boot] = useState(() => loadStore());
  const [store, setStore] = useState<LocalStoreState>(boot.state);
  const [now, setNow] = useState(() => Date.now());
  const [modalMode, setModalMode] = useState<'reimport' | 'add' | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<Category | 'all'>('all');
  const [targetHallOverride, setTargetHallOverride] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(boot.recoveredFromError ?? null);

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

  // Live 1-second clock for countdown timers and "last synced X ago"
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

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
    } catch {
      setSyncState('error');
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetchCurrentUser()
      .then(async (me) => {
        if (!active) return;
        if (me) {
          await hydrateSignedInSession(me);
        }
      })
      .catch(() => {
        // Backend offline — stay cleanly in localStorage guest mode
      })
      .finally(() => {
        if (active) setAuthChecked(true);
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

  // Auto-dismiss transient toast notices after 5s
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(id);
  }, [notice]);

  // Sync a single village + discount selection to the server when signed in
  const syncVillageToServer = useCallback(
    async (village: Village, discounts: DiscountSelection) => {
      if (!userRef.current) return;
      setSyncState('saving');
      try {
        await saveServerVillage(village.id, village, discounts);
        setSyncState('saved');
      } catch (err) {
        setSyncState('error');
        const msg = err instanceof ApiError ? err.message : 'Failed to sync village to server.';
        setNotice(`Sync warning: ${msg}`);
      }
    },
    [],
  );

  const villagesList = useMemo(() => Object.values(store.villages), [store.villages]);
  const activeVillage: Village | null =
    store.activeVillageId ? (store.villages[store.activeVillageId] ?? null) : null;

  const activeDiscounts: DiscountSelection = activeVillage
    ? (store.discounts[activeVillage.id] ?? {})
    : {};

  const selectedHall = targetHallOverride ?? activeVillage?.townHall.value ?? 1;

  const progress = useMemo(() => {
    if (!activeVillage) return null;
    return calculateProgress(activeVillage, {
      dataset: gameData.dataset,
      discounts: gameData.discountConfig,
      discountSelection: activeDiscounts,
      now,
      villageType: 'home',
      targetHall: selectedHall,
    });
  }, [activeVillage, activeDiscounts, gameData.dataset, gameData.discountConfig, now, selectedHall]);

  const hasProbablyFinished = useMemo(() => {
    if (!activeVillage) return false;
    return activeVillage.upgrades.some((u) => upgradeStatus(u, now) === 'probably_finished');
  }, [activeVillage, now]);

  const isSyncStale = activeVillage
    ? now - activeVillage.importedAt > STALE_SYNC_THRESHOLD_MS
    : false;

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
    setStore((prev) => upsertVillage(prev, incoming));
    setTargetHallOverride(null);
    setModalMode(null);
    void syncVillageToServer(incoming, discountsForVillage);
    setNotice(`Imported ${incoming.name ?? incoming.id} (TH${incoming.townHall.value})`);
  };

  const updateActiveVillage = (next: Village) => {
    const discountsForVillage = store.discounts[next.id] ?? {};
    setStore((prev) => upsertVillage(prev, next));
    void syncVillageToServer(next, discountsForVillage);
  };

  const handleDiscountChange = (sel: DiscountSelection) => {
    if (!activeVillage) return;
    setStore((prev) => updateDiscountSelection(prev, activeVillage.id, sel));
    void syncVillageToServer(activeVillage, sel);
  };

  const handleStartUpgrade = (groupUid: string, itemId: number, instant: boolean) => {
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
      timeMultiplier: mult.time,
    });
    if (!started.ok || !started.upgrade) {
      setNotice(started.ok ? 'Could not start upgrade.' : started.error);
      return;
    }

    if (instant) {
      const done = completeUpgrade(started.village, started.upgrade.id, ts, 'manual');
      if (done.ok) {
        updateActiveVillage(done.village);
        setNotice(`Upgraded ${item?.name ?? 'item'} to Lv ${started.upgrade.toLevel}`);
        return;
      }
    }

    updateActiveVillage(started.village);
    setNotice(
      `Started ${item?.name ?? 'item'} Lv ${started.upgrade.fromLevel} → ${started.upgrade.toLevel}`,
    );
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

  const brandHallLevel = activeVillage?.townHall.value ?? 16;
  const userInitial = (user?.displayName || user?.email || '?').charAt(0).toUpperCase();

  return (
    <div className="hearth-backdrop flex min-h-dvh flex-col">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Top navigation bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[#120F0D]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <GameAsset
              src={getTownHallAssetUrl(brandHallLevel)}
              alt="EiClashTracker Town Hall emblem"
              width={40}
              height={40}
              category="townhall"
              pedestal
              priority
              decorative
            />
            <div>
              <h1 className="font-display text-base font-bold leading-tight text-[var(--text-primary)] sm:text-lg">
                EiClashTracker
              </h1>
              <p className="text-[11px] text-[var(--text-muted)]">
                Clash of Clans upgrade tracker
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeVillage && (
              <>
                {/* Multi-village switcher */}
                <div className="flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 sm:min-h-[38px]">
                  <select
                    aria-label="Select village"
                    value={activeVillage.id}
                    onChange={(e) => {
                      setStore((prev) => ({ ...prev, activeVillageId: e.target.value }));
                      setTargetHallOverride(null);
                    }}
                    className="max-w-[140px] cursor-pointer truncate bg-transparent text-xs font-semibold text-[var(--text-primary)] focus:outline-none sm:max-w-[200px]"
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
                    onClick={() => setModalMode('add')}
                    className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--accent-gold-text)] sm:h-7 sm:w-7"
                    title="Add another village"
                    aria-label="Add another village"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteVillage()}
                    className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--status-danger-text)] sm:h-7 sm:w-7"
                    title="Remove current village"
                    aria-label="Remove current village"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Last synced indicator + re-import prompt */}
                <div
                  className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-2.5 py-1 text-xs sm:min-h-[38px] ${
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
                    onClick={() => setModalMode('reimport')}
                    className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg bg-[var(--accent-gold)] px-2.5 py-1 text-xs font-semibold text-[#120f0d] transition-colors hover:bg-[var(--accent-gold-hover)]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Re-import
                  </button>
                </div>
              </>
            )}

            {/* Account pill (Sign in / Signed-in status + Sign out) */}
            {user ? (
              <div className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1 pr-1.5 pl-2 text-xs sm:min-h-[38px]">
                <span
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-gold-soft)] font-display text-xs font-bold text-[var(--accent-gold-text)] ring-1 ring-[var(--border-gold)]"
                  aria-hidden="true"
                >
                  {userInitial}
                </span>
                <span className="max-w-[110px] truncate font-semibold text-[var(--text-primary)] sm:max-w-[140px]">
                  {user.displayName || user.email}
                </span>
                <span
                  className="inline-flex items-center"
                  title={
                    syncState === 'saving'
                      ? 'Saving to account...'
                      : syncState === 'error'
                        ? 'Sync error'
                        : 'Synced to account'
                  }
                >
                  {syncState === 'saving' ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin text-[var(--accent-gold)]"
                      aria-label="Saving"
                    />
                  ) : syncState === 'error' ? (
                    <CloudOff
                      className="h-3.5 w-3.5 text-[var(--status-danger-text)]"
                      aria-label="Sync error"
                    />
                  ) : (
                    <Cloud
                      className="h-3.5 w-3.5 text-[var(--status-success-text)]"
                      aria-label="Synced"
                    />
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--status-danger-text)]"
                  aria-label="Sign out"
                  title="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                disabled={!authChecked && false}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-gold-text)] transition-colors hover:bg-[var(--accent-gold)] hover:text-[#120f0d] sm:min-h-[38px]"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign in</span>
              </button>
            )}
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
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="cursor-pointer rounded-md px-2 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-black/20"
            >
              Dismiss
            </button>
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

        {!activeVillage || !progress ? (
          <div className="py-4 sm:py-10">
            <ImportPanel
              mode="onboarding"
              dataset={gameData.dataset}
              idMap={gameData.idMap}
              isSignedIn={Boolean(user)}
              onImport={handleImport}
            />
          </div>
        ) : (
          <div className="space-y-6">
            {/* Re-import nudge banner when export is old or timers finished */}
            {(isSyncStale || hasProbablyFinished) && (
              <div className="flex flex-col gap-3 rounded-2xl border border-[var(--status-warning)]/45 bg-[var(--status-warning)]/12 px-4 py-3.5 text-sm text-[var(--status-warning-text)] sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]"
                    aria-hidden="true"
                  />
                  <span>
                    {hasProbablyFinished
                      ? 'One or more timers have passed their end time. Confirm them below or paste a fresh export to sync.'
                      : `Your village export was imported ${formatRelativeTime(activeVillage.importedAt, now)}. Re-import from the game to keep building levels and timers accurate.`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setModalMode('reimport')}
                  className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 self-start rounded-xl bg-[var(--status-warning)] px-3.5 py-2 text-xs font-semibold text-[#120f0d] transition-colors hover:bg-[#F59D45] sm:min-h-[36px] sm:self-auto"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Paste new export
                </button>
              </div>
            )}

            <ProgressOverview
              progress={progress}
              maxHall={gameData.dataset.maxHall.home}
              selectedHall={selectedHall}
              onSelectHall={setTargetHallOverride}
              selectedCategory={selectedCategory}
              onSelectCategory={(cat) => setSelectedCategory(cat)}
            />

            <DiscountBar
              config={gameData.discountConfig}
              selection={activeDiscounts}
              onChange={handleDiscountChange}
            />

            <ActiveTimers
              upgrades={activeVillage.upgrades}
              dataset={gameData.dataset}
              now={now}
              onComplete={handleCompleteUpgrade}
              onCancel={handleCancelUpgrade}
              onDismiss={handleDismissUpgrade}
            />

            <UpgradeBrowser
              items={progress.items}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
              onStartUpgrade={handleStartUpgrade}
            />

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
      />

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
    </div>
  );
}
