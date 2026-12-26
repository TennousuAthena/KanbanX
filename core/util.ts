export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

const ESC_RE = /[&<>"']/;

export const esc = (s) => {
  s = String(s ?? '');
  return ESC_RE.test(s) ? s.replace(/[&<>"']/g, (c) => ESC_MAP[c]) : s;
};

export const fastClone = (o) => {
  if (!o || typeof o !== 'object') return o;
  if (Array.isArray(o)) {
    const a = new Array(o.length);
    for (let i = 0; i < o.length; i++) a[i] = fastClone(o[i]);
    return a;
  }
  const r = {};
  for (const k in o) r[k] = fastClone(o[k]);
  return r;
};

const fastSame = (a, b) => {
  if (a === b) return true;
  if (a == null && b == null) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!fastSame(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  let n = 0;
  for (const k in a) {
    n++;
    if (!(k in b) || !fastSame(a[k], b[k])) return false;
  }
  for (const k in b) n--;
  return n === 0;
};

export const clone = fastClone;

export const same = fastSame;

export const last = (a) => a[a.length - 1];

export const uid = (p) => p + Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 5);

export const shortT = (s, n = 18) => {
  s = String(s || '');
  return s.length > n ? s.slice(0, n) + '…' : s;
};

export function merge(t, p) {
  for (const k in p) {
    const v = p[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && t[k] && typeof t[k] === 'object' && !Array.isArray(t[k]))
      merge(t[k], v);
    else t[k] = clone(v);
  }
  return t;
}

/* 文件名太长：中间省略，留住开头和扩展名 */
export const fileName = (f, n = 24) => {
  const w = (s) => [...s].reduce((m, c) => m + (c > '~' ? 1.7 : 1), 0);
  if (w(f) <= n) return f;
  const a = [...f],
    tail = a.slice(-9).join('');
  let head = '';
  for (const c of a) {
    if (w(head + c) > n - 10) break;
    head += c;
  }
  return head + '…' + tail;
};

export const glue = (a, b) => a + (/[A-Za-z0-9]$/.test(a) !== /^[A-Za-z0-9]/.test(b) ? ' ' : '') + b; // 中英文相接补一个空格

export const clean = (m) =>
  m
    .replace(/^(能不能|可不可以|可以|请|麻烦|帮我|帮忙|顺便|再|也|另外)+/, '')
    .replace(/[。！!？?～~\s]+$/, '')
    .replace(/(吗|吧|呢|一下)$/, '')
    .replace(/^(加|补)(上|一?[个步张条份]|一下)?/, '')
    .trim();
