<!-- 一个回答：谁答的、看了哪几张、正文、能按的 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import { html } from '../ui/html.ts';
  import type { AnswerView } from './view.ts';
  import Icon from '../ui/Icon.svelte';
  import Chip from './Chip.svelte';
  import Row from './Row.svelte';

  let { m }: { m: AnswerView } = $props();
  const b = $derived(m.body);
</script>

<article class={['ch-a', m.cls]}>
  <header>
    <Avatar m={m.who} /><b>{m.name}</b>{#if m.real}<span class="ch-m">
        <Icon k="Sparkles" />真实模型
      </span>{/if}{#if m.busy !== null}<span class="ch-l1">
        {m.busy}<i class="typing"><i></i><i></i><i></i></i>
      </span>{:else if m.read}<button class="ch-r" data-chsee={m.id} title="依据" data-why="回答所参考的卡片">
        参考 {m.read.n} 张卡片<Icon k={m.read.open ? 'upc' : 'down'} />
      </button>{/if}
  </header>
  {#if b}{#if m.read?.open}<div class="ch-see">
        {#each m.read.list as x (x.id)}<Chip m={x} />{/each}
      </div>{/if}
    <div class="ch-s">
      {#if b.text !== null}<div class="md" {@attach html(b.text)}></div>{:else}<p class="ch-lead">{@html b.lead}</p>
        {#each b.p as x}<div class="md" {@attach html(x)}></div>{/each}{#if b.rows.length}<div class="crs">
            {#each b.rows as x, i}<Row m={x} {i} id={m.id} />{/each}
          </div>{/if}{#if b.foot}<p class="ch-foot">{@html b.foot}</p>{/if}{/if}
    </div>
    {#if b.acts.length || b.undo}<div class="acts">
        {#each b.acts as x, i}<button
            class="btn"
            data-cha={i}
            data-m={m.id}
            title={x.why ? x.t : undefined}
            data-why={x.why || undefined}
            disabled={x.did}
          >
            <Icon k={x.ic} />{x.t}
          </button>{/each}{#if b.undo}<button class="btn" data-chun={m.id}><Icon k="undo" />撤销</button>{/if}
      </div>{/if}{#if b.tools}<div class="ch-t">
        {#if b.tools.walk}<button data-chwalk={m.id}>
            <Icon k="tour" />{b.tools.walk}
          </button>{/if}{#if b.tools.keep}<button
            data-chkeep={m.id}
            title="保存到卡片"
            data-why="将问答保存为该卡片的评论"
          >
            <Icon k="mark" />保存到卡片
          </button>{/if}<button data-chcopy={m.id} title="复制"><Icon k="copy" /></button>
      </div>{/if}{#if b.next.length}<div class="ch-nx">
        {#each b.next as x}<button data-chq={x}>{x}</button>{/each}
      </div>{/if}{/if}
</article>
