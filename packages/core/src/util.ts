/** Normalise a Clash of Clans player tag: uppercase, '#' prefix, letter O -> digit 0. Returns null if invalid. */
export function normalizeTag(input: string | null | undefined): string | null {
  if (!input) return null;
  const cleaned = String(input).trim().toUpperCase().replace(/^#/, '').replace(/O/g, '0');
  // Supercell tags use the alphabet 0289PYLQGRJCUV
  if (!/^[0289PYLQGRJCUV]{3,15}$/.test(cleaned)) return null;
  return `#${cleaned}`;
}

let counter = 0;
/** Random id; uses crypto.randomUUID when available. */
export function makeId(prefix = ''): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return prefix + g.crypto.randomUUID();
  counter += 1;
  return `${prefix}${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function addCost(target: Record<string, number>, add: Record<string, number>, factor = 1): void {
  for (const [k, v] of Object.entries(add)) {
    target[k] = (target[k] ?? 0) + v * factor;
  }
}
