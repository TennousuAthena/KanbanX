<!-- 看大图的外框：名字、缩放、翻页。中间那块（nv-c）由 viewer.ts 直接管，缩放和拖动不经过这里 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { ViewerView } from './viewer.ts';

  let { m }: { m: ViewerView } = $props();
</script>

{#snippet btn(k: string, ic: string, t: string, cls: string, hidden: boolean)}<button
    data-nvb={k}
    class={cls}
    title={t}
    {hidden}
  >
    <Icon k={ic} />
  </button>{/snippet}
<div class="nv-bg"></div>
<div class="nv-c"></div>
<header>
  <div><b class="nv-n">{m.name}</b><small class="nv-i">{m.info}</small></div>
  {@render btn('out', 'minus', '缩小 −', 'nv-zs', m.video)}<button
    data-nvb="fit"
    class="nv-k nv-zs"
    title="适合窗口 0"
    hidden={m.video}
  ></button>{@render btn('in', 'plus', '放大 +', 'nv-zs', m.video)}{@render btn(
    'dl',
    'dl',
    '下载',
    '',
    false,
  )}{@render btn('x', 'x', '关闭 Esc', '', false)}
</header>
{@render btn('prev', 'left', '上一张 ←', 'nv-a l', m.one)}{@render btn('next', 'right', '下一张 →', 'nv-a r', m.one)}
