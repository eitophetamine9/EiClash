import { memo, useEffect, useState } from 'react';
import {
  Castle,
  Crosshair,
  Crown,
  Flame,
  Hammer,
  PawPrint,
  Shield,
  Sparkles,
  Swords,
  Wrench,
} from 'lucide-react';
import type { Category } from '@eiclashtracker/core';

export interface GameAssetProps {
  src: string | null;
  alt: string;
  width: number;
  height: number;
  category?: Category;
  /** Render an obsidian-gold elevation pedestal behind the sprite. */
  pedestal?: boolean;
  /** Stronger hero glow pedestal for Town Hall / Hero portrait cards. */
  heroPedestal?: boolean;
  /** Use eager loading for above-the-fold hero emblems; lazy by default. */
  priority?: boolean;
  /** Hide decorative sprite from assistive tech when adjacent text already names it. */
  decorative?: boolean;
  className?: string;
  imgClassName?: string;
}

function FallbackIcon({ category, size }: { category?: Category; size: number }) {
  const iconSize = Math.max(14, Math.min(28, Math.round(size * 0.48)));
  const props = {
    width: iconSize,
    height: iconSize,
    className: 'text-[var(--accent-gold-text)]/80',
    'aria-hidden': true as const,
  };

  switch (category) {
    case 'townhall':
      return <Castle {...props} />;
    case 'building':
      return <Hammer {...props} />;
    case 'wall':
      return <Shield {...props} />;
    case 'trap':
      return <Crosshair {...props} />;
    case 'hero':
      return <Crown {...props} />;
    case 'troop':
    case 'siege':
      return <Swords {...props} />;
    case 'spell':
      return <Flame {...props} />;
    case 'pet':
      return <PawPrint {...props} />;
    case 'equipment':
      return <Sparkles {...props} />;
    case 'helper':
    case 'guardian':
      return <Wrench {...props} />;
    default:
      return <Shield {...props} />;
  }
}

export const GameAsset = memo(function GameAsset({
  src,
  alt,
  width,
  height,
  category,
  pedestal = false,
  heroPedestal = false,
  priority = false,
  decorative = false,
  className = '',
  imgClassName = '',
}: GameAssetProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    setFailedSrc(null);
  }, [src]);

  const showImage = Boolean(src) && failedSrc !== src;
  const pedestalClasses = heroPedestal
    ? 'asset-pedestal-hero rounded-xl border border-[var(--border-gold)] p-1.5'
    : pedestal
      ? 'asset-pedestal rounded-xl border border-[var(--border-subtle)] p-1.5'
      : '';

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden ${pedestalClasses} ${className}`}
      style={{ width, height }}
      aria-hidden={decorative ? true : undefined}
    >
      {showImage && src ? (
        <img
          src={src}
          alt={decorative ? '' : alt}
          width={width}
          height={height}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={priority ? 'high' : 'low'}
          draggable={false}
          onError={() => setFailedSrc(src)}
          className={`h-full w-full object-contain sprite-shadow select-none ${imgClassName}`}
        />
      ) : (
        <span
          role={decorative ? undefined : 'img'}
          aria-label={decorative ? undefined : alt}
          className="flex h-full w-full items-center justify-center rounded-lg bg-[var(--bg-surface-sunken)]/70"
        >
          <FallbackIcon category={category} size={Math.min(width, height)} />
        </span>
      )}
    </div>
  );
});
