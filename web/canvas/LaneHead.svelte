<!-- 工作线的标题 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { LaneView } from './frames.ts';

  let { m }: { m: LaneView } = $props();
</script>

{#if m.who}<button
    class="av-b"
    data-pick="a:{m.k}"
    title={m.who.t}
    data-why="{m.job ? `负责${m.job}。` : ''}点击更换形象"
  >
    <Avatar m={{ ...m.who, t: '' }} />
  </button>{:else}<span class="fi"><Icon k={m.ic} /></span>{/if}<span class="frame-t" data-lt={m.k} title="双击重命名">
  {m.t}
</span>{#if m.why}<span class="frame-n kl">{m.why}</span>{/if}{#if m.now}<span
    class="frame-s fs-{m.now.st}"
    title={m.now.title}
  >
    {#if m.now.ic}<Icon k={m.now.ic} />{/if}{m.now.t}
  </span>{#if !m.now.t && m.job}<span class="frame-n kl">{m.job}</span>{/if}{/if}{#if m.on}<span class="frame-tools">
    <button class={['ft', m.fresh && 'new']} data-lact="comment" data-lane={m.k} title={m.who ? '留言' : '评论'}>
      <Icon k="comment" />{m.n || ''}
    </button>{#if m.who}<button
        class={['ft', m.paused && 'on']}
        data-lact="pause"
        data-lane={m.k}
        title={m.paused ? '继续' : '暂停'}
      >
        <Icon k={m.paused ? 'play' : 'pause'} />
      </button>{/if}{#if m.fold}<button
        class="ft fs"
        data-fold="row:{m.k}"
        title={m.shut ? '展开此工作线' : '收起此工作线'}
      >
        <Icon k={m.shut ? 'down' : 'upc'} />
      </button>{/if}
  </span>{/if}
