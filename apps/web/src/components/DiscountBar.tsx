import { useState } from 'react';
import { Info, Percent } from 'lucide-react';
import type {
  DiscountConfig,
  DiscountSelection,
  DiscountTier,
  VillageType,
} from '@eiclashtracker/core';

interface DiscountBarProps {
  config: DiscountConfig;
  selection: DiscountSelection;
  villageType?: VillageType;
  onChange: (next: DiscountSelection) => void;
}

function cleanTierLabel(label: string): string {
  return label.replace(/\s*\(placeholder\)\s*/gi, '').trim();
}

function formatTierSummary(tier: DiscountTier): string | null {
  const first = tier.effects[0];
  if (!first) return null;
  const costOff = Math.round((1 - first.cost) * 100);
  const timeOff = Math.round((1 - first.time) * 100);
  if (costOff === 0 && timeOff === 0) return null;
  if (costOff === timeOff) return `-${costOff}% cost & time`;
  const parts: string[] = [];
  if (costOff > 0) parts.push(`-${costOff}% cost`);
  if (timeOff > 0) parts.push(`-${timeOff}% time`);
  return parts.join(' · ');
}

export function DiscountBar({
  config,
  selection,
  villageType,
  onChange,
}: DiscountBarProps) {
  const [showNotes, setShowNotes] = useState(false);

  const visibleRules = villageType
    ? config.rules.filter((r) => r.villages.length === 0 || r.villages.includes(villageType))
    : config.rules;

  const toggleRule = (ruleId: string, defaultTier: string) => {
    const current = selection[ruleId];
    onChange({
      ...selection,
      [ruleId]: current ? null : defaultTier,
    });
  };

  const setTier = (ruleId: string, tierId: string) => {
    onChange({
      ...selection,
      [ruleId]: tierId,
    });
  };

  return (
    <section
      data-tour="discounts"
      aria-label="Upgrade discount toggles"
      className="animate-panel-enter rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5 sm:px-5"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2">
          <Percent className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
          <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
            Upgrade discounts
          </h3>
          <button
            type="button"
            onClick={() => setShowNotes((s) => !s)}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--text-primary)]"
            aria-expanded={showNotes}
          >
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Rules</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {visibleRules.map((rule) => {
            const activeTierId = selection[rule.id] ?? null;
            const enabled = Boolean(activeTierId);
            const activeTier = enabled
              ? (rule.tiers.find((t) => t.id === activeTierId) ?? rule.tiers[0])
              : null;
            const summary = activeTier ? formatTierSummary(activeTier) : null;
            const useDropdown = rule.tiers.length > 3;

            return (
              <div
                key={rule.id}
                className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-1.5 transition-colors duration-150 ${
                  enabled
                    ? 'border-[var(--border-gold)] bg-[var(--accent-gold-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)]'
                }`}
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => toggleRule(rule.id, rule.defaultTier)}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-2.5 text-sm font-medium text-[var(--text-primary)]"
                >
                  <span
                    className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors duration-150 ${
                      enabled ? 'bg-[var(--accent-gold)]' : 'bg-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`h-4 w-4 rounded-full bg-[var(--switch-knob)] transition-transform duration-150 ${
                        enabled ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </span>
                  <span>{rule.label}</span>
                </button>

                {enabled && (
                  <div className="flex flex-wrap items-center gap-1.5 border-l border-[var(--border-subtle)] pl-2">
                    {useDropdown ? (
                      <select
                        aria-label={`${rule.label} tier`}
                        value={activeTier?.id ?? rule.defaultTier}
                        onChange={(e) => setTier(rule.id, e.target.value)}
                        className="min-h-[34px] max-w-[200px] cursor-pointer rounded-lg border border-[var(--border-gold)]/60 bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent-gold)] focus:outline-none"
                      >
                        {rule.tiers.map((tier) => (
                          <option
                            key={tier.id}
                            value={tier.id}
                            className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
                          >
                            {cleanTierLabel(tier.label)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1">
                        {rule.tiers.map((tier) => {
                          const selected = activeTierId === tier.id;
                          return (
                            <button
                              key={tier.id}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => setTier(rule.id, tier.id)}
                              className={`min-h-[34px] min-w-[40px] cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors duration-150 ${
                                selected
                                  ? 'bg-[var(--accent-gold)] text-[var(--text-on-accent)]'
                                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-raised)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {cleanTierLabel(tier.label)}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {summary && (
                      <span className="rounded-md bg-[var(--bg-surface)]/80 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-gold-text)] tabular-nums">
                        {summary}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {showNotes && (
        <div className="mt-3 space-y-1.5 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
          <p>
            Active discount presets (v{config.version}, stacking:{' '}
            <code className="text-[var(--text-primary)]">{config.stacking}</code>). Walls and hero
            equipment are excluded by default.
          </p>
          {visibleRules.map((r) => (
            <p key={r.id}>
              <span className="font-semibold text-[var(--text-primary)]">{r.label}:</span>{' '}
              {r.description ?? r.source}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
