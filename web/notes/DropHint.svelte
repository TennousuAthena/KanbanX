<!-- 拖着文件经过时：放在这里会怎样 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: { ic: string; t: string; n: number } } = $props();
</script>

<span>
  <Icon k={m.ic} /><b>{m.t}</b>{#if m.n > 1}<small>{m.n} 个附件</small>{/if}
</span>
