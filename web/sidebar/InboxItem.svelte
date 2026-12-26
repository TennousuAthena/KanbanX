<!-- 一条待处理。能直接答的，右边有打勾打叉 -->
<script lang="ts">
  import Ago from '../ui/Ago.svelte';
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { InboxItem } from './view.ts';

  let { m }: { m: InboxItem } = $props();
</script>

<div
  class={['ib', 'k-' + m.k, m.cur && 'cur']}
  data-key={m.key}
  data-b={m.board || undefined}
  data-cid={m.cid || undefined}
  data-open={(!m.cid && m.tid) || undefined}
  data-focus={m.cid || m.tid ? undefined : m.id}
>
  <span class="kd" title={m.label}><Icon k={m.ic} /></span>
  <div class="ib-m">
    <div class="ib-t">{m.t}</div>
    <div class="ib-s">
      {#each m.who as a}<Avatar m={a} />{/each}{#if m.tag}<span class={{ 'ib-h': m.hold }}>{m.tag}</span>{/if}<span>
        {#if m.from}<Icon k={m.from.ic} />{m.from.t}{:else}<Ago m={m.ago} />{/if}
      </span>
    </div>
  </div>
  {#if m.quick.length}<div class="ib-q">
      {#each m.quick as q}<button
          data-b={m.board || undefined}
          data-kend={m.cid ? m.cid + '/done' : undefined}
          data-act={m.cid ? undefined : q.a}
          data-v={m.cid ? undefined : q.v}
          data-id={m.cid ? undefined : m.id}
          class={q.cls}
          title={q.t}
        >
          <Icon k={q.ic} />
        </button>{/each}
    </div>{/if}
</div>
