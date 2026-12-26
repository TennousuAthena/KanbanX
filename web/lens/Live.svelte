<!-- “进行中”里的一格：一个 agent 做到哪、刚做了什么、接着做什么 -->
<script lang="ts">
  import Step from '../cards/Step.svelte';
  import Ago from '../ui/Ago.svelte';
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { LiveView } from './run.ts';

  let { m }: { m: LiveView } = $props();
  const c = $derived(m.card);
</script>

<header>
  <Avatar m={m.who} />
  <div>
    <b>{m.who.t}</b>{#if m.job}<span class="kl">{m.job}</span>{/if}
  </div>
  <span class={['lv-s', m.st.cls]}><Icon k={m.st.ic} cls={m.st.spin ? 'spin' : ''} />{m.st.t}</span>
</header>
{#if m.idle}<p class="lv-e">当前无任务</p>
  <label class="lv-in">
    <Icon k="plus" /><input data-give="{m.b}/{m.a}" placeholder="输入任务，按回车分配" autocomplete="off" />
  </label>{:else if c}<h3><button data-b={m.b} data-go={c.id} title="在白板中查看">{c.t}<Icon k="go" /></button></h3>
  {#if c.run}<div class="lv-p"><i style="width:{c.run.pct}%"></i></div>
    <div class="lv-m">
      <b>{c.run.pct}%</b><span>已用 <Ago m={c.run.ago} />{c.run.left}</span>{#if c.run.at}<span>{c.run.at}</span>{/if}
    </div>{/if}{#if c.todo}<button class="btn on lv-do" data-b={m.b} data-todo={c.id}>
      <Icon k={c.todo} />前往处理
    </button>{:else if c.wait}<p class="lv-w"><Icon k={c.wait.ic} />{c.wait.t}</p>{:else if c.steps.length}<ol
      class="sl"
    >
      {#each c.steps as s (s.k)}<Step m={s} id={c.id} row />{/each}{#if c.rest}<li class="more">
          <span class="si"></span><span>其余 {c.rest} 步</span>
        </li>{/if}
    </ol>{/if}{/if}{#if m.trail.length}<div class="lv-l">
    <h4>近期动态</h4>
    {#each m.trail as x}<p><time>{x.at}</time>{x.t}</p>{/each}
  </div>{/if}{#if m.next}<div class="lv-q">
    <h4>后续任务</h4>
    <p>{m.next}</p>
  </div>{/if}
<footer>
  <button class="btn" data-b={m.b} data-lp={m.a}>
    <Icon k={m.paused ? 'play' : 'pause'} />{m.paused ? '继续' : '暂停'}
  </button><button class="btn" data-b={m.b} data-lt2={m.a}><Icon k="comment" />留言</button>
</footer>
