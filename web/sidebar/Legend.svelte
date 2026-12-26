<!-- 左栏“图例”：点了只看这一类 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { LegendView } from './view.ts';

  let { m }: { m: LegendView } = $props();
</script>

{#each m as x (x.k)}<button class={['lg', x.on && 'on']} data-leg={x.k} title="仅显示{x.t}">
    <span style="color:var({x.c})"><Icon k={x.k} /></span>{x.t}<em>{x.n || ''}</em>
  </button>{/each}
