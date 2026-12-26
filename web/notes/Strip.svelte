<!-- 便签转成的任务、贴了便签的卡：附件缩成一条小图 -->
<script lang="ts">
  import FileIcon from '../ui/FileIcon.svelte';
  import Icon from '../ui/Icon.svelte';
  import Pic from './Pic.svelte';
  import type { StripView } from './view.ts';

  let { m, id }: { m: StripView; id: string } = $props();
</script>

<div class="np-s detail">
  {#each m.list as x (x.id)}{#if x.pic || x.kind === 'image' || x.kind === 'video'}<button
        class="np-t"
        data-nz={x.id}
        data-id={id}
        title={x.t}
        data-why="查看大图"
      >
        <Pic m={x.pic} />{#if x.kind === 'video'}<Icon k="play" />{/if}
      </button>{:else}<button data-nf={x.id} data-id={id} title={x.t} data-why="打开文件">
        {#if x.kind === 'audio'}<Icon k="MusicNote" />{:else}<FileIcon f={x.file} />{/if}
      </button>{/if}{/each}{#if m.more}<button data-nz={m.more} data-id={id} title="查看全部附件">+{m.n}</button>{/if}
</div>
