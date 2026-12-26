<!-- 对话：上面是一段段问答，底下是输入框。输入框里的字由 chat.ts 管，这里不碰 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import Answer from './Answer.svelte';
  import Chip from './Chip.svelte';
  import type { ChatView } from './view.ts';

  let { m }: { m: ChatView } = $props();
  const e = $derived(m.empty);
  const b = $derived(m.bar);
</script>

<div class="ch-l">
  {#key m.key}<div class="ch-top" data-key="top">
      {#if e}<div class="ch-0">
          <div class="ch-fs">
            {#each e.who as a}<Avatar m={a} />{/each}
          </div>
          <h3>{e.t}</h3>
          <p>{@html e.now}</p>
          {#if e.tour}<button class="btn on" data-chq="引导浏览">
              <Icon k="tour" />引导浏览
            </button>{/if}{#if e.real}<button
              class="btn"
              data-chreal="1"
              title="使用真实模型"
              data-why="使用本机 magpie 中的模型回答，将消耗少量额度"
            >
              <Icon k="Sparkles" />使用真实模型
            </button>{/if}
        </div>{:else}<button class="lnk" data-chclear="1"><Icon k="trash" />清空对话</button>{/if}
    </div>
    {#each m.secs as s (s.key)}<div class={['ex', s.tail && 'tail']} data-key={s.key}>
        {#if s.day}<div class="ch-d">{s.day}</div>{/if}{#if s.re}<div class="ch-q0">
            <Icon k="回应" /><span>你的提问：{s.re}</span>
          </div>{:else}<div class="ch-u">
            {#each s.chips as x (x.id)}<Chip m={x} />{/each}
            <p>{s.t}</p>
          </div>{/if}{#each s.as as a (a.id)}<Answer m={a} />{/each}
      </div>{/each}{/key}
</div>
<div class="ch-c">
  <div class="ch-i">
    {#if b.jump}<button class="jump" data-chjump={b.jump.key}>
        <Avatar m={b.jump.who} />{b.jump.who.t}已回复<Icon k="down" />
      </button>{:else}{#each b.ideas as x}<button data-chq={x.t}><Icon k={x.ic} />{x.t}</button>{/each}{/if}
  </div>
  <div class="ch-b">
    <div class="ch-x">
      {#each b.chips as x (x.id)}<Chip m={x} x />{:else}<span class="ch-w"><Icon k={b.on.ic} />{b.on.t}</span>{/each}
    </div>
    <textarea id="ch-q" rows="1" placeholder="输入问题或修改要求" aria-label="对话"></textarea>
    <div class="ch-f">
      {#if !b.wall}<button
          class="ch-to"
          data-chto="1"
          title="回答方"
          data-why="默认由白板回答；白板未记录的内容，可转交给对应的 agent"
        >
          {#if b.to}<Avatar m={b.to} />{b.to.t}{:else}<Icon k="wall" />由白板回答{/if}<Icon k="down" />
        </button>{/if}<span class="sp"></span>{#if b.model === 'only'}<span
          class="ch-mo"
          title="模拟回答"
          data-why="答案根据白板内容推导得出。在已发布的页面中可使用真实模型"
        >
          模拟
        </span>{:else if b.model}<button
          class={['ch-mo', b.model === 'real' && 'on']}
          data-chreal="1"
          title={b.model === 'real' ? '使用模拟回答' : '使用真实模型'}
          data-why={b.model === 'real'
            ? '当前使用本机 magpie 中的模型'
            : '使用本机 magpie 中的模型回答，将消耗少量额度'}
        >
          <Icon k="Sparkles" />{b.model === 'real' ? '真实模型' : '模拟'}
        </button>{/if}{#if b.run}<button class="btn on icon send" data-chstop="1" title="停止">
          <Icon k="Stop" />
        </button>{:else}<button class="btn on icon send" data-chsend="1" title="发送 ↵"><Icon k="up" /></button>{/if}
    </div>
  </div>
</div>
