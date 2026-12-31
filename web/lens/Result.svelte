<!-- “今日结果”里的一张：结论、数字、图，和认可、追问 -->
<script lang="ts">
  import Chart from '../cards/Chart.svelte';
  import Files from '../cards/Files.svelte';
  import Metrics from '../cards/Metrics.svelte';
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { ResultView } from './results.ts';

  let { m }: { m: ResultView } = $props();
</script>

{#if m.none}<Icon k="result" />
  <h3>{m.none.t}</h3>
  <p>{m.none.d}</p>
  {#if m.none.more}<button class="btn" data-day="d7">查看近 7 天</button>{/if}{:else if m.card}{const c = $derived(
    m.card,
  )}
  <div class="rs-hd">
    <Avatar m={c.who} /><b>{c.who.t}</b><span>{c.from}</span><time>{c.at}</time><span
      class="rs-st"
      style="color:var(--{c.st.c})"
    >
      <Icon k={c.st.ic} />{c.st.t}
    </span>
  </div>
  <h3>
    <button data-b={c.b} data-go={c.id} title="在白板中查看">
      {c.t}{#if c.rev}<em>第 {c.rev} 版</em>{/if}<Icon k="go" />
    </button>
  </h3>
  {#if c.look}<p class="td-look">{@html c.look}</p>{/if}
  {#if c.out}<blockquote class="rs-out">{c.out}</blockquote>{/if}
  {#if c.metrics?.k === 'metrics'}<Metrics m={c.metrics} id={c.id} />{/if}{#if c.chart}<div class="chart">
      <Chart m={c.chart} id={c.id} />
    </div>{/if}{#if c.files || c.ask}<footer>
      {#if c.files?.k === 'files'}<Files m={c.files} id={c.id} board={c.b} />{/if}{#if c.ask}<button
          class="btn ok"
          data-b={c.b}
          data-act="review"
          data-v="ok"
          data-id={c.id}
        >
          <Icon k="check" />认可
        </button><button class="btn" data-b={c.b} data-ask="" data-id={c.id}><Icon k="chat" />追问</button>{/if}
    </footer>{/if}{/if}
