<!-- 结果文件。board 有值时是在视角里，点了要先知道是哪块看板的 -->
<script lang="ts">
  import FileIcon from '../ui/FileIcon.svelte';
  import Pin from './Pin.svelte';
  import type { Block } from './view.ts';

  let { m, id, board }: { m: Extract<Block, { k: 'files' }>; id: string; board?: string } = $props();
</script>

{#each m.list as x (x.i)}<span
    class="file"
    data-b={board}
    data-file={x.i}
    data-id={id}
    data-p={board ? undefined : 'file:' + x.i}
    data-pl={board ? undefined : x.f}
    title={x.f}
    data-why="打开文件"
  >
    <FileIcon f={x.f} /><span>{x.name}</span><Pin m={x.pin} {id} />
  </span>{/each}{#if m.more}<button class="file more" data-fold={m.more.key}>
    {m.more.open ? '收起' : `其余 ${m.more.n} 个`}
  </button>{/if}
