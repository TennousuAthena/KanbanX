<!-- 就地编辑的表单 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { Draft } from './draft.svelte.ts';

  let { m }: { m: Draft } = $props();
</script>

<div class="card-hd">
  <span class="kd" title={m.label}><Icon k={m.ic} /></span>{#each m.mates as a (a.id)}<button
      class={['to', m.who === a.id && 'on']}
      data-ed="who"
      data-v={a.id}
    >
      <Avatar m={a.who} />
    </button>{/each}
</div>
{#each m.fields as f (f.f)}{#if f.type === 'line' || f.type === 'area'}<label class="ef">
      {#if f.name && f.type === 'area'}<span class="lbl"><Icon k={f.f} />{f.name}</span>{/if}<textarea
        rows="1"
        class={f.type}
        data-ef={f.f}
        placeholder={f.type === 'line' ? f.name : ''}
        bind:value={f.text}></textarea>
    </label>{:else}<div class={['ef', f.held && 'hold']} data-el={f.f} data-type={f.type}>
      <span class="lbl"><Icon k={f.f} />{f.name}</span>{#if f.held}<button class="er-more" data-ed="held">
          <Icon k="check" />已完成 {f.held} 步<Icon k="down" />
        </button>{/if}{#each f.rows as r (r.id)}<div
          class={['er', r.lock && 'locked', m.moving === r.id && 'moving']}
          data-k={f.type === 'list' ? undefined : r.k}
        >
          {#if f.type === 'steps'}<i class="grip" title={r.lock ? undefined : '拖动排序'}>
              <Icon k={r.lock ? 'check' : 'grip'} />
            </i><textarea
              rows="1"
              readonly={r.lock}
              tabindex={r.lock ? -1 : undefined}
              placeholder="步骤"
              bind:value={r.a}></textarea>{:else if f.type === 'opts'}<div class="two">
              <textarea rows="1" placeholder="选项" bind:value={r.a}></textarea><textarea
                rows="1"
                placeholder="说明"
                bind:value={r.b}></textarea>
            </div>{:else}<textarea rows="1" placeholder="方案" bind:value={r.a}></textarea>{/if}{#if !r.lock}<button
              class="er-x"
              data-ed="rm"
              title="移除"
            >
              <Icon k="x" />
            </button>{/if}
        </div>{/each}<button class="er-add" data-ed="add"><Icon k="plus" />{f.add}</button>
    </div>{/if}{/each}
<div class="ef-foot">
  {#if m.asked}<span class="ask"><Icon k="warn" />尚未保存</span><button class="btn" data-ed="drop">
      <Icon k="trash" />放弃
    </button><button class="btn on" data-ed="save"><Icon k="check" />保存</button>{:else}<button
      class="btn icon"
      data-ed="cancel"
      title="取消 Esc"
    >
      <Icon k="x" />
    </button><button class="btn on" data-ed="save" title="保存 ⌘↵">
      <Icon k={m.give ? 'up' : 'check'} />{m.give ? '分配' : '保存'}
    </button>{/if}
</div>
