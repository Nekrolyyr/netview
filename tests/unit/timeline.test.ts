import { describe, expect, it } from 'vitest';

import {
  DAY, defaultWindow, followWindow, MIN_SPAN, panWindow, shareWindow, zoomWindow, type TimeBounds,
} from '../../src/filters/timeline';

/** 2025-06-20 … 2026-10-05, like the real bundle */
const T0 = Date.parse('2025-06-20T00:00:00Z') / 1000;
const bounds: TimeBounds = { t0: T0, t_min: 0, t_max: 472 * DAY };
const at = (day: string) => Date.parse(`${day}T00:00:00Z`) / 1000 - T0;

describe('time window', () => {
  it('starts mid August to the end of September 2025', () => {
    const w = defaultWindow(bounds);
    expect(w.start).toBe(at('2025-08-15'));
    expect(w.end).toBe(at('2025-10-01'));
  });

  it('fits the middle share of the connections, ignoring the never active ones', () => {
    // 100 connections at days 0 … 99, plus two never active (Infinity)
    const times = [...Array.from({ length: 100 }, (_, i) => i * DAY), Infinity, Infinity];
    const w = shareWindow(times, bounds, 0.7);
    // 70 % of the connections: from the 15th to the 85th percentile, days 14 … 84
    expect(w.start / DAY).toBeCloseTo(14, 0);
    expect(w.end / DAY).toBeCloseTo(84, 0);
  });

  it('falls back to the default window without enough connections', () => {
    expect(shareWindow([Infinity, 5], bounds)).toEqual(defaultWindow(bounds));
  });

  it('zooms around the anchor, which keeps its place on the track', () => {
    const w = { start: 100 * DAY, end: 200 * DAY };
    const z = zoomWindow(w, bounds, 0.5, 150 * DAY);
    expect(z.end - z.start).toBeCloseTo(50 * DAY);
    expect((150 * DAY - z.start) / (z.end - z.start)).toBeCloseTo(0.5);
  });

  it('never zooms closer than a few days or wider than the timeline', () => {
    const w = { start: 0, end: 10 * DAY };
    expect(zoomWindow(w, bounds, 0.0001, 5 * DAY).end - zoomWindow(w, bounds, 0.0001, 5 * DAY).start).toBe(MIN_SPAN);
    const out = zoomWindow(w, bounds, 1000, 5 * DAY);
    expect(out).toEqual({ start: 0, end: 472 * DAY });
  });

  it('stays inside the bundle when zooming out at an edge', () => {
    const w = { start: 0, end: 20 * DAY };
    const out = zoomWindow(w, bounds, 3, 0);
    expect(out.start).toBeGreaterThanOrEqual(0);
    expect(out.end).toBeLessThanOrEqual(472 * DAY);
  });

  it('pans without leaving the bundle', () => {
    const w = { start: 10 * DAY, end: 20 * DAY };
    expect(panWindow(w, bounds, 5 * DAY)).toEqual({ start: 15 * DAY, end: 25 * DAY });
    expect(panWindow(w, bounds, -50 * DAY)).toEqual({ start: 0, end: 10 * DAY });
  });

  it('brings a time out of the view into it, the playhead near the left edge', () => {
    const w = { start: 10 * DAY, end: 20 * DAY };
    expect(followWindow(w, bounds, 15 * DAY)).toBe(w);
    const moved = followWindow(w, bounds, 40 * DAY);
    expect(moved.end - moved.start).toBeCloseTo(10 * DAY);
    expect(moved.start).toBeCloseTo(40 * DAY - 1 * DAY);
  });
});
