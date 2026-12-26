<!-- 右栏“摘要”：agent 每次开始前读的那一页，可以看排版，也可以看原文 -->
<script lang="ts">
  import Hint from '../ui/Hint.svelte';
  import { html } from '../ui/html.ts';
  import type { SummaryView } from './summary.ts';
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: SummaryView } = $props();
</script>

<div class="rd-hd">
  <div class="seg2">
    <button data-raw="" class={{ on: !m.raw }}><Icon k="summary" />排版</button><button
      data-raw="1"
      class={{ on: m.raw }}
    >
      <Icon k="calls" />原文
    </button>
  </div>
  <span class="rd-n">{m.n} 字</span><button class="btn icon" data-copy="sum" title="复制原文"><Icon k="copy" /></button>
</div>
<Hint t="agent 开始工作前读取此页，内容随白板实时更新" />{#if m.raw}<pre class="mc raw">{m.text}</pre>{:else}<div
    class="md"
    {@attach html(m.text)}
  ></div>{/if}
