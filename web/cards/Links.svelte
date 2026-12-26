<!-- 和几张卡有关系：指着就亮出来，点开能看清是哪种关系 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';

  let { n, id }: { n: number; id: string } = $props();
</script>

{#if n}<button class="lk" data-rel={id} title="{n} 个关联" data-why="悬停查看关联卡片，点击可添加或解除">
    <Icon k="rel" />{n}
  </button>{/if}
