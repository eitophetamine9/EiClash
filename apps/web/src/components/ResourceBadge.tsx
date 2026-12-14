import { formatResource } from '@eiclashtracker/core';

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
  Gold: { dot: 'bg-[#E8AA2C]', text: 'text-[#F5CC6E]', bg: 'bg-[#E8AA2C]/12 border-[#E8AA2C]/25' },
  Elixir: { dot: 'bg-[#D157E8]', text: 'text-[#EB9FF8]', bg: 'bg-[#D157E8]/12 border-[#D157E8]/25' },
  'Dark Elixir': { dot: 'bg-[#8A7CFF]', text: 'text-[#BDB4FF]', bg: 'bg-[#8A7CFF]/12 border-[#8A7CFF]/25' },
  'Shiny Ore': { dot: 'bg-[#56B4E9]', text: 'text-[#9AD4F5]', bg: 'bg-[#56B4E9]/12 border-[#56B4E9]/25' },
  'Glowy Ore': { dot: 'bg-[#B36BFF]', text: 'text-[#D6B0FF]', bg: 'bg-[#B36BFF]/12 border-[#B36BFF]/25' },
  'Starry Ore': { dot: 'bg-[#F5C542]', text: 'text-[#FCE08B]', bg: 'bg-[#F5C542]/12 border-[#F5C542]/25' },
  'Builder Gold': { dot: 'bg-[#D89B2B]', text: 'text-[#F1C773]', bg: 'bg-[#D89B2B]/12 border-[#D89B2B]/25' },
  'Builder Elixir': { dot: 'bg-[#46C9B0]', text: 'text-[#92E5D5]', bg: 'bg-[#46C9B0]/12 border-[#46C9B0]/25' },
};

const FALLBACK_STYLE = { dot: 'bg-[#B5AA9C]', text: 'text-[#E5DDD2]', bg: 'bg-[#2A2520] border-[#38312B]' };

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
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border tabular-nums ${style.bg} ${
        compact ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-sm'
      }`}
      title={`${Math.round(amount).toLocaleString('en-US')} ${resource}`}
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
      <span className={`font-semibold ${style.text}`}>{formatResource(amount)}</span>
      {!compact && <span className="text-xs text-[#B5AA9C]">{resource}</span>}
    </span>
  );
}
