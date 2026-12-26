<!-- 什么事要先来问：每一类自己定 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { PolicyView } from './know.ts';

  let { m }: { m: PolicyView } = $props();
</script>

<div class="hp pl">
  <header>
    <h2>通知规则</h2>
    <button class="tbi" data-hp="x" title="关闭 Esc"><Icon k="x" /></button>
  </header>
  <p class="pl-n">存在疑问或需要提供材料时，始终会事先确认。以下类别可自行设定。</p>
  <div class="pl-b">
    {#each m as x (x.k)}<div class="pl-r">
        <span><Icon k={x.k} /></span>
        <div><b>{x.t}</b><small>{x.d}</small></div>
        <span class="seg2 pol">
          {#each x.pick as p}<button data-pol={x.k} data-v={p.v} class={{ on: p.on }}>{p.t}</button>{/each}
        </span>
      </div>{/each}
  </div>
  <footer>
    <p class="pl-n">
      <b>事先确认</b>：暂停执行，等待确认。<b>事后告知</b>：执行后通知。<b>仅作记录</b>：不通知，仅保留记录。
    </p>
  </footer>
</div>
