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
      className="rounded-xl border border-[#38312B] bg-[#211D19]"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-[#F4EFE7]">
          <AlertTriangle className="h-4 w-4 text-[#F28C28]" />
          <span>Import notices</span>
          {unknownIds.length > 0 && (
            <span className="rounded bg-[#F28C28]/15 px-2 py-0.5 text-xs text-[#F9BA7A]">
              {unknownIds.length} unknown ID{unknownIds.length === 1 ? '' : 's'}
            </span>
          )}
          {warnings.length > 0 && (
            <span className="rounded bg-[#2A2520] px-2 py-0.5 text-xs text-[#B5AA9C]">
              {warnings.length} warning{warnings.length === 1 ? '' : 's'}
            </span>
          )}
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-[#B5AA9C]" />
        ) : (
          <ChevronDown className="h-4 w-4 text-[#B5AA9C]" />
        )}
      </button>

      {open && (
        <div className="space-y-4 border-t border-[#38312B] px-4 py-3.5 text-xs">
          {warnings.length > 0 && (
            <div>
              <div className="font-medium text-[#D6CEC2]">Parser warnings</div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#B5AA9C]">
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {unknownIds.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 font-medium text-[#F9BA7A]">
                <HelpCircle className="h-3.5 w-3.5" />
                Unmapped in-game data IDs (reported as-is, never guessed)
              </div>
              <p className="mt-1 text-[#B5AA9C]">
                These IDs appeared in your village export but are not in the current dataset version.
                Regenerating the dataset after a game patch will map them automatically.
              </p>
              <div className="mt-2 overflow-x-auto rounded-lg border border-[#38312B]">
                <table className="w-full border-collapse text-left tabular-nums">
                  <thead className="bg-[#161311] text-[#B5AA9C]">
                    <tr>
                      <th className="px-3 py-1.5 font-medium">Data ID</th>
                      <th className="px-3 py-1.5 font-medium">Section</th>
                      <th className="px-3 py-1.5 font-medium">Level</th>
                      <th className="px-3 py-1.5 font-medium">Count</th>
                      <th className="px-3 py-1.5 font-medium">Timer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#38312B]/60 text-[#F4EFE7]">
                    {unknownIds.map((u) => (
                      <tr key={`${u.section}-${u.id}-${u.level ?? 'na'}`}>
                        <td className="px-3 py-1.5 font-mono">{u.id}</td>
                        <td className="px-3 py-1.5 text-[#B5AA9C]">{u.section}</td>
                        <td className="px-3 py-1.5">{u.level ?? '—'}</td>
                        <td className="px-3 py-1.5">{u.count}</td>
                        <td className="px-3 py-1.5">{u.hasTimer ? 'Yes' : 'No'}</td>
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
