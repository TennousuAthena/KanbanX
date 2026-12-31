import { app, board, boardArchived, panelOf } from '../../core/context.ts';
import { availablePanels, MAIN_PANEL } from '../../core/panels.ts';
import { transitionPanel } from '../panels/motion.ts';
import { enterPanel } from '../panels/navigation.ts';
import { CAM, camForCard, fitCam } from '../canvas/camera.ts';
import { closeLens, openLens } from '../lens/lens.ts';
import { hasRecordedResults } from '../samples.ts';
import { ui } from '../state.ts';
import { applyCam, camFromU, paintCam } from '../wall/camera.ts';
import { ensureMounted, settle } from '../wall/make.ts';
import { activate, goWall, setMode, switchTo } from '../wall/switch.ts';
import { snapTile, U, wallCam } from '../wall/wall.ts';
import { renderAll } from './loop.ts';

export type LensRoute = {
  k: 'run' | 'stuck' | 'todo' | 'res' | 'tale';
  tab?: string;
  day?: string;
  cur?: string;
  id?: string;
  all?: boolean;
};

export type ParsedRoute = {
  mode: 'wall' | 'board' | null;
  panelId?: string;
  boardId?: string;
  cardId?: string;
  lens: LensRoute | null;
  legacyBoard?: boolean;
};

let APPLYING = false;
let LAST_HASH = '';
let ON_START: (() => void) | null = null;
let BOUND = false;

const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

function parseLensSegs(segs: string[], qs: URLSearchParams): LensRoute | null {
  const head = segs[0];
  if (!head) return null;
  const all = qs.get('all') === '1' || qs.get('all') === 'true';
  const cur = qs.get('cur') || undefined;
  if (head === 'run' || head === 'stuck') return { k: head, all };
  if (head === 'know') return { k: 'todo', tab: 'know', all, cur };
  if (head === 'todo') {
    const t = segs[1];
    const tab = t === 'know' || t === 'check' || t === 'act' ? t : 'act';
    return { k: 'todo', tab, all, cur };
  }
  if (head === 'res') {
    const d = segs[1];
    const day = d && /^(d0|d1|d7|all|away)$/.test(d) ? d : undefined;
    return { k: 'res', day, all };
  }
  if (head === 'tale' && segs[1]) return { k: 'tale', id: segs[1] };
  return null;
}

export function parseRouteHash(raw: string): ParsedRoute | null {
  if (!raw) return null;
  let body = raw.startsWith('#') ? raw.slice(1) : raw;
  if (!body || body === '/') return null;

  const qIdx = body.indexOf('?');
  const pathPart = qIdx >= 0 ? body.slice(0, qIdx) : body;
  const qs = new URLSearchParams(qIdx >= 0 ? body.slice(qIdx + 1) : '');
  const hasSlash = pathPart.startsWith('/');
  const segs = pathPart.split('/').filter(Boolean).map(safeDecode);
  if (!segs.length) return null;

  const first = segs[0];
  if (first === 'wall') {
    return {
      mode: 'wall',
      panelId: qs.get('panel') || MAIN_PANEL,
      lens: parseLensSegs(segs.slice(1), qs),
    };
  }
  if (first === 'board') {
    const bid = segs[1];
    const lens = parseLensSegs(segs.slice(2), qs);
    return {
      mode: 'board',
      boardId: bid || undefined,
      cardId: qs.get('card') || undefined,
      lens,
    };
  }

  const shortLens = parseLensSegs(segs, qs);
  if (shortLens) {
    return {
      mode: null,
      lens: shortLens,
    };
  }

  if (!hasSlash && segs.length === 1) {
    return {
      mode: 'board',
      boardId: first,
      cardId: qs.get('card') || undefined,
      lens: null,
      legacyBoard: true,
    };
  }

  return null;
}

export function hasInitialRouteHash(): boolean {
  if (typeof location === 'undefined') return false;
  const r = parseRouteHash(location.hash);
  if (!r) return false;
  if (r.legacyBoard && (!r.boardId || !app.boards[r.boardId])) return false;
  return true;
}

export function formatRouteHash(): string {
  if (!app.started) return '';
  let path = app.mode === 'wall' ? '#/wall' : '#/board/' + encodeURIComponent(board.id);
  const qs = new URLSearchParams();
  if (app.mode === 'wall' && app.panels.current !== MAIN_PANEL) qs.set('panel', app.panels.current);
  const L = ui.lens;
  if (L) {
    if (L.k === 'tale' && L.id) {
      path += '/tale/' + encodeURIComponent(L.id);
    } else if (L.k === 'todo') {
      path += '/todo';
      if (L.tab && L.tab !== 'act') path += '/' + encodeURIComponent(L.tab);
      if (L.cur && L.cur.trim()) qs.set('cur', L.cur);
    } else if (L.k === 'res') {
      path += '/res';
      if (L.day && (L.day !== 'd0' || hasRecordedResults())) path += '/' + encodeURIComponent(L.day);
    } else if (L.k === 'run' || L.k === 'stuck') {
      path += '/' + L.k;
    }
    if (app.mode !== 'wall' && L.k !== 'tale' && L.all) qs.set('all', '1');
  }
  const q = qs.toString();
  return q ? path + '?' + q : path;
}

export function syncRoute(replace = false): void {
  if (APPLYING || !app.started || typeof window === 'undefined' || typeof location === 'undefined') return;
  const next = formatRouteHash();
  if (!next) return;
  if (location.hash === next) {
    LAST_HASH = next;
    return;
  }
  LAST_HASH = next;
  if (replace) {
    try {
      history.replaceState(null, '', next);
      return;
    } catch {
      /* 某些受限环境下退回赋值 hash */
    }
  }
  location.hash = next;
}

export function applyHashRoute(initial = false): boolean {
  if (typeof window === 'undefined' || typeof location === 'undefined') return false;
  const route = parseRouteHash(location.hash);
  if (!route) return false;
  if (route.legacyBoard && (!route.boardId || !app.boards[route.boardId])) return false;

  APPLYING = true;
  try {
    if (!app.started && ON_START) ON_START();
    const targetMode = route.mode || (initial ? 'wall' : app.mode);

    if (targetMode === 'wall') {
      if (route.panelId && route.panelId !== app.panels.current) enterPanel(route.panelId, undefined, 'wall');
      if (initial) {
        if (ui.lens) closeLens(true);
        setMode('wall');
        Object.assign(U, wallCam());
        camFromU();
        paintCam();
      } else if (app.mode !== 'wall') {
        goWall();
      }
    } else if (targetMode === 'board') {
      const target = route.boardId ? app.boards[route.boardId] : board;
      if (!target || target.emptyPanel || boardArchived(target)) {
        if (app.mode !== 'wall') goWall();
        route.lens = null;
      } else {
        if (panelOf(target) !== app.panels.current) enterPanel(panelOf(target), target, 'board');
        if (initial) {
          if (target !== board) activate(target, true);
          setMode('board');
          ensureMounted(target, true);
          snapTile(target);
          const card = route.cardId && target.pos && target.pos[route.cardId] ? route.cardId : null;
          Object.assign(CAM, card ? camForCard(card) : fitCam());
          ui.camAnim = null;
          applyCam(true);
          renderAll();
          settle();
        } else if (app.mode !== 'board' || target !== board || route.cardId) {
          switchTo(target, { card: route.cardId || undefined, fit: !route.cardId });
        }
      }
    }

    if (!route.lens) {
      if (ui.lens) closeLens(true);
    } else {
      const lr = route.lens;
      if (lr.k === 'tale' && (!lr.id || !board.view || !board.view.cards || !board.view.cards[lr.id])) {
        if (ui.lens) closeLens(true);
      } else {
        openLens(lr.k, {
          tab: lr.tab,
          day: lr.day || (lr.k === 'res' ? (hasRecordedResults() ? 'all' : 'd0') : undefined),
          cur: lr.cur,
          id: lr.id,
          all: !!lr.all,
          keep: true,
        });
      }
    }

    const canonical = formatRouteHash();
    if (canonical) {
      LAST_HASH = canonical;
      if (location.hash !== canonical) {
        try {
          history.replaceState(null, '', canonical);
        } catch {
          /* ignore */
        }
      }
    }
  } finally {
    APPLYING = false;
  }
  return true;
}

export function initRoute(onStart: () => void): void {
  ON_START = onStart;
  if (BOUND || typeof window === 'undefined') return;
  BOUND = true;
  window.addEventListener('hashchange', () => {
    if (APPLYING || location.hash === LAST_HASH) return;
    const route = parseRouteHash(location.hash);
    const b = route?.boardId && app.boards[route.boardId];
    const id = b ? panelOf(b) : route?.panelId;
    const panels = availablePanels(app.panels);
    const next = panels.findIndex((p) => p.id === id);
    if (next < 0 || id === app.panels.current) return applyHashRoute(false);
    const current = panels.findIndex((p) => p.id === app.panels.current);
    transitionPanel(next - current, false, () => applyHashRoute(false));
  });
}
