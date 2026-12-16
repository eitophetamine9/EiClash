import { Minus, Plus, Sparkles } from 'lucide-react';
import {
  BUILDER_APPRENTICE_ID,
  LAB_ASSISTANT_ID,
  type HelperBoostInfo,
  type VillageHelpersSummary,
} from '@eiclashtracker/core';
import { getAssetUrlByName } from '../assets';
import { GameAsset } from './GameAsset';

interface HelperHutBarProps {
  helpers: VillageHelpersSummary;
  onChangeLevel: (helperId: number, nextLevel: number) => void;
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

function HelperControl({
  info,
  roleLabel,
  onChange,
  readOnly,
}: {
  info: HelperBoostInfo;
  roleLabel: string;
  onChange: (nextLevel: number) => void;
  readOnly?: boolean;
}) {
  const spriteUrl = getAssetUrlByName('helper', info.name);
  const srcTag = sourceLabel(info.source);
  const active = info.level > 0;
  const maxSelectable = Math.max(info.absoluteMax, info.level, 1);
  const levelOptions = Array.from({ length: maxSelectable + 1 }, (_, i) => i);

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition-colors duration-150 ${
        active
          ? 'border-[var(--border-gold)] bg-[var(--accent-gold-soft)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]'
      }`}
    >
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
  );
}

export function HelperHutBar({ helpers, onChangeLevel, readOnly = false }: HelperHutBarProps) {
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
          Auto-loaded from your village export · daily boost factored into Builder &amp; Lab time
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <HelperControl
          info={helpers.builderApprentice}
          roleLabel="Speeds up Builders"
          onChange={(lvl) => onChangeLevel(BUILDER_APPRENTICE_ID, lvl)}
          readOnly={readOnly}
        />
        <HelperControl
          info={helpers.labAssistant}
          roleLabel="Speeds up Laboratory"
          onChange={(lvl) => onChangeLevel(LAB_ASSISTANT_ID, lvl)}
          readOnly={readOnly}
        />
      </div>
    </section>
  );
}
