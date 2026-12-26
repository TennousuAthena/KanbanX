<!-- 一段文字：首句深、其余浅；太长时收着，点“展开” -->
<script lang="ts">
  import { html } from '../ui/html.ts';
  import Icon from '../ui/Icon.svelte';
  import type { TextView } from './text.ts';

  let { m }: { m: TextView } = $props();
</script>

{#if m.md !== undefined}<div class={['md', m.clip && 'clip']} {@attach html(m.md)}></div>{:else if m.r}<b class="ld">
    {@html m.h}
  </b><span class="rst">{@html m.r}</span>{:else}{@html m.h}{/if}{#if m.fold}<button
    class="lnk fx"
    data-fold={m.fold.key}
  >
    {#if m.fold.open}<Icon k="upc" />收起{:else}展开<Icon k="down" />{/if}
  </button>{/if}
