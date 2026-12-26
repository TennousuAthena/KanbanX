<!-- 引导浏览的字幕 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { StopView } from './tour.ts';

  let { m }: { m: StopView } = $props();
</script>

<Avatar m={m.who} />
<p>{@html m.say}</p>
<div class="to-n">
  <span>{m.i + 1} / {m.n}</span><button class="btn icon" data-tour="-1" title="上一张 ←" disabled={!m.i}>
    <Icon k="left" />
  </button><button class="btn on" data-tour="1">
    {m.i < m.n - 1 ? '下一张' : '完成'}<Icon k={m.i < m.n - 1 ? 'right' : 'check'} />
  </button><button class="mini" data-tour="0" title="结束浏览 Esc"><Icon k="x" /></button>
</div>
