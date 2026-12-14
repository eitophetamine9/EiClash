import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileUp, Sparkles, Upload, X } from 'lucide-react';
import { parseExport, type ParseError, type Village } from '@eiclashtracker/core';
import { dataset, idMap } from '../data';
import { buildSampleExportJson } from '../sampleExport';

interface ImportPanelProps {
  mode: 'onboarding' | 'reimport' | 'add';
  targetVillage?: Village;
  onImport: (village: Village, rawMode: 'onboarding' | 'reimport' | 'add') => void;
  onClose?: () => void;
}

export function ImportPanel({ mode, targetVillage, onImport, onClose }: ImportPanelProps) {
  const [text, setText] = useState('');
  const [villageName, setVillageName] = useState(mode === 'reimport' ? (targetVillage?.name ?? '') : '');
  const [errors, setErrors] = useState<ParseError[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
      name: trimmedName || result.village.name || (result.village.tag ? `Village ${result.village.tag}` : `Town Hall ${result.village.townHall.value}`),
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

  const body = (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F4EFE7] sm:text-2xl">{heading}</h2>
          <p className="mt-1 text-sm text-[#B5AA9C]">
            {mode === 'reimport'
              ? 'Paste a fresh in-game export to update building levels and reconcile finished or cancelled timers.'
              : 'Buildings, walls, traps, and live builder timers come directly from the official in-game JSON export. Everything stays in your browser.'}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-[#B5AA9C] hover:bg-[#2A2520] hover:text-[#F4EFE7]"
            aria-label="Close import dialog"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* In-game export instructions */}
      <div className="rounded-lg border border-[#38312B] bg-[#161311] px-4 py-3 text-sm text-[#D6CEC2]">
        <div className="font-medium text-[#F4EFE7]">How to copy your village data in Clash of Clans</div>
        <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-xs text-[#B5AA9C] sm:text-sm">
          <li>Open Clash of Clans and tap <span className="text-[#F4EFE7]">Settings</span> (gear icon).</li>
          <li>Tap <span className="text-[#F4EFE7]">More Settings</span> and scroll to <span className="text-[#F4EFE7]">Data Export</span>.</li>
          <li>Tap <span className="text-[#F4EFE7]">Copy</span> to put the village JSON on your clipboard, then paste it below.</li>
        </ol>
      </div>

      {/* Optional village label */}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[#B5AA9C]">Village label (optional)</span>
          <input
            type="text"
            value={villageName}
            onChange={(e) => setVillageName(e.target.value)}
            placeholder="e.g. Main Account, Alt TH12"
            className="w-full rounded-lg border border-[#38312B] bg-[#161311] px-3 py-2 text-sm text-[#F4EFE7] placeholder-[#7B7268] focus:border-[#E8AA2C] focus:outline-none"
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
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#38312B] bg-[#2A2520] px-3.5 py-2 text-sm font-medium text-[#F4EFE7] hover:border-[#564B41] hover:bg-[#332D27]"
          >
            <FileUp className="h-4 w-4 text-[#E8AA2C]" />
            {fileName ? `Loaded: ${fileName}` : 'Upload .json export file'}
          </button>
        </div>
      </div>

      {/* JSON textarea */}
      <div>
        <div className="mb-1 flex items-center justify-between">
          <label htmlFor="export-json-input" className="text-xs font-medium text-[#B5AA9C]">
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
              className="text-xs text-[#B5AA9C] hover:text-[#F4EFE7]"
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
          className="w-full rounded-lg border border-[#38312B] bg-[#161311] p-3 font-mono text-xs text-[#F4EFE7] placeholder-[#6B6259] focus:border-[#E8AA2C] focus:outline-none"
        />
      </div>

      {/* Validation errors */}
      {errors.length > 0 && (
        <div
          role="alert"
          className="rounded-lg border border-[#E55353]/40 bg-[#E55353]/10 px-4 py-3 text-sm text-[#F9B4B4]"
        >
          <div className="flex items-center gap-2 font-semibold text-[#FF8A8A]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            Export validation failed ({errors.length} {errors.length === 1 ? 'issue' : 'issues'})
          </div>
          <ul className="mt-2 space-y-1 text-xs">
            {errors.slice(0, 8).map((err, i) => (
              <li key={`${err.path}-${i}`} className="flex flex-wrap gap-1.5">
                <code className="rounded bg-[#161311]/70 px-1.5 py-0.5 text-[#F4EFE7]">{err.path}</code>
                <span>{err.message}</span>
              </li>
            ))}
            {errors.length > 8 && (
              <li className="text-[#D6CEC2]">…and {errors.length - 8} more validation issues.</li>
            )}
          </ul>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={handleLoadSample}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#38312B] bg-transparent px-4 py-2.5 text-sm font-medium text-[#D6CEC2] hover:border-[#E8AA2C]/50 hover:bg-[#2A2520] hover:text-[#F4EFE7]"
        >
          <Sparkles className="h-4 w-4 text-[#E8AA2C]" />
          Load sample TH12 village
        </button>

        <button
          type="button"
          onClick={() => handleSubmit(text)}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#E8AA2C] px-5 py-2.5 text-sm font-semibold text-[#161311] hover:bg-[#F2BA43] active:bg-[#D89B22]"
        >
          {mode === 'reimport' ? (
            <>
              <CheckCircle2 className="h-4 w-4" />
              Update village
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" />
              Import village
            </>
          )}
        </button>
      </div>
    </div>
  );

  if (mode === 'onboarding') {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-[#38312B] bg-[#211D19] p-5 shadow-xl shadow-black/30 sm:p-7">
        {body}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={heading}
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#38312B] bg-[#211D19] p-5 shadow-2xl sm:p-6">
        {body}
      </div>
    </div>
  );
}
