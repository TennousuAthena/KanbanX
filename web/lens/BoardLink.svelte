<!-- 看全部时每一片的标题：是哪块看板，点了过去 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: { b: string; ic: string; t: string; p: string } | null } = $props();
</script>

{#if m}<button class="lv-bd" data-b={m.b} data-goto="1"><Icon k={m.ic} />{m.t}<span>{m.p}</span></button>{/if}
