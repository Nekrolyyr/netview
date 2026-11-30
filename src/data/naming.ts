/**
 * Names for the communities (pure, unit tested). The name the analyzer's LLM gave a community
 * (``communities.name`` in the bundle) comes first; without one the community is named after the
 * biographies of its members, and failing that it gets a plain number (``communityLabel``).
 *
 * A word names a community when several of its members use it and few other communities do (its document
 * frequency is weighted by how rare it is across all biographies). Communities with fewer than
 * ``minBios`` biographies get no name: the caller falls back to a plain number.
 */

/** Words that say nothing about a community (English, German, French, Spanish, Italian, Dutch and bio filler). */
const STOP = new Set([
  'the', 'and', 'for', 'with', 'your', 'you', 'our', 'from', 'that', 'this', 'are', 'was', 'has', 'have', 'not',
  'all', 'new', 'one', 'who', 'what', 'about', 'more', 'here', 'their', 'they', 'his', 'her', 'its', 'via',
  'und', 'der', 'die', 'das', 'mit', 'für', 'auf', 'ist', 'von', 'ein', 'eine', 'den', 'dem', 'des',
  'les', 'une', 'pour', 'avec', 'sur', 'par', 'est', 'aux', 'del', 'los', 'las', 'para', 'con', 'una', 'por',
  'che', 'per', 'il', 'di', 'della', 'gli', 'een', 'het', 'voor', 'met', 'van', 'och',
  'official', 'account', 'page', 'follow', 'follows', 'following', 'instagram', 'link', 'links', 'bio', 'dm',
  'email', 'contact', 'inquiries', 'click', 'below', 'live', 'life', 'love', 'world', 'com', 'www', 'http', 'https',
]);

/** Words of a biography: lower-case letter runs of three or more, without links, @handles and stop words. */
export function bioWords(bio: string): string[] {
  const text = bio.toLowerCase()
    .replace(/https?:\/\/\S+|www\.\S+/g, ' ')
    .replace(/@[\p{L}\p{N}._]+/gu, ' ');
  return [...text.matchAll(/\p{L}{3,}/gu)].map((m) => m[0]).filter((w) => !STOP.has(w));
}

export interface Member {
  community: number;
  bio: string;
}

/**
 * One name per community id (0 … count − 1), or null where the members' biographies say too little.
 * ``words``: how many words make a name.
 */
export function communityNames(members: Member[], count: number, { minBios = 2, words = 2 } = {}): (string | null)[] {
  const inCommunity = Array.from({ length: count }, () => new Map<string, number>());
  const everywhere = new Map<string, number>();
  const bios = new Array<number>(count).fill(0);
  for (const { community, bio } of members) {
    if (community < 0 || community >= count) continue;
    bios[community]++;
    for (const w of new Set(bioWords(bio))) {
      inCommunity[community].set(w, (inCommunity[community].get(w) ?? 0) + 1);
      everywhere.set(w, (everywhere.get(w) ?? 0) + 1);
    }
  }
  const total = members.length;
  return inCommunity.map((counts, c) => {
    if (bios[c] < minBios) return null;
    const ranked = [...counts]
      .filter(([, df]) => df >= 2)
      .map(([w, df]) => ({ w, score: df * Math.log((total + 1) / ((everywhere.get(w) ?? 0) + 1)) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.w.localeCompare(b.w));
    if (!ranked.length) return null;
    return ranked.slice(0, words).map((x) => capitalise(x.w)).join(' · ');
  });
}

function capitalise(word: string): string {
  return word.charAt(0).toLocaleUpperCase() + word.slice(1);
}

export type LabelSource = 'llm' | 'bios' | 'number' | 'source';

/** The label a community shows: the LLM name, else the biography words, else ``Community n``. */
export function communityLabel(
  c: { id: number; isSource: boolean; label: string; name: string | null },
  fromBios: string | null | undefined,
): { label: string; labelSource: LabelSource } {
  if (c.isSource) return { label: c.label, labelSource: 'source' };
  const name = c.name?.trim();
  if (name) return { label: name, labelSource: 'llm' };
  if (fromBios) return { label: fromBios, labelSource: 'bios' };
  return { label: `Community ${c.id + 1}`, labelSource: 'number' };
}
