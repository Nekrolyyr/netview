<script lang="ts">
  import { FLAG, type MediaInfo } from '../data/types';
  import { bundle, graph, selectedMedia, setMediaSelection, toggleMedia, viewedMedia } from '../state/store';
  import { compact, formatDate, sentimentColour, signed } from './format';
  import { filterMedia, rangeBetween, reachMultiplier, sourceMedia, type MediaSort } from './mediaList';
  import Thumb from './Thumb.svelte';

  /** one row: the thumbnail is the preview, so a row is tall */
  const ROW = 132;
  const THUMB = 112;

  let text = $state('');
  let kind = $state('');
  let from = $state('');
  let to = $state('');
  let sort = $state<MediaSort>('reach');
  let scrollTop = $state(0);
  let viewHeight = $state(600);
  let anchor: string | null = null;

  /** Only posts with a source account among their authors. */
  const media = $derived($bundle ? sourceMedia($bundle.media, $bundle.arrays.flags) : []);
  const kinds = $derived([...new Set(media.map((m) => m.kind).filter(Boolean))] as string[]);
  const list = $derived(filterMedia(media, { text, kind, from, to }, sort));
  const maxReach = $derived(Math.max(1, ...list.map((m) => m.directCount + m.hopCount)));
  const first = $derived(Math.max(0, Math.floor(scrollTop / ROW) - 2));
  const visible = $derived(list.slice(first, first + Math.ceil(viewHeight / ROW) + 4));

  function onRowClick(e: MouseEvent, m: MediaInfo) {
    if (e.shiftKey && anchor) {
      const range = rangeBetween(list, anchor, m.pk);
      setMediaSelection(e.ctrlKey || e.metaKey ? [...$selectedMedia, ...range] : range);
    } else if (e.ctrlKey || e.metaKey) {
      toggleMedia(m.pk);
      anchor = m.pk;
    } else {
      const only = $selectedMedia.size === 1 && $selectedMedia.has(m.pk);
      setMediaSelection(only ? [] : [m.pk]);
      anchor = m.pk;
    }
  }

  /** Every author by name; the source accounts first and in red. */
  function authorsOf(m: MediaInfo): { name: string; source: boolean }[] {
    const g = $graph;
    if (!g) return [];
    const flags = g.arrays.flags;
    return m.authors
      .map((i) => ({ name: `@${g.name(i)}`, source: (flags[i] & FLAG.whitelist) !== 0 }))
      .sort((a, b) => Number(b.source) - Number(a.source));
  }
</script>

<div class="side">
  <div class="head">
    <h2 class="section-title">Media <span class="faint num">{list.length}/{media.length}</span></h2>
    <input class="input" placeholder="Filter by author, code or caption" bind:value={text} />
    <div class="row">
      <select class="input" bind:value={kind} aria-label="Kind">
        <option value="">All kinds</option>
        {#each kinds as k (k)}<option value={k}>{k}</option>{/each}
      </select>
      <select class="input" bind:value={sort} aria-label="Sort">
        <option value="reach">Reach</option>
        <option value="multiplier">Reach multiplier</option>
        <option value="newest">Newest</option>
        <option value="oldest">Oldest</option>
        <option value="comments">Comments</option>
        <option value="sentiment">Sentiment</option>
      </select>
    </div>
    <div class="row">
      <input class="input" type="date" bind:value={from} aria-label="From" />
      <input class="input" type="date" bind:value={to} aria-label="To" />
    </div>
    <p class="key faint">
      Reach: <i class="sw direct"></i>reached directly <i class="sw hop"></i>one hop.
      Bar length compares the media with the most reach; ×n is the total reach per direct reach.
    </p>
  </div>

  <div class="list scroll" bind:clientHeight={viewHeight} onscroll={(e) => (scrollTop = e.currentTarget.scrollTop)}
    data-testid="media-list">
    <div style="height: {list.length * ROW}px; position: relative">
      {#each visible as m, i (m.pk)}
        {@const direct = m.directCount}
        {@const hop = m.hopCount}
        {@const total = direct + hop}
        {@const mult = reachMultiplier(m)}
        <div
          class="item"
          class:selected={$selectedMedia.has(m.pk)}
          style="top: {(first + i) * ROW}px"
          role="option"
          aria-selected={$selectedMedia.has(m.pk)}
          tabindex="0"
          onclick={(e) => onRowClick(e, m)}
          onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggleMedia(m.pk))}
        >
          {#if m.files.length}
            <button class="open" title="View the post{m.files.length > 1 ? ` (${m.files.length} items)` : ''}"
              onclick={(e) => { e.stopPropagation(); viewedMedia.set(m.pk); }}>
              <Thumb pk={m.pk} has={m.hasThumbnail} kind={m.kind} size={THUMB}
                image={m.files.find((f) => f.kind === 'image')?.file ?? null} />
              <span class="play" aria-hidden="true">{m.files.some((f) => f.kind === 'video') ? '▶' : '⤢'}</span>
            </button>
          {:else}
            <Thumb pk={m.pk} has={m.hasThumbnail} kind={m.kind} size={THUMB} />
          {/if}
          <div class="info">
            <div class="line1 faint num">{formatDate(m.takenAt)} · {m.kind ?? 'post'}</div>
            <div class="authors" title={authorsOf(m).map((a) => a.name).join(' ')}>
              {#each authorsOf(m) as a, k (a.name)}<span class:source={a.source}>{a.name}</span>{k < m.authors.length - 1 ? ' ' : ''}{/each}
            </div>
            <div class="line2 faint num">♥ {compact(m.likes)} · 💬 {compact(m.comments)}</div>
            <div class="reach" title="Reach: {direct} reached directly, {hop} one hop">
              <div class="bar" style="width: {(total / maxReach) * 100}%">
                <i class="direct" style="width: {(direct / Math.max(1, total)) * 100}%"></i>
                <i class="hop" style="width: {(hop / Math.max(1, total)) * 100}%"></i>
              </div>
              <span class="num"><b class="mult" title="Reach multiplier: total reach per direct reach">{mult === null ? '–' : `×${mult.toFixed(1)}`}</b>
                {compact(direct)} <span class="faint">direct ·</span> {compact(hop)} <span class="faint">one hop</span></span>
            </div>
            {#if m.meanSentiment != null}
              <div class="sent" title="Mean comment sentiment {signed(m.meanSentiment)} ({m.nRated} rated)">
                <div class="mark" style="left: {m.meanSentiment >= 0 ? 50 : 50 + m.meanSentiment * 10}%;
                  width: {Math.abs(m.meanSentiment) * 10}%; background: {sentimentColour(m.meanSentiment)}"></div>
              </div>
            {/if}
          </div>
        </div>
      {/each}
    </div>
  </div>
</div>

<style>
  .side {
    height: 100%;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .head {
    padding: 12px 12px 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    border-bottom: 1px solid var(--line);
  }

  .row {
    display: flex;
    gap: 6px;
  }

  .key {
    margin: 2px 0 0;
    font-size: 11px;
  }

  .sw {
    display: inline-block;
    width: 9px;
    height: 9px;
    border-radius: 2px;
    margin: 0 4px 0 6px;
    vertical-align: -1px;
  }

  .sw.direct,
  .direct {
    background: #c9b8ff;
  }

  .sw.hop,
  .hop {
    background: #6b5a99;
  }

  .list {
    flex: 1;
    min-height: 0;
    position: relative;
  }

  .item {
    position: absolute;
    left: 0;
    right: 0;
    height: 128px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 10px;
    border-bottom: 1px solid #241d30;
    cursor: pointer;
  }

  .item:hover {
    background: #201a2c;
  }

  .item.selected {
    background: #2a2140;
    box-shadow: inset 3px 0 0 var(--accent);
  }

.mult {
    color: var(--text);
    font-weight: 650;
    margin-right: 4px;
  }

  .info {
    min-width: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .open {
    position: relative;
    padding: 0;
    border: 0;
    background: none;
    border-radius: 6px;
    cursor: zoom-in;
    flex: none;
  }

  .open:focus-visible {
    outline: 2px solid var(--accent);
  }

  .play {
    position: absolute;
    right: 4px;
    bottom: 4px;
    padding: 0 4px;
    border-radius: 4px;
    background: rgb(13 10 19 / 0.75);
    color: var(--text);
    font-size: 11px;
    line-height: 16px;
  }

  .line1 {
    font-size: 11px;
    white-space: nowrap;
  }

  .authors {
    font-weight: 550;
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .authors .source {
    color: #ff8a8a;
  }

  .line2 {
    font-size: 11px;
    white-space: nowrap;
  }

  .reach {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 11px;
  }

  .reach .bar {
    display: flex;
    height: 8px;
    max-width: 100%;
    min-width: 2px;
    border-radius: 4px;
    overflow: hidden;
    background: #2c2439;
  }

  .reach .bar i {
    display: block;
    height: 100%;
  }

  .sent {
    position: relative;
    height: 3px;
    margin-top: 2px;
    background: #2c2439;
    border-radius: 2px;
  }

  .sent::after {
    content: '';
    position: absolute;
    left: 50%;
    top: -1px;
    width: 1px;
    height: 5px;
    background: var(--faint);
  }

  .mark {
    position: absolute;
    top: 0;
    height: 3px;
    border-radius: 2px;
  }
</style>
