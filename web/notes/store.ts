import { app, board } from '../../core/context.ts';
import { extOf } from '../../core/notes.ts';
import { uid } from '../../core/util.ts';
import { lvMediaURL, lvPutMedia } from '../live/live.ts';
import { samples } from '../samples.ts';
import { get, HOSTED, put } from '../store/store.ts';
import { nope } from './prepare.ts';

/* ---------- 附件存在哪 ---------- */
const MURL = new Map();

const MGET = new Map();

export const MSEEN = new Set(); // 引用 → 能放进 src 的地址，'' 是正在取，null 是取不到；正在取的那些；已经画出来过的

let MDB = null;

const openMDB = () =>
  MDB ||
  (MDB = new Promise((ok, no) => {
    let r;
    try {
      r = indexedDB.open('agent-board-media', 1);
    } catch (e) {
      no(e);
      return;
    }
    r.onupgradeneeded = () => r.result.createObjectStore('m');
    r.onsuccess = () => {
      r.result.onversionchange = () => {
        r.result.close();
        MDB = null;
      };
      ok(r.result);
    };
    r.onerror = () => no(r.error);
  }).catch((e) => {
    MDB = null;
    throw e;
  }));

const mdb = (mode, fn) =>
  openMDB().then(
    (d) =>
      new Promise((ok, no) => {
        const t = d.transaction('m', mode),
          q = fn(t.objectStore('m'));
        t.oncomplete = () => ok(q && q.result);
        t.onabort = t.onerror = () => no(t.error || (q && q.error) || new Error('abort'));
      }),
  );

function pullRef(ref, key) {
  MURL.set(ref, '');
  const p = mdb('readonly', (s) => s.get(key))
    .then(
      (x) => (x && x.b ? URL.createObjectURL(x.b) : null),
      () => null,
    )
    .then((u) => {
      MURL.set(ref, u);
      MGET.delete(ref);
      fillRef(ref, u);
      return u;
    });
  MGET.set(ref, p);
  return p;
}

/* 引用换成地址。存在浏览器里的要等一下，取到了自己补进画面上的图 */
export function refURL(ref) {
  const i = String(ref || '').indexOf(':');
  if (i < 1) return null;
  const k = ref.slice(0, i),
    v = ref.slice(i + 1);
  if (k === 'asset') return '/_blob/' + encodeURIComponent(v);
  if (k === 'srv') return app.live ? lvMediaURL(ref) : ranPic(ref);
  if (k === 'demo') return demoPic(v);
  if (k !== 'idb') return null;
  if (!MURL.has(ref)) pullRef(ref, v);
  return MURL.get(ref);
}

export const urlOf = async (ref) => {
  const u = refURL(ref);
  return u === '' ? MGET.get(ref) : u;
};

export const mediaURL = (m, small) => refURL((small && m.pre) || m.src) || '';

function fillRef(ref, u) {
  for (const im of document.querySelectorAll<HTMLImageElement>('[data-ref]'))
    if (im.dataset.ref === ref) {
      if (u) im.src = u;
      else {
        const t = im.closest('.np-t') as any;
        if (t) t.classList.add('gone');
      }
    }
}

export function bindNoteImages() {
  document.addEventListener(
    'load',
    (e) => {
      const t = e.target as any;
      if (t && t.dataset && t.dataset.ref) {
        MSEEN.add(t.dataset.ref);
        t.classList.remove('wait');
      }
    },
    true,
  );
  document.addEventListener(
    'error',
    (e) => {
      const t = e.target as any;
      if (t && t.dataset && t.dataset.ref && t.getAttribute('src')) {
        const p = t.closest('.np-t');
        if (p) p.classList.add('gone');
      }
    },
    true,
  );
}

export const dropURL = (ref) => {
  const u = MURL.get(ref);
  if (u) URL.revokeObjectURL(u);
  MURL.delete(ref);
};

const ranPic = (ref) => {
  for (const k in samples.runs) {
    const u = (samples.runs[k].pics || {})[ref];
    if (u) return u;
  }
  return null;
}; // 导进演示页的真实记录，图是一起带过来的

const demoPic = (n) => {
  const k = 'demo:' + n;
  if (!MURL.has(k)) {
    const f = samples.pics[n];
    MURL.set(k, f ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(f()) : null);
  }
  return MURL.get(k);
};

export const blobOf = async (m) => {
  if (/^idb:/.test(m.src)) {
    const x = await mdb('readonly', (s) => s.get(m.src.slice(4)));
    if (!x) throw new Error('none');
    return x.b;
  }
  const r = await fetch(await urlOf(m.src));
  if (!r.ok) throw new Error(String(r.status));
  return r.blob();
};

/* 真服务交给服务，magpie 交给附件库，其余存在浏览器里。附件库用不了就退一步，再不行就说明白 */
const ASSETS = 'agent-board/assets';

async function storeOne(blob, info) {
  let why = null;
  if (HOSTED) {
    const A = await claude.use('assets').catch(() => null);
    if (A) {
      try {
        if (blob.size > 20971520) throw nope('too_large');
        const a = await A.upload(blob.type ? blob : new Blob([blob], { type: info.type }));
        if (!a || !a.id) throw nope('store_unavailable');
        put(ASSETS, [...(get(ASSETS) || []), a.id]);
        return { src: 'asset:' + a.id };
      } catch (e) {
        why = e;
      }
    }
  }
  const key = uid('f');
  try {
    await mdb('readwrite', (s) => {
      s.put({ b: blob, t: Date.now(), n: info.name }, key);
    });
  } catch (e) {
    throw why || (e && /Quota/.test(e.name || '') ? e : nope('nostore'));
  }
  MURL.set('idb:' + key, URL.createObjectURL(blob));
  return { src: 'idb:' + key } as { src: string; pre?: string };
}

export async function putMedia(blob, info: Record<string, any> = {}) {
  if (app.live) return lvPutMedia(blob, { ...info, pre: info.pre || undefined }); // 没给预览的，服务那边自己看要不要
  const { pre, ...o } = info,
    r = await storeOne(blob, o);
  if (pre) {
    try {
      r.pre = (
        await storeOne(pre, {
          ...o,
          name: o.name.replace(/(\.[^.]*)?$/, '-预览.' + (extOf('.' + pre.type.split('/')[1]) || 'webp')),
          type: pre.type,
          w: pre.w,
          h: pre.h,
        })
      ).src;
    } catch (e) {
      /* 预览存不下，就用原图 */
    }
  }
  return { src: r.src, ...(r.pre ? { pre: r.pre } : {}) };
}

/* 没有哪块看板还用着的附件，清掉。day 之内新加的先留着，另一个窗口可能刚放进来还没存 */
export async function mediaSweep(day = 0) {
  if (app.live) return;
  const used = new Set(),
    now = Date.now(),
    all = [...Object.values(app.boards), ...Object.values(app.shelf).map((x) => x.b)];
  for (const b of all)
    for (const m of JSON.stringify(b.log).matchAll(/"(?:src|pre)":"((?:idb|asset):[^"]+)"/g)) used.add(m[1]);
  try {
    const gone = [];
    await mdb('readwrite', (s) => {
      const q = s.openCursor();
      q.onsuccess = () => {
        const c = q.result;
        if (!c) return;
        if (!used.has('idb:' + c.key) && now - (c.value.t || 0) >= day) {
          gone.push('idb:' + c.key);
          c.delete();
        }
        c.continue();
      };
    });
    gone.forEach(dropURL);
  } catch (e) {
    /* 这里没有浏览器存储 */
  }
  if (HOSTED && !day) {
    try {
      const mine = get(ASSETS) || [],
        A = mine.length && (await claude.use('assets'));
      if (A) {
        const left = [];
        for (const id of mine)
          if (used.has('asset:' + id)) left.push(id);
          else await A.delete(id).catch(() => left.push(id));
        put(ASSETS, left);
      }
    } catch (e) {
      /* 下次再清 */
    }
  }
}
