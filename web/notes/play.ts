import { app, board, inBoard } from '../../core/context.ts';
import { extOf, fmtLen, fmtSize, isPic } from '../../core/notes.ts';
import { redraw } from '../canvas/cards.ts';
import { $ } from '../dom.ts';
import { openDrawer } from '../drawer/drawer.ts';
import { renderFile } from '../drawer/file.ts';
import { ui } from '../state.ts';
import { HOSTED } from '../store/store.ts';
import { iconName } from '../ui/icon.ts';
import { say } from '../ui/toast.ts';
import { mediaIn } from './drop.ts';
import { blobOf, mediaURL, urlOf } from './store.ts';
import { openMedia } from './viewer.ts';

export let AUD = null;

export function seatVideo() {
  if (!ui.video) return;
  for (const s of document.querySelectorAll<HTMLElement>('.board [data-vslot]'))
    if (s.dataset.vslot === ui.video.k && ui.video.el.parentNode !== s) s.append(ui.video.el);
}

export function stopVideo() {
  const v = ui.video;
  if (!v) return;
  ui.video = null;
  v.el.pause();
  v.el.remove();
  const b = app.boards[v.b];
  if (b) inBoard(b, () => redraw(v.id));
}

/* 不设 autoplay：量高度时会复制一份卡片，那一份不能跟着响 */
export async function playVideo(id, mid) {
  const m = mediaIn(id, mid);
  if (!m) return;
  stopVideo();
  if (AUD) AUD.el.pause();
  const el = document.createElement('video'),
    k = `${board.id}/${id}/${mid}`;
  Object.assign(el, { controls: true, playsInline: true });
  if (m.pre) el.poster = mediaURL(m, true);
  ui.video = { k, id, b: board.id, el };
  el.onended = stopVideo;
  el.ontimeupdate = () => {
    if (!el.closest('.board.on') || app.mode !== 'board' || ui.lens) el.pause();
  };
  redraw(id);
  const u = await urlOf(m.src);
  if (!ui.video || ui.video.el !== el) return;
  if (!u) {
    stopVideo();
    say('视频不可用');
    return;
  }
  el.src = u;
  el.play().catch(() => {});
}

export const audAt = () => {
  const a = AUD && AUD.el;
  return a && a.duration && isFinite(a.duration) ? +((a.currentTime / a.duration) * 100).toFixed(1) : 0;
};

export const audTime = (on, m) =>
  on && AUD.el.currentTime > 0 ? fmtLen(Math.max(1, AUD.el.currentTime)) : fmtLen(m.dur);

function paintAudio() {
  if (!AUD) return;
  for (const r of document.querySelectorAll<HTMLElement>('.np-a'))
    if (r.dataset.ak === AUD.k) {
      const on = !AUD.el.paused;
      if (r.classList.contains('on') !== on) {
        r.classList.toggle('on', on);
        $('.np-pl use', r).setAttribute('href', '#r-' + iconName(on ? 'pause' : 'play'));
      }
      $('.np-bar i', r).style.width = audAt() + '%';
      $('time', r).textContent = audTime(true, AUD.m);
    }
}

export async function playAudio(id, mid, at?) {
  const m = mediaIn(id, mid),
    k = `${board.id}/${id}/${mid}`;
  if (!m) return;
  if (AUD && AUD.k === k) {
    if (at !== undefined) {
      if (isFinite(AUD.el.duration)) AUD.el.currentTime = at * AUD.el.duration;
      if (AUD.el.paused) AUD.el.play().catch(() => {});
    } else if (AUD.el.paused) AUD.el.play().catch(() => {});
    else AUD.el.pause();
    paintAudio();
    return;
  }
  if (AUD) {
    const o = AUD;
    AUD.el.pause();
    paintAudio();
    AUD = null;
    o.el.removeAttribute('src');
  }
  if (ui.video) ui.video.el.pause();
  const el = new Audio();
  AUD = { k, m, el };
  for (const x of ['timeupdate', 'play', 'pause', 'ended'])
    el.addEventListener(x, () => {
      if (AUD && AUD.el === el) paintAudio();
    });
  const u = await urlOf(m.src);
  if (!AUD || AUD.el !== el) return;
  if (!u) {
    AUD = null;
    say('音频不可用');
    return;
  }
  el.src = u;
  if (at)
    el.addEventListener(
      'loadedmetadata',
      () => {
        if (isFinite(el.duration)) el.currentTime = at * el.duration;
      },
      { once: true },
    );
  el.play().catch(() => {});
  paintAudio();
}

export async function saveMedia(m) {
  if (!m) return;
  try {
    if (HOSTED) {
      const D = await claude.use('downloads').catch(() => null),
        u = await urlOf(m.src);
      if (D) {
        await D.save({ filename: m.name, data: await blobOf(m) });
        return;
      }
      if (u) window.open(u, '_blank', 'noopener');
      return;
    }
    const u = await urlOf(m.src);
    if (!u) throw new Error('none');
    const a = document.createElement('a');
    a.href = u;
    a.download = m.name || '附件';
    document.body.append(a);
    a.click();
    a.remove();
  } catch (e) {
    if (!e || e.code !== 'declined') say('下载失败，附件不可用');
  }
}

/* 文件在右边打开，和结果里的文件用同一个面板 */
export function openNoteFile(id, mid) {
  const m = mediaIn(id, mid);
  if (!m) return;
  if (isPic(m)) {
    openMedia(id, mid);
    return;
  }
  ui.doc = { b: board.id, id, mid };
  openDrawer('file');
}

const NDOC = {};

const READS =
  /^(md|markdown|txt|text|csv|tsv|json|ya?ml|log|xml|html?|css|m?[jt]sx?|py|rb|go|rs|java|c|h|cpp|sh|sql|toml|ini|tex|srt|vtt)$/;

export function noteDoc(m) {
  const k = m.src;
  if (NDOC[k]) return NDOC[k];
  const o: Record<string, any> = (NDOC[k] = { wait: true }),
    ext = extOf(m.name),
    end = () => {
      o.wait = false;
      if (ui.doc && ui.doc.mid) renderFile();
    },
    pdf = !HOSTED && (ext === 'pdf' || m.type === 'application/pdf');
  if (!pdf && !READS.test(ext) && !/^text\//.test(m.type || '')) {
    o.wait = false;
    o.err = '此格式不支持预览，可下载后打开';
    return o;
  }
  if (m.size > 6e6 && !pdf) {
    o.wait = false;
    o.err = `文件大小为 ${fmtSize(m.size)}，可下载后打开`;
    return o;
  }
  (pdf
    ? urlOf(m.src).then((u) => {
        if (!u) throw 0;
        o.pdf = u;
      })
    : blobOf(m)
        .then((b) => b.text())
        .then((t) => {
          o.text = t;
          if (!t.trim()) o.err = '文件为空';
        })
  )
    .catch(() => {
      o.err = '附件不可用';
    })
    .finally(end);
  return o;
}
