<!-- 墙上每块看板的标题 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { SheetView } from './paint.ts';

  let { m }: { m: SheetView } = $props();
</script>

<button class="bi" data-pick="b:{m.id}" title="更换图标"><Icon k={m.ic} /></button><span
  class="sheet-nm"
  data-nm="b:{m.id}"
  title="双击重命名"
>
  {m.t}
</span>{#if m.run}<span class="s-run" title="进行中"><Icon k="activity" />{m.run}</span>{/if}{#if m.stuck}<span
    class="s-k"
    title="阻塞"
  >
    <Icon k="卡住" />{m.stuck}
  </span>{/if}{#if m.todo}<span class="s-n" title="待处理"><Icon k="inbox" />{m.todo}</span>{/if}{#if m.me}<span
    class={['sheet-me', m.me.cls]}
    data-me={m.me.go ? m.id : undefined}
  >
    <Icon k={m.me.ic} /><span>{m.me.t}</span>
  </span>{/if}
