<!-- 左栏“Agent”：每个 agent 在做什么 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { AgentView } from './view.ts';

  let { m, board }: { m: AgentView[]; board?: string } = $props();
</script>

{#each m as x (x.a)}<div class={['ag', x.away && 'away']} data-b={board} data-focus={x.card}>
    <Avatar m={x.who} />
    <div class="ag-main">
      <div class="ag-n">{x.who.t}</div>
      {#if x.t}<div class="ag-t" title={x.t}>{x.t}</div>{:else if x.job}<div class="ag-t kl">{x.job}</div>{/if}
    </div>
    {#if x.on}<div class="ag-acts">
        <button class="ib-btn" data-lact="comment" data-lane={x.a} title="留言"><Icon k="comment" /></button><button
          class="ib-btn"
          data-lact="pause"
          data-lane={x.a}
          title={x.paused ? '继续' : '暂停'}
        >
          <Icon k={x.paused ? 'play' : 'pause'} />
        </button>
      </div>{/if}<span class={['st', x.st.cls]} title={x.st.t}><Icon k={x.st.ic} cls={x.st.spin ? 'spin' : ''} /></span>
  </div>{/each}
