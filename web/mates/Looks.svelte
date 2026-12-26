<!-- 换形象：造型和颜色 -->
<script lang="ts">
  import type { LooksView } from './look.ts';

  let { m }: { m: LooksView } = $props();
</script>

<div class="lk-s" style="--c:{m.c}">
  {#each m.shapes as x (x.k)}<button data-look="shape" data-v={x.k} class={{ on: x.on }} title={x.t}>
      <svg class="face" aria-hidden="true"><use href="#{x.face}" /></svg>
    </button>{/each}
</div>
<div class="lk-c">
  {#each m.colors as c}<button data-look="c" data-v={c} class={{ on: c === m.c }} style="--c:{c}" title="颜色"
    ></button>{/each}
</div>
