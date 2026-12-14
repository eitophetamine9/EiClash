import { useState } from 'react';
import { Info, Percent, Tag } from 'lucide-react';
import type { DiscountConfig, DiscountSelection } from '@eiclashtracker/core';

interface DiscountBarProps {
  config: DiscountConfig;
  selection: DiscountSelection;
  onChange: (next: DiscountSelection) => void;
}

export function DiscountBar({ config, selection, onChange }: DiscountBarProps) {
  const [showNotes, setShowNotes] = useState(false);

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
      aria-label="Upgrade discount toggles"
      className="rounded-xl border border-[#38312B] bg-[#211D19] px-4 py-3.5 sm:px-5"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2">
          <Percent className="h-4 w-4 text-[#E8AA2C]" />
          <h3 className="font-display text-sm font-semibold text-[#F4EFE7]">Upgrade discounts</h3>
          <button
            type="button"
            onClick={() => setShowNotes((s) => !s)}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-[#B5AA9C] hover:bg-[#2A2520] hover:text-[#F4EFE7]"
            aria-expanded={showNotes}
          >
            <Info className="h-3.5 w-3.5" />
            <span>Rules</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {config.rules.map((rule) => {
            const activeTierId = selection[rule.id] ?? null;
            const enabled = Boolean(activeTierId);
            return (
              <div
                key={rule.id}
                className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5 transition-colors ${
                  enabled
                    ? 'border-[#E8AA2C]/50 bg-[#E8AA2C]/10'
                    : 'border-[#38312B] bg-[#161311]'
                }`}
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => toggleRule(rule.id, rule.defaultTier)}
                  className="inline-flex items-center gap-2 text-sm font-medium text-[#F4EFE7]"
                >
                  <span
                    className={`flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
                      enabled ? 'bg-[#E8AA2C]' : 'bg-[#38312B]'
                    }`}
                  >
                    <span
                      className={`h-3 w-3 rounded-full bg-[#161311] transition-transform ${
                        enabled ? 'translate-x-3' : 'translate-x-0'
                      }`}
                    />
                  </span>
                  <span>{rule.label}</span>
                </button>

                {rule.placeholder && (
                  <span
                    className="inline-flex items-center gap-1 rounded bg-[#F28C28]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#F7B166]"
                    title={rule.source}
                  >
                    <Tag className="h-2.5 w-2.5" />
                    Placeholder
                  </span>
                )}
                {!rule.placeholder && !rule.verified && (
                  <span
                    className="rounded bg-[#38312B] px-1.5 py-0.5 text-[10px] text-[#B5AA9C]"
                    title={rule.source}
                  >
                    Unverified
                  </span>
                )}

                {enabled && (
                  <div className="flex items-center gap-1 border-l border-[#38312B] pl-2">
                    {rule.tiers.map((tier) => {
                      const selected = activeTierId === tier.id;
                      return (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() => setTier(rule.id, tier.id)}
                          className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                            selected
                              ? 'bg-[#E8AA2C] text-[#161311]'
                              : 'text-[#D6CEC2] hover:bg-[#2A2520]'
                          }`}
                        >
                          {tier.label.replace(' (placeholder)', '')}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {showNotes && (
        <div className="mt-3 space-y-1.5 border-t border-[#38312B] pt-3 text-xs text-[#B5AA9C]">
          <p>
            Discounts are loaded from <code className="text-[#F4EFE7]">packages/data/discounts.json</code>{' '}
            (v{config.version}, stacking: <code className="text-[#F4EFE7]">{config.stacking}</code>). Walls and
            hero equipment are excluded by default.
          </p>
          {config.rules.map((r) => (
            <p key={r.id}>
              <span className="font-medium text-[#F4EFE7]">{r.label}:</span> {r.source ?? r.description}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
