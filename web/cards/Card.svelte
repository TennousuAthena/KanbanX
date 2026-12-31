<!-- 一张卡（便签另有 notes/Note.svelte）。外层的 .card 由 canvas/cards.ts 建，这里只管里面 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import Word from '../ui/Word.svelte';
  import Bar from './Bar.svelte';
  import Block from './Block.svelte';
  import Kept from './Kept.svelte';
  import Links from './Links.svelte';
  import Tail from './Tail.svelte';
  import type { CardView } from './view.ts';

  let { m }: { m: CardView } = $props();
</script>

<!-- 缩小以后看到的：大字标题（放不下全文时用简称）、排得下的正文、一个大图标 -->
<div class="far-title">
  <Icon k={m.ic} /><span class="ft-l">{m.far.t}</span>{#if m.far.s}<span class="ft-s">{m.far.s}</span>{/if}
</div>
{#if m.far.lines.length}<div class="far-sub">
    {#each m.far.lines as x}<p>
        {#if x.ic}<Icon k={x.ic} />{/if}{x.t}
      </p>{/each}
  </div>{/if}{#if m.far.out}<span class="far-n">阻塞 {m.far.out}</span>{/if}
<div class="far-ic"><Icon k={m.ic} solid={m.ic !== 'plan' && m.ic !== 'activity'} /></div>
<Bar m={m.bar} id={m.id} />
<div class="card-hd">
  <span class="kd" title={m.label + (m.ok ? ' · ' + m.ok : '')}>
    <Icon k={m.ic} />{#if m.ok}<i><Icon k="done" solid /></i>{/if}
  </span><Word t={m.label} />{#if m.ok}<Word t={m.ok} />{/if}<Avatar m={m.who} />{#if m.rev}<span
      class="rev"
      title={m.rev.t}
    >
      <Icon k="again" />{m.rev.n || ''}
    </span>{/if}<span class="hd-r">
    <Links n={m.links} id={m.id} /><span class="when" title={m.atFull}>{m.at}</span>
  </span>
</div>
<Kept m={m.kept} />{#each m.body as b (b.key)}<Block m={b} id={m.id} />{/each}<Tail {m} id={m.id} />{#if m.foot}<div
    class="foot"
  >
    <span title={m.foot.fresh ? '新增' : '已修改'}>
      <Icon k={m.foot.fresh ? 'plus' : 'edit'} />
    </span>{#each m.foot.who as a}<Avatar m={a} />{/each}
  </div>{/if}
