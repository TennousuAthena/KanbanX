import { board } from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { fmtSize, notePics } from '../../core/notes.ts';
import { clamp, esc, last } from '../../core/util.ts';
import { $, $$ } from '../dom.ts';
import { CALM } from '../env.ts';
import { openNoteFile, saveMedia, stopVideo } from './play.ts';
import { dropURL, mediaURL, urlOf } from './store.ts';
import { closePop } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { tipHide } from '../ui/tips.ts';

const nvBox = () => ({ w: innerWidth, h: innerHeight });

const nvFit = () => {
  const v = nvBox(),
    slim = v.w < 700;
  return Math.min(
    (v.w - (slim ? 0 : 140)) / ui.viewer.w,
    (v.h - (slim ? 150 : 128)) / ui.viewer.h,
    ui.viewer.line ? 6 : 1,
  );
};

const nvThumb = () => {
  const L =
      ui.viewer &&
      $$(
        `.board.on .card[data-id="${ui.viewer.id}"] .np-t[data-mid], .board.on .card[data-id="${ui.viewer.id}"] .np-s [data-nz]`,
      ),
    k = (x) => x.dataset.mid || x.dataset.nz;
  if (!L || !L.length) return null;
  const el = L.find((x) => k(x) === ui.viewer.L[ui.viewer.i].id) || last(L),
    r = el.getBoundingClientRect();
  return r.width > 4 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight ? { el, r } : null;
};

function nvPaint() {
  const v = nvBox(),
    el = $('#nv .nv-c'),
    w = ui.viewer.w * ui.viewer.s,
    h = ui.viewer.h * ui.viewer.s,
    mx = Math.max(0, (w - v.w) / 2 + 40),
    my = Math.max(0, (h - v.h) / 2 + 40);
  ui.viewer.x = w <= v.w ? 0 : clamp(ui.viewer.x, -mx, mx);
  ui.viewer.y = h <= v.h - 60 ? 0 : clamp(ui.viewer.y, -my, my);
  el.style.width = w + 'px';
  el.style.height = h + 'px';
  el.style.transform = `translate(${(v.w - w) / 2 + ui.viewer.x}px,${(v.h - h) / 2 + ui.viewer.y}px)`;
  $('#nv .nv-k').textContent = Math.round(ui.viewer.s * 100) + '%';
  $('#nv').classList.toggle('far', ui.viewer.s > nvFit() * 1.01);
}

function nvZoom(k, cx, cy) {
  if (!ui.viewer || ui.viewer.L[ui.viewer.i].t === 'video') return;
  const f = nvFit(),
    s = clamp(ui.viewer.s * k, Math.min(f, 1), Math.max(8, f * 4)),
    v = nvBox(),
    px = (cx ?? v.w / 2) - v.w / 2,
    py = (cy ?? v.h / 2) - v.h / 2,
    r = s / ui.viewer.s;
  ui.viewer.x = px - (px - ui.viewer.x) * r;
  ui.viewer.y = py - (py - ui.viewer.y) * r;
  ui.viewer.s = s;
  nvPaint();
}

function nvShow(i, dir = 0) {
  const n = ui.viewer.L.length;
  ui.viewer.i = (i + n) % n;
  const m = ui.viewer.L[ui.viewer.i],
    el = $('#nv'),
    box = $('.nv-c', el),
    at = ui.viewer.i;
  ui.viewer.w = m.w || 1200;
  ui.viewer.h = m.h || 800;
  ui.viewer.line = /svg/.test(m.type || '') || /^demo:/.test(m.src);
  ui.viewer.s = nvFit();
  ui.viewer.x = ui.viewer.y = 0;
  $('.nv-n', el).textContent = m.name || '';
  $('.nv-i', el).textContent = [n > 1 ? `${ui.viewer.i + 1} / ${n}` : '', m.w ? `${m.w} × ${m.h}` : '', fmtSize(m.size)]
    .filter(Boolean)
    .join(' · ');
  $$('.nv-a', el).forEach((b) => {
    b.hidden = n < 2;
  });
  $$('.nv-zs', el).forEach((b) => {
    b.hidden = m.t === 'video';
  });
  if (m.t === 'video') {
    box.innerHTML = `<video controls playsinline autoplay${m.pre ? ` poster="${esc(mediaURL(m, true))}"` : ''}></video>`;
    urlOf(m.src).then((u) => {
      const v = $('video', box);
      if (ui.viewer && ui.viewer.i === at && v) {
        if (u) v.src = u;
        else nvGone(box);
      }
    });
  } else {
    const u0 = mediaURL(m, true);
    box.innerHTML = `<img alt="${esc(m.name || '')}" draggable="false"${u0 ? ` src="${esc(u0)}"` : ''}>`;
    const im = $('img', box),
      sorry = () => {
        if (im.isConnected && (!m.pre || !u0)) nvGone(box);
      };
    im.onerror = sorry;
    urlOf(m.src).then(async (u) => {
      if (!u) return sorry();
      const big = new Image();
      big.src = u;
      try {
        await big.decode();
      } catch (e) {
        return sorry();
      }
      if (im.isConnected) im.src = u;
    });
  } // 先用预览图垫着，原图好了再换；原图打不开（如 HEIC）就看预览
  nvPaint();
  if (dir && !CALM)
    box.animate(
      [
        { opacity: 0, translate: `${dir * 40}px 0` },
        { opacity: 1, translate: '0 0' },
      ],
      { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
}

const nvGone = (box) => {
  box.innerHTML = `<div class="nv-no">${icon('Image')}附件不可用</div>`;
};

/* 从便签上那张图的位置放大出来，关掉时缩回去。缩略图是裁过的，边放大边把裁掉的露出来 */
function nvFly(t, back) {
  const box = $('#nv .nv-c'),
    a = box.getBoundingClientRect(),
    r = t.r,
    k = Math.max(r.width / a.width, r.height / a.height),
    ix = Math.max(0, (a.width - r.width / k) / 2),
    iy = Math.max(0, (a.height - r.height / k) / 2),
    from = {
      transform: `translate(${r.left + r.width / 2 - (a.width * k) / 2}px,${r.top + r.height / 2 - (a.height * k) / 2}px) scale(${k})`,
      clipPath: `inset(${iy}px ${ix}px round ${12 / k}px)`,
    },
    to = { transform: box.style.transform + ' scale(1)', clipPath: 'inset(0px 0px round 0px)' };
  return box.animate(back ? [to, from] : [from, to], {
    duration: back ? 200 : 240,
    easing: 'cubic-bezier(.2,.8,.2,1)',
    fill: back ? 'forwards' : 'none',
  });
}

export function openMedia(id, mid) {
  const c = board.view.cards[id],
    L = c ? notePics(c) : [];
  if (!L.length) {
    const m = c && (c.media || []).find((x) => x.id === mid);
    if (m) openNoteFile(id, mid);
    return;
  }
  closePop();
  tipHide();
  stopVideo();
  if (ui.viewer) closeMedia(true);
  let el = $('#nv');
  if (!el) {
    el = document.createElement('div');
    el.id = 'nv';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', '查看大图');
    const b = (k, i, t, cl = '') => `<button data-nvb="${k}" class="${cl}" title="${t}">${icon(i)}</button>`;
    el.innerHTML = `<div class="nv-bg"></div><div class="nv-c"></div><header><div><b class="nv-n"></b><small class="nv-i"></small></div>${b('out', 'minus', '缩小 −', 'nv-zs')}<button data-nvb="fit" class="nv-k nv-zs" title="适合窗口 0"></button>${b('in', 'plus', '放大 +', 'nv-zs')}${b('dl', 'dl', '下载')}${b('x', 'x', '关闭 Esc')}</header>${b('prev', 'left', '上一张 ←', 'nv-a l')}${b('next', 'right', '下一张 →', 'nv-a r')}`;
    document.body.append(el);
    nvBind(el);
  }
  ui.viewer = { id, L, i: 0 };
  el.hidden = false;
  el.classList.remove('off');
  $('#app').classList.add('nv-on');
  nvShow(
    Math.max(
      0,
      L.findIndex((m) => m.id === mid),
    ),
  );
  const t = nvThumb();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if (CALM) return;
  $('.nv-bg', el).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
  $$('header,.nv-a', el).forEach((x) =>
    x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 60, fill: 'backwards' }),
  );
  if (t) {
    nvHide(t.el);
    nvFly(t);
  } else $('.nv-c', el).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
}

const nvHide = (el) => {
  if (ui.viewer.hid && ui.viewer.hid !== el) ui.viewer.hid.style.visibility = '';
  ui.viewer.hid = el;
  if (el) el.style.visibility = 'hidden';
};

function closeMedia(now) {
  const v = ui.viewer,
    el = $('#nv');
  if (!v) return;
  const t = now || CALM ? null : nvThumb(),
    end = () => {
      if (v.hid) v.hid.style.visibility = '';
      if (ui.viewer && ui.viewer !== v) return;
      $('#app').classList.remove('nv-on');
      el.hidden = true;
      $('.nv-c', el).textContent = '';
      $('.nv-c', el)
        .getAnimations()
        .forEach((a) => a.cancel());
      for (const m of v.L) if (m.pre && /^idb:/.test(m.src)) dropURL(m.src);
    }; // 原图占地方，看完就放掉
  if (now || CALM) {
    ui.viewer = null;
    end();
    return;
  }
  if (t) {
    nvHide(t.el);
    const a = nvFly(t, true);
    a.onfinish = end;
  }
  ui.viewer = null;
  el.classList.add('off');
  if (!t) $('.nv-c', el).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).onfinish = end;
  $$('.nv-bg,header,.nv-a', el).forEach(
    (x) =>
      (x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }).onfinish = (a) => {
        setTimeout(() => a.target.cancel(), 40);
      }),
  );
}

const NVB = {
  x: () => closeMedia(),
  dl: () => saveMedia(ui.viewer.L[ui.viewer.i]),
  prev: () => nvShow(ui.viewer.i - 1, -1),
  next: () => nvShow(ui.viewer.i + 1, 1),
  in: () => nvZoom(1.4),
  out: () => nvZoom(1 / 1.4),
  fit: () => {
    ui.viewer.s = ui.viewer.s > nvFit() * 1.01 ? nvFit() : 1;
    ui.viewer.x = ui.viewer.y = 0;
    nvPaint();
  },
};

function nvBind(el) {
  const P = new Map();
  let D = null,
    pin = null,
    tap = { t: 0 };
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target.closest('[data-nvb]');
    if (b && ui.viewer) NVB[b.dataset.nvb]();
  });
  el.addEventListener('contextmenu', (e) => e.stopPropagation());
  el.addEventListener('pointerdown', (e) => {
    if (!ui.viewer || e.button || e.target.closest('button,header,video')) return;
    e.preventDefault();
    P.set(e.pointerId, { x: e.clientX, y: e.clientY });
    el.setPointerCapture(e.pointerId);
    if (P.size === 2) {
      const [a, b] = [...P.values()];
      pin = { d: Math.hypot(a.x - b.x, a.y - b.y) };
      D = null;
    } else if (P.size === 1)
      D = { x: e.clientX, y: e.clientY, x0: ui.viewer.x, y0: ui.viewer.y, on: !!e.target.closest('.nv-c'), far: 0 };
  });
  el.addEventListener('pointermove', (e) => {
    if (!ui.viewer || !P.has(e.pointerId)) return;
    P.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pin && P.size > 1) {
      const [a, b] = [...P.values()],
        d = Math.hypot(a.x - b.x, a.y - b.y);
      nvZoom(d / pin.d, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pin.d = d;
      return;
    }
    if (!D) return;
    D.dx = e.clientX - D.x;
    D.dy = e.clientY - D.y;
    D.far = Math.max(D.far, Math.hypot(D.dx, D.dy));
    if (el.classList.contains('far')) {
      ui.viewer.x = D.x0 + D.dx;
      ui.viewer.y = D.y0 + D.dy;
      nvPaint();
    }
  });
  const up = (e) => {
    P.delete(e.pointerId);
    if (P.size < 2) pin = null;
    const d = D;
    if (!d || P.size) return;
    D = null;
    if (!ui.viewer || e.type === 'pointercancel') return;
    if (d.far > 6) {
      if (!el.classList.contains('far') && e.pointerType === 'touch') {
        if (Math.abs(d.dx) > 56 && Math.abs(d.dx) > Math.abs(d.dy) && ui.viewer.L.length > 1)
          nvShow(ui.viewer.i - Math.sign(d.dx), -Math.sign(d.dx));
        else if (d.dy > 90) closeMedia();
      }
      return;
    }
    if (!d.on) {
      closeMedia();
      return;
    }
    const n = performance.now();
    if (n - tap.t < 360) {
      tap.t = 0;
      const f = nvFit();
      if (ui.viewer.s > f * 1.01) NVB.fit();
      else nvZoom(Math.max(2, 1 / ui.viewer.s), e.clientX, e.clientY);
    } else tap.t = n;
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

export function bindViewer() {
  /* 看大图时，滚轮和按键都归它；下面的白板不跟着动。这两个监听比白板自己的先登记，所以先到 */
  addEventListener(
    'wheel',
    (e) => {
      if (!ui.viewer) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      nvZoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY);
    },
    { passive: false, capture: true },
  );
  addEventListener(
    'keydown',
    (e) => {
      if (!ui.viewer) return;
      const k = e.key,
        f = {
          Escape: 'x',
          ArrowLeft: 'prev',
          ArrowRight: 'next',
          '+': 'in',
          '=': 'in',
          '-': 'out',
          0: 'fit',
          ' ': 'x',
        }[k];
      if (!(e.metaKey || e.ctrlKey) || f === 'in' || f === 'out' || f === 'fit') {
        e.stopImmediatePropagation();
        if (f && (ui.viewer.L.length > 1 || !/prev|next/.test(f))) {
          e.preventDefault();
          NVB[f]();
        }
      }
    },
    true,
  );
  addEventListener('resize', () => {
    if (ui.viewer) {
      ui.viewer.s = Math.max(nvFit(), ui.viewer.s > nvFit() * 1.01 ? ui.viewer.s : 0);
      nvPaint();
    }
  });
}
