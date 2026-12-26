<!-- 便签放到某处时，问一句要不要归进去 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: { ic: string; t: string; why: string } } = $props();
</script>

<button title={m.t} data-why={m.why}><Icon k={m.ic} /><span>{m.t}</span></button>
