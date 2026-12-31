import { allBoards, app, board, currentPanel, ownedProjects, panelProjects, projectPanel } from '../../core/context.ts';
import { makeBoard } from '../../core/make.ts';
import { AGENT_C, PROJ_C } from '../../core/palette.ts';
import { availablePanels, MAIN_PANEL, type Panel } from '../../core/panels.ts';
import type { Project } from '../../core/types.ts';
import { uid } from '../../core/util.ts';
import { clearWallHistory } from '../actions/undo.ts';
import { $, $$ } from '../dom.ts';
import { commitEdit } from '../edit/form.ts';
import { saveBoard, saveIndex } from '../main/boot.ts';
import { closePop } from '../popover/pop.ts';
import { wake } from '../main/loop.ts';
import { ui } from '../state.ts';
import { clear, show } from '../ui/show.svelte.ts';
import { say } from '../ui/toast.ts';
import { layoutBoardLite } from '../wall/make.ts';
import { dismissPlaceholder, paintShelf, restoreProject, unshelve } from '../wall/manage.ts';
import { paintTitle } from '../wall/paint.ts';
import { closeSwitch } from '../wall/switcher.ts';
import { panelColor, panelIcon } from './appearance.ts';
import { localArchives } from './archives.ts';
import { transitionPanel } from './motion.ts';
import { enterPanel, paintPanelName } from './navigation.ts';
import PanelMenu from './PanelMenu.svelte';

const titles = {
  list: '面板',
  add: '新建面板',
  edit: '编辑面板',
  remove: '移除面板',
  move: '移至面板',
  archive: '归档面板',
  archived: '已归档',
};
let moving: Project | null = null;
let editing: Panel | null = null;
const findPanel = (id: string) => app.panels.list.find((p) => p.id === id);
const movable = (p: Project) => p.id !== 'ghost';

function nextName() {
  let n = app.panels.list.length + 1;
  while (app.panels.list.some((p) => p.name === '面板 ' + n)) n++;
  return '面板 ' + n;
}

function menuView(mode: keyof typeof titles) {
  const list = availablePanels(app.panels);
  const archived = app.panels.list.filter((p) => p.archivedAt).sort((a, b) => b.archivedAt - a.archivedAt);
  const local = localArchives();
  const main = findPanel(MAIN_PANEL);
  return {
    mode,
    heading: titles[mode],
    name: editing?.name || nextName(),
    icon: panelIcon(editing || {}),
    color: panelColor(editing || {}),
    main: main.name,
    last: list.length === 1,
    removable: !!editing && editing !== main && !main.archivedAt,
    count: archived.length + local.length,
    archived: archived.map((p) => ({
      id: p.id,
      name: p.name,
      icon: panelIcon(p),
      color: panelColor(p),
      projects: ownedProjects(p.id).filter((x) => x.id !== 'ghost').length,
    })),
    local,
    current: currentPanel().name,
    panels: list
      .filter((p) => mode !== 'move' || p !== currentPanel())
      .map((p) => ({
        id: p.id,
        name: p.name,
        icon: panelIcon(p),
        color: panelColor(p),
        active: p === currentPanel(),
        projects: panelProjects(p.id).filter((x) => x.id !== 'ghost').length,
        boards: allBoards(p.id).filter((b) => b.id !== 'ghost').length,
      })),
    projects: panelProjects()
      .filter((p) => p.boards.length && movable(p))
      .map((p) => ({ id: p.id, name: p.name })),
  };
}
export type PanelMenuView = ReturnType<typeof menuView>;

function paint(mode: keyof typeof titles) {
  const el = $('#panels');
  clear(el);
  show(el, PanelMenu, menuView(mode));
  el.scrollTop = 0;
  if (!el.matches(':popover-open')) el.showPopover();
  const input = $('#panel-input');
  if (input) input.select();
  else ($('[aria-current=true]', el) || $('button', el))?.focus({ preventScroll: true });
}

function hideMenu() {
  $('#panels').hidePopover();
  $('#btn-panels').focus({ preventScroll: true });
}

export function moveProject(p: Project) {
  closeSwitch();
  closePop();
  if (!movable(p)) return;
  moving = p;
  editing = null;
  paint('move');
}

function moveInto(p: Project, dest: Panel) {
  // 项目归属变化后，原墙面上的撤销不能再把它移回上一张画布。
  clearWallHistory();
  app.panels.owners[p.id] = dest.id;
  if (dest.id === MAIN_PANEL) dismissPlaceholder();
  dest.active = p.boards[0] || dest.active;
  dest.mode = 'wall';
}

function create(details: Pick<Panel, 'name' | 'icon' | 'color'>, project?: Project) {
  const panel: Panel = { id: uid('panel'), ...details, chat: [] };
  app.panels.list.push(panel);
  if (project) moveInto(project, panel);
  else {
    // 每个面板都可直接输入目标，空白看板沿用普通看板的存储和编辑方式。
    const p = { id: uid('p'), name: '新项目', color: PROJ_C[app.projects.length % PROJ_C.length], boards: [] };
    const b = makeBoard({ id: uid('b'), name: '新看板', agents: [{ id: uid('a'), name: '助手', c: AGENT_C[0] }] });
    p.boards.push(b.id);
    app.panels.owners[p.id] = panel.id;
    app.projects.push(p);
    layoutBoardLite(b);
    saveBoard(b);
  }
  enterPanel(panel.id);
}

function removePanel(p: Panel) {
  const main = findPanel(MAIN_PANEL);
  if (p === main || main.archivedAt) return;
  for (const [key, id] of Object.entries(app.panels.owners)) if (id === p.id) delete app.panels.owners[key];
  main.chat.push(...p.chat);
  dismissPlaceholder();
  if (currentPanel() === p) enterPanel(MAIN_PANEL, undefined, 'wall');
  else if (currentPanel() === main) enterPanel(MAIN_PANEL, board, app.mode);
  app.panels.list = app.panels.list.filter((x) => x !== p);
  saveIndex();
  paintTitle();
}

function choose(dest: Panel, project?: Project) {
  if (!dest || dest.archivedAt || dest === currentPanel()) return;
  const list = availablePanels(app.panels);
  transitionPanel(list.indexOf(dest) - list.indexOf(currentPanel()), false, () => {
    if (project && movable(project) && projectPanel(project.id) === app.panels.current) moveInto(project, dest);
    enterPanel(dest.id);
  });
}

export function adjacentPanel(dx: number) {
  const a = availablePanels(app.panels);
  choose(a[(a.indexOf(currentPanel()) + dx + a.length) % a.length]);
}

function archivePanel(p: Panel) {
  if (p.archivedAt) return;
  const list = availablePanels(app.panels);
  const i = list.indexOf(p);
  const next = list[i + 1] || list[i - 1];
  const apply = () => {
    p.archivedAt = Date.now();
    if (p === currentPanel()) {
      const dest: Panel = next || { id: uid('panel'), name: nextName(), chat: [], mode: 'wall' };
      if (!next) app.panels.list.push(dest);
      enterPanel(dest.id);
    } else {
      paintShelf();
      saveIndex();
    }
    say('面板「' + p.name + '」已归档');
  };
  if (p === currentPanel()) transitionPanel(list[i + 1] ? 1 : -1, !next, apply);
  else apply();
}

export function openArchives() {
  closeSwitch();
  closePop();
  moving = editing = null;
  paint('archived');
}

export function bindPanels() {
  const el = $('#panels') as HTMLElement;
  el.addEventListener('beforetoggle', (e: ToggleEvent) => {
    $('#btn-panels').setAttribute('aria-expanded', String(e.newState === 'open'));
  });
  $('#btn-panels').addEventListener('click', (event: Event) => {
    event.preventDefault();
    if (el.matches(':popover-open')) return hideMenu();
    if (board.edit) commitEdit();
    closeSwitch();
    closePop();
    moving = editing = null;
    paint('list');
  });
  el.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest('button');
    if (!button) return;
    const { panelId, panelEdit, panelAction, panelArchive, panelRestore, restoreProjectId, restoreBoardId } =
      button.dataset;
    if (panelArchive) {
      editing = findPanel(panelArchive);
      paint('archive');
    } else if (panelRestore) {
      const dest = findPanel(panelRestore);
      hideMenu();
      delete dest.archivedAt;
      choose(dest);
    } else if (restoreProjectId || restoreBoardId) {
      hideMenu();
      if (restoreProjectId) restoreProject(restoreProjectId);
      else unshelve(restoreBoardId);
    } else if (panelId) {
      hideMenu();
      choose(findPanel(panelId), moving);
    } else if (panelEdit) {
      editing = findPanel(panelEdit);
      paint('edit');
    } else if (panelAction === 'cancel') {
      if (moving) return hideMenu();
      editing = null;
      paint('list');
    } else if (panelAction === 'archived') openArchives();
    else if (panelAction === 'archive' && editing) {
      const p = editing;
      hideMenu();
      archivePanel(p);
    } else if (panelAction === 'add' || panelAction === 'remove') paint(panelAction);
    else if (panelAction === 'confirm' && editing) {
      const panel = editing;
      hideMenu();
      if (panel === currentPanel()) transitionPanel(-1, false, () => removePanel(panel));
      else removePanel(panel);
    }
  });
  el.addEventListener('input', () => $('#panel-input')?.setCustomValidity(''));
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#panel-input') as HTMLInputElement;
    const name = input.value.trim();
    if (!name || app.panels.list.some((p) => p !== editing && p.name === name)) {
      input.setCustomValidity(name ? '面板名称已存在' : '请输入面板名称');
      input.reportValidity();
      return;
    }
    const project = panelProjects().find((p) => p.id === $('#panel-project')?.value);
    const data = new FormData(e.target as HTMLFormElement);
    const details = {
      name,
      icon: panelIcon({ icon: String(data.get('icon')) }),
      color: panelColor({ color: String(data.get('color')) }),
    };
    hideMenu();
    if (editing) {
      Object.assign(editing, details);
      ui.wallCanvasDirty = true;
      wake();
      paintPanelName();
      paintTitle();
      saveIndex();
    } else transitionPanel(1, true, () => create(details, project));
  });
  el.addEventListener('keydown', (e) => {
    if (!['ArrowUp', 'ArrowDown'].includes(e.key) || $('#panel-input')) return;
    const rows = $$('.panel-choice', el);
    const i = rows.indexOf(document.activeElement);
    e.preventDefault();
    rows[(i + (e.key === 'ArrowUp' ? -1 : 1) + rows.length) % rows.length]?.focus();
  });
}
