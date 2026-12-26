<!-- 上下游：左边来源，中间这张，右边影响 -->
<script lang="ts">
  import Text from '../cards/Text.svelte';
  import Avatar from '../ui/Avatar.svelte';
  import Hint from '../ui/Hint.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { TaleView } from './tale.ts';
  import TaleCol from './TaleCol.svelte';

  let { m }: { m: TaleView } = $props();
  const c = $derived(m.mid);
</script>

<div class={['tale', m.slim && 'slim']}>
  <svg class="wires" aria-hidden="true"></svg>{#each m.left as x (x.key)}<TaleCol m={x} />{/each}
  <div class="tc mid">
    {#if !m.slim}<h4>{'\u00a0'}</h4>{/if}
    <article class="tm" data-t={c.id} data-src={c.src} style="--acc:var({c.c})">
      <header>
        <span class="kd" title={c.zh + (c.ok ? ' · ' + c.ok : '')}>
          <Icon k={c.ic} />{#if c.ok}<i><Icon k="done" solid /></i>{/if}
        </span><b>{c.zh}</b>{#if c.who}<Avatar m={c.who} /><span>
            {c.who.t}
          </span>{/if}<time>{c.at}</time>
      </header>
      <h3>{c.t}</h3>
      {#if c.say}<div class="sx-p">{c.say}</div>{:else if c.run}<div class="lv-p">
          <i style="width:{c.run.pct}%"></i>
        </div>
        <div class="lv-m">
          <b>{c.run.pct}%</b><span>{c.run.note}</span>{#if c.run.left}<span>{c.run.left}</span>{/if}
        </div>{:else if c.body}<div class="sx-p"><Text m={c.body} /></div>{/if}{#if c.hint}<p
          class={['tm-h', c.hint.ok && 'ok']}
        >
          <Icon k={c.hint.ic} />{c.hint.t}
        </p>{/if}
      <footer>
        <button class="btn" data-go={c.id}><Icon k="open" />在白板中查看</button>{#if c.link}<button
            class="btn"
            data-addrel={c.id}
          >
            <Icon k="plus" />添加关联
          </button>{/if}
      </footer>
    </article>
    {#if c.none}<Hint t="暂无关联。添加后，agent 执行时将参考关联内容" />{/if}
  </div>
  {#each m.right as x (x.key)}<TaleCol m={x} />{/each}
</div>
