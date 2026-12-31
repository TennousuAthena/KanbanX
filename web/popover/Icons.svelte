<!-- 换图标：项目、看板、卡片都能自己挑 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: { list: string[]; cur: string } } = $props();
</script>

{#each m.list as n}<button data-ic={n} class={{ on: n === m.cur }}><Icon k={n} /></button>{/each}
