<!-- 视角的标题栏：名字、一句注释、几排选项、返回 -->
<script lang="ts">
  import Hint from '../ui/Hint.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { HeadView } from './lens.ts';

  let { m }: { m: HeadView } = $props();
</script>

<div class="ls-t">
  <h2>
    {#if m.back}<button class="tbi" data-taleback="1" title="上一张卡片"><Icon k="left" /></button>{:else}<Icon
        k={m.ic}
      />{/if}{m.t}
  </h2>
  <Hint t={m.why} />
</div>
{#each m.segs as s (s.k)}<div class="seg2">
    {#each s.list as x (x.v)}<button {...{ ['data-' + s.k]: x.v }} class={{ on: x.on }}>
        {#if x.ic}<Icon k={x.ic} />{/if}{x.t}{#if x.n !== undefined}<em>{x.n}</em>{/if}
      </button>{/each}
  </div>{/each}<button class="btn ls-back" data-lens="board"><Icon k="x" />返回白板<kbd>Esc</kbd></button>
