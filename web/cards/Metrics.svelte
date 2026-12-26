<!-- 数字：名字停一下有解释；有对比的写涨跌 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Pin from './Pin.svelte';
  import type { Block } from './view.ts';

  let { m, id }: { m: Extract<Block, { k: 'metrics' }>; id: string } = $props();
</script>

<div class={['metrics', m.cls]}>
  {#each m.list as x (x.i)}<div data-p="metric:{x.i}" data-pl="{x.k} {x.v}">
      <b>
        {x.v}{#if x.d}<em class={x.bad ? 'dn' : 'up'}><Icon k={x.fall ? 'fall' : 'rise'} />{x.d}</em>{/if}
      </b><span title={x.k} data-why={x.why}>{x.k}</span><Pin m={x.pin} {id} />
    </div>{/each}{#if m.more}<button class="mt-more" data-fold={m.more.key}>
      {#if m.more.open}<Icon k="upc" />收起{:else}其余 {m.more.n} 项{/if}
    </button>{/if}
</div>
