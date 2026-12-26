<!-- 优先事项：几块看板里先看哪块 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { BriefView } from './brief.ts';

  let { m }: { m: BriefView } = $props();
</script>

<header>
  <b>优先事项</b><span>{m.gone}</span><button class="mini" data-br="x" title="已知悉"><Icon k="x" /></button>
</header>
<div class="bk-b">
  {#if m.top.length}<ol class="br-l">
      {#each m.top as x, i (x.b)}<li data-br="go" data-v={x.b}>
          <i>{i + 1}</i><span style="color:{x.c}"><Icon k={x.ic} solid /></span>
          <p>
            <b>{x.name}</b><em class={{ bad: x.bad }}>{x.t}</em>{#if x.d}<small>{x.d}</small>{/if}
          </p>
          <Icon k="right" />
        </li>{/each}
    </ol>{:else}<p class="br-0">暂无需要处理的事项</p>{/if}{#if m.some}<p class="br-r">
      <Icon k="later" /><b>可稍后查看</b><span>{m.some}</span>
    </p>{/if}{#if m.none}<p class="br-r"><Icon k="check" /><b>暂无更新</b><span>{m.none}</span></p>{/if}{#if m.drop}<div
      class="br-m"
    >
      <Icon k="park" /><span>当前并行 {m.drop.n} 个看板，可暂时搁置「{m.drop.t}」</span><button
        class="btn"
        data-br="drop"
        data-v={m.drop.b}
      >
        搁置至下周一
      </button>
    </div>{/if}
</div>
<footer>
  {#if m.top.length > 1}<button
      class="btn on"
      data-br="round"
      title="依次查看"
      data-why="按此顺序逐个查看，完成后点击“下一个”"
    >
      <Icon k="tour" />依次查看
    </button>{/if}{#if m.todo}<button class="btn" data-br="todo" title="待处理" data-why="仅处理待决策事项，不进入看板">
      <Icon k="inbox" />逐项处理 {m.todo}
    </button>{/if}
</footer>
