<!-- 看全部时的“Agent”：按看板分组，只先显示活跃看板 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Agents from './Agents.svelte';
  import type { AgentView } from './view.ts';

  let {
    m,
  }: {
    m: {
      list: { b: string; c: string; ic: string; t: string; agents: AgentView[] }[];
      more: number;
      all: boolean;
    };
  } = $props();
</script>

{#each m.list as x (x.b)}<div class="ag-sec">
    <div class="ag-g" data-b={x.b} data-go="1">
      <span style="color:{x.c}"><Icon k={x.ic} solid /></span>{x.t}
    </div>
    <Agents m={x.agents} board={x.b} />
  </div>{/each}{#if m.more > 0}<button class="ag-more" data-agmore="1">
    展开其余 {m.more} 个看板
  </button>{:else if m.all}<button class="ag-more" data-agmore="1">收起空闲看板</button>{/if}
