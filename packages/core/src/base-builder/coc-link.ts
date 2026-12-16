export interface ParsedCocLayoutUrl {
  url: string;
  layoutId: string;
  hallLevel?: number;
  villageKind?: 'HV' | 'WB' | 'BB';
}

export type CocLayoutUrlValidation =
  | { ok: true; parsed: ParsedCocLayoutUrl }
  | { ok: false; error: string };

/**
 * Validate an official Clash of Clans in-game base copy link (`OpenLayout`).
 *
 * Official format:
 *   https://link.clashofclans.com/<lang>?action=OpenLayout&id=TH16%3AHV%3A...
 *
 * Supercell mints the cryptographic payload server-side; EiClash validates and preserves
 * the player's official link so it can render a scannable in-game QR code and 1-tap open link.
 */
export function validateCocLayoutUrl(raw: string): CocLayoutUrlValidation {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Paste an official Clash of Clans base copy link.' };
  }
  if (trimmed.length > 512) {
    return { ok: false, error: 'Base copy link is too long.' };
  }

  const urlMatch = /^https:\/\/([^/?#\s]+)([^#\s]*)$/i.exec(trimmed);
  if (!urlMatch) {
    return { ok: false, error: 'Clash of Clans links must be valid https:// URLs.' };
  }

  const host = urlMatch[1]!.toLowerCase();
  if (host !== 'link.clashofclans.com') {
    return {
      ok: false,
      error:
        'Link must point to https://link.clashofclans.com (exported via Share Link in Clash of Clans).',
    };
  }

  const rest = urlMatch[2] ?? '';
  const qIdx = rest.indexOf('?');
  if (qIdx < 0) {
    return {
      ok: false,
      error: 'Link must include ?action=OpenLayout&id=... from the in-game Layout Editor.',
    };
  }

  const query = rest.slice(qIdx + 1);
  const params = new Map<string, string>();
  for (const part of query.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const k = eq >= 0 ? part.slice(0, eq) : part;
    const v = eq >= 0 ? part.slice(eq + 1) : '';
    try {
      params.set(decodeURIComponent(k), decodeURIComponent(v));
    } catch {
      return { ok: false, error: 'Malformed URL encoding in Clash of Clans layout link.' };
    }
  }

  const action = params.get('action');
  const id = params.get('id')?.trim();
  if (action !== 'OpenLayout' || !id) {
    return {
      ok: false,
      error: 'Link must include ?action=OpenLayout&id=... from the in-game Layout Editor.',
    };
  }

  const match = /^(?:TH|BH)(\d+):(HV|WB|BB):/i.exec(id);
  return {
    ok: true,
    parsed: {
      url: trimmed,
      layoutId: id,
      ...(match
        ? {
            hallLevel: Number(match[1]),
            villageKind: match[2]!.toUpperCase() as 'HV' | 'WB' | 'BB',
          }
        : {}),
    },
  };
}
