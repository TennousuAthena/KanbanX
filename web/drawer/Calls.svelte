<!-- 右栏“记录”：各方操作，最近的在上面 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Hint from '../ui/Hint.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { CallsView } from './calls.ts';

  let { m }: { m: CallsView } = $props();
  const TOOLS = [
    ['board_open', '启动', 'open'],
    ['board_plan', '安排任务', 'task'],
    ['board_update', '更新进度', 'activity'],
    ['board_result', '提交结果', 'result'],
    ['board_ask', '提问', 'question'],
    ['board_wait', '等待决策', 'wait'],
    ['board_decide', '记录决策', 'decision'],
    ['board_tell', '知会', 'tell'],
    ['board_reply', '回复', 'comment'],
    ['board_read', '查看详情', 'summary'],
  ];
</script>

<div class="dr-sec">
  <Hint t="按时间倒序显示各方操作" />{#each m as x (x.i)}<div class={['call', x.fresh && 'new']}>
      <time>{x.at}</time><Avatar m={x.who} />
      <div>
        <b class="cv"><Icon k={x.ic} />{x.t}</b>
        <div class="cd">{x.d}</div>
      </div>
    </div>{/each}
</div>
<details class="tech">
  <summary>agent 用的工具</summary>
  <div class="tools-list">
    {#each TOOLS as [name, t, ic]}<span><Icon k={ic} /></span><code>{name}</code><span>{t}</span>{/each}
  </div>
</details>
