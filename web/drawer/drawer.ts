import { renderChat } from '../chat/chat.ts';
import { $, $$ } from '../dom.ts';
import { ui } from '../state.ts';
import { peek } from '../views/tour.ts';
import { renderCalls } from './calls.ts';
import { renderCmts } from './comments.ts';
import { renderDetail } from './detail.ts';
import { renderFile } from './file.ts';
import { renderSummary } from './summary.ts';

export const drawerOpen = () => $('#drawer').classList.contains('open');

export function openDrawer(tab) {
  ui.drawerTab = tab || ui.drawerTab;
  $('#drawer').classList.add('open');
  $('#drawer').classList.toggle('wide', ui.drawerTab === 'agent' || ui.drawerTab === 'file');
  $('#drawer').classList.toggle('talk', ui.drawerTab === 'chat');
  $('.dr-tab[data-dr=file]').hidden = !ui.doc;
  $$('.dr-tab').forEach((b) => b.classList.toggle('on', b.dataset.dr === ui.drawerTab));
  $$('.dr-pane').forEach((p) => p.classList.toggle('on', p.id === 'pane-' + ui.drawerTab));
  $$('#topbar [data-dr]').forEach((b) => b.classList.toggle('on', b.dataset.dr === ui.drawerTab));
  renderDrawer(true);
  setTimeout(() => {
    ui.minimapDirty = true;
  }, 300);
}

export function closeDrawer() {
  if (ui.drawerTab === 'chat') {
    peek([]);
    $('#chto').hidden = true;
  }
  $('#drawer').classList.remove('open');
  $$('#topbar [data-dr]').forEach((b) => b.classList.remove('on'));
  setTimeout(() => {
    ui.minimapDirty = true;
  }, 300);
}

export function renderDrawer(force?) {
  if (!drawerOpen()) return;
  ({
    chat: renderChat,
    detail: renderDetail,
    cmts: renderCmts,
    agent: renderSummary,
    calls: renderCalls,
    file: renderFile,
  })[ui.drawerTab](force);
}
