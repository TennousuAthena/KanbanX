import Inline from '../ui/Inline.svelte';
import { userEdit } from '../../core/actions.ts';
import { app, board, inBoard } from '../../core/context.ts';
import { emit, snapshot } from '../../core/log.ts';
import { isPic, noteNames } from '../../core/notes.ts';
import { mediaBox, noteW } from '../../core/sizes.ts';
import { did } from '../../core/undo.ts';
import { fileName, uid } from '../../core/util.ts';
import { CAM } from '../canvas/camera.ts';
import { scheduleRender } from '../canvas/flags.ts';
import { vpRect } from '../dom.ts';
import { ui } from '../state.ts';
import { drop, show } from '../ui/show.svelte.ts';
import { say } from '../ui/toast.ts';
import { ic, tag } from '../ui/views.ts';
import { paintNoteEdit, refitEdit } from './edit.ts';
import { readerAt } from './free.ts';
import { loadURL, nope, readyMedia, whyNot } from './prepare.ts';
import { putMedia, refURL } from './store.ts';

/* ---------- 放进来 ---------- */
export const spotNow = () => {
  const r = vpRect(),
    p = ui.pointer || { x: r.width / 2, y: r.height * 0.44 };
  return { x: (p.x - CAM.x) / CAM.z, y: (p.y - CAM.y) / CAM.z };
};

/* 存大文件要一会儿，先在落点上占个位置 */
function holdSpot(b, o, n) {
  const el = document.createElement('div');
  el.className = 'np-w';
  show(el, Inline, [ic('load', false, 'spin'), tag('span', `正在添加${n > 1 ? ` ${n} 个附件` : ''}…`)]);
  const card = o.id && b === board && board.els[o.id];
  const tm = setTimeout(() => {
    if (card && card.isConnected) {
      el.classList.add('in');
      card.append(el);
    } else if (o.x !== undefined) {
      el.style.transform = `translate(${o.x - 100}px,${o.y - 60}px)`;
      b.dom.cards.append(el);
    }
  }, 140);
  return () => {
    clearTimeout(tm);
    drop(el);
  };
}

/* 新贴一张。at 是指针在看板上的位置，便签的中间落在那里 */
export function stickNew(o, at, label) {
  const id = uid('u'),
    A = o.media || [],
    c = {
      kind: 'note',
      free: true,
      text: o.text || '',
      ...(A.length ? { media: A } : {}),
      ...(o.w ? { w: o.w } : {}),
      ...(o.tone ? { tone: o.tone } : {}),
    },
    w = noteW({ ...c }),
    P = A.filter(isPic),
    h = P.length ? w / mediaBox(P) : 90,
    x = Math.round(at.x - w / 2),
    y = Math.round(at.y - Math.min(h / 2, 220)),
    a = readerAt(at.x, at.y);
  emit({
    type: 'place',
    by: 'user',
    card: {
      id,
      ...c,
      x,
      y,
      z: Date.now(),
      ...noteNames(c.text, A),
      agent: a,
      edited: { at: Date.now(), fields: ['new'] },
    },
  });
  let snap = null;
  did(
    label,
    () => {
      snap = snapshot(id);
      emit({ type: 'remove', by: 'user', id });
    },
    () => emit({ type: 'restore', by: 'user', ...snap }),
  );
  if (!app.inBack) {
    board.sel = id;
    scheduleRender();
  }
  return id;
}

/* 把文件放进便签。给了 id 就加进那张；没给就在 x、y（指针在看板上的位置）新贴一张 */
export async function addMedia(files, o: Record<string, any> = {}) {
  const b = o.b || board,
    F = [...files].slice(0, 30),
    E = board.edit && board.edit.kind === 'note' && o.id === board.edit.id && b === board ? board.edit : null;
  if (!F.length) return null;
  if (!E && board.histAt !== null) {
    say('回放期间无法编辑');
    return null;
  }
  const at = o.x !== undefined ? { x: o.x, y: o.y } : spotNow(),
    done = holdSpot(b, o.id ? { id: o.id } : at, F.length),
    out = [],
    bad = [];
  let odd = '';
  for (const f of F) {
    try {
      if (f.folder) throw nope('folder');
      const p = await readyMedia(f),
        r = await putMedia(p.blob, {
          name: p.m.name,
          type: p.m.type || 'application/octet-stream',
          w: p.m.w,
          h: p.m.h,
          pre: p.pre,
          b: b.id,
        });
      if (!r.pre) delete r.pre;
      if (p.m.odd) {
        const q = r.pre && (await loadURL(refURL(r.pre)).catch(() => null));
        if (q) Object.assign(p.m, { t: 'image', w: q.w, h: q.h });
        else odd = odd || `“${fileName(p.m.name, 26)}”无法预览，已作为文件添加`;
        delete p.m.odd;
      }
      out.push({ ...p.m, ...r });
    } catch (e) {
      if (!(e && e.stop)) bad.push(whyNot(e, f));
    }
  }
  done();
  if (bad.length) say(bad[0] + (bad.length > 1 ? `。另有 ${bad.length - 1} 个附件未添加` : ''));
  else if (odd) say(odd);
  if (!out.length) return null;
  if (E && board.edit === E) {
    E.media = [...E.media, ...out];
    refitEdit();
    paintNoteEdit();
    return E.id;
  }
  return inBoard(b, () => {
    const id = E ? E.done : o.id,
      c = id && board.state.cards[id];
    if (!c || c.kind !== 'note') return stickNew({ media: out }, at, '添加附件');
    const A = [...(c.media || []), ...out],
      nm = noteNames(c.text, A);
    userEdit(
      id,
      { media: A, ...((c.title || '') !== nm.title ? { title: nm.title } : {}), short: nm.short },
      '添加附件',
    );
    return id;
  });
}
