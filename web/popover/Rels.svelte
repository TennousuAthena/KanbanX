<!-- 一张卡的关联，分四组：前置、后续、来源、影响 -->
<script lang="ts">
  import Hint from '../ui/Hint.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { RelGroup } from './rel.ts';

  let { m }: { m: RelGroup[] } = $props();
</script>

{#each m as g (g.k)}<h4>{g.t}<em>{g.n}</em></h4>
  {#each g.rows as r (r.id)}<div class={['rr', r.bad && 'bad', r.fresh && 'fresh']} data-focus={r.id}>
      <span class="rr-i" style="color:var({r.c})"><Icon k={r.ic} /></span><span>
        <b>{r.t}</b><small>{r.d}</small>
      </span>{#if r.cut}<button class="mini" data-unlink={r.cut} title="解除关联"><Icon k="unlink" /></button>{/if}
    </div>{/each}{#if g.n > g.rows.length}<Hint t="其余 {g.n - g.rows.length} 张" />{/if}{/each}
