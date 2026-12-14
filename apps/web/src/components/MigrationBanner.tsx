import { CloudUpload, Loader2, X } from 'lucide-react';
import type { MigratePayloadItem } from '../api';
import { getTownHallAssetUrl } from '../assets';
import { GameAsset } from './GameAsset';

interface MigrationBannerProps {
  pending: MigratePayloadItem[];
  migrating: boolean;
  onMigrate: () => void;
  onDismiss: () => void;
}

export function MigrationBanner({
  pending,
  migrating,
  onMigrate,
  onDismiss,
}: MigrationBannerProps) {
  if (pending.length === 0) return null;

  return (
    <section
      aria-label="Migrate local villages to your account"
      className="rounded-xl border border-[var(--border-gold)] bg-[var(--accent-gold-soft)] p-4 sm:px-5"
    >
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex -space-x-2 pt-0.5">
            {pending.slice(0, 3).map((item) => (
              <GameAsset
                key={item.village.id}
                src={getTownHallAssetUrl(item.village.townHall.value)}
                alt={`Town Hall ${item.village.townHall.value}`}
                width={40}
                height={40}
                category="townhall"
                pedestal
                decorative
              />
            ))}
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-[var(--accent-gold-text)]">
              Migrate local {pending.length === 1 ? 'village' : 'villages'} to your account
            </h2>
            <p className="mt-0.5 text-sm text-[var(--text-primary)]/90">
              Found {pending.length} browser-saved{' '}
              {pending.length === 1 ? 'village' : 'villages'} (
              {pending
                .slice(0, 3)
                .map((p) => `${p.village.name ?? p.village.tag ?? p.village.id} TH${p.village.townHall.value}`)
                .join(', ')}
              {pending.length > 3 ? ` +${pending.length - 3} more` : ''}) not yet synced to your
              account. Existing timers and discounts are preserved.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={onMigrate}
            disabled={migrating}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-[var(--accent-gold)] px-4 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-gold-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {migrating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Migrating...
              </>
            ) : (
              <>
                <CloudUpload className="h-4 w-4" aria-hidden="true" />
                Migrate now
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            disabled={migrating}
            className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-50"
            aria-label="Dismiss migration prompt"
            title="Keep local for now"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
