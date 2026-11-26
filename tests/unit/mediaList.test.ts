import { describe, expect, it } from 'vitest';

import { FLAG, type MediaInfo } from '../../src/data/types';
import { filterMedia, rangeBetween, reachMultiplier, sourceMedia } from '../../src/ui/mediaList';

const m = (pk: string, owner: string, day: string, extra: Partial<MediaInfo> = {}): MediaInfo => ({
  pk, code: pk.toUpperCase(), ownerIdx: 0, owner, kind: 'post', takenAt: Date.parse(`${day}T12:00:00Z`) / 1000,
  caption: `caption ${pk}`, likes: 1, comments: 1, meanSentiment: null, nRated: null, directCount: 0, hopCount: 0,
  absorbedReached: 0, hasThumbnail: false, authors: [0], files: [], ...extra,
});

const media = [
  m('a', 'gsf', '2025-10-01', { directCount: 5 }),
  m('b', 'gsf', '2025-10-03', { kind: 'reel', directCount: 50 }),
  m('c', 'italia', '2025-09-20', { directCount: 1, hopCount: 100 }),
];
const none = { text: '', kind: '', from: '', to: '' };

describe('media list', () => {
  it('filters by text, kind and date range', () => {
    expect(filterMedia(media, { ...none, text: '@ital' }, 'newest').map((x) => x.pk)).toEqual(['c']);
    expect(filterMedia(media, { ...none, kind: 'reel' }, 'newest').map((x) => x.pk)).toEqual(['b']);
    expect(filterMedia(media, { ...none, from: '2025-10-01', to: '2025-10-02' }, 'newest').map((x) => x.pk)).toEqual(['a']);
  });

  it('sorts by date and reach (reach = direct + one hop, largest first)', () => {
    expect(filterMedia(media, none, 'newest').map((x) => x.pk)).toEqual(['b', 'a', 'c']);
    expect(filterMedia(media, none, 'reach').map((x) => x.pk)).toEqual(['c', 'b', 'a']);
  });

  it('sorts by the reach multiplier (total reach per direct reach); without direct reach last', () => {
    const x = [
      m('p', 'o', '2025-10-01', { directCount: 10, hopCount: 10 }),    // ×2
      m('q', 'o', '2025-10-01', { directCount: 1, hopCount: 30 }),     // ×31
      m('r', 'o', '2025-10-01', { directCount: 0, hopCount: 99 }),     // no multiplier
      m('s', 'o', '2025-10-01', { directCount: 5, hopCount: 0 }),      // ×1
    ];
    expect(reachMultiplier(x[1])).toBe(31);
    expect(reachMultiplier(x[2])).toBeNull();
    expect(filterMedia(x, none, 'multiplier').map((y) => y.pk)).toEqual(['q', 'p', 's', 'r']);
  });

  it('keeps the media with at least one source account among the authors', () => {
    const flags = new Uint8Array([0, FLAG.whitelist, 0]);
    const withCoauthor = [
      m('x', 'someone', '2025-10-01', { authors: [2, 1] }),   // co-author 1 is a source account
      m('y', 'someone', '2025-10-01', { authors: [2] }),
      m('z', 'someone', '2025-10-01', { authors: [] }),
    ];
    expect(sourceMedia(withCoauthor, flags).map((x) => x.pk)).toEqual(['x']);
  });

  it('selects ranges in list order', () => {
    expect(rangeBetween(media, 'c', 'a')).toEqual(['a', 'b', 'c']);
  });
});
