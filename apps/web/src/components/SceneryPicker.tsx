import { Image as ImageIcon } from 'lucide-react';
import { getSceneriesForMode, getSceneryPreset, type SceneryId } from '../sceneries';
import type { ThemeMode } from '../theme';

interface SceneryPickerProps {
  theme: ThemeMode;
  activeScenery: SceneryId;
  onSelect: (sceneryId: SceneryId) => void;
  compact?: boolean;
}

export function SceneryPicker({ theme, activeScenery, onSelect, compact = false }: SceneryPickerProps) {
  const presets = getSceneriesForMode(theme);
  const current = getSceneryPreset(activeScenery);

  return (
    <div className={compact ? 'flex items-center gap-2' : 'space-y-1.5'}>
      {!compact && (
        <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <ImageIcon className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
            Scenery ({theme === 'dark' ? 'Dark' : 'Light'})
          </span>
          {activeScenery !== 'default' && (
            <button
              type="button"
              onClick={() => onSelect('default')}
              className="cursor-pointer text-[11px] font-semibold text-[var(--accent-gold-text)] hover:underline"
            >
              Reset
            </button>
          )}
        </div>
      )}

      <div className="flex items-center gap-2">
        {current.thumbnailUrl ? (
          <img
            src={current.thumbnailUrl}
            alt=""
            width={28}
            height={28}
            loading="lazy"
            aria-hidden="true"
            className="h-7 w-7 shrink-0 rounded-lg object-cover ring-1 ring-white/15"
          />
        ) : (
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)]"
            style={{
              background:
                theme === 'dark'
                  ? 'linear-gradient(135deg, #211738, #0e0a16)'
                  : 'linear-gradient(135deg, #faf6ee, #efe5d3)',
            }}
            aria-hidden="true"
          >
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: current.swatch }}
            />
          </span>
        )}

        <label htmlFor={compact ? 'studio-scenery-select' : 'menu-scenery-select'} className="sr-only">
          Official Clash of Clans Scenery
        </label>
        <select
          id={compact ? 'studio-scenery-select' : 'menu-scenery-select'}
          value={activeScenery}
          onChange={(e) => onSelect(e.target.value as SceneryId)}
          aria-label="Official Clash of Clans Scenery"
          className="min-h-[38px] min-w-0 flex-1 cursor-pointer rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] focus:border-[var(--accent-gold)] focus:outline-none"
        >
          {presets.map((preset) => (
            <option
              key={preset.id}
              value={preset.id}
              className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
            >
              {preset.name}
              {preset.id === 'default' ? ' (No scenery)' : ''}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
