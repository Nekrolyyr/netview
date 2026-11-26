import { describe, expect, it } from 'vitest';

import { FLAG, UNCLUSTERED } from '../../src/data/types';
import {
  communityShown, isLabelled, isSentimentCommunity, MODE_LAYOUT, MODE_STYLE, nodeVisibility,
} from '../../src/filters/visibility';

const flags = new Uint8Array([
  0,                                       // member of community 0 (rated)
  FLAG.influencer,                         // member of community 0
  0,                                       // member of community 1 (not rated)
  FLAG.unclustered,                        // in no community
  FLAG.whitelist,                          // source account, community 2
]);
const community = new Uint16Array([0, 0, 1, UNCLUSTERED, 2]);
const communities = [
  { isSource: false, meanSentiment: 1.5 },
  { isSource: false, meanSentiment: null },
  { isSource: true, meanSentiment: 3 },
];

describe('view modes', () => {
  it('sentiment leaves out the source accounts, the unrated communities and the accounts in no community', () => {
    const shown = communityShown('sentiment', communities);
    expect(shown).toEqual([true, false, false]);
    expect(Array.from(nodeVisibility('sentiment', flags, community, shown))).toEqual([1, 1, 0, 0, 0]);
    expect(isSentimentCommunity(communities[1])).toBe(false);
  });

  it('network, radial and sphere show every account and community', () => {
    for (const mode of ['network', 'radial', 'sphere'] as const) {
      const shown = communityShown(mode, communities);
      expect(shown).toEqual([true, true, true]);
      expect(Array.from(nodeVisibility(mode, flags, community, shown))).toEqual([1, 1, 1, 1, 1]);
    }
  });

  it('each view has its layout; the ordered views draw their own communities', () => {
    expect(MODE_LAYOUT.network).toBe('force');
    expect(MODE_LAYOUT.radial).toBe('radial');
    expect(MODE_LAYOUT.sentiment).toBe('sentiment');
    expect(MODE_LAYOUT.sphere).toBe('sphere');
    expect(MODE_STYLE.sphere.clouds).toBe(0);              // the ball paints the communities
    expect(MODE_STYLE.network.clouds).toBeLessThan(0.5);   // faint clouds in the network view
  });

  it('labels go to influencers and source accounts', () => {
    expect(Array.from(flags, isLabelled)).toEqual([false, true, false, false, true]);
  });
});
