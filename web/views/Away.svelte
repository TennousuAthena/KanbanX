<!-- 更新概览：上次停在哪、期间变了什么、先处理哪件。收起时只剩一行 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { AwayView } from './away.ts';

  let { m }: { m: AwayView } = $props();
  const o = $derived(m.open);
</script>

{#if !o}<button class="bk-o" data-bk="open" title="更新概览">
    <Icon k="history" /><span>上次查看：{m.gone}前</span>{#if m.at}<span class="kl">
        上次位置：「{m.at.t}」
      </span>{/if}{#if m.n}<b>{m.n} 处更新</b>{/if}<Icon k="down" />
  </button>{#if m.at && m.go}<button class="btn" data-bk="go">返回上次位置</button>{/if}<button
    class="mini"
    data-bk="x"
    title="已知悉"
  >
    <Icon k="x" />
  </button>{:else}
  <header>
    <b>更新概览</b><span>上次查看：{m.gone}前</span><button class="mini" data-bk="fold" title="收起">
      <Icon k="upc" />
    </button><button class="mini" data-bk="x" title="已知悉"><Icon k="x" /></button>
  </header>
  <div class="bk-b">
    {#if o.goal}<div class="bk-r">
        <Icon k="goal" />
        <div><p>项目目标<b>{o.goal}</b></p></div>
      </div>{/if}{#if m.at || o.note}<div class="bk-r">
        <Icon k="here" />
        <div>
          {#if m.at}<p>
              上次位置：<button class="bk-c" data-bk="card" data-id={m.at.id}>{m.at.t}</button><span>{m.at.now}</span>
            </p>{/if}{#if o.note}<q>{o.note}</q>{/if}{#if o.half}<small>
              未发送的内容：“{o.half}”
            </small>{/if}{#if o.did}<small>{o.did}</small>{/if}
        </div>
      </div>{/if}
    <div class="bk-r">
      <Icon k="history" />
      <div>
        {#if m.n}<p>期间有 <b>{m.n} 处</b>更新</p>
          <ul class="bk-l">
            {#each o.list as x (x.id)}<li data-bk="card" data-id={x.id}>
                <span style="color:var({x.c})"><Icon k={x.ic} /></span><span>
                  <b>{x.t}</b>{#if x.was}<s>{x.was}</s><Icon k="go" />{/if}<em class={{ bad: x.bad }}>{x.now}</em>
                </span>
              </li>{/each}
          </ul>
          {#if o.more}<button class="lnk" data-bk="all">{o.more}</button>{/if}{:else}<p>期间没有更新</p>{/if}
      </div>
    </div>
    {#if o.top}<div class="bk-r">
        <Icon k="go" />
        <div>
          <p>
            建议优先处理{#if o.top.id}<button class="bk-c" data-bk="card" data-id={o.top.id}>
                {o.top.t}
              </button>{:else}<b>{o.top.t}</b>{/if}<span>{o.top.d}</span>
          </p>
        </div>
      </div>{/if}
  </div>
  <footer>
    {#if m.at || o.half}<button class="btn on" data-bk="go">
        <Icon k="here" />返回上次位置
      </button>{:else if o.top}<button class="btn on" data-bk="top">
        <Icon k="inbox" />前往处理
      </button>{/if}{#if m.n > 1}<button
        class="btn"
        data-bk="ff"
        title="快速回放"
        data-why="按时间顺序播放上次查看后的更新"
      >
        <Icon k="FastForward-f" />快速回放
      </button>{/if}<button class="btn" data-bk="story" title="项目回顾" data-why="按时间顺序介绍项目的关键节点">
      <Icon k="tour" />项目回顾
    </button>
  </footer>{/if}
