import { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, HelpCircle } from 'lucide-react';
import type { UnknownId } from '@eiclashtracker/core';

interface UnknownIdsPanelProps {
  unknownIds: UnknownId[];
  warnings: string[];
}

export function UnknownIdsPanel({ unknownIds, warnings }: UnknownIdsPanelProps) {
  const [open, setOpen] = useState(unknownIds.length > 0);
  if (unknownIds.length === 0 && warnings.length === 0) return null;

  return (
    <section
      aria-label="Import notices and unknown IDs"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-surface-raised)]/40"
      >
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <AlertTriangle className="h-4 w-4 text-[var(--status-warning)]" aria-hidden="true" />
          <span>Import notices</span>
          {unknownIds.length > 0 && (
            <span className="rounded-md bg-[var(--status-warning)]/15 px-2 py-0.5 text-xs font-semibold text-[var(--status-warning-text)]">
              {unknownIds.length} unknown ID{unknownIds.length === 1 ? '' : 's'}
            </span>
          )}
          {warnings.length > 0 && (
            <span className="rounded-md bg-[var(--bg-surface-raised)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
              {warnings.length} warning{warnings.length === 1 ? '' : 's'}
            </span>
          )}
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div className="space-y-4 border-t border-[var(--border-subtle)] px-4 py-3.5 text-xs">
          {warnings.length > 0 && (
            <div>
              <div className="font-semibold text-[var(--text-primary)]">Parser warnings</div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[var(--text-secondary)]">
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {unknownIds.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 font-semibold text-[var(--status-warning-text)]">
                <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Unmapped in-game data IDs (reported as-is, never guessed)
              </div>
              <p className="mt-1 text-[var(--text-secondary)]">
                These IDs appeared in your village export but are not in the current dataset
                version. Regenerating the dataset after a game patch will map them automatically.
              </p>
              <div className="mt-2 overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
                <table className="w-full border-collapse text-left tabular-nums">
                  <thead className="bg-[var(--bg-surface-sunken)] text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Data ID</th>
                      <th className="px-3 py-2 font-semibold">Section</th>
                      <th className="px-3 py-2 font-semibold">Level</th>
                      <th className="px-3 py-2 font-semibold">Count</th>
                      <th className="px-3 py-2 font-semibold">Timer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]/70 text-[var(--text-primary)]">
                    {unknownIds.map((u) => (
                      <tr key={`${u.section}-${u.id}-${u.level ?? 'na'}`}>
                        <td className="px-3 py-2 font-mono">{u.id}</td>
                        <td className="px-3 py-2 text-[var(--text-secondary)]">{u.section}</td>
                        <td className="px-3 py-2">{u.level ?? '—'}</td>
                        <td className="px-3 py-2">{u.count}</td>
                        <td className="px-3 py-2">{u.hasTimer ? 'Yes' : 'No'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
