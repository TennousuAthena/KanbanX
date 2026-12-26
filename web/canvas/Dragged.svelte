<!-- 跟着指针走的那张小卡，下面一句是放下会怎样（由 drag.ts 直接写，拖动时不经过这里） -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: { c: string; ic: string; t: string } } = $props();
</script>

<div class="dg-c" style="--acc:var({m.c})"><Icon k={m.ic} /><b>{m.t}</b></div>
<div class="dg-s" hidden><b></b><small></small></div>
