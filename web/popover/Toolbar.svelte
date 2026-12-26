<!-- 选中一张卡：上方出工具条 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { Tool } from './toolbar.ts';

  let { m }: { m: Tool[] } = $props();
</script>

{#each m as x}{#if x}<button data-tb={x.k} title={x.t}><Icon k={x.ic} /></button>{:else}<i class="sep"></i>{/if}{/each}
