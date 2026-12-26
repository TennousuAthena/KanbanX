<!-- 评论弹层：几条往来，下面写新的。文本框由 thread.ts 管，写到一半的字换卡也留着 -->
<script lang="ts">
  import Message from '../drawer/Message.svelte';
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { ThreadView } from './thread.ts';

  let { m }: { m: ThreadView } = $props();
</script>

<div class="pop-hd">
  <span class="pop-t">
    {#if m.who}<Avatar m={m.who} />{:else}<Icon k={m.ic} />{/if}{m.t}
  </span>{#if m.card}<button
      class="mini"
      data-ask=""
      data-id={m.card}
      title="打开对话"
      data-why="在右侧对话中进一步了解"
    >
      <Icon k="chat" />
    </button>{/if}<button class="mini" data-pop="close" title="关闭"><Icon k="x" /></button>
</div>
<div class="th-list">
  {#each m.list as t (t.id)}<div class={['th', !t.open && 'closed']}>
      <div class="th-hd">
        {#if t.label}<span class="at" title={t.label}>{t.label}</span>{/if}<button
          class="mini"
          data-pop="solve"
          data-tid={t.id}
          title={t.open ? '解决' : '重新打开'}
        >
          <Icon k={t.open ? 'done' : 'undo'} />
        </button><button class="mini" data-pop="del" data-tid={t.id} title="删除"><Icon k="trash" /></button>
      </div>
      {#each t.msgs as x}<Message m={x} />{/each}{#if t.wait}<div class="msg">
          <Avatar m={t.wait.who} />{#if t.wait.t}<div class="mt">{t.wait.t}</div>{:else}<div
              class="typing"
              title="正在查看"
            >
              <i></i><i></i><i></i>
            </div>{/if}
        </div>{/if}
    </div>{/each}{#if m.rest}<button class="lnk" data-pop="all">另有 {m.rest} 条</button>{/if}
</div>
<div class="th-new">
  <div class="th-top">
    {#if m.ctx}<div class="th-ctx">
        <span class="at">{m.ctx.t}</span>{#if m.ctx.reply}<button class="mini" data-pop="new" title="新建评论">
            <Icon k="plus" />
          </button>{:else}<button class="mini" data-pop="unpart" title="改为评论整张卡片"><Icon k="x" /></button>{/if}
      </div>{/if}{#if m.quick.length}<div class="chips">
        {#each m.quick as q}<button data-pop="quick">{q}</button>{/each}
      </div>{/if}
  </div>
  <textarea rows="1" placeholder={m.ph}></textarea>
  <div class="th-bar">
    {#if m.to}<Avatar m={m.to} />{:else}{#each m.pick as p (p.a)}<button
          class={['to', p.on && 'on']}
          data-pop="to"
          data-v={p.a}
          title="发给{p.who.t}"
        >
          <Avatar m={p.who} />
        </button>{/each}<button class={['to-none', m.memo && 'on']} data-pop="to" data-v="" title="仅记录，无需回复">
        <Icon k="mark" />
      </button>{/if}<button class="btn on icon send" data-pop="send" title="发送 ↵"><Icon k="up" /></button>
  </div>
</div>
