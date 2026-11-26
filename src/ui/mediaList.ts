/** Media list helpers: the source-account filter, filtering, sorting and ranges (pure, unit tested). */

import { FLAG, type MediaInfo } from '../data/types';

export type MediaSort = 'reach' | 'multiplier' | 'newest' | 'oldest' | 'sentiment' | 'comments';

/** Total reach per direct reach: 1 + one-hop / direct. null without direct reach. */
export function reachMultiplier(m: MediaInfo): number | null {
  return m.directCount > 0 ? (m.directCount + m.hopCount) / m.directCount : null;
}

export interface MediaFilter {
  text: string;
  kind: string;
  from: string;   // YYYY-MM-DD or ''
  to: string;
}

/** Media with at least one author among the source (whitelist) accounts. */
export function sourceMedia(media: MediaInfo[], flags: Uint8Array): MediaInfo[] {
  return media.filter((m) => m.authors.some((i) => (flags[i] & FLAG.whitelist) !== 0));
}

export function filterMedia(media: MediaInfo[], f: MediaFilter, sort: MediaSort): MediaInfo[] {
  const q = f.text.trim().toLowerCase().replace(/^@/, '');
  const from = f.from ? Date.parse(`${f.from}T00:00:00Z`) / 1000 : -Infinity;
  const to = f.to ? Date.parse(`${f.to}T23:59:59Z`) / 1000 : Infinity;
  const out = media.filter((m) => {
    if (f.kind && m.kind !== f.kind) return false;
    if (m.takenAt != null && (m.takenAt < from || m.takenAt > to)) return false;
    if ((f.from || f.to) && m.takenAt == null) return false;
    if (!q) return true;
    return (m.owner ?? '').toLowerCase().includes(q) || (m.code ?? '').toLowerCase().includes(q)
      || (m.caption ?? '').toLowerCase().includes(q);
  });
  const key: Record<MediaSort, (m: MediaInfo) => number> = {
    reach: (m) => -(m.directCount + m.hopCount),
    // without direct reach the multiplier is undefined: last
    multiplier: (m) => -(reachMultiplier(m) ?? -1),
    newest: (m) => -(m.takenAt ?? 0),
    oldest: (m) => m.takenAt ?? Infinity,
    sentiment: (m) => -(m.meanSentiment ?? -99),
    comments: (m) => -(m.comments ?? 0),
  };
  return out.sort((a, b) => key[sort](a) - key[sort](b));
}

/** Range selection between two positions of the visible list (inclusive). */
export function rangeBetween(list: MediaInfo[], a: string, b: string): string[] {
  const i = list.findIndex((m) => m.pk === a);
  const j = list.findIndex((m) => m.pk === b);
  if (i < 0 || j < 0) return [b];
  const [lo, hi] = i < j ? [i, j] : [j, i];
  return list.slice(lo, hi + 1).map((m) => m.pk);
}
