<!-- 左上角：现在在哪，点开换看板 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: { pic: string; p: string; ic: string; t: string } | null } = $props();
</script>

{#if m}<span class="cr-p"><Icon k={m.pic} /><span class="cr-t">{m.p}</span></span><Icon k={m.ic} cls="cr-i" /><span
    class="cr-b"
    data-crb="1"
  >
    {m.t}
  </span>{:else}<span class="cr-b">全部看板</span>{/if}
