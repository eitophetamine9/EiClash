import { Cloud, HardDrive } from 'lucide-react';
import type { Dataset, DiscountConfig } from '@eiclashtracker/core';
import type { DatasetSource } from '../api';

interface FooterProps {
  dataset: Dataset;
  discounts: DiscountConfig;
  datasetSource: DatasetSource;
  hasMobileNav?: boolean;
}

export function Footer({ dataset, discounts, datasetSource, hasMobileNav = false }: FooterProps) {
  return (
    <footer
      className={`mt-12 border-t border-[var(--border-subtle)] bg-[var(--bg-footer)] px-4 pt-6 text-xs text-[var(--text-muted)] ${
        hasMobileNav ? 'pb-mobile-nav' : 'pb-6 pb-safe'
      }`}
    >
      <div className="mx-auto max-w-6xl space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--text-secondary)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display font-bold text-[var(--text-primary)]">
              EiClashTracker
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                datasetSource === 'server'
                  ? 'border-[var(--status-success)]/40 bg-[var(--status-success)]/10 text-[var(--status-success-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
              title={
                datasetSource === 'server'
                  ? 'Upgrade dataset loaded live from /api/dataset'
                  : 'Offline fallback: using bundled @eiclashtracker/data package'
              }
            >
              {datasetSource === 'server' ? (
                <>
                  <Cloud className="h-3 w-3" aria-hidden="true" />
                  Live API dataset
                </>
              ) : (
                <>
                  <HardDrive className="h-3 w-3" aria-hidden="true" />
                  Bundled dataset
                </>
              )}
            </span>
          </div>

          <span>
            Dataset <code className="text-[var(--text-primary)]">{dataset.datasetVersion}</code>{' '}
            (source:{' '}
            <a
              href={dataset.source.url}
              target="_blank"
              rel="noreferrer"
              className="underline decoration-[var(--border-strong)] underline-offset-2 transition-colors hover:text-[var(--accent-gold-text)]"
            >
              {dataset.source.name}
            </a>
            , {dataset.source.license}) · Discounts v{discounts.version}
          </span>
        </div>

        <p className="leading-relaxed text-[var(--text-muted)]">
          This content is not affiliated with, endorsed, sponsored, or specifically approved by
          Supercell and Supercell is not responsible for it. For more information see Supercell&apos;s
          Fan Content Policy:{' '}
          <a
            href="https://www.supercell.com/fan-content-policy"
            target="_blank"
            rel="noreferrer"
            className="underline decoration-[var(--border-strong)] underline-offset-2 transition-colors hover:text-[var(--text-primary)]"
          >
            www.supercell.com/fan-content-policy
          </a>
          .
        </p>

        <p className="text-[var(--text-muted)]">
          Upgrade costs and times are sourced from community game-data extracts and may lag behind
          recent balance patches. Game sprites are loaded via ClashKing Assets CDN. Season Boost
          values are placeholders configurable in{' '}
          <code className="text-[var(--text-secondary)]">packages/data/discounts.json</code>.
        </p>
      </div>
    </footer>
  );
}
