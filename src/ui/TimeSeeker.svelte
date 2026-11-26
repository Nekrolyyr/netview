<script lang="ts">
  import { onDestroy } from 'svelte';
  import { get } from 'svelte/store';

  import { countActive, effectiveTimes } from '../filters/time';
  import { DAY, followWindow, panWindow, zoomWindow } from '../filters/timeline';
  import { bundle, fitTimeView, playing, playSpeed, reach, seekerTime, timeView } from '../state/store';
  import { compact, formatRel } from './format';

  /** playback: the visible part of the timeline in this many seconds at 1× */
  const PLAY_SECONDS = 40;

  let canvas: HTMLCanvasElement;
  let track: HTMLDivElement;
  let width = $state(600);
  let height = $state(44);
  let hoverT = $state<number | null>(null);
  let dragging = false;

  const meta = $derived($bundle!.meta);
  const bounds = $derived({ t0: meta.t0, t_min: meta.t_min, t_max: meta.t_max });
  const span = $derived(Math.max(1, $timeView.end - $timeView.start));

  /** Bars per day: (exact, derived) – or the reach of the media selection, over the whole timeline. */
  const bars = $derived.by(() => {
    const days = Math.ceil((meta.t_max - meta.t_min) / DAY) + 1;
    const exact = new Float64Array(days);
    const derived = new Float64Array(days);
    const r = $reach;
    if (r) {
      for (let i = 0; i < r.time.length; i++) {
        if (!Number.isFinite(r.time[i])) continue;
        const d = Math.floor((r.time[i] - meta.t_min) / DAY);
        if (d >= 0 && d < days) (r.level[i] === 1 ? exact : derived)[d]++;
      }
    } else {
      for (const row of $bundle!.timeline) {
        const t = Date.parse(`${row.day}T00:00:00Z`) / 1000 - meta.t0;
        const d = Math.floor((t - meta.t_min) / DAY);
        if (d >= 0 && d < days) {
          exact[d] += row.exact;
          derived[d] += row.derived;
        }
      }
    }
    return { days, exact, derived };
  });

  const tEff = $derived($bundle ? effectiveTimes($bundle.arrays.t_act, meta.t_max, $reach) : new Float32Array(0));
  const activeCount = $derived(countActive(tEff, $seekerTime));

  /** CSS pixel of a time on the track (the window is what the track shows). */
  function x(t: number) {
    return ((t - $timeView.start) / span) * width;
  }

  function tAt(px: number) {
    const t = $timeView.start + (px / width) * span;
    return Math.min($timeView.end, Math.max($timeView.start, t));
  }

  $effect(() => {
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const { days, exact, derived } = bars;
    const dayPx = (DAY / span) * width;
    const first = Math.max(0, Math.floor((($timeView.start - meta.t_min) / DAY)));
    const last = Math.min(days - 1, Math.ceil((($timeView.end - meta.t_min) / DAY)));
    // the busiest visible day sets the scale; sqrt, so a few busy days do not flatten the others
    let max = 1;
    for (let d = first; d <= last; d++) max = Math.max(max, exact[d] + derived[d]);
    const scale = (v: number) => (Math.sqrt(v) / Math.sqrt(max)) * (height - 4);
    const cut = x($seekerTime);
    const inside = Math.min(width, Math.max(0, cut));
    for (let d = first; d <= last; d++) {
      const bx = x(meta.t_min + d * DAY);
      const bw = Math.max(1, dayPx - 0.5);
      const he = scale(exact[d] + derived[d]);
      const hx = scale(exact[d]);
      const past = bx + dayPx / 2 <= cut;
      ctx.fillStyle = past ? '#6b5a99' : '#3a3150';
      ctx.fillRect(bx, height - he, bw, he - hx);
      ctx.fillStyle = past ? '#c9b8ff' : '#5a4d78';
      ctx.fillRect(bx, height - hx, bw, hx);
    }
    ctx.fillStyle = 'rgba(13,10,19,0.35)';
    ctx.fillRect(inside, 0, width - inside, height);
    // the seeker: a line, or a dim line at the edge while it is outside the zoomed part
    const onTrack = cut >= 0 && cut <= width;
    ctx.fillStyle = onTrack ? '#ece8f3' : 'rgba(236,232,243,0.4)';
    ctx.fillRect(Math.round(inside) - 1, 0, 2, height);
    if (hoverT !== null) {
      ctx.fillStyle = 'rgba(236,232,243,0.35)';
      ctx.fillRect(Math.round(x(hoverT)), 0, 1, height);
    }
  });

  function seekFromEvent(e: PointerEvent) {
    const rect = track.getBoundingClientRect();
    seekerTime.set(tAt(e.clientX - rect.left));
  }

  function onDown(e: PointerEvent) {
    dragging = true;
    track.setPointerCapture(e.pointerId);
    playing.set(false);
    seekFromEvent(e);
  }

  function onMove(e: PointerEvent) {
    const rect = track.getBoundingClientRect();
    hoverT = tAt(e.clientX - rect.left);
    if (dragging) seekFromEvent(e);
  }

  // ------------------------------------------------------------ zoom and pan
  function zoom(factor: number, anchor = ($timeView.start + $timeView.end) / 2) {
    timeView.update((w) => zoomWindow(w, bounds, factor, anchor));
  }

  function resetZoom() {
    fitTimeView();
  }

  /** Wheel: zooms around the pointer; shift or a horizontal wheel pans. */
  function onWheel(e: WheelEvent) {
    e.preventDefault();
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      const delta = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
      timeView.update((w) => panWindow(w, bounds, (delta / width) * (w.end - w.start)));
    } else {
      const rect = track.getBoundingClientRect();
      zoom(Math.exp(e.deltaY * 0.0015), tAt(e.clientX - rect.left));
    }
  }

  /** Move the seeker and bring it into the zoomed part (steps and keys; a click on the track stays inside). */
  function seek(t: number) {
    seekerTime.set(Math.min(meta.t_max, Math.max(meta.t_min, t)));
    reveal();
  }

  function reveal() {
    timeView.update((w) => followWindow(w, bounds, get(seekerTime)));
  }

  $effect(() => {
    if (!track) return;
    const listener = (e: WheelEvent) => onWheel(e);
    // not passive: the wheel zooms the track, not the page
    track.addEventListener('wheel', listener, { passive: false });
    return () => track.removeEventListener('wheel', listener);
  });

  function onKey(e: KeyboardEvent) {
    const step = e.shiftKey ? 7 * DAY : DAY;
    if (e.key === 'ArrowLeft') seek($seekerTime - step);
    else if (e.key === 'ArrowRight') seek($seekerTime + step);
    else if (e.key === 'Home') seek(meta.t_min);
    else if (e.key === 'End') seek(meta.t_max);
    else if (e.key === '+' || e.key === '=') zoom(0.8);
    else if (e.key === '-') zoom(1.25);
    else if (e.key === '0') resetZoom();
    else return;
    e.preventDefault();
  }

  // ------------------------------------------------------------ playback
  let raf = 0;
  let last = 0;
  function tick(now: number) {
    const dt = last ? (now - last) / 1000 : 0;
    last = now;
    // the speed follows the zoom: a narrow view plays slowly, the whole timeline quickly
    const w = get(timeView);
    const rate = ((w.end - w.start) / PLAY_SECONDS) * get(playSpeed);
    let done = false;
    seekerTime.update((t) => {
      const next = t + rate * dt;
      if (next >= meta.t_max) {
        done = true;
        return meta.t_max;
      }
      return next;
    });
    reveal();
    if (done) playing.set(false);
    else raf = requestAnimationFrame(tick);
  }

  $effect(() => {
    if ($playing) {
      // read without subscribing: the effect must only restart when play is toggled
      if (get(seekerTime) >= meta.t_max) seekerTime.set(meta.t_min);
      reveal();
      last = 0;
      raf = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(raf);
  });

  onDestroy(() => cancelAnimationFrame(raf));
</script>

<div class="seeker">
  <div class="controls">
    <div class="transport">
      <button class="btn play" aria-label={$playing ? 'Pause' : 'Play'} title="Play / pause (Space)"
        onclick={() => playing.update((p) => !p)}>{$playing ? '❚❚' : '▶'}</button>
      <button class="btn ghost small" title="Start" onclick={() => seek(meta.t_min)}>⏮</button>
      <button class="btn ghost small" title="One day back" onclick={() => seek($seekerTime - DAY)}>‹</button>
      <button class="btn ghost small" title="One day forward" onclick={() => seek($seekerTime + DAY)}>›</button>
      <button class="btn ghost small" title="End: everything active" onclick={() => seek(meta.t_max)}>⏭</button>
      <select class="input speed" bind:value={$playSpeed} aria-label="Speed" title="Playback speed; the visible part of the timeline takes 40 s at 1×">
        <option value={0.25}>0.25×</option>
        <option value={0.5}>0.5×</option>
        <option value={1}>1×</option>
        <option value={2}>2×</option>
        <option value={4}>4×</option>
      </select>
    </div>
    <div class="tools">
      <span class="zoom" role="group" aria-label="Zoom">
        <button class="btn ghost small" title="Zoom out (−, or the wheel)" onclick={() => zoom(1.25)}>−</button>
        <span class="faint num span">{Math.round(span / DAY)} d</span>
        <button class="btn ghost small" title="Zoom in (+, or the wheel)" onclick={() => zoom(0.8)}>+</button>
        <button class="btn ghost small" title="Fit: the middle 70 % of the {$reach ? 'reached' : 'active'} connections (0)" onclick={resetZoom}>⤢</button>
      </span>
      <span class="legend faint"><i class="sw a"></i>{$reach ? 'direct' : 'exact'} <i class="sw b"></i>{$reach ? 'one hop' : 'one hop derived'}</span>
    </div>
  </div>
  <div class="main">
    <div class="labels">
      <span class="date num" data-testid="seeker-date">{formatRel(meta.t0, $seekerTime, true)}</span>
      <span class="faint num">{compact(activeCount)} of {compact(meta.node_count)} nodes {$reach ? 'reached' : 'active'}</span>
    </div>
    <div
      class="track"
      bind:this={track}
      bind:clientWidth={width}
      role="slider"
      tabindex="0"
      aria-label="Time"
      aria-valuemin={meta.t_min}
      aria-valuemax={meta.t_max}
      aria-valuenow={$seekerTime}
      aria-valuetext={formatRel(meta.t0, $seekerTime)}
      data-testid="seeker"
      onpointerdown={onDown}
      onpointermove={onMove}
      onpointerup={() => (dragging = false)}
      onpointerleave={() => (hoverT = null)}
      onkeydown={onKey}
    >
      <canvas bind:this={canvas} style="width: {width}px; height: {height}px"></canvas>
      {#if hoverT !== null}
        <span class="hover num" style="left: {Math.min(width - 90, Math.max(0, x(hoverT) - 45))}px">{formatRel(meta.t0, hoverT)}</span>
      {/if}
    </div>
    <div class="axis faint num">
      <span>{formatRel(meta.t0, $timeView.start)}</span>
      <span>{formatRel(meta.t0, $timeView.start + span / 2)}</span>
      <span>{formatRel(meta.t0, $timeView.end)}</span>
    </div>
  </div>
</div>

<style>
  .seeker {
    display: flex;
    gap: 14px;
    padding: 8px 14px 6px;
    align-items: center;
  }

  .controls {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    flex: none;
  }

  .transport,
  .tools {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .tools {
    gap: 12px;
    font-size: 11px;
  }

  .play {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    padding: 0;
    margin-right: 6px;
    background: #3b2d58;
    border-color: #5a4785;
  }

  .speed {
    width: 64px;
    margin-left: 6px;
    padding: 3px 4px;
  }

  .main {
    flex: 1;
    min-width: 0;
  }

  .labels {
    display: flex;
    gap: 14px;
    align-items: center;
    font-size: 12px;
    margin-bottom: 2px;
  }

  .date {
    font-weight: 600;
  }

  .legend {
    display: flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
  }

  .zoom {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .zoom .span {
    min-width: 44px;
    text-align: center;
  }

  .sw {
    display: inline-block;
    width: 9px;
    height: 9px;
    border-radius: 2px;
    margin-left: 6px;
  }

  .sw.a {
    background: #c9b8ff;
  }

  .sw.b {
    background: #6b5a99;
  }

  .track {
    position: relative;
    height: 44px;
    cursor: ew-resize;
    touch-action: none;
    border-radius: 4px;
    background: var(--bg-deep);
  }

  canvas {
    display: block;
  }

  .hover {
    position: absolute;
    top: -2px;
    width: 90px;
    text-align: center;
    font-size: 10px;
    color: var(--text);
    pointer-events: none;
  }

  .axis {
    display: flex;
    justify-content: space-between;
    font-size: 10px;
    margin-top: 2px;
  }

  @media (max-width: 760px) {
    .seeker {
      flex-direction: column;
      align-items: stretch;
      gap: 4px;
    }

    .legend {
      display: none;
    }
  }
</style>
