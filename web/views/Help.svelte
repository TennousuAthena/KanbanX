<!-- 帮助：图标是什么意思、怎么拖、有哪些快捷键 -->
<script lang="ts">
  import { RELS } from '../../core/actions.ts';
  import { SRC, SRC_RANK } from '../../core/graph.ts';
  import { LEGEND } from '../sidebar/view.ts';
  import { WHY } from '../ui/notes.ts';
  import { KEYS } from './help.ts';
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: { notes: boolean; background: { title: string; text: string } | null } } = $props();
  type Row = [ic: string, t: string, d: string, c?: string];
  const CARDS: Row[] = [...LEGEND.map(([k, t, c]): Row => [k, t, WHY[t], c]), ['failed', '出错', WHY.出错, '--warn']];
  const DRAGS: Row[] = [
    ['flip', '左右拖动', '调整执行顺序'],
    ['send', '拖到其他工作线', '转交任务，保留已完成的步骤'],
    ['rel', '停留在卡片上', '设为前置任务或参考'],
    ['note', '便签', '可放在任意位置，松开即停留'],
  ];
  const KEEPS: Row[] = [
    ['history', '更新概览', '上次位置、期间更新、建议优先处理的事项'],
    ['tour', '优先事项', '多个看板的建议查看顺序及原因'],
    ['check2', '复核', '尚未确认的决策与需再次确认的事项'],
    ['today', '关注级别', '查看频率，以及何时需要确认'],
    ['later', '设置提醒', '指定时间、任务完成或内容更新时提醒'],
    ['park', '搁置、归档', '期间不发送通知，可随时恢复'],
  ];
  const STUCK = {
    ask: '存在疑问，需要作出选择',
    need: '缺少需由你提供的材料',
    fail: '多次尝试后仍未成功',
    quiet: '较长时间没有更新',
    loop: '任务相互等待，解除任意一处即可',
    ext: '等待审核、供货等外部环节',
    paused: '任务已手动暂停',
  };
  const WHYS = Object.entries(STUCK).map(([k, d]): Row => [
    SRC[k][0],
    SRC[k][1],
    d,
    SRC_RANK[k] > 1 ? '--ink3' : '--q',
  ]);
  const LOOKS: Row[] = [
    ['activity', '跳动', '进行中'],
    ['question', '带问号', '等待决策'],
    ['wait', '半闭眼', '等待其他任务'],
    ['idle', '手持咖啡', '空闲'],
    ['paused', '闭眼', '已暂停'],
  ];
</script>

{#snippet rows(h: string, L: Row[])}<h3>{h}</h3>
  {#each L as [ic, t, d, c]}<div class="hp-r">
      <span style="color:var({c || '--ink3'})"><Icon k={ic} /></span><b>{t}</b><span>{d}</span>
    </div>{/each}{/snippet}

<div class="hp">
  <header>
    <h2>帮助</h2>
    <button class={['sw-t', m.notes && 'on']} data-notes="1" role="switch" aria-checked={m.notes}>
      显示注释<i></i>
    </button><button class="tbi" data-hp="x" title="关闭 Esc">
      <Icon k="x" />
    </button>
  </header>
  <div class="hp-b">
    {#if m.background}
      <section class="hp-background">
        <h3>演示背景 · {m.background.title}</h3>
        <p>{m.background.text}</p>
      </section>
    {/if}
    <section>{@render rows('卡片', CARDS)}{@render rows('拖动操作', DRAGS)}</section>
    <section>
      {@render rows('跟进与提醒', KEEPS)}{@render rows(
        '关联',
        RELS.map(([r, t]): Row => [r, t, WHY[r]]),
      )}{@render rows('受阻原因', WHYS)}{@render rows('Agent 形象', LOOKS)}
    </section>
    <section>
      {#each KEYS as [h, a]}<h3>{h}</h3>
        {#each a as [k, d]}<div class="hp-k"><kbd>{k}</kbd><span>{d}</span></div>{/each}{/each}
    </section>
  </div>
</div>
