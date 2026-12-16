import { Check, Image as ImageIcon } from 'lucide-react';
import { getSceneriesForMode, type SceneryId } from '../sceneries';
import type { ThemeMode } from '../theme';

interface SceneryPickerProps {
  theme: ThemeMode;
  activeScenery: SceneryId;
  onSelect: (sceneryId: SceneryId) => void;
}

export function SceneryPicker({ theme, activeScenery, onSelect }: SceneryPickerProps) {
  const presets = getSceneriesForMode(theme);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-secondary)]">
        <span className="inline-flex items-center gap-1.5">
          <ImageIcon className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
          Official Scenery ({theme === 'dark' ? 'Dark' : 'Light'})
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

      <div className="grid grid-cols-2 gap-1.5">
        {presets.map((preset) => {
          const selected = preset.id === activeScenery;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelect(preset.id)}
              aria-pressed={selected}
              title={preset.tagline}
              className={`group relative flex min-h-[42px] cursor-pointer items-center gap-2 overflow-hidden rounded-xl border px-2 py-1.5 text-left transition-colors ${
                selected
                  ? 'border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] hover:border-[var(--border-strong)]'
              }`}
            >
              {preset.thumbnailUrl ? (
                <img
                  src={preset.thumbnailUrl}
                  alt=""
                  width={28}
                  height={28}
                  loading="lazy"
                  aria-hidden="true"
                  className="h-7 w-7 shrink-0 rounded-md object-cover ring-1 ring-white/15"
                />
              ) : (
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)]"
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
                    style={{ backgroundColor: preset.swatch }}
                  />
                </span>
              )}

              <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-[var(--text-primary)]">
                {preset.name}
              </span>

              {selected && (
                <Check
                  className="h-3.5 w-3.5 shrink-0 text-[var(--accent-gold)]"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
