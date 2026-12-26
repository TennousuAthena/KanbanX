<!-- 拖动时底下能放的几格：搁置、移到别的看板、删除 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: { k: string; ic: string; t: string }[] } = $props();
</script>

{#each m as x (x.k)}<div data-tray={x.k}><Icon k={x.ic} /><span>{x.t}</span></div>{/each}
