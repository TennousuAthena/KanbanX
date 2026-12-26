<!-- 就地改便签：写字的框，下面一条工具 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Word from '../ui/Word.svelte';
  import Media from './Media.svelte';
  import Reads from './Reads.svelte';
  import type { NoteEdit } from './view.ts';

  let { m }: { m: NoteEdit } = $props();
  // svelte-ignore state_referenced_locally
  const start = m.text; // 只在打开时填一次，之后框里写什么由用户说了算
</script>

<div class={['np ed', m.tone]}>
  <div class="np-med"><Media m={m.media} id={m.id} edit /></div>
  <label class="ef np-tx">
    <textarea rows="1" class="area" data-ef="text" placeholder={m.ph} style="max-height:{m.height}">{start}</textarea>
  </label>{#if m.reads}<Reads m={m.reads} id={m.id} />{:else}<div class="np-ft reads"></div>{/if}
</div>
<div class="np-tb">
  <button data-ned="pick" title="添加图片或文件" data-why="也可直接粘贴或拖入">
    <Icon k="Image" /><Word t="图片" />
  </button><button data-ned="todo" title="清单" data-why="将所选行设为待办项">
    <Icon k="task" /><Word t="清单" />
  </button><span class="np-tn">
    {#each m.tones as x (x.k)}<button data-ned="tone" data-v={x.k} class={[x.cls, x.on && 'on']} title={x.t}>
        <i></i>
      </button>{/each}
  </span><button class="ok" data-ed="save" title="完成 {m.mod}↵"><Icon k="check" /><Word t="完成" /></button>
</div>
