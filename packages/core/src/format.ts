/** Format seconds into a readable Clash-style duration, e.g. "4d 12h 30m" or "14m 05s". */
export function formatDuration(totalSeconds: number, { maxParts = 3, showSeconds = true } = {}): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  if (s === 0) return '0s';
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || (days > 0 && mins > 0)) parts.push(`${hours}h`);
  if (mins > 0 || (hours > 0 && secs > 0 && showSeconds)) parts.push(`${mins}m`);
  if (showSeconds && (parts.length === 0 || (days === 0 && secs > 0))) {
    parts.push(`${secs}s`);
  }
  return parts.slice(0, maxParts).join(' ');
}

/** Compact countdown format for live timers, e.g. "2d 04h 12m" or "04h 12m 08s". */
export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  if (totalSec === 0) return '0s';
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (d > 0) return `${d}d ${pad(h)}h ${pad(m)}m ${pad(s)}s`;
  if (h > 0) return `${h}h ${pad(m)}m ${pad(s)}s`;
  if (m > 0) return `${m}m ${pad(s)}s`;
  return `${s}s`;
}

/** Format large resource numbers cleanly: 12,450,000 -> "12.45M", 450,000 -> "450K". */
export function formatResource(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '0';
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '')}B`;
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
  if (amount >= 10_000) return `${(amount / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return Math.round(amount).toLocaleString('en-US');
}

/** Human-readable relative elapsed label, e.g. "just now", "5m ago", "3h ago", "2d ago". */
export function formatRelativeTime(timestampMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 45) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

export function formatPercent(pct: number): string {
  if (!Number.isFinite(pct)) return '0%';
  if (pct >= 99.95) return '100%';
  if (pct <= 0) return '0%';
  return `${pct.toFixed(1)}%`;
}
