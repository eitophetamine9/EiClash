import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileUp, Sparkles, Upload, X } from 'lucide-react';
import {
  parseExport,
  type Dataset,
  type IdMap,
  type ParseError,
  type Village,
} from '@eiclashtracker/core';
import { getTownHallAssetUrl } from '../assets';
import { dataset as bundledDataset, idMap as bundledIdMap } from '../data';
import { buildSampleExportJson } from '../sampleExport';
import { GameAsset } from './GameAsset';

interface ImportPanelProps {
  mode: 'onboarding' | 'reimport' | 'add';
  dataset?: Dataset;
  idMap?: IdMap;
  isSignedIn?: boolean;
  targetVillage?: Village;
  onImport: (village: Village, rawMode: 'onboarding' | 'reimport' | 'add') => void;
  onClose?: () => void;
}

export function ImportPanel({
  mode,
  dataset = bundledDataset,
  idMap = bundledIdMap,
  isSignedIn = false,
  targetVillage,
  onImport,
  onClose,
}: ImportPanelProps) {
  const [text, setText] = useState('');
  const [villageName, setVillageName] = useState(
    mode === 'reimport' ? (targetVillage?.name ?? '') : '',
  );
  const [errors, setErrors] = useState<ParseError[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (mode === 'onboarding' || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, onClose]);

  const handleSubmit = (rawText: string, customName?: string) => {
    const result = parseExport(rawText, {
      dataset,
      idMap,
      now: Date.now(),
      fallbackVillageId: mode === 'reimport' ? targetVillage?.id : undefined,
    });
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors([]);
    const trimmedName = (customName ?? villageName).trim();
    const village: Village = {
      ...result.village,
      name:
        trimmedName ||
        result.village.name ||
        (result.village.tag
          ? `Village ${result.village.tag}`
          : `Town Hall ${result.village.townHall.value}`),
    };
    onImport(village, mode);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const content = await file.text();
    setText(content);
    setErrors([]);
  };

  const handleLoadSample = () => {
    const sample = buildSampleExportJson(Date.now());
    setText(sample);
    setFileName('sample-th12-village.json');
    handleSubmit(sample, 'Sample TH12 Village');
  };

  const heading =
    mode === 'reimport'
      ? `Re-import ${targetVillage?.name ?? targetVillage?.tag ?? 'village'}`
      : mode === 'add'
        ? 'Add another village'
        : 'Import your Clash of Clans village';

  const emblemLevel = mode === 'reimport' ? (targetVillage?.townHall.value ?? 16) : 16;

  const body = (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <GameAsset
            src={getTownHallAssetUrl(emblemLevel)}
            alt={`Town Hall ${emblemLevel}`}
            width={56}
            height={56}
            category="townhall"
            heroPedestal
            priority={mode === 'onboarding'}
            decorative
          />
          <div>
            <h2 className="font-display text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
              {heading}
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {mode === 'reimport'
                ? 'Paste a fresh in-game export to update building levels and reconcile finished or cancelled timers.'
                : isSignedIn
                  ? 'Buildings, walls, traps, and live builder timers come from the official in-game JSON export and sync to your account.'
                  : 'Buildings, walls, traps, and live builder timers come directly from the official in-game JSON export. Saved locally in your browser — sign in anytime to sync.'}
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--text-primary)]"
            aria-label="Close import dialog"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* In-game export instructions */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-4 py-3.5 text-sm text-[var(--text-secondary)]">
        <div className="font-semibold text-[var(--text-primary)]">
          How to copy your village data in Clash of Clans
        </div>
        <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-xs text-[var(--text-secondary)] sm:text-sm">
          <li>
            Open Clash of Clans and tap{' '}
            <span className="font-medium text-[var(--text-primary)]">Settings</span> (gear icon).
          </li>
          <li>
            Tap <span className="font-medium text-[var(--text-primary)]">More Settings</span> and
            scroll to <span className="font-medium text-[var(--text-primary)]">Data Export</span>.
          </li>
          <li>
            Tap <span className="font-medium text-[var(--text-primary)]">Copy</span> to put the
            village JSON on your clipboard, then paste it below.
          </li>
        </ol>
      </div>

      {/* Optional village label + file upload */}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
            Village label (optional)
          </span>
          <input
            type="text"
            value={villageName}
            onChange={(e) => setVillageName(e.target.value)}
            placeholder="e.g. Main Account, Alt TH12"
            className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] px-3.5 py-2 text-base text-[var(--text-primary)] placeholder-[var(--text-muted)] transition-colors focus:border-[var(--accent-gold)] focus:outline-none sm:text-sm"
          />
        </label>
        <div className="flex flex-col justify-end">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.txt,application/json,text/plain"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-raised)] px-3.5 py-2 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
          >
            <FileUp className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
            <span className="truncate">
              {fileName ? `Loaded: ${fileName}` : 'Upload .json export file'}
            </span>
          </button>
        </div>
      </div>

      {/* JSON textarea */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label
            htmlFor="export-json-input"
            className="text-xs font-semibold text-[var(--text-secondary)]"
          >
            Village export JSON
          </label>
          {text && (
            <button
              type="button"
              onClick={() => {
                setText('');
                setFileName(null);
                setErrors([]);
              }}
              className="cursor-pointer rounded px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Clear
            </button>
          )}
        </div>
        <textarea
          id="export-json-input"
          rows={mode === 'onboarding' ? 7 : 6}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (errors.length) setErrors([]);
          }}
          placeholder='{"tag":"#2PP...","timestamp":1765700000,"buildings":[{"data":1000001,"lvl":14},...]}'
          spellCheck={false}
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-sunken)] p-3 font-mono text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] transition-colors focus:border-[var(--accent-gold)] focus:outline-none"
        />
      </div>

      {/* Validation errors */}
      {errors.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-danger)]/45 bg-[var(--status-danger)]/12 px-4 py-3 text-sm text-[var(--status-danger-text)]"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            Export validation failed ({errors.length}{' '}
            {errors.length === 1 ? 'issue' : 'issues'})
          </div>
          <ul className="mt-2 space-y-1 text-xs">
            {errors.slice(0, 8).map((err, i) => (
              <li key={`${err.path}-${i}`} className="flex flex-wrap gap-1.5">
                <code className="rounded bg-[var(--bg-surface-sunken)]/80 px-1.5 py-0.5 text-[var(--text-primary)]">
                  {err.path}
                </code>
                <span>{err.message}</span>
              </li>
            ))}
            {errors.length > 8 && (
              <li className="text-[var(--text-secondary)]">
                …and {errors.length - 8} more validation issues.
              </li>
            )}
          </ul>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={handleLoadSample}
          className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-transparent px-4 py-2.5 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-gold)] hover:bg-[var(--bg-surface-raised)] hover:text-[var(--text-primary)]"
        >
          <Sparkles className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
          Load sample TH12 village
        </button>

        <button
          type="button"
          onClick={() => handleSubmit(text)}
          className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent-gold)] px-5 py-2.5 text-sm font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)]"
        >
          {mode === 'reimport' ? (
            <>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Update village
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" aria-hidden="true" />
              Import village
            </>
          )}
        </button>
      </div>
    </div>
  );

  if (mode === 'onboarding') {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xl shadow-black/30 sm:p-7">
        {body}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--bg-scrim)] p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={heading}
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div className="animate-modal-in pb-safe max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-b-0 border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl sm:rounded-2xl sm:border-b sm:p-6">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-strong)] sm:hidden" aria-hidden="true" />
        {body}
      </div>
    </div>
  );
}
