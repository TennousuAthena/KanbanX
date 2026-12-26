<!-- 这块看板多久看一次、agent 什么时候要来问 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { StanceView } from './keep.ts';

  let { m }: { m: StanceView } = $props();
</script>

<div class="hp st3">
  <header>
    <h2>「{m.t}」的关注级别</h2>
    <button class="tbi" data-hp="x" title="关闭 Esc"><Icon k="x" /></button>
  </header>
  <div class="st-g">
    {#each m.list as x (x.k)}<button class={['st-c', x.on && 'on']} data-stance={x.k} aria-pressed={x.on}>
        <Icon k={x.ic} /><b>{x.t}</b><span>{x.d}</span>
        <ul>
          {#each x.L as l}<li>{l}</li>{/each}
        </ul>
      </button>{/each}
  </div>
  <footer>
    <span><Icon k="park" />{m.down ? `已搁置，${m.down}提醒` : '暂时搁置此看板'}</span>{#if m.down}<button
        class="btn"
        data-down="0"
      >
        <Icon k="undo" />立即恢复
      </button>{:else}{#each m.when as x}<button class="btn" data-down={x.at}>{x.t}</button>{/each}{/if}
  </footer>
</div>
