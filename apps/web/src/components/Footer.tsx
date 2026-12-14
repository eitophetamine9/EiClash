import type { Dataset, DiscountConfig } from '@eiclashtracker/core';

interface FooterProps {
  dataset: Dataset;
  discounts: DiscountConfig;
}

export function Footer({ dataset, discounts }: FooterProps) {
  return (
    <footer className="mt-12 border-t border-[#38312B] bg-[#13100E] px-4 py-6 text-xs text-[#9E9386]">
      <div className="mx-auto max-w-6xl space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[#B5AA9C]">
          <span className="font-display font-semibold text-[#F4EFE7]">EiClashTracker</span>
          <span>
            Dataset <code className="text-[#D6CEC2]">{dataset.datasetVersion}</code> (source:{' '}
            <a
              href={dataset.source.url}
              target="_blank"
              rel="noreferrer"
              className="underline decoration-[#564B41] underline-offset-2 hover:text-[#E8AA2C]"
            >
              {dataset.source.name}
            </a>
            , {dataset.source.license}) · Discounts v{discounts.version}
          </span>
        </div>

        <p className="leading-relaxed text-[#8E8478]">
          This content is not affiliated with, endorsed, sponsored, or specifically approved by
          Supercell and Supercell is not responsible for it. For more information see Supercell&apos;s
          Fan Content Policy:{' '}
          <a
            href="https://www.supercell.com/fan-content-policy"
            target="_blank"
            rel="noreferrer"
            className="underline decoration-[#564B41] underline-offset-2 hover:text-[#F4EFE7]"
          >
            www.supercell.com/fan-content-policy
          </a>
          .
        </p>

        <p className="text-[#7B7268]">
          Upgrade costs and times are sourced from community game-data extracts and may lag behind
          recent balance patches. Season Boost values are placeholders configurable in{' '}
          <code>packages/data/discounts.json</code>.
        </p>
      </div>
    </footer>
  );
}
