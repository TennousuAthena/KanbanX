<!-- 空看板：说一句话就能开始 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Hint from '../ui/Hint.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { AvatarView } from '../ui/views.ts';

  let { m }: { m: AvatarView[] } = $props();
  const IDEAS = ['开发家庭记账小程序', '撰写睡眠分期综述', '准备周五的工作汇报'];
</script>

<div class="st-m">
  {#each m as a}<Avatar m={a} />{/each}
</div>
<h2>请输入项目目标</h2>
<Hint t="用一句话描述即可。agent 将先拆解为若干步骤，供你确认和调整" /><label>
  <Icon k="goal" /><input
    id="st-q"
    placeholder="例如：在两周内完成睡眠分期综述的初稿"
    autocomplete="off"
    maxlength="80"
  /><button class="btn on icon" data-start="1" title="开始 ↵"><Icon k="up" /></button>
</label>
<div class="chips">
  {#each IDEAS as x}<button data-idea="1">{x}</button>{/each}
</div>
