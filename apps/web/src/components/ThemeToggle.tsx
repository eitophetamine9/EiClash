import { Moon, Sun } from 'lucide-react';
import { THEME_DESCRIPTORS, type ThemeMode } from '../theme';
import { GameAsset } from './GameAsset';

interface ThemeToggleProps {
  theme: ThemeMode;
  onToggle: () => void;
}

export function ThemeToggle({ theme, onToggle }: ThemeToggleProps) {
  const info = THEME_DESCRIPTORS[theme];

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={info.switchAriaLabel}
      aria-pressed={theme === 'dark'}
      title={`${info.name} — ${info.switchAriaLabel}`}
      className="press-scale inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1 pr-2.5 pl-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-accent)] hover:bg-[var(--bg-surface-raised)] sm:min-h-[38px]"
    >
      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-well)] ring-1 ring-[var(--border-subtle)]">
        <GameAsset
          src={info.spriteUrl}
          alt=""
          width={24}
          height={24}
          category="troop"
          decorative
          priority
        />
      </span>
      <span className="hidden items-center gap-1 sm:inline-flex">
        {theme === 'light' ? (
          <Sun className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
        ) : (
          <Moon className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
        )}
        <span>{theme === 'light' ? 'Healer' : 'Night Witch'}</span>
      </span>
    </button>
  );
}
