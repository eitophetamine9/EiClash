import { formatResource } from '@eiclashtracker/core';
import { getResourceAssetUrl } from '../assets';
import { GameAsset } from './GameAsset';

export const RESOURCE_ORDER = [
  'Gold',
  'Elixir',
  'Dark Elixir',
  'Shiny Ore',
  'Glowy Ore',
  'Starry Ore',
  'Builder Gold',
  'Builder Elixir',
] as const;

const RESOURCE_STYLES: Record<string, { dot: string; text: string; bg: string }> = {
  Gold: {
    dot: 'bg-[#E8AA2C]',
    text: 'text-[#F8D37B]',
    bg: 'bg-[#E8AA2C]/12 border-[#E8AA2C]/30',
  },
  Elixir: {
    dot: 'bg-[#D157E8]',
    text: 'text-[#F0AEFB]',
    bg: 'bg-[#D157E8]/12 border-[#D157E8]/30',
  },
  'Dark Elixir': {
    dot: 'bg-[#9385FF]',
    text: 'text-[#C8C0FF]',
    bg: 'bg-[#9385FF]/14 border-[#9385FF]/32',
  },
  'Shiny Ore': {
    dot: 'bg-[#56B4E9]',
    text: 'text-[#A2D9F7]',
    bg: 'bg-[#56B4E9]/12 border-[#56B4E9]/30',
  },
  'Glowy Ore': {
    dot: 'bg-[#B36BFF]',
    text: 'text-[#DCBAFF]',
    bg: 'bg-[#B36BFF]/14 border-[#B36BFF]/32',
  },
  'Starry Ore': {
    dot: 'bg-[#F5C542]',
    text: 'text-[#FDE497]',
    bg: 'bg-[#F5C542]/12 border-[#F5C542]/30',
  },
  'Builder Gold': {
    dot: 'bg-[#D89B2B]',
    text: 'text-[#F3CC7E]',
    bg: 'bg-[#D89B2B]/12 border-[#D89B2B]/30',
  },
  'Builder Elixir': {
    dot: 'bg-[#46C9B0]',
    text: 'text-[#9BE8D9]',
    bg: 'bg-[#46C9B0]/12 border-[#46C9B0]/30',
  },
};

const FALLBACK_STYLE = {
  dot: 'bg-[#C7BCB0]',
  text: 'text-[#ECE5DC]',
  bg: 'bg-[var(--bg-surface-raised)] border-[var(--border-subtle)]',
};

export function sortResourceEntries(cost: Record<string, number>): [string, number][] {
  return Object.entries(cost)
    .filter(([, amount]) => amount > 0)
    .sort(([a], [b]) => {
      const ia = RESOURCE_ORDER.indexOf(a as (typeof RESOURCE_ORDER)[number]);
      const ib = RESOURCE_ORDER.indexOf(b as (typeof RESOURCE_ORDER)[number]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
}

export function ResourceBadge({
  resource,
  amount,
  compact = false,
}: {
  resource: string;
  amount: number;
  compact?: boolean;
}) {
  const style = RESOURCE_STYLES[resource] ?? FALLBACK_STYLE;
  const iconUrl = getResourceAssetUrl(resource);
  const iconSize = compact ? 16 : 20;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border tabular-nums ${style.bg} ${
        compact ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-sm'
      }`}
      title={`${Math.round(amount).toLocaleString('en-US')} ${resource}`}
      aria-label={`${formatResource(amount)} ${resource}`}
    >
      {iconUrl ? (
        <GameAsset
          src={iconUrl}
          alt={resource}
          width={iconSize}
          height={iconSize}
          decorative
          imgClassName="drop-shadow-none"
        />
      ) : (
        <span className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
      )}
      <span className={`font-semibold ${style.text}`}>{formatResource(amount)}</span>
      {!compact && <span className="text-xs text-[var(--text-secondary)]">{resource}</span>}
    </span>
  );
}
