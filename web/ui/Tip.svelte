<!-- 悬停时的名字、快捷键和一句说明 -->
<script lang="ts">
  let { m }: { m: { t: string; k: string; why: string } } = $props();
</script>

<div>
  {m.t}{#if m.k}<kbd>{m.k}</kbd>{/if}
</div>
{#if m.why}<small>{m.why}</small>{/if}
