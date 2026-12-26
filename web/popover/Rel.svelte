<!-- 关联弹层：看有哪些、添加一条 -->
<script lang="ts">
  import Hint from '../ui/Hint.svelte';
  import Icon from '../ui/Icon.svelte';
  import None from '../ui/None.svelte';
  import Rels from './Rels.svelte';
  import type { RelView } from './rel.ts';

  let { m }: { m: RelView } = $props();
</script>

<div class="rl">
  <div class="pop-hd">
    <span class="pop-t"><Icon k={m.ic} />{m.t}</span><button class="mini" data-pop="close" title="关闭">
      <Icon k="x" />
    </button>
  </div>
  {#if m.pick}<div class="rl-v">
      <div class="seg2">
        {#each m.pick.verbs as v (v.k)}<button data-relv={v.k} class={{ on: v.on }}>{v.t}</button>{/each}
      </div>
      <Hint t={m.pick.why} />
    </div>
    <label class="rl-q">
      <Icon k="find" /><input id="rl-q" placeholder="搜索，或直接点击白板中的卡片" autocomplete="off" />
    </label>
    <div class="rl-b rl-l">
      {#each m.pick.list as x (x.id)}<div class="rr" data-relto={x.id}>
          <span class="rr-i" style="color:var({x.c})"><Icon k={x.ic} /></span><span>
            <b>{x.t}</b><small>{x.d}</small>
          </span>
        </div>{:else}<None ic="find" t={m.pick.none} />{/each}
    </div>{:else}<div class="rl-b">
      {#if m.groups.length}<Rels m={m.groups} />{:else}<None ic="rel" t="暂无关联" />{/if}
    </div>
    <div class="rl-ft">
      {#if m.on}<button class="btn" data-relv=""><Icon k="plus" />添加关联</button>{/if}<button
        class="btn"
        data-tale={m.id}
      >
        <Icon k="rel" />上下游
      </button>
    </div>{/if}
</div>
