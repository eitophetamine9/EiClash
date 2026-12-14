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

interface ResourceTokenStyle {
  dot: string;
  text: string;
  bg: string;
  border: string;
}

const RESOURCE_STYLES: Record<string, ResourceTokenStyle> = {
  Gold: {
    dot: 'var(--res-gold-dot)',
    text: 'var(--res-gold-text)',
    bg: 'var(--res-gold-bg)',
    border: 'var(--res-gold-border)',
  },
  Elixir: {
    dot: 'var(--res-elixir-dot)',
    text: 'var(--res-elixir-text)',
    bg: 'var(--res-elixir-bg)',
    border: 'var(--res-elixir-border)',
  },
  'Dark Elixir': {
    dot: 'var(--res-dark-elixir-dot)',
    text: 'var(--res-dark-elixir-text)',
    bg: 'var(--res-dark-elixir-bg)',
    border: 'var(--res-dark-elixir-border)',
  },
  'Shiny Ore': {
    dot: 'var(--res-shiny-dot)',
    text: 'var(--res-shiny-text)',
    bg: 'var(--res-shiny-bg)',
    border: 'var(--res-shiny-border)',
  },
  'Glowy Ore': {
    dot: 'var(--res-glowy-dot)',
    text: 'var(--res-glowy-text)',
    bg: 'var(--res-glowy-bg)',
    border: 'var(--res-glowy-border)',
  },
  'Starry Ore': {
    dot: 'var(--res-starry-dot)',
    text: 'var(--res-starry-text)',
    bg: 'var(--res-starry-bg)',
    border: 'var(--res-starry-border)',
  },
  'Builder Gold': {
    dot: 'var(--res-bgold-dot)',
    text: 'var(--res-bgold-text)',
    bg: 'var(--res-bgold-bg)',
    border: 'var(--res-bgold-border)',
  },
  'Builder Elixir': {
    dot: 'var(--res-belixir-dot)',
    text: 'var(--res-belixir-text)',
    bg: 'var(--res-belixir-bg)',
    border: 'var(--res-belixir-border)',
  },
};

const FALLBACK_STYLE: ResourceTokenStyle = {
  dot: 'var(--text-secondary)',
  text: 'var(--text-primary)',
  bg: 'var(--bg-surface-raised)',
  border: 'var(--border-subtle)',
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
      className={`inline-flex items-center gap-1.5 rounded-lg border tabular-nums ${
        compact ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-sm'
      }`}
      style={{
        backgroundColor: style.bg,
        borderColor: style.border,
      }}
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
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: style.dot }}
          aria-hidden="true"
        />
      )}
      <span className="font-semibold" style={{ color: style.text }}>
        {formatResource(amount)}
      </span>
      {!compact && <span className="text-xs text-[var(--text-secondary)]">{resource}</span>}
    </span>
  );
}
