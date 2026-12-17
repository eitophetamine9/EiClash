import { Minus, Plus, Sparkles } from 'lucide-react';
import {
  BUILDER_APPRENTICE_ID,
  LAB_ASSISTANT_ID,
  getItem,
  type ActiveUpgrade,
  type Dataset,
  type HelperAssignments,
  type HelperBoostInfo,
  type VillageHelpersSummary,
} from '@eiclashtracker/core';
import { getAssetUrlByName } from '../assets';
import { GameAsset } from './GameAsset';

interface HelperHutBarProps {
  helpers: VillageHelpersSummary;
  onChangeLevel: (helperId: number, nextLevel: number) => void;
  upgrades?: ActiveUpgrade[];
  dataset?: Dataset;
  assignments?: HelperAssignments;
  onAssignHelper?: (helperId: number, upgradeId: string | null, recurrent: boolean) => void;
  readOnly?: boolean;
}

function formatSavedHours(dailySavedSec: number): string {
  if (dailySavedSec <= 0) return 'Inactive';
  const hrs = dailySavedSec / 3600;
  return Number.isInteger(hrs) ? `+${hrs}h/day` : `+${hrs.toFixed(1)}h/day`;
}

function sourceLabel(source: HelperBoostInfo['source']): string | null {
  if (source === 'export') return 'from account';
  if (source === 'manual') return 'manual';
  if (source === 'api') return 'synced';
  return null;
}

interface CandidateUpgrade {
  id: string;
  label: string;
}

function HelperControl({
  info,
  roleLabel,
  onChange,
  candidates,
  assignedUpgradeId,
  recurrent,
  onAssign,
  readOnly,
}: {
  info: HelperBoostInfo;
  roleLabel: string;
  onChange: (nextLevel: number) => void;
  candidates: CandidateUpgrade[];
  assignedUpgradeId: string | null;
  recurrent: boolean;
  onAssign?: (upgradeId: string | null, recurrent: boolean) => void;
  readOnly?: boolean;
}) {
  const spriteUrl = getAssetUrlByName('helper', info.name);
  const srcTag = sourceLabel(info.source);
  const active = info.level > 0;
  const maxSelectable = Math.max(info.absoluteMax, info.level, 1);
  const levelOptions = Array.from({ length: maxSelectable + 1 }, (_, i) => i);
  const assignedCandidate = candidates.find((c) => c.id === assignedUpgradeId) ?? null;

  return (
    <div
      className={`flex flex-col gap-2.5 rounded-xl border px-3 py-2.5 transition-colors duration-150 ${
        active
          ? 'border-[var(--border-gold)] bg-[var(--accent-gold-soft)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <GameAsset
            src={spriteUrl}
            alt={info.name}
            width={40}
            height={40}
            category="helper"
            pedestal
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-display text-xs font-bold text-[var(--text-primary)] sm:text-sm">
                {info.name}
              </span>
              {srcTag && (
                <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                  {srcTag}
                </span>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[var(--text-secondary)] tabular-nums">
              <span>{roleLabel}</span>
              <span
                className={
                  active
                    ? 'font-semibold text-[var(--accent-gold-text)]'
                    : 'text-[var(--text-muted)]'
                }
              >
                {formatSavedHours(info.dailySavedSec)}
              </span>
            </div>
          </div>
        </div>

        {readOnly ? (
          <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] tabular-nums">
            Lv {info.level} / {info.absoluteMax}
          </span>
        ) : (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={info.level <= 0}
              onClick={() => onChange(Math.max(0, info.level - 1))}
              aria-label={`Decrease ${info.name} level`}
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <select
              aria-label={`${info.name} level`}
              value={info.level}
              onChange={(e) => onChange(Number(e.target.value))}
              className="min-h-[40px] cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] tabular-nums focus:border-[var(--accent-gold)] focus:outline-none sm:min-h-[36px]"
            >
              {levelOptions.map((lvl) => (
                <option
                  key={lvl}
                  value={lvl}
                  className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                >
                  {lvl === 0 ? 'Lv 0 (Off)' : `Lv ${lvl}`}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={info.level >= info.absoluteMax}
              onClick={() => onChange(Math.min(info.absoluteMax, info.level + 1))}
              aria-label={`Increase ${info.name} level`}
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Active upgrade assignment selector */}
      {!readOnly && onAssign && (
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)]/60 pt-2">
          <label className="text-[11px] font-semibold text-[var(--text-muted)]">
            Assigned to:
          </label>
          <select
            aria-label={`Assign ${info.name} to active upgrade`}
            value={assignedCandidate ? assignedCandidate.id : ''}
            disabled={!active || candidates.length === 0}
            onChange={(e) => {
              const nextId = e.target.value || null;
              onAssign(nextId, nextId ? recurrent : false);
            }}
            className="min-h-[36px] min-w-0 flex-1 cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-gold)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          >
            <option value="" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
              {!active
                ? 'Unlock helper (Lv 1+) to assign'
                : candidates.length === 0
                  ? 'No active upgrades in this queue'
                  : 'Unassigned'}
            </option>
            {candidates.map((c) => (
              <option
                key={c.id}
                value={c.id}
                className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
              >
                {c.label}
              </option>
            ))}
          </select>

          {assignedCandidate && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={recurrent}
                onChange={(e) => onAssign(assignedCandidate.id, e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--accent-gold)]"
              />
              Daily
            </label>
          )}
        </div>
      )}

      {readOnly && assignedCandidate && (
        <div className="border-t border-[var(--border-subtle)]/60 pt-1.5 text-[11px] text-[var(--text-secondary)]">
          Assigned to <span className="font-semibold text-[var(--text-primary)]">{assignedCandidate.label}</span>
          {recurrent ? ' · Daily' : ''}
        </div>
      )}
    </div>
  );
}

export function HelperHutBar({
  helpers,
  onChangeLevel,
  upgrades = [],
  dataset,
  assignments,
  onAssignHelper,
  readOnly = false,
}: HelperHutBarProps) {
  const runningHome = upgrades.filter((u) => u.status === 'in_progress' && u.village === 'home');

  const builderCandidates: CandidateUpgrade[] = [];
  const labCandidates: CandidateUpgrade[] = [];

  for (const u of runningHome) {
    const item = dataset ? getItem(dataset, u.itemId) : undefined;
    const label = `${item?.name ?? `Item #${u.itemId}`} (Lv ${u.fromLevel} → ${u.toLevel})`;
    if (item?.queue === 'lab') {
      labCandidates.push({ id: u.id, label });
    } else if (!item || item.queue === 'builder') {
      builderCandidates.push({ id: u.id, label });
    }
  }

  return (
    <section
      aria-label="Helper Hut boosts"
      className="animate-panel-enter rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5 sm:px-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
          <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">Helper Hut</h3>
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          Daily boost factored into Builder &amp; Lab time · re-import JSON after assigning in-game for exact timers
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <HelperControl
          info={helpers.builderApprentice}
          roleLabel="Speeds up Builders"
          onChange={(lvl) => onChangeLevel(BUILDER_APPRENTICE_ID, lvl)}
          candidates={builderCandidates}
          assignedUpgradeId={assignments?.builderApprenticeUpgradeId ?? null}
          recurrent={Boolean(assignments?.builderApprenticeRecurrent)}
          onAssign={
            onAssignHelper
              ? (upgradeId, rec) => onAssignHelper(BUILDER_APPRENTICE_ID, upgradeId, rec)
              : undefined
          }
          readOnly={readOnly}
        />
        <HelperControl
          info={helpers.labAssistant}
          roleLabel="Speeds up Laboratory"
          onChange={(lvl) => onChangeLevel(LAB_ASSISTANT_ID, lvl)}
          candidates={labCandidates}
          assignedUpgradeId={assignments?.labAssistantUpgradeId ?? null}
          recurrent={Boolean(assignments?.labAssistantRecurrent)}
          onAssign={
            onAssignHelper
              ? (upgradeId, rec) => onAssignHelper(LAB_ASSISTANT_ID, upgradeId, rec)
              : undefined
          }
          readOnly={readOnly}
        />
      </div>
    </section>
  );
}
