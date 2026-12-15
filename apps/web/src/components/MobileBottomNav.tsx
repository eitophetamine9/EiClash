import { useEffect, useState } from 'react';
import { Bell, CalendarClock, Clock, LayoutDashboard, ListChecks } from 'lucide-react';

export type MobileNavSection = 'progress' | 'timers' | 'planner' | 'upgrades';

interface MobileBottomNavProps {
  activeTimersCount: number;
  alertsActive: boolean;
  onOpenAlerts: () => void;
}

const SECTION_IDS: Record<MobileNavSection, string> = {
  progress: 'section-progress',
  timers: 'section-timers',
  planner: 'section-planner',
  upgrades: 'section-upgrades',
};

export function MobileBottomNav({
  activeTimersCount,
  alertsActive,
  onOpenAlerts,
}: MobileBottomNavProps) {
  const [active, setActive] = useState<MobileNavSection>('progress');

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const entriesMap = new Map<MobileNavSection, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const match = (Object.entries(SECTION_IDS) as [MobileNavSection, string][]).find(
            ([, id]) => id === entry.target.id,
          );
          if (match) {
            entriesMap.set(match[0], entry.isIntersecting ? entry.intersectionRatio : 0);
          }
        }
        let best: MobileNavSection | null = null;
        let bestScore = 0;
        for (const [sec, ratio] of entriesMap.entries()) {
          if (ratio > bestScore) {
            bestScore = ratio;
            best = sec;
          }
        }
        if (best) setActive(best);
      },
      { rootMargin: '-18% 0px -55% 0px', threshold: [0, 0.15, 0.4, 0.7] },
    );

    for (const id of Object.values(SECTION_IDS)) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, []);

  const jumpTo = (section: MobileNavSection) => {
    setActive(section);
    const el = document.getElementById(SECTION_IDS[section]);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const navItems: {
    id: MobileNavSection;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }[] = [
    { id: 'progress', label: 'Progress', icon: LayoutDashboard },
    { id: 'timers', label: 'Timers', icon: Clock, badge: activeTimersCount > 0 ? activeTimersCount : undefined },
    { id: 'planner', label: 'Planner', icon: CalendarClock },
    { id: 'upgrades', label: 'Upgrades', icon: ListChecks },
  ];

  return (
    <nav
      aria-label="Mobile section navigation"
      className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-header)] backdrop-blur-md md:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 items-center px-1.5 py-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isCurrent = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => jumpTo(item.id)}
              aria-current={isCurrent ? 'location' : undefined}
              className={`press-scale relative flex min-h-[48px] min-w-[44px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold transition-colors ${
                isCurrent
                  ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary-text)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="relative inline-flex">
                <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                {item.badge !== undefined && (
                  <span className="absolute -top-1.5 -right-2.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-[var(--accent-gold)] px-1 text-[10px] leading-4 font-bold text-[var(--text-on-accent)] tabular-nums">
                    {item.badge}
                  </span>
                )}
              </span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenAlerts}
          className="press-scale relative flex min-h-[48px] min-w-[44px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-raised)] hover:text-[var(--text-primary)]"
        >
          <span className="relative inline-flex">
            <Bell className="h-4.5 w-4.5" aria-hidden="true" />
            {alertsActive && (
              <span
                className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[var(--accent-api)] ring-2 ring-[var(--bg-canvas)]"
                aria-hidden="true"
              />
            )}
          </span>
          <span className="truncate">Alerts</span>
        </button>
      </div>
    </nav>
  );
}
