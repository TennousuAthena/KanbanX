import { readersOf } from '../../core/cards.ts';
import { board, live } from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { md, mdPlain } from '../../core/md.ts';
import { extOf, fmtLen, fmtSize, isPic, N_TONES, notePics, toneCls } from '../../core/notes.ts';
import { mediaBox, noteW, ratioOf } from '../../core/sizes.ts';
import { firstSay } from '../../core/tells.ts';
import { isUnread, msgCount, openOnly, threadsOf } from '../../core/threads.ts';
import { esc, fileName, shortT } from '../../core/util.ts';
import { keptHTML, lkHTML } from '../cards/card.ts';
import { waitRow } from '../cards/deps.ts';
import { fileIcon, impactHTML } from '../cards/parts.ts';
import { tellHTML } from '../cards/tell.ts';
import { av } from '../mates/face.ts';
import { ui } from '../state.ts';
import { solid } from '../ui/icon.ts';
import { word } from '../ui/notes.ts';
import { noteTall } from './edit.ts';
import { AUD, audAt, audTime, seatVideo } from './play.ts';
import { MSEEN, refURL } from './store.ts';

const M_IC = { image: 'Image', video: 'Video', audio: 'MusicNote' };

export const toneVar = (c) =>
  ({ white: '--line2', blue: '--note-blue-l', green: '--note-green-l', pink: '--note-pink-l' })[c.tone] ||
  '--note-line'; // 小地图上用的颜色

/* 头一次出现的淡入；见过的当场画出来，卡片重画时图不会闪 */
const picTag = (m) => {
  const ref = m.pre || (m.t === 'video' ? '' : m.src),
    u = refURL(ref);
  return ref
    ? `<img${u ? ` src="${esc(u)}"` : ''} data-ref="${esc(ref)}" alt="${esc(m.name || '')}" draggable="false"${MSEEN.has(ref) ? ' decoding="sync"' : ' class="wait"'}>`
    : '';
};

/* 一格：图，或者一段视频的封面。ed 是正在改，more 是后面还有几张没露出来 */
function tileHTML(c, m, ed, more) {
  const k = `${board.id}/${c.id}/${m.id}`,
    id = esc(c.id),
    mid = esc(m.id),
    u = refURL(m.pre || m.src);
  if (!ed && ui.video && ui.video.k === k) return `<div class="np-t on" data-act="none" data-vslot="${esc(k)}"></div>`;
  return (
    `<div class="np-t${u === null ? ' gone' : ''}${m.t === 'video' ? ' vd' : ''}" data-mid="${mid}"${ed ? '' : ` data-f="media:${mid}" data-m="${mid}"`}>${picTag(m)}<span class="np-no">${icon(M_IC[m.t] || 'file')}附件不可用</span>` +
    (more ? `<button class="np-m" data-nz="${mid}" data-id="${id}" title="查看全部附图">+${more}</button>` : '') +
    (ed
      ? `<button class="np-x" data-nrm="${mid}" title="移除附件">${icon('x')}</button>`
      : more
        ? ''
        : m.t === 'video'
          ? `<button class="np-p" data-nv="${mid}" data-id="${id}" title="播放">${icon('play')}</button>${m.dur ? `<time>${fmtLen(m.dur)}</time>` : ''}`
          : '') +
    (ed || more
      ? ''
      : `<button class="np-z" data-nz="${mid}" data-id="${id}" title="查看大图" data-why="${esc(m.name || '')}">${icon('fit')}</button>`) +
    '</div>'
  );
}

function picsHTML(c, P, ed) {
  const n = P.length,
    all = ed && n > 4,
    show = all ? P : P.slice(0, 4),
    st = all
      ? ''
      : `aspect-ratio:${mediaBox(P).toFixed(3)}${n === 2 ? `;grid-template-columns:${ratioOf(P[0]).toFixed(2)}fr ${ratioOf(P[1]).toFixed(2)}fr` : ''}`;
  return `<div class="np-g ${all ? 'n9' : 'n' + Math.min(n, 4)}"${st ? ` style="${st}"` : ''}>${show.map((m, i) => tileHTML(c, m, ed, !all && i === 3 && n > 4 ? n - 4 : 0)).join('')}</div>`;
}

/* 音频和其他文件：一个一行 */
function rowHTML2(c, m, ed) {
  const k = `${board.id}/${c.id}/${m.id}`,
    id = esc(c.id),
    mid = esc(m.id),
    name = esc(fileName(m.name || '未命名', 26)),
    x = ed
      ? `<button class="mini" data-nrm="${mid}" title="移除附件">${icon('x')}</button>`
      : `<button class="mini" data-ndl="${mid}" data-id="${id}" title="下载">${icon('dl')}</button>`;
  if (m.t === 'audio') {
    const on = AUD && AUD.k === k;
    return `<div class="np-f np-a${on && !AUD.el.paused ? ' on' : ''}" data-ak="${esc(k)}"><button class="np-pl" data-na="${mid}" data-id="${id}" title="播放、暂停">${icon(on && !AUD.el.paused ? 'pause' : 'play')}</button><span><b title="${esc(m.name || '')}">${name}</b><button class="np-bar" data-nseek="${mid}" data-id="${id}" title="调整播放位置"><i style="width:${on ? audAt() : 0}%"></i></button></span><time>${audTime(on, m)}</time>${x}</div>`;
  }
  return `<div class="np-f${ed ? '' : ' go'}"${ed ? '' : ` data-nf="${mid}" data-id="${id}" role="button" tabindex="0"`}>${fileIcon(m.name || '')}<span><b title="${esc(m.name || '')}" data-why="${ed ? '' : '点击打开'}">${name}</b><small>${[extOf(m.name).toUpperCase(), fmtSize(m.size)].filter(Boolean).join(' · ') || '文件'}</small></span>${x}</div>`;
}

export const mediaHTML = (c, A, ed) => {
  const P = A.filter(isPic),
    R = A.filter((m) => !isPic(m));
  return (
    (P.length ? picsHTML(c, P, ed) : '') +
    (R.length ? `<div class="np-fs">${R.map((m) => rowHTML2(c, m, ed)).join('')}</div>` : '')
  );
};

const tickable = (h, c) => {
  let n = 0;
  return h.replace(
    /<li class="ck( on)?"><svg[\s\S]*?<\/svg>/g,
    (_, on) =>
      `<li class="ck${on || ''}"><button class="np-ck" data-ck="${n++}" data-id="${esc(c.id)}" role="checkbox" aria-checked="${!!on}"${live() ? '' : ' disabled'} title="${on ? '标记为未完成' : '标记为已完成'}">${on ? solid('done') : icon('plan')}</button>`,
  );
};

const noteRows = (s, w) =>
  String(s || '')
    .split('\n')
    .reduce(
      (n, l) =>
        n +
        Math.max(
          l.trim() ? 1 : 0.4,
          Math.ceil(([...mdPlain(l)].reduce((a, x) => a + (x > '~' ? 1 : 0.55), 0) * 14.5) / Math.max(90, w - 30)),
        ),
      0,
    );

function noteText(c) {
  const key = `t:${c.id}:text`,
    tall = noteRows(c.text, noteW(c)) > 18,
    open = !!board.open[key];
  return `<div class="np-tx" data-f="text"><div class="md${tall && !open ? ' np-cut' : ''}">${tickable(md(c.text), c)}</div>${tall ? `<button class="lnk fx" data-fold="${key}">${open ? icon('upc') + '收起' : '展开全文' + icon('down')}</button>` : ''}</div>`;
}

/* 谁会读到。读过的头像是彩色的，没读到的是灰的 */
const noteFoot = (c) => {
  const ok = c.ack ? c.ack.by : [];
  return `<div class="np-ft reads">${readersOf(c)
    .map((a) => av(a, true, ok.includes(a) ? '' : 'off'))
    .join(
      '',
    )}${c.ack && c.ack.text ? `<span>${esc(c.ack.text)}</span>` : ''}<span class="hd-r">${lkHTML(c)}</span></div>`;
};

export function noteHTML(c) {
  const on = live(),
    A = c.media || [],
    P = notePics(c),
    s = (c.text || '').trim(),
    more = impactHTML(c) + tellHTML(c) + waitRow(c),
    kept = keptHTML(c),
    pic = P.length > 0 && P.length === A.length && !s && !more && !kept,
    ts = openOnly(threadsOf(board.view, c.id)),
    n = msgCount(ts),
    lead = mdPlain(s) || (P.length ? '' : c.title || '');
  if (ui.video) queueMicrotask(seatVideo);
  return (
    `<div class="cbar">${n || on ? `<button class="cb${n ? ' has' : ''}${ts.some(isUnread) ? ' new' : ''}" data-act="thread" data-whole="1" data-id="${c.id}" title="评论">${icon('comment')}${n || ''}</button>` : ''}${on ? `<button class="cb" data-act="edit" data-id="${c.id}" title="编辑">${icon('edit')}</button>` : ''}</div>` +
    `<div class="np${pic ? ' pic' : ''}${P.length ? ' im' : ''}${toneCls(c.tone)}">${mediaHTML(c, A)}${lead ? `<p class="np-far">${esc(shortT(firstSay(lead)[0], 72))}</p>` : ''}${kept}${s ? noteText(c) : ''}${more}${noteFoot(c)}</div>` +
    (P.length ? '' : `<div class="far-ic">${solid('note')}</div>`)
  );
}

/* 便签转成的任务、贴了便签的卡：附件缩成一条小图 */
export const stripHTML = (c) => {
  const A = c.media || [];
  return A.length
    ? `<div class="np-s detail">${A.slice(0, 5)
        .map((m, i) =>
          i === 4 && A.length > 5
            ? `<button data-nz="${esc(m.id)}" data-id="${c.id}" title="查看全部附件">+${A.length - 4}</button>`
            : isPic(m)
              ? `<button class="np-t" data-nz="${esc(m.id)}" data-id="${c.id}" title="${esc(m.name || '')}" data-why="查看大图">${picTag(m)}${m.t === 'video' ? icon('play') : ''}</button>`
              : `<button data-nf="${esc(m.id)}" data-id="${c.id}" title="${esc(m.name || '')}" data-why="打开文件">${m.t === 'audio' ? icon('MusicNote') : fileIcon(m.name || '')}</button>`,
        )
        .join('')}</div>`
    : '';
};

/* 右侧“详情”里的整张：附件全部列出，字不折叠 */
export function noteFull(c) {
  const v = ui.video,
    A = c.media || [];
  ui.video = null;
  try {
    return (
      (A.length ? `<div class="np-dt">${mediaHTML(c, A)}</div>` : '') +
      ((c.text || '').trim() ? `<div class="md">${md(c.text)}</div>` : '')
    );
  } finally {
    ui.video = v;
  }
}

/* ---------- 改：就地写字，附件和颜色先攒着，写完一起存，撤销也是一次撤完 ---------- */
export const NOTE_PH = '输入内容，支持 Markdown\n可粘贴或拖入图片、文件';

export function noteEditHTML(c) {
  const E = board.edit,
    mod = /Mac|iP/.test(navigator.platform || '') ? '⌘' : 'Ctrl+';
  return (
    `<div class="np ed${toneCls(E.tone)}"><div class="np-med">${mediaHTML(c, E.media, true)}</div><label class="ef np-tx"><textarea rows="1" class="area" data-ef="text" placeholder="${E.media.length ? '添加说明，支持 Markdown' : NOTE_PH}" style="max-height:${noteTall()}">${esc(E.orig.text)}</textarea></label>${c.id === 'new' ? '<div class="np-ft reads"></div>' : noteFoot(c)}</div>` +
    `<div class="np-tb"><button data-ned="pick" title="添加图片或文件" data-why="也可直接粘贴或拖入">${icon('Image')}${word('图片')}</button><button data-ned="todo" title="清单" data-why="将所选行设为待办项">${icon('task')}${word('清单')}</button><span class="np-tn">${N_TONES.map(([k, t]) => `<button data-ned="tone" data-v="${k}" class="${toneCls(k).trim()}${(E.tone || '') === k ? ' on' : ''}" title="${t}"><i></i></button>`).join('')}</span><button class="ok" data-ed="save" title="完成 ${mod}↵">${icon('check')}${word('完成')}</button></div>`
  );
}
