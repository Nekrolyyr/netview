<script lang="ts">
  import { client } from '../state/store';
  import { mediaUrl } from './mediaFiles';

  /** ``image``: a downloaded image file, used when the bundle has no thumbnail. ``size``: pixels, square. */
  let { pk, has, kind, image = null, size = 44 }: {
    pk: string; has: boolean; kind: string | null; image?: string | null; size?: number;
  } = $props();
  let url = $state<string | null>(null);

  $effect(() => {
    url = null;
    if (!has) {
      if (image) url = mediaUrl(image);
      return;
    }
    let alive = true;
    client.thumbnail(pk).then((u) => {
      if (alive) url = u;
    });
    return () => {
      alive = false;
    };
  });
</script>

<div class="thumb" style="width: {size}px; height: {size}px; font-size: {Math.round(size / 3)}px">
  {#if url}
    <img src={url} alt="" loading="lazy" onerror={() => (url = null)} />
  {:else}
    <span class="kind">{kind === 'reel' ? '▶' : kind === 'carousel' ? '❐' : '◻'}</span>
  {/if}
</div>

<style>
  .thumb {
    border-radius: 6px;
    overflow: hidden;
    background: var(--panel-3);
    display: grid;
    place-items: center;
    flex: none;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .kind {
    color: var(--faint);
  }
</style>
