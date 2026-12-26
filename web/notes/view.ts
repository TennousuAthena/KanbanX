/* 便签要显示什么：附件、正文、谁会读到。和卡片一样，只算数据 */
import { readersOf } from '../../core/cards.ts';
import { board, live } from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { md, mdPlain } from '../../core/md.ts';
import { extOf, fmtLen, fmtSize, isPic, N_TONES, notePics, toneCls } from '../../core/notes.ts';
import { mediaBox, noteW, ratioOf } from '../../core/sizes.ts';
import { firstSay } from '../../core/tells.ts';
import { esc, fileName, shortT } from '../../core/util.ts';
import { bar, impact, kept, links, tells, waits } from '../cards/view.ts';
import type { Fold } from '../cards/text.ts';
import { ui } from '../state.ts';
import { solid } from '../ui/icon.ts';
import { avatar, type AvatarView } from '../ui/views.ts';
import { AUD, audAt, audTime } from './play.ts';
import { MSEEN, refURL } from './store.ts';

const M_IC = { image: 'Image', video: 'Video', audio: 'MusicNote' };

/* 小地图上用的颜色 */
export const toneVar = (c) =>
  ({ white: '--line2', blue: '--note-blue-l', green: '--note-green-l', pink: '--note-pink-l' })[c.tone] ||
  '--note-line';

/* ---------- 附件 ---------- */
export type PicView = { ref: string; url: string; alt: string; seen: boolean } | null;
const picOf = (m): PicView => {
  const ref = m.pre || (m.t === 'video' ? '' : m.src);
  return ref ? { ref, url: refURL(ref) || '', alt: m.name || '', seen: MSEEN.has(ref) } : null;
};
export type TileView = {
  id: string;
  key: string; // 播放器坐在哪一格
  playing: boolean;
  gone: boolean;
  video: boolean;
  ic: string;
  name: string;
  len: string;
  pic: PicView;
  more: number;
};
export type RowView = {
  id: string;
  key: string;
  audio: boolean;
  on: boolean;
  at: number;
  time: string;
  name: string;
  full: string;
  meta: string;
};
export type MediaView = { cls: string; style: string; tiles: TileView[]; rows: RowView[] };
/* ed 是正在改：四张以外的也全摆出来 */
export function media(c, A, ed = false, still = false): MediaView {
  const P = A.filter(isPic),
    n = P.length,
    all = ed && n > 4,
    key = (m) => `${board.id}/${c.id}/${m.id}`;
  const cols = n === 2 ? `;grid-template-columns:${ratioOf(P[0]).toFixed(2)}fr ${ratioOf(P[1]).toFixed(2)}fr` : '';
  return {
    cls: all ? 'n9' : 'n' + Math.min(n, 4),
    style: all || !n ? '' : `aspect-ratio:${mediaBox(P).toFixed(3)}${cols}`,
    tiles: (all ? P : P.slice(0, 4)).map((m, i) => ({
      id: m.id,
      key: key(m),
      playing: !ed && !still && !!ui.video && ui.video.k === key(m),
      gone: refURL(m.pre || m.src) === null,
      video: m.t === 'video',
      ic: M_IC[m.t] || 'file',
      name: m.name || '',
      len: m.dur ? fmtLen(m.dur) : '',
      pic: picOf(m),
      more: !all && i === 3 && n > 4 ? n - 4 : 0,
    })),
    rows: A.filter((m) => !isPic(m)).map((m) => {
      const mine = !!AUD && AUD.k === key(m);
      return {
        id: m.id,
        key: key(m),
        audio: m.t === 'audio',
        on: mine && !AUD.el.paused,
        at: mine ? audAt() : 0,
        time: m.t === 'audio' ? audTime(mine, m) : '',
        name: fileName(m.name || '未命名', 26),
        full: m.name || '',
        meta: [extOf(m.name).toUpperCase(), fmtSize(m.size)].filter(Boolean).join(' · ') || '文件',
      };
    }),
  };
}

/* 便签转成的任务、贴了便签的卡：附件缩成一条小图 */
export type StripView = {
  list: { id: string; t: string; pic: PicView; kind: string; file: string }[];
  more: string;
  n: number;
};
export function strip(c): StripView {
  const A = c.media || [],
    many = A.length > 5;
  return {
    list: (many ? A.slice(0, 4) : A).map((m) => ({
      id: m.id,
      t: m.name || '',
      pic: isPic(m) ? picOf(m) : null,
      kind: isPic(m) ? (m.t === 'video' ? 'video' : 'image') : m.t === 'audio' ? 'audio' : 'file',
      file: m.name || '',
    })),
    more: many ? A[4].id : '',
    n: A.length - 4,
  };
}

/* ---------- 正文 ---------- */
/* 这段字大概占几行：太长就先收着 */
const rowsOf = (s: string, w: number) =>
  String(s || '')
    .split('\n')
    .reduce((n, l) => {
      const wide = [...mdPlain(l)].reduce((a, x) => a + (x > '~' ? 1 : 0.55), 0) * 14.5;
      return n + Math.max(l.trim() ? 1 : 0.4, Math.ceil(wide / Math.max(90, w - 30)));
    }, 0);
/* 清单前面的方框换成能点的按钮。n 是第几个待办，勾选时按它找回原文那一行 */
function tickable(html: string, id: string) {
  let n = 0;
  const off = live() ? '' : ' disabled';
  return html.replace(/<li class="ck( on)?"><svg[\s\S]*?<\/svg>/g, (_, on) => {
    const at = `data-ck="${n++}" data-id="${esc(id)}" role="checkbox" aria-checked="${!!on}"${off}`;
    return `<li class="ck${on || ''}"><button class="np-ck" ${at} title="${on ? '标记为未完成' : '标记为已完成'}">${on ? solid('done') : icon('plan')}</button>`;
  });
}
export type NoteText = { html: string; cut: boolean; fold: Fold | null };
export function noteText(c): NoteText {
  const key = `t:${c.id}:text`,
    tall = rowsOf(c.text, noteW(c)) > 18,
    open = !!board.open[key];
  return { html: tickable(md(c.text), c.id), cut: tall && !open, fold: tall ? { key, open } : null };
}

/* 谁会读到。读过的头像是彩色的，没读到的是灰的 */
export type ReadsView = { who: AvatarView[]; said: string; links: number };
const reads = (c): ReadsView => {
  const ok = c.ack ? c.ack.by : [];
  return {
    who: readersOf(c).map((a) => avatar(a, true, ok.includes(a) ? '' : 'off')),
    said: (c.ack && c.ack.text) || '',
    links: links(c),
  };
};

export type NoteView = ReturnType<typeof noteView>;
export function noteView(c) {
  const A = c.media || [],
    P = notePics(c),
    s = (c.text || '').trim(),
    more = { impact: impact(c), tells: tells(c), waits: waits(c) },
    k = kept(c),
    lead = mdPlain(s) || (P.length ? '' : c.title || ''),
    bare = !s && !more.impact && !more.tells.list.length && !more.waits.length && !k.length;
  return {
    id: c.id as string,
    bar: bar(c),
    cls: [P.length > 0 && P.length === A.length && bare && 'pic', P.length > 0 && 'im', toneCls(c.tone).trim()]
      .filter(Boolean)
      .join(' '),
    media: media(c, A),
    lead: lead ? shortT(firstSay(lead)[0], 72) : '',
    kept: k,
    text: s ? noteText(c) : null,
    ...more,
    reads: reads(c),
    far: !P.length,
  };
}

/* 右侧“详情”里的整张：附件全部列出，字不折叠 */
export type NoteFull = { id: string; media: MediaView | null; md: string };
export const noteFull = (c): NoteFull => ({
  id: c.id,
  media: (c.media || []).length ? media(c, c.media, false, true) : null,
  md: (c.text || '').trim() ? md(c.text) : '',
});

/* ---------- 改：就地写字，附件和颜色先攒着，写完一起存，撤销也是一次撤完 ---------- */
export const NOTE_PH = '输入内容，支持 Markdown\n可粘贴或拖入图片、文件';
export type NoteEdit = ReturnType<typeof noteEdit>;
export function noteEdit(c, height: string) {
  const E = board.edit;
  return {
    id: c.id as string,
    tone: toneCls(E.tone).trim(),
    media: media(c, E.media, true),
    ph: E.media.length ? '添加说明，支持 Markdown' : NOTE_PH,
    height,
    text: E.orig.text as string,
    reads: c.id === 'new' ? null : reads(c),
    tones: N_TONES.map(([k, t]) => ({ k, t, cls: toneCls(k).trim(), on: (E.tone || '') === k })),
    mod: /Mac|iP/.test(navigator.platform || '') ? '⌘' : 'Ctrl+',
  };
}
