<!-- 卡片身子里的一小块。有哪些种类见 view.ts 的 Block -->
<script lang="ts">
  import Strip from '../notes/Strip.svelte';
  import Ago from '../ui/Ago.svelte';
  import Avatar from '../ui/Avatar.svelte';
  import Hint from '../ui/Hint.svelte';
  import Icon from '../ui/Icon.svelte';
  import Acts from './Acts.svelte';
  import Chart from './Chart.svelte';
  import Files from './Files.svelte';
  import Label from './Label.svelte';
  import Metrics from './Metrics.svelte';
  import Need from './Need.svelte';
  import Out from './Out.svelte';
  import Pin from './Pin.svelte';
  import Step from './Step.svelte';
  import Text from './Text.svelte';
  import type { Block } from './view.ts';

  let { m, id, board }: { m: Block; id: string; board?: string } = $props();
  const CHECKED = { checked: ['核对', 'check2', 'ckd detail'], doubt: ['存疑', 'doubt', 'ckd dbt detail'] };
</script>

{#if m.k === 'title'}<div class="title" data-f="title">{m.t}</div>
{:else if m.k === 'field'}<div class={['field', m.cls, m.long && 'long']} data-f={m.f} data-p={m.f} data-pl={m.label}>
    <Label f={m.f} t={m.label} /><span class="v">
      {#if m.diff}{m.diff.a}{#if m.diff.del}<del>{m.diff.del}</del>{/if}{#if m.diff.add}<ins>{m.diff.add}</ins>{/if}{m
          .diff.z}{:else if m.text}<Text m={m.text} />{/if}
    </span><Pin m={m.pin} {id} />
  </div>
{:else if m.k === 'steps'}<div class="flow detail" data-f="steps">
    {#if m.done}<button class="s more done" data-fold={m.all} title="展开全部 {m.n} 个步骤">
        <Icon k="check" />已完成 {m.done} 步
      </button>{/if}{#each m.list as s (s.k)}<Step m={s} {id} />{/each}{#if m.rest}<button
        class="s more"
        data-fold={m.all}
        title="展开全部 {m.n} 个步骤"
      >
        其余 {m.rest} 步<Icon k="down" />
      </button>{/if}
  </div>
{:else if m.k === 'steplist'}<div class="detail" data-f="steps">
    <ol class="sl">
      {#each m.list as s (s.k)}<Step m={s} {id} row />{/each}
    </ol>
    <button class="lnk fx" data-fold={m.key}><Icon k="upc" />收起</button>
  </div>
{:else if m.k === 'phases'}<div class="phs detail" data-f="steps">
    {#each m.list as p (p.key)}<div class={['ph', p.st]}>
        <button data-fold={p.key} title="{p.open ? '收起' : '展开'} {p.n} 个步骤">
          <span class="si">
            {#if p.st === 'done'}<Icon k="done" solid />{:else if p.st === 'run'}<Icon
                k="load"
                cls="spin"
              />{:else}<Icon k="plan" />{/if}
          </span><b>{p.t}</b>{#if p.cur}<span class="ph-c">{p.cur}</span>{/if}<em>{p.done}/{p.n}</em><Icon
            k={p.open ? 'upc' : 'down'}
          />
        </button>{#if p.open}<ol class="sl">
            {#each p.steps as s (s.k)}<Step m={s} {id} row />{/each}
          </ol>{:else}<i class="pb"><i style="width:{((p.done / p.n) * 100).toFixed(0)}%"></i></i>{/if}
      </div>{/each}
  </div>
{:else if m.k === 'status'}<div class={['statusline', m.alt && 'alt']}>
    {#if m.ask}<Icon k="question" />{:else}<span class="live"></span>{/if}<span>{m.t}</span>
  </div>
{:else if m.k === 'progress'}<div class="prog"><i style="width:{m.pct}%"></i></div>
  <div class="progtxt">
    <span>{m.pct}%</span><span class="sp" title={m.tip}>
      <Ago m={m.ago} />{#if m.eta}<span class="kl eta">{' · 剩余约 ' + m.eta}</span>{/if}
    </span>{#if m.btn}<button class="mini" data-act={m.btn} data-id={id} title={m.btn === 'pause' ? '暂停' : '继续'}>
        <Icon k={m.btn === 'pause' ? 'pause' : 'play'} />
      </button>{/if}
  </div>
{:else if m.k === 'acts'}<div class="acts"><Acts list={m.list} {id} {board} /></div>
{:else if m.k === 'hint'}<Hint t={m.t} cls={m.cls} />
{:else if m.k === 'wait'}<div class="meta">
    <span class="wait" title={m.title}>
      <Icon k={m.ic} />{m.pre}{#if m.ago}<Ago m={m.ago} />{/if}{m.t}
    </span>{#each m.who || [] as a}<Avatar m={a} />{/each}
  </div>
{:else if m.k === 'meta'}<div class={['meta', m.cls]}>
    {#if m.ic}<Icon k={m.ic} />{/if}{#if m.span}<span>{m.t}</span>{:else}{m.t}{/if}
  </div>
{:else if m.k === 'done'}<div class={['donel', m.warn && 'warn']}>
    <Icon k={m.warn ? 'warn' : 'check'} /><span>{m.t}</span>
  </div>
{:else if m.k === 'sub'}<div class="sub" data-f={m.f}><Text m={m.text} /></div>
{:else if m.k === 'mind'}<div class="mind" data-f="mind" data-p="mind" data-pl="注意">
    <Icon k="mind" /><span><Text m={m.text} /></span>{#if m.on}<button
        class="mini"
        data-act="unmind"
        data-id={id}
        title="移除便签"
      >
        <Icon k="x" />
      </button>{/if}
  </div>
{:else if m.k === 'strip'}<Strip {m} {id} />
{:else if m.k === 'suggest'}<div class="sg">
    <div class="sg-h"><Avatar m={m.who} /><span>{m.why}</span></div>
    {#if m.acts.length}<div class="acts"><Acts list={m.acts} {id} /></div>{/if}
  </div>
{:else if m.k === 'names'}<div class="field detail" data-f={m.f} data-p={m.f} data-pl={m.label}>
    <Label f={m.f} t={m.label} /><span class="v">{m.list.join('、')}</span><Pin m={m.pin} {id} />
  </div>
{:else if m.k === 'crits'}<div class="field crits" data-f="crit" data-p="crit" data-pl="标准">
    <Label f="crit" t="标准" />
    <ul class="v">
      {#each m.list as x, i}<li class={x.k && 'cr-' + x.k}>
          <span>{@html x.html}</span>{#if x.k}<button data-crit={i} data-id={id} title={x.t} data-why={x.why}>
              <Icon k={x.ic} />{x.t}
            </button>{/if}
        </li>{/each}
    </ul>
    <Pin m={m.pin} {id} />
  </div>
{:else if m.k === 'own'}<div class="own1 detail"><Icon k={m.ic} /><span>{m.t}</span></div>
{:else if m.k === 'need'}<Need {m} {id} {board} />
{:else if m.k === 'opts'}<div class="opts">
    {#each m.list as o (o.i)}<div class="optw" data-p="opt:{o.i}" data-pl={o.t}>
        <button class={['opt', o.two && 'two']} data-act="answer" data-opt={o.i} data-id={id}>
          <span class="ol">
            {o.t}{#if o.rec}<em class="rec" title="推荐"><Icon k="star" solid /></em>{/if}{#if o.conflict}<em
                class="conf"
                title={o.conflict}
              >
                <Icon k="warn" />
              </em>{/if}
          </span><span class="od detail">{o.d}</span>
        </button><Pin m={o.pin} {id} />
      </div>{/each}{#if m.more}<button class="lnk fx" data-fold={m.more.key}>
        {#if m.more.open}<Icon k="upc" />收起{:else}其余 {m.more.n} 个选项<Icon k="down" />{/if}
      </button>{/if}
  </div>
{:else if m.k === 'ask'}<div class="own detail">
    <label><Icon k="edit" /><input data-own={id} placeholder="其他…" autocomplete="off" /></label><button
      class="lnk"
      data-act="delegate"
      data-id={id}
      title="采用推荐"
    >
      <Icon k="auto" />采用推荐
    </button>
  </div>
  <div class="qk detail">
    <button data-ask="通俗说明" data-id={id}><Icon k="plain" />通俗说明</button><button data-ask="" data-id={id}>
      <Icon k="chat" />提问
    </button>
  </div>
{:else if m.k === 'resolved'}<div class="resolved"><Icon k={m.ic} />{m.t}</div>
{:else if m.k === 'quiet'}<div class="fail-t quiet"><Icon k="eta" /><span>{m.t}</span></div>
{:else if m.k === 'metric'}<div class="metric" data-p="metric" data-pl={m.t}>
    <Icon k="result" /><span class="mt2" title={m.t.length > 30 ? m.t : undefined}>{m.t}</span><Pin m={m.pin} {id} />
  </div>
{:else if m.k === 'fail'}<div class="fbox">
    <div class="fail-t"><Icon k="failed" solid /><span>{m.t}</span></div>
    {#if m.code}<code class="detail">{m.code}</code>{/if}
  </div>
{:else if m.k === 'plain'}<div class="qk detail">
    <button data-ask="通俗说明" data-id={id}><Icon k="plain" />通俗说明</button>
  </div>
{:else if m.k === 'ext'}<div class={['exl', m.over && 'over']}><Icon k="ext" /><span>{m.t}</span></div>
{:else if m.k === 'para'}<div class={['field detail', m.long && 'long']}>
    <span class="v"><Text m={m.text} /></span>
  </div>
{:else if m.k === 'stale'}<div class="strip"><Icon k="again" />待重做</div>
{:else if m.k === 'metrics'}<Metrics {m} {id} />
{:else if m.k === 'chart'}<div class="chart detail"><Chart {m} {id} /></div>
{:else if m.k === 'look'}<div class="look" data-f="look" data-p="look" data-pl="重点">
    <span class="lbl" title="重点"><Icon k="look" solid /></span><span class="v"><Text m={m.text} /></span><Pin
      m={m.pin}
      {id}
    />
  </div>
{:else if m.k === 'out'}<Out {m} {id} {board} />
{:else if m.k === 'checked' || m.k === 'doubt'}
  <div class={CHECKED[m.k][2]} data-f={m.k} data-p={m.k} data-pl={CHECKED[m.k][0]}>
    <Icon k={CHECKED[m.k][1]} /><span><Text m={m.text} /></span><Pin m={m.pin} {id} />
  </div>
{:else if m.k === 'files'}<div class="files detail"><Files {m} {id} /></div>{/if}
