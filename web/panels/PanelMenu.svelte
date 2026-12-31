<script lang="ts">
  import type { PanelMenuView } from './menu.ts';
  import { onColor, panelColors, panelIcons } from './appearance.ts';
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: PanelMenuView } = $props();
  let chosenIcon = $state(''),
    chosenColor = $state('');
  const icon = $derived(chosenIcon || m.icon);
  const color = $derived(chosenColor || m.color);
  const custom = $derived(!panelColors.some(([c]) => c === color));
</script>

{#snippet badge(key: string, accent: string)}
  <span class="panel-badge" style:background={accent} style:color={onColor(accent)}><Icon k={key} /></span>
{/snippet}

<header>
  <h2 id="panels-heading">{m.heading}</h2>
  {#if m.mode === 'list'}
    <button class="panel-new" data-panel-action="add"><Icon k="plus" />新建面板</button>
  {:else if m.mode === 'archived'}
    <button data-panel-action="cancel">返回</button>
  {/if}
</header>
{#if m.mode === 'list' || m.mode === 'move'}
  {#each m.panels as p (p.id)}
    <div class={['panel-row', p.active && 'active']}>
      <button class="panel-choice" data-panel-id={p.id} aria-current={p.active ? 'true' : undefined}>
        {@render badge(p.icon, p.color)}
        <span><b>{p.name}</b><small>{p.projects} 个项目 · {p.boards} 个看板</small></span>
        {#if p.active}<Icon k="check" />{/if}
      </button>
      {#if m.mode === 'list'}
        <button class="panel-edit" data-panel-edit={p.id} aria-label={'编辑面板 ' + p.name} data-tip="编辑面板">
          <Icon k="edit" />
        </button>
        <button class="panel-edit" data-panel-archive={p.id} aria-label={'归档面板 ' + p.name} data-tip="归档面板">
          <Icon k="park" />
        </button>
      {/if}
    </div>
  {/each}
  {#if m.mode === 'move'}
    <footer><button class="btn" data-panel-action="cancel">取消</button></footer>
  {:else if m.count}
    <button class="panel-archives" data-panel-action="archived"><Icon k="park" />已归档 <span>{m.count}</span></button>
  {/if}
{:else if m.mode === 'archived'}
  {#if m.archived.length}<h3>面板</h3>{/if}
  {#each m.archived as p (p.id)}
    <div class="panel-row archive-item">
      {@render badge(p.icon, p.color)}
      <span><b>{p.name}</b><small>{p.projects} 个项目</small></span>
      <button data-panel-restore={p.id} aria-label={'恢复面板 ' + p.name}>恢复</button>
    </div>
  {/each}
  {#if m.local.length}<h3>{m.current} · 项目与看板</h3>{/if}
  {#each m.local as x (x.kind + x.id)}
    <div class="panel-row archive-item">
      <Icon k={x.ic} />
      <span><b>{x.t}</b><small>{x.d}</small></span>
      {#if x.kind === 'project'}
        <button data-restore-project-id={x.id} aria-label={'恢复项目 ' + x.t}>恢复</button>
      {:else}
        <button data-restore-board-id={x.id} aria-label={'恢复看板 ' + x.t}>恢复</button>
      {/if}
    </div>
  {/each}
{:else if m.mode === 'remove' || m.mode === 'archive'}
  {#if m.mode === 'archive'}
    <p>「{m.name}」和其中的项目、看板将一起隐藏。可在面板菜单的「已归档」中恢复。</p>
    {#if m.last}<p>归档最后一个面板后，将自动新建一个空面板。</p>{/if}
  {:else}
    <p>「{m.name}」中的项目、看板和总览对话将移至「{m.main}」。</p>
  {/if}
  <footer>
    <button class="btn" data-panel-action="cancel">取消</button>
    {#if m.mode === 'archive'}
      <button class="btn on" data-panel-action="archive">确认归档</button>
    {:else}
      <button class="btn on" data-panel-action="confirm">确认移除</button>
    {/if}
  </footer>
{:else}
  <form style:--panel-accent={color} style:--panel-on={onColor(color)}>
    <label for="panel-input">面板名称</label>
    <div class="panel-preview">
      {@render badge(icon, color)}
      <input id="panel-input" value={m.name} maxlength="24" autocomplete="off" required />
    </div>
    <fieldset>
      <legend>图标</legend>
      <input type="hidden" name="icon" value={icon} />
      <div class="panel-icons">
        {#each panelIcons as [key, label]}
          <button
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={key === icon}
            onclick={() => (chosenIcon = key)}
          >
            <Icon k={key} />
          </button>
        {/each}
      </div>
    </fieldset>
    <fieldset>
      <legend>主题色</legend>
      <div class="panel-colors">
        {#each panelColors as [c, label]}
          <button
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={c === color}
            onclick={() => (chosenColor = c)}
          >
            <span class="panel-swatch" style:background={c} style:color={onColor(c)}>
              {#if color === c}<Icon k="check" />{/if}
            </span>
          </button>
        {/each}
        <span class="panel-custom" title="自定义主题色">
          {#if custom}
            <span class="panel-swatch" style:background={color} style:color={onColor(color)}><Icon k="check" /></span>
          {:else}<Icon k="Palette2" />{/if}
          <input
            type="color"
            name="color"
            aria-label="自定义主题色"
            value={color}
            oninput={(e) => (chosenColor = e.currentTarget.value)}
          />
        </span>
      </div>
    </fieldset>
    {#if m.mode === 'add' && m.projects.length}
      <label>
        起始项目<select id="panel-project">
          <option value="">新建空白项目</option>
          {#each m.projects as p (p.id)}
            <option value={p.id}>移入「{p.name}」</option>
          {/each}
        </select>
      </label>
    {/if}
    <footer>
      {#if m.removable}<button class="panel-remove" type="button" data-panel-action="remove">
          <Icon k="trash" />移除
        </button>{/if}
      <button class="btn" type="button" data-panel-action="cancel">取消</button>
      <button class="btn on" type="submit">{m.mode === 'add' ? '创建' : '保存'}</button>
    </footer>
  </form>
{/if}
