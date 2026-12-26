import { icon } from '../../core/icons.ts';
import { $ } from '../dom.ts';
import { ui } from '../state.ts';
import { renderSwitch } from '../wall/switcher.ts';

export function setTheme(t) {
  ui.theme = t;
  document.documentElement.dataset.theme = t;
  $('#btn-theme').innerHTML = icon(t === 'dark' ? 'sun' : 'moon');
  ui.cssCache = {};
  ui.minimapDirty = true;
  if (ui.switcher) renderSwitch();
}
