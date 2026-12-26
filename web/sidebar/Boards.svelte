<!-- 看全部时的“Agent”：按看板分组 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Agents from './Agents.svelte';
  import type { AgentView } from './view.ts';

  let { m }: { m: { b: string; c: string; ic: string; t: string; agents: AgentView[] }[] } = $props();
</script>

{#each m as x (x.b)}<div class="ag-g" data-b={x.b} data-go="1">
    <span style="color:{x.c}"><Icon k={x.ic} solid /></span>{x.t}
  </div>
  <Agents m={x.agents} board={x.b} />{/each}
