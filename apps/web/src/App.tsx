import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Plus,
  RefreshCw,
  Shield,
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
import { dataset, discountConfig } from './data';
import {
  loadStore,
  removeVillage,
  saveStore,
  updateDiscountSelection,
  upsertVillage,
  type LocalStoreState,
} from './storage';
import { ImportPanel } from './components/ImportModal';
import { ProgressOverview } from './components/ProgressOverview';
import { DiscountBar } from './components/DiscountBar';
import { ActiveTimers } from './components/ActiveTimers';
import { UpgradeBrowser } from './components/UpgradeBrowser';
import { UnknownIdsPanel } from './components/UnknownIdsPanel';
import { Footer } from './components/Footer';

const STALE_SYNC_THRESHOLD_MS = 24 * 60 * 60 * 1000;

export default function App() {
  const [boot] = useState(() => loadStore());
  const [store, setStore] = useState<LocalStoreState>(boot.state);
  const [now, setNow] = useState(() => Date.now());
  const [modalMode, setModalMode] = useState<'reimport' | 'add' | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<Category | 'all'>('all');
  const [targetHallOverride, setTargetHallOverride] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(boot.recoveredFromError ?? null);

  // Live 1-second clock for countdown timers and "last synced X ago"
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Persist to localStorage on every store change
  useEffect(() => {
    saveStore(store);
  }, [store]);

  // Auto-dismiss transient toast notices after 5s
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(id);
  }, [notice]);

  const villagesList = useMemo(() => Object.values(store.villages), [store.villages]);
  const activeVillage: Village | null =
    store.activeVillageId ? (store.villages[store.activeVillageId] ?? null) : null;

  const activeDiscounts: DiscountSelection = activeVillage
    ? (store.discounts[activeVillage.id] ?? {})
    : {};

  const selectedHall =
    targetHallOverride ?? activeVillage?.townHall.value ?? 1;

  const progress = useMemo(() => {
    if (!activeVillage) return null;
    return calculateProgress(activeVillage, {
      dataset,
      discounts: discountConfig,
      discountSelection: activeDiscounts,
      now,
      villageType: 'home',
      targetHall: selectedHall,
    });
  }, [activeVillage, activeDiscounts, now, selectedHall]);

  const hasProbablyFinished = useMemo(() => {
    if (!activeVillage) return false;
    return activeVillage.upgrades.some((u) => upgradeStatus(u, now) === 'probably_finished');
  }, [activeVillage, now]);

  const isSyncStale = activeVillage ? now - activeVillage.importedAt > STALE_SYNC_THRESHOLD_MS : false;

  const handleImport = (incoming: Village, mode: 'onboarding' | 'reimport' | 'add') => {
    const currentNow = Date.now();
    setNow(currentNow);
    const existing =
      mode === 'reimport' && activeVillage
        ? activeVillage
        : store.villages[incoming.id];

    if (existing) {
      const { village: reconciled, changes } = reconcileReimport(existing, incoming, currentNow);
      const confirmed = changes.filter((c) => c.result === 'confirmed_finished').length;
      const stale = changes.filter((c) => c.result === 'stale').length;
      setStore((prev) => upsertVillage(prev, reconciled));
      setTargetHallOverride(null);
      setModalMode(null);
      const summaryParts = ['Village updated from export'];
      if (confirmed > 0) summaryParts.push(`${confirmed} finished`);
      if (stale > 0) summaryParts.push(`${stale} cancelled/stale`);
      setNotice(summaryParts.join(' · '));
      return;
    }

    setStore((prev) => upsertVillage(prev, incoming));
    setTargetHallOverride(null);
    setModalMode(null);
    setNotice(`Imported ${incoming.name ?? incoming.id} (TH${incoming.townHall.value})`);
  };

  const updateActiveVillage = (next: Village) => {
    setStore((prev) => upsertVillage(prev, next));
  };

  const handleStartUpgrade = (groupUid: string, itemId: number, instant: boolean) => {
    if (!activeVillage) return;
    const item = getItem(dataset, itemId);
    const mult = item
      ? getItemMultipliers(discountConfig, activeDiscounts, item)
      : { cost: 1, time: 1 };
    const ts = Date.now();
    setNow(ts);

    const started = startUpgrade(activeVillage, dataset, {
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
    setNotice(`Started ${item?.name ?? 'item'} Lv ${started.upgrade.fromLevel} → ${started.upgrade.toLevel}`);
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

  const handleDeleteVillage = () => {
    if (!activeVillage) return;
    const label = activeVillage.name ?? activeVillage.id;
    if (!window.confirm(`Remove "${label}" from this browser?`)) return;
    setStore((prev) => removeVillage(prev, activeVillage.id));
    setTargetHallOverride(null);
    setNotice(`Removed ${label}.`);
  };

  return (
    <div className="hearth-backdrop flex min-h-screen flex-col">
      {/* Top navigation bar */}
      <header className="sticky top-0 z-30 border-b border-[#38312B] bg-[#161311]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E8AA2C]/40 bg-[#E8AA2C]/15 text-[#E8AA2C]">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-base font-bold leading-tight text-[#F4EFE7] sm:text-lg">
                EiClashTracker
              </h1>
              <p className="text-[11px] text-[#9E9386]">Clash of Clans upgrade tracker</p>
            </div>
          </div>

          {activeVillage && (
            <div className="flex flex-wrap items-center gap-2">
              {/* Multi-village switcher */}
              <div className="flex items-center gap-1 rounded-lg border border-[#38312B] bg-[#211D19] px-2 py-1">
                <select
                  aria-label="Select village"
                  value={activeVillage.id}
                  onChange={(e) => {
                    setStore((prev) => ({ ...prev, activeVillageId: e.target.value }));
                    setTargetHallOverride(null);
                  }}
                  className="max-w-[160px] truncate bg-transparent text-xs font-medium text-[#F4EFE7] focus:outline-none sm:max-w-[220px]"
                >
                  {villagesList.map((v) => (
                    <option key={v.id} value={v.id} className="bg-[#211D19] text-[#F4EFE7]">
                      {v.name ?? v.tag ?? v.id} (TH{v.townHall.value})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setModalMode('add')}
                  className="rounded p-1 text-[#B5AA9C] hover:bg-[#2A2520] hover:text-[#E8AA2C]"
                  title="Add another village"
                  aria-label="Add another village"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDeleteVillage}
                  className="rounded p-1 text-[#8E8478] hover:bg-[#2A2520] hover:text-[#FF8A8A]"
                  title="Remove current village"
                  aria-label="Remove current village"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Last synced indicator + re-import prompt */}
              <div
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-1 text-xs ${
                  isSyncStale || hasProbablyFinished
                    ? 'border-[#F28C28]/50 bg-[#F28C28]/12 text-[#F9BA7A]'
                    : 'border-[#38312B] bg-[#211D19] text-[#B5AA9C]'
                }`}
              >
                <span className="tabular-nums">
                  Last synced {formatRelativeTime(activeVillage.importedAt, now)}
                </span>
                <button
                  type="button"
                  onClick={() => setModalMode('reimport')}
                  className="inline-flex items-center gap-1 rounded bg-[#E8AA2C] px-2 py-0.5 text-xs font-semibold text-[#161311] hover:bg-[#F2BA43]"
                >
                  <RefreshCw className="h-3 w-3" />
                  Re-import
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Main content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
        {notice && (
          <div
            role="status"
            className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-[#E8AA2C]/40 bg-[#E8AA2C]/10 px-4 py-2.5 text-sm text-[#F5CC6E]"
          >
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs text-[#D6CEC2] hover:text-[#F4EFE7]"
            >
              Dismiss
            </button>
          </div>
        )}

        {!activeVillage || !progress ? (
          <div className="py-4 sm:py-10">
            <ImportPanel mode="onboarding" onImport={handleImport} />
          </div>
        ) : (
          <div className="space-y-6">
            {/* Re-import nudge banner when export is old or timers finished */}
            {(isSyncStale || hasProbablyFinished) && (
              <div className="flex flex-col gap-2.5 rounded-xl border border-[#F28C28]/40 bg-[#F28C28]/10 px-4 py-3 text-sm text-[#F9BA7A] sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F28C28]" />
                  <span>
                    {hasProbablyFinished
                      ? 'One or more timers have passed their end time. Confirm them below or paste a fresh export to sync.'
                      : `Your village export was imported ${formatRelativeTime(activeVillage.importedAt, now)}. Re-import from the game to keep building levels and timers accurate.`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setModalMode('reimport')}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-lg bg-[#F28C28] px-3 py-1.5 text-xs font-semibold text-[#161311] hover:bg-[#F59D45] sm:self-auto"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Paste new export
                </button>
              </div>
            )}

            <ProgressOverview
              progress={progress}
              maxHall={dataset.maxHall.home}
              selectedHall={selectedHall}
              onSelectHall={setTargetHallOverride}
              selectedCategory={selectedCategory}
              onSelectCategory={(cat) => setSelectedCategory(cat)}
            />

            <DiscountBar
              config={discountConfig}
              selection={activeDiscounts}
              onChange={(sel) =>
                setStore((prev) => updateDiscountSelection(prev, activeVillage.id, sel))
              }
            />

            <ActiveTimers
              upgrades={activeVillage.upgrades}
              dataset={dataset}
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

      <Footer dataset={dataset} discounts={discountConfig} />

      {modalMode && (
        <ImportPanel
          mode={modalMode}
          targetVillage={activeVillage ?? undefined}
          onImport={handleImport}
          onClose={() => setModalMode(null)}
        />
      )}
    </div>
  );
}
