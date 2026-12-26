<svelte:options namespace="svg" />

<!-- 几条连线，头上带箭头 -->
<script lang="ts">
  import type { WireView } from './wires.ts';

  let { m }: { m: WireView[] } = $props();
</script>

{#each m as x}<g class={x.cls}><path d={x.d} /><polygon points={x.tip} /></g>{/each}
