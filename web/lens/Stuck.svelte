<!-- 阻塞：先是影响别人的源头，再是只影响自己的，最后是正常排队的 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import Inline from '../ui/Inline.svelte';
  import Source from './Source.svelte';
  import type { StuckView } from './stuck.ts';

  let { m }: { m: StuckView } = $props();
</script>

<p class="sx-sum ls-x"><Inline m={m.sum} /></p>
<div class="sx-m">
  {#each m.main as x (x.key)}<div class={x.cls} data-src={x.src}>
      <svg class="wires" aria-hidden="true"></svg>
      <div class="sx-l" data-n={x.m.id}><Source m={x.m} /></div>
      <div class="sx-c">
        {#each x.held.cols as d}<div class="sx-d">
            {#each d.list as o (o.id)}<button
                class={['sn', o.also && 'also']}
                data-b={x.m.b}
                data-go={o.id}
                data-n={o.id}
                data-p={o.from}
                title="在白板中查看"
              >
                {#if o.who}<Avatar m={o.who} />{/if}<span><b>{o.t}</b><small>{o.d}</small></span>
              </button>{/each}{#if d.more}<span class="sx-more">其余 {d.more} 项</span>{/if}
          </div>{/each}{#if x.held.far}<div class="sx-d">
            <span class="sx-more">后续另有 {x.held.far} 项</span>
          </div>{/if}
      </div>
    </div>{/each}
</div>
<h4 class="sx-h ls-x" hidden={!m.rest.length}>{m.h}</h4>
<div class="sx-r2">
  {#each m.rest as x (x.key)}<div class={x.cls} data-src={x.src}><div class="sx-l"><Source m={x.m} /></div></div>{/each}
</div>
{#if m.none}<div class="sx-none">
    <div class="td-mates">
      {#each m.none as a}<span><Avatar m={a} /></span>{/each}
    </div>
    <h3>没有阻塞</h3>
    <p>各项任务均正常推进</p>
  </div>{/if}
<div class="sx-n ls-x">
  {#if m.norm}<button class="sx-t" data-more="1">
      <Icon k={m.norm.open ? 'upc' : 'down'} />正常排队 {m.norm.n} 项，无需处理
    </button>{#if m.norm.open}<ul>
        {#each m.norm.list as x (x.b + x.id)}<li>
            <button data-b={x.b} data-go={x.id}><Avatar m={x.who} /><b>{x.t}</b><span>{x.d}</span></button>
          </li>{/each}
      </ul>{/if}{/if}
</div>
