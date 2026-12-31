<script lang="ts">
  import type { introView } from '../../demo/background.ts';
  import logo from '../../docs/brand/KanbanX.svg';
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: ReturnType<typeof introView> } = $props();
  const gestures = [
    ['logo', '全部看板', '点击左上角的 K 图标'],
    ['Layers', '面板', '点击面板名称新建或切换'],
    ['Cursor', '双击', '放大，再次双击返回'],
    ['chat', '右下角', '打开对话，也可按 /'],
    ['drag', '拖动', '转交任务或移动便签'],
    ['Mouse', '右键', '新建便签、更多操作'],
  ];
</script>

<h1 id="intro-title">项目白板 <span class="tag-sim">演示</span></h1>
<p class="lead">{m.overview}</p>
<div class="intro-act">
  {#if m.resume}
    <div class="intro-resume">
      <Icon k="history" /><b>{m.resume}</b>
      <button class={['btn', !m.stale && 'on']} id="intro-resume">继续上次</button>
    </div>
  {/if}
  {#if m.stale}
    <p class="intro-new" id="intro-new">
      <Icon k="again" /><span><b>默认演示已更新</b>载入真实记录会替换原有示例及其中的改动，保留自建看板。</span>
    </p>
  {/if}
  <h2>演示背景</h2>
  {#each m.entries as entry (entry.id)}
    <section>
      <h3><Icon k={entry.icon} />{entry.title}</h3>
      <p id={entry.id + '-description'}>{entry.text}</p>
      <button class={['btn', entry.primary && 'on']} id={entry.id} aria-describedby={entry.id + '-description'}>
        {entry.action}<Icon k="go" />
      </button>
    </section>
  {/each}
</div>
<details class="intro-keys">
  <summary><Icon k="keys" />操作提示<Icon k="down" /></summary>
  <div class="ges">
    {#each gestures as [icon, label, text]}
      <div>
        {#if icon === 'logo'}
          <img src={logo} width="40" height="40" alt="" draggable="false" />
        {:else}
          <Icon k={icon} />
        {/if}
        <b>{label}</b><span>{text}</span>
      </div>
    {/each}
  </div>
</details>
