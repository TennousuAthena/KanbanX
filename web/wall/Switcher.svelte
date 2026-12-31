<!-- 切换面板：按项目列看板，也能搜卡片。高亮哪一个由 switcher.ts 直接标 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import None from '../ui/None.svelte';
  import type { Mark, SwitchView } from './switcher.ts';

  let { m }: { m: SwitchView } = $props();
</script>

{#snippet hl(x: Mark)}{x.a}{#if x.m}<mark>{x.m}</mark>{/if}{x.z}{/snippet}

<div class="sw-top">
  <Icon k="find" /><input id="sw-q" placeholder="搜索看板、卡片、评论" autocomplete="off" />{#if m.stance}<button
      class="btn sw-st"
      data-sw="st"
      title="关注级别"
    >
      <Icon k={m.stance.ic} />{m.stance.t}
    </button>{/if}<button class="btn icon" data-sw="wall" title="全部看板"><Icon k="wall" /></button>
</div>
<div class="sw-list">
  {#each m.projects as p (p.id)}<section>
      <h4>
        <span style="color:{p.c}"><Icon k={p.ic} solid /></span><span data-swp={p.id}>{p.t}</span><button
          class="mini"
          data-sw="tpl"
          data-p={p.id}
          title="新看板"
        >
          <Icon k="plus" />
        </button>
        {#if p.id !== 'ghost'}
          {#if m.multiPanel}<button class="mini sw-move" data-sw="move" data-p={p.id} title="移至面板">
              <Icon k="send" />
            </button>{/if}
          <button
            class="mini sw-move"
            data-sw="archive-project"
            data-p={p.id}
            title="归档项目"
            aria-label={'归档项目 ' + p.t}
          >
            <Icon k="park" />
          </button>
        {/if}
      </h4>
      {#if p.tpl.length}<div class="sw-tpl">
          {#each p.tpl as t}<button data-sw="new" data-p={p.id} data-t={t.t}><Icon k={t.ic} />{t.t}</button>{/each}
        </div>{/if}
      <div class="sw-grid">
        {#each p.boards as b (b.id)}<div
            class={['sw-b', b.here && 'here']}
            data-sw="go"
            data-swb={b.id}
            style="--pc:{p.c}"
          >
            <canvas></canvas><span class="sw-nm"><Icon k={b.ic} /><span>{b.t}</span></span>{#if b.n}<em>
                {b.n}
              </em>{/if}<span class="sw-x">
              <button class="mini" data-sw="ren" data-swb={b.id} title="重命名"><Icon k="edit" /></button>
              {#if b.id !== 'ghost'}<button
                  class="mini"
                  data-sw="archive-board"
                  data-swb={b.id}
                  title="归档看板"
                  aria-label={'归档看板 ' + b.t}
                >
                  <Icon k="park" />
                </button>{/if}
              <button class="mini" data-sw="del" data-swb={b.id} title="删除">
                <Icon k="trash" />
              </button>
            </span>
          </div>{/each}
      </div>
    </section>{/each}{#if m.shelf.length}<section>
      <h4><Icon k="park" />已归档</h4>
      <div class="sw-sh">
        {#each m.shelf as x (x.kind + x.id)}
          <button data-sw={x.kind === 'project' ? 'restore-project' : 'restore-board'} data-id={x.id}>
            <Icon k={x.ic} /><span>{x.t}<small>{x.d}</small></span><span>恢复</span>
          </button>
        {/each}
      </div>
    </section>{/if}{#if m.hits.length}<section>
      <h4><Icon k="find" />卡片<em>{m.nHits}</em></h4>
      {#each m.hits as x (x.key)}<button class="sw-c" data-hit={x.key}>
          <span style="color:var({x.c})"><Icon k={x.ic} /></span><span>
            <b>{@render hl(x.t)}</b>{#if x.d}<small>{@render hl(x.d)}</small>{/if}
          </span><em><Icon k={x.from.ic} />{x.from.t}</em>
        </button>{/each}{#if m.nHits > m.hits.length}<p class="sw-more">
          其余 {m.nHits - m.hits.length} 张未显示，请输入更具体的关键词
        </p>{/if}
    </section>{/if}{#if !m.projects.length && !m.shelf.length && !m.hits.length}<None
      ic="find"
      t="未找到"
      hint="请更换关键词。支持搜索标题、理由和评论内容"
    />{/if}
</div>
<button class="sw-np" data-sw="proj"><Icon k="plus" />项目</button>
