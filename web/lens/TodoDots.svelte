<!-- “待处理”顶上：第几项，共几项 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { DotsView } from './todo.ts';

  let { m }: { m: DotsView } = $props();
</script>

{#if m.list.length}<span>第 {m.at + 1} 项，共 {m.list.length} 项</span>{#each m.list as x, i (x.key)}<button
      data-to={x.key}
      class={['k-' + x.k, i === m.at && 'on']}
      title={x.t}
    >
      <Icon k={x.ic} />
    </button>{/each}{/if}
