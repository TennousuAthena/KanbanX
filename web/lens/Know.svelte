<!-- 知会：新的一条条列着，看过的收在下面 -->
<script lang="ts">
  import TellActs from '../cards/TellActs.svelte';
  import Avatar from '../ui/Avatar.svelte';
  import Hint from '../ui/Hint.svelte';
  import { html } from '../ui/html.ts';
  import type { KnowView } from './know.ts';
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: KnowView } = $props();
</script>

<div class="kn-b ls-x">
  <Hint t="已知悉的事项将移至下方" /><span class="sp"></span><button class="btn" data-policy="1">
    <Icon k="policy" />通知规则
  </button>{#if m.list.length > 1}<button class="btn on" data-knowall="1"><Icon k="check" />全部已知悉</button>{/if}
</div>
<div class="kn">
  {#each m.list as x (x.key)}<div class="kn-i" data-src={x.src}>
      <span class="kd"><Icon k={x.ic} /></span>
      <div>
        <header>
          <b>{x.t}</b><Avatar m={x.who} /><span>{x.who.t}</span>{#if x.from}<span class="sx-b">
              <Icon k={x.from.ic} />{x.from.t}
            </span>{/if}<time>{x.at}</time>
        </header>
        {#if x.q}<p class="kn-q">你的评论：{x.q}</p>{/if}
        <h3>{@html x.h}</h3>
        {#if x.r}<div class="md" {@attach html(x.r)}></div>{/if}{#if x.card}<button
            class="kn-c"
            data-b={x.b}
            data-go={x.card.id}
            title="在白板中查看"
          >
            <Icon k={x.card.ic} />{x.card.t}
          </button>{/if}
        <footer><TellActs m={x.acts} board={x.b} /></footer>
      </div>
    </div>{:else}<div class="sx-none">
      <h3>暂无新的知会</h3>
      <p>方案调整、进度延后、费用超出，以及对评论的回复，将显示在此处</p>
    </div>{/each}
</div>
<div class="kn-o ls-x">
  {#if m.old.length}<h4>已知悉</h4>
    <ul>
      {#each m.old as x (x.key)}<li>
          <button data-b={x.b} data-go={x.id}>
            <Icon k={x.ic} /><b>{x.t}</b><span>{x.d}</span><time>{x.at}</time>
          </button>
        </li>{/each}
    </ul>{/if}
</div>
