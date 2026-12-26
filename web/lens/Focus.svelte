<!-- 正在处理的这一件 -->
<script lang="ts">
  import Chart from '../cards/Chart.svelte';
  import Files from '../cards/Files.svelte';
  import Metrics from '../cards/Metrics.svelte';
  import Need from '../cards/Need.svelte';
  import Out from '../cards/Out.svelte';
  import Message from '../drawer/Message.svelte';
  import Ago from '../ui/Ago.svelte';
  import Avatar from '../ui/Avatar.svelte';
  import Diff from '../ui/Diff.svelte';
  import { html } from '../ui/html.ts';
  import type { FocusView } from './focus.ts';
  import Icon from '../ui/Icon.svelte';

  let { m, id = '' }: { m: FocusView; id?: string } = $props();
  const b = $derived(m.from.b);
  const card = $derived(m.ask ? m.ask.id : id);
</script>

<div class="td-hd">
  <span class="kd"><Icon k={m.ic} /></span><b>{m.t}</b>{#if m.who}<Avatar m={m.who} /><span>{m.who.t}</span>{/if}<span
    class="sp"
  ></span><span><Icon k={m.from.ic} />{m.from.t}</span>{#if m.at}<span>
      <Icon k="clock" /><span>
        {#if 'ago' in m.at}<Ago m={m.at.ago} />前提出{:else}{m.at.t}{/if}
      </span>
    </span>{/if}
</div>
{#if m.goal}<p class="td-bd"><Icon k={m.from.ic} /><span>{m.goal.p}</span><b>{m.goal.t}</b></p>{/if}
<div class="td-b">
  {#each m.body as x}{#if x.k === 'h1'}<h1>{x.t}</h1>{:else if x.k === 'md'}<div
        class="md"
        {@attach html(x.html)}
      ></div>{:else if x.k === 'why'}<p class={['td-why', x.cls]}>
        <Icon k={x.ic} />{#if x.html}{@html x.html}{:else}{x.t}{/if}
      </p>{:else if x.k === 'look'}<p class="td-look">{@html x.html}</p>{:else if x.k === 'code'}<pre class="mc"><code
          >{x.t}</code
        ></pre>{:else if x.k === 'card'}<button class="td-card" data-b={b} data-go={x.id} title="在白板中查看">
        <span style="color:var({x.c})"><Icon k={x.ic} /></span><span><b>{x.t}</b><small>{x.d}</small></span><Icon
          k="go"
        />
      </button>{:else if x.k === 'pick'}<div class="bos">
        {#each x.list as o, i}<button class={['bo', o.rec && 'rec']} data-do={o.act} data-v={o.v}>
            <kbd>{i + 1}</kbd>{#if o.ic}<Icon k={o.ic} />{/if}<span>
              <b>
                {o.t}{#if o.rec}<em><Icon k="star" solid />推荐</em>{/if}
              </b>{#if o.d || o.warn}<small>
                  {o.d}{#if o.warn}<i><Icon k="warn" />{o.warn}</i>{/if}
                </small>{/if}
            </span>
          </button>{/each}
      </div>{:else if x.k === 'say'}<div class="td-say">
        {#if x.chips.length}<div class="chips">
            {#each x.chips as t}<button data-do={x.act} data-v={t}>{t}</button>{/each}
          </div>{/if}<label><Icon k="edit" /><input data-say={x.act} placeholder={x.ph} autocomplete="off" /></label>
      </div>{:else if x.k === 'rel'}<ul class="td-rel">
        {#each x.list as r}<li><Icon k={r.ic} /><b>{r.t}</b><span>{r.d}</span></li>{/each}
      </ul>{:else if x.k === 'diff'}<p class="td-diff"><Diff m={x.m} /></p>{:else if x.k === 'talk'}<div class="td-th">
        {#each x.list as t}<Message m={t} />{/each}
      </div>{:else if x.k === 'then'}<button class="lnk td-then" data-then={x.id}>
        <Icon k="history" />查看决策时的状态
      </button>{:else if x.k === 'did'}<ul class="td-st">
        {#each x.list as t}<li><Icon k="done" solid />{t}</li>{/each}{#if x.n > x.list.length}<li>…共 {x.n} 步</li>{/if}
      </ul>{:else if x.k === 'part'}{#if x.m.k === 'need'}<Need
          m={x.m}
          id={card}
          board={b}
        />{:else if x.m.k === 'out'}<Out m={x.m} id={card} board={b} />{:else if x.m.k === 'metrics'}<Metrics
          m={x.m}
          id={card}
        />{:else if x.m.k === 'chart'}<div class="chart">
          <Chart m={x.m} id={card} />
        </div>{:else if x.m.k === 'files'}<div class="files">
          <Files m={x.m} id={card} board={b} />
        </div>{/if}{/if}{/each}{#if m.ask}<div class="td-ask">
      <span><Icon k="chat" />需要更多信息？</span>{#each m.ask.list as t}<button
          data-ask={t}
          data-b={b}
          data-id={m.ask.id}
        >
          {t}
        </button>{/each}<button data-ask="" data-b={b} data-id={m.ask.id}>其他问题</button>
    </div>{/if}
</div>
{#if m.near.length}<div class="td-ctx">
    <h4>相关</h4>
    {#each m.near as r (r.id)}<button data-b={b} data-go={r.id} title="在白板中查看">
        <span style="color:var({r.c})"><Icon k={r.ic} /></span><span><b>{r.t}</b><small>{r.d}</small></span>
      </button>{/each}
  </div>{/if}
