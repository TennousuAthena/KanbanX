import Inline from '../ui/Inline.svelte';
import { $ } from '../dom.ts';
import { ui } from '../state.ts';
import { show } from '../ui/show.svelte.ts';
import { ic } from '../ui/views.ts';
import { renderSwitch } from '../wall/switcher.ts';

export function setTheme(t) {
  ui.theme = t;
  document.documentElement.dataset.theme = t;
  show($('#btn-theme'), Inline, [ic(t === 'dark' ? 'sun' : 'moon')]);
  ui.cssCache = {};
  ui.minimapDirty = true;
  if (ui.switcher) renderSwitch();
}
