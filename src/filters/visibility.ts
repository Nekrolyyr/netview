/** Which elements each view mode shows (plan §4). Pure functions, unit tested. */

import { FLAG, UNCLUSTERED } from '../data/types';
import type { LayoutKind } from '../render/layouts';

export type ViewMode = 'network' | 'sentiment' | 'radial' | 'sphere';

/** Node positions per mode: the exported 3D layout or one of the ordered, flat layouts. */
export const MODE_LAYOUT: Record<ViewMode, LayoutKind> = {
  network: 'force', sentiment: 'sentiment', radial: 'radial', sphere: 'sphere',
};

export interface ModeStyle {
  edges: number;      // edge layer opacity
  clouds: number;     // cloud layer opacity
}

export const MODE_STYLE: Record<ViewMode, ModeStyle> = {
  network: { edges: 1, clouds: 0.18 },
  sentiment: { edges: 1, clouds: 1 },
  radial: { edges: 1, clouds: 1 },
  // the ball paints the communities itself
  sphere: { edges: 0.3, clouds: 0 },
};

/**
 * A community the sentiment view places: rated, and not the source accounts. Source accounts and
 * communities without a rating are left out of that view, together with their accounts.
 */
export function isSentimentCommunity(c: { isSource: boolean; meanSentiment: number | null }): boolean {
  return !c.isSource && c.meanSentiment !== null && Number.isFinite(c.meanSentiment);
}

/** Per community: whether its cloud, its label and its accounts are shown in the mode. */
export function communityShown(mode: ViewMode, communities: { isSource: boolean; meanSentiment: number | null }[]): boolean[] {
  return communities.map((c) => mode !== 'sentiment' || isSentimentCommunity(c));
}

/** 1 = visible, 0 = hidden, per node. */
export function nodeVisibility(mode: ViewMode, flags: Uint8Array, community: Uint16Array, shown: boolean[],
  out = new Float32Array(flags.length)): Float32Array {
  for (let i = 0; i < flags.length; i++) {
    let v = true;
    if (mode === 'sentiment') {
      const c = community[i];
      v = (flags[i] & FLAG.whitelist) === 0 && c !== UNCLUSTERED && shown[c] === true;
    }
    out[i] = v ? 1 : 0;
  }
  return out;
}

/** Nodes that may carry a label: influencers and whitelist (source) accounts. */
export function isLabelled(flag: number): boolean {
  return (flag & (FLAG.influencer | FLAG.whitelist)) !== 0;
}
