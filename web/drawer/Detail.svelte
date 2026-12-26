<!-- 右栏“详情”：选中那张卡的全部字段、关联、评论和历史 -->
<script lang="ts">
  import Out from '../cards/Out.svelte';
  import TellActs from '../cards/TellActs.svelte';
  import Text from '../cards/Text.svelte';
  import NoteFull from '../notes/NoteFull.svelte';
  import Strip from '../notes/Strip.svelte';
  import Rels from '../popover/Rels.svelte';
  import Avatar from '../ui/Avatar.svelte';
  import Diff from '../ui/Diff.svelte';
  import Hint from '../ui/Hint.svelte';
  import { html } from '../ui/html.ts';
  import type { DetailView } from './detail.ts';
  import Icon from '../ui/Icon.svelte';
  import None from '../ui/None.svelte';
  import Word from '../ui/Word.svelte';
  import Section from './Section.svelte';
  import Talk from './Talk.svelte';

  let { m }: { m: DetailView | null } = $props();
</script>

{#if !m}<None ic="info" t="未选择卡片" />{:else}
  <div class="card-hd" style="--acc:var({m.c});--tint:var(--hover)">
    <span class="kd" title={m.label}><Icon k={m.ic} /></span><Avatar m={m.who} />
  </div>
  {#if m.note}<NoteFull m={m.note} />{:else}<div class="title" style="font-size:18px">{m.title}</div>
    {#if m.strip}<Strip m={m.strip} id={m.id} />{/if}{/if}<Hint t={m.why} />
  {#if m.on}<div class="dr-acts">
      <button class="btn" data-act="edit" data-id={m.id}><Icon k="edit" />编辑</button><button
        class="btn"
        data-act="thread"
        data-whole="1"
        data-id={m.id}
      >
        <Icon k="comment" />评论
      </button>
    </div>{/if}
  <div class="dr-sec">
    <dl class="kv">
      {#each m.rows as r (r.ic)}<dt title={r.t}><Icon k={r.ic} /><Word t={r.t} /></dt>
        <dd>
          {#if r.k === 'md'}<div class="md" {@attach html(r.v)}></div>{:else if r.k === 'out' && m.out?.k === 'out'}<Out
              m={m.out}
              id={m.id}
            />{:else if r.k === 'code'}<code>{r.v}</code>{:else if r.k === 'cmd'}<span class="file">
              {r.v}
            </span>{:else}{r.v}{/if}
        </dd>{/each}
    </dl>
  </div>
  {#if m.tech}<details class="dr-sec tech">
      <summary><Icon k="calls" />技术细节</summary>
      <div class="md" {@attach html(m.tech)}></div>
    </details>{/if}
  {#if m.steps.length}<Section ic="steps" t="步骤">
      <ul class="steps">
        {#each m.steps as s}<li class={s.s}>
            {#if s.s === 'done'}<Icon k="done" solid />{:else if s.s === 'run'}<Icon
                k="load"
                cls="spin"
              />{:else if s.s === 'fail'}<Icon k="failed" solid />{:else}<Icon k="plan" />{/if}{s.t}
          </li>{/each}
      </ul>
    </Section>{/if}
  {#if m.said.length}<Section ic="tell" t="知会记录">
      {#each m.said as n (n.id)}<div class="tl">
          <div class="tl-h"><Icon k={n.ic} /><b>{n.t}</b><Avatar m={n.who} /><span class="when">{n.at}</span></div>
          <p><Text m={n.text} /></p>
          {#if n.acts}<div class="acts"><TellActs m={n.acts} ask={false} /></div>{/if}
        </div>{/each}
    </Section>{/if}
  {#if m.rels.length}<Section ic="rel" t="关联">
      <div class="rl-b"><Rels m={m.rels} /></div>
      <button class="btn" data-tale={m.id}><Icon k="rel" />上下游</button>
    </Section>{/if}
  {#if m.talks.length}<Section ic="comment" t="评论">
      {#each m.talks as t (t.id)}<Talk m={t} />{/each}
    </Section>{/if}
  <Section ic="history" t="历史">
    <div class="hist">
      {#each m.hist as h (h.i)}<div class="hi">
          <span class="hi-i" title={h.t}><Icon k={h.ic} /></span>
          <div>
            <Avatar m={h.who} /><b>{h.t}</b><time>{h.at}</time>{#if h.changes.length}<p>
                {#each h.changes as x, i}{#if i}<br />{/if}{x.f}　{#if x.diff}<Diff
                      m={x.diff}
                    />{:else}{x.t}{/if}{/each}
              </p>{:else if h.d}<p>{h.d}</p>{/if}
          </div>
        </div>{/each}
    </div>
  </Section>
{/if}
