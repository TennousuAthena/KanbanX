<!-- 卡片下半截都有的几样：要不要重做、agent 的知会、在等谁 -->
<script lang="ts">
  import Hint from '../ui/Hint.svelte';
  import Icon from '../ui/Icon.svelte';
  import TellActs from './TellActs.svelte';
  import type { ImpactView, TellsView, WaitsView } from './view.ts';

  let { m, id }: { m: { impact: ImpactView; tells: TellsView; waits: WaitsView }; id: string } = $props();
</script>

{#if m.impact}<div class="strip">
    <span title="影响 {m.impact.list.length} 张"><Icon k="warn" /></span><Hint
      t="此项已修改，以下内容是否需要重做？"
    />{#each m.impact.list as x (x.id)}<button class="cc" data-focus={x.id}>
        <Icon k={x.ic} />{x.t}
      </button>{/each}{#if m.impact.on}<span class="go">
        <button class="btn" data-act="impact" data-v="redo" data-id={id}><Icon k="again" />重做</button><button
          class="btn"
          data-act="impact"
          data-v="skip"
          data-id={id}
        >
          <Icon k="x" />忽略
        </button>
      </span>{/if}
  </div>{/if}{#each m.tells.list as n}<div class="tl">
    <div class="tl-h"><Icon k={n.ic} /><b>{n.t}</b><span class="when">{n.at}</span></div>
    <p>
      <b>{@html n.h}</b>{#if n.r}{' '}{@html n.r}{/if}
    </p>
    {#if n.acts}<div class="acts"><TellActs m={n.acts} /></div>{/if}
  </div>{/each}{#if m.tells.more}<button class="lnk" data-lens="know">
    其余 {m.tells.more} 条
  </button>{/if}{#if m.waits.length}<div class="wrs">
    {#each m.waits as w}<button
        class={['wr', w.cls]}
        data-rel={w.rel}
        data-stuck={w.stuck}
        title={w.title}
        data-why={w.why}
      >
        <Icon k={w.ic} /><span>
          {#if w.st !== undefined}<i>{w.t}</i><em>{w.st}</em>{:else}{w.t}{/if}
        </span>
      </button>{/each}
  </div>{/if}
