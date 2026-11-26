/**
 * Zoom and pan of the time seeker (pure functions, unit tested).
 *
 * A window is [start, end] in seconds since t0, always inside the bundle's [t_min, t_max]. Its span is at
 * least MIN_SPAN, so one day can be read as a bar, and at most the whole timeline.
 */

export const DAY = 86_400;
/** the closest zoom: a few days */
export const MIN_SPAN = 3 * DAY;

export interface TimeWindow {
  start: number;
  end: number;
}

export interface TimeBounds {
  t0: number;
  t_min: number;
  t_max: number;
}

/** The first view: mid August to the end of September 2025 (seconds since t0). */
export function defaultWindow(bounds: TimeBounds): TimeWindow {
  const start = Date.parse('2025-08-15T00:00:00Z') / 1000 - bounds.t0;
  const end = Date.parse('2025-10-01T00:00:00Z') / 1000 - bounds.t0;
  return clampWindow({ start, end }, bounds);
}

/**
 * The window that holds ``share`` of the given times (seconds since t0): it leaves out the same share of the
 * earliest and the latest ones. Times that are not finite (never active) do not count.
 */
export function shareWindow(times: ArrayLike<number>, bounds: TimeBounds, share = 0.7): TimeWindow {
  const finite = Float64Array.from(times).filter((t) => Number.isFinite(t)).sort();
  if (finite.length < 2) return defaultWindow(bounds);
  const tail = (1 - share) / 2;
  const at = (q: number) => finite[Math.min(finite.length - 1, Math.floor(q * (finite.length - 1)))];
  return clampWindow({ start: at(tail), end: at(1 - tail) }, bounds);
}

/** Shift the window into the bounds, and keep its span within the limits. */
export function clampWindow(w: TimeWindow, bounds: TimeBounds): TimeWindow {
  const full = bounds.t_max - bounds.t_min;
  const span = Math.min(full, Math.max(Math.min(MIN_SPAN, full), w.end - w.start));
  let start = Math.min(Math.max(w.start, bounds.t_min), bounds.t_max - span);
  start = Math.max(start, bounds.t_min);
  return { start, end: start + span };
}

/**
 * Zoom by ``factor`` (below 1 zooms in) around ``anchor``: the time under the anchor stays where it is on
 * the track.
 */
export function zoomWindow(w: TimeWindow, bounds: TimeBounds, factor: number, anchor: number): TimeWindow {
  const span = w.end - w.start;
  const next = Math.min(bounds.t_max - bounds.t_min, Math.max(MIN_SPAN, span * factor));
  const share = span > 0 ? (anchor - w.start) / span : 0.5;
  const start = anchor - share * next;
  return clampWindow({ start, end: start + next }, bounds);
}

export function panWindow(w: TimeWindow, bounds: TimeBounds, delta: number): TimeWindow {
  return clampWindow({ start: w.start + delta, end: w.end + delta }, bounds);
}

/** Bring time ``t`` into view (the playhead near the left edge, as video players do). */
export function followWindow(w: TimeWindow, bounds: TimeBounds, t: number): TimeWindow {
  if (t >= w.start && t <= w.end) return w;
  const span = w.end - w.start;
  return clampWindow({ start: t - 0.1 * span, end: t - 0.1 * span + span }, bounds);
}
