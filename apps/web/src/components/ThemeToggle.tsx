import { Moon, Sun } from 'lucide-react';
import { THEME_DESCRIPTORS, type ThemeMode } from '../theme';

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
      className="press-scale inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-accent)] hover:bg-[var(--bg-surface-raised)] sm:min-h-[38px]"
    >
      {theme === 'light' ? (
        <Sun className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
      )}
      <span className="hidden sm:inline">{info.name}</span>
    </button>
  );
}
