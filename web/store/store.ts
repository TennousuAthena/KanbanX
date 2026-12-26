import { KEY } from '../main/boot.ts';
import { say } from '../ui/toast.ts';

/* =========================================================
   存在哪。
   直接打开文件：存在浏览器里。
   发布在 magpie 里：那边的网页是隔离的，碰不到浏览器的存档，就存进 magpie 给每个网页配的小库（只在这台机器上，每个人各存各的）。
   小库一份最多 256 KB，所以切成一段一段存；事件只往后加，前面的段不会变，每次只写尾巴上变了的那几段。
   两个窗口同时开着时各写各的一套，头上写明现在认哪一套，所以不会拼串；后写的算数
   ========================================================= */
export const LS = (() => {
  try {
    localStorage.getItem('x');
    return true;
  } catch (e) {
    return false;
  }
})();

export const HOSTED = !!(window.claude && claude.use) && parent !== window;

const MEM = {};

const PARTS = {};

const GEN: Record<string, string> = {};

const TOSAVE = new Set<string>();

const PART = 16000; // 手上这份、已经存进去的各段、自己写的是哪一套、等着存的

let BANK = null;

let outT: Timer = 0;

let outAt = 0;

let outBusy = false;

let outBad = 0;

export const put = (k, v) => {
  const s = JSON.stringify(v);
  if (LS) {
    try {
      localStorage.setItem(k, s);
    } catch (e) {
      /* 存不了就算了 */
    }
    return;
  }
  if (MEM[k] === s) return;
  MEM[k] = s;
  TOSAVE.add(k);
  pushSoon(k.startsWith(KEY) ? 6000 : 300);
};

export const get = (k) => {
  try {
    return JSON.parse(LS ? localStorage.getItem(k) : MEM[k] || null);
  } catch (e) {
    return null;
  }
};

export const savedKeys = () => {
  try {
    return Object.keys(LS ? localStorage : MEM);
  } catch (e) {
    return [];
  }
};

export const unsave = (k) => {
  if (LS) {
    try {
      localStorage.removeItem(k);
    } catch (e) {
      /* 同上 */
    }
    return;
  }
  delete MEM[k];
  TOSAVE.add(k);
  pushSoon(300);
};

export function pushSoon(ms) {
  const at = Date.now() + ms;
  if (!BANK || (outT && outAt <= at)) return;
  clearTimeout(outT);
  outAt = at;
  outT = setTimeout(pushOut, ms);
} // 有更急的就提前

const slices = (s) => {
  const a = [];
  for (let i = 0; i < s.length;) {
    let j = Math.min(s.length, i + PART);
    if (/[\uDC00-\uDFFF]/.test(s[j] || '')) j++;
    a.push(s.slice(i, j));
    i = j;
  }
  return a;
}; // 别把一个表情从中间切开

async function pushOne(k) {
  const { db, at } = BANK,
    C = db.collection(at),
    name = k.replace(/[^\w-]/g, '_'),
    s = MEM[k],
    now = s === undefined ? [] : slices(s),
    h = (await C.doc(name).get()).data();
  if (!GEN[k] || !h || h.g !== GEN[k]) {
    GEN[k] = Math.random().toString(36).slice(2, 9);
    PARTS[k] = [];
  } // 头上认的不是自己这套：整份另写一套，写全了才换过去
  const g = GEN[k],
    was = PARTS[k],
    id = (x, i) => C.doc(`${name}.${x}.${i}`);
  let w = db.writeBatch(),
    size = 0;
  for (let i = 0; i < Math.max(now.length, was.length); i++) {
    if (now[i] === was[i]) continue;
    if (size > 4e5) {
      await w.commit();
      w = db.writeBatch();
      size = 0;
    }
    if (i < now.length) {
      w.set(id(g, i), { g, i, v: now[i], t: Date.now() });
      size += now[i].length * 3 + 90;
    } else w.delete(id(g, i));
  }
  if (now.length) w.set(C.doc(name), { k, g, n: now.length });
  else w.delete(C.doc(name));
  if (h && h.g !== g) for (let i = 0; i < h.n; i++) w.delete(id(h.g, i));
  await w.commit();
  PARTS[k] = now;
}

export async function pushOut() {
  clearTimeout(outT);
  outT = 0;
  if (!BANK || outBusy || !TOSAVE.size) return;
  outBusy = true;
  const ks: string[] = [...TOSAVE];
  TOSAVE.clear();
  while (ks.length) {
    try {
      await pushOne(ks[0]);
      ks.shift();
      outBad = 0;
    } catch (e) {
      // 不知道写进去了几段：下次另起一套整份写
      GEN[ks[0]] = '';
      ks.forEach((k) => TOSAVE.add(k));
      if (e.code === 'revoked') BANK = null;
      else {
        if (!outBad++) say('保存失败，稍后将自动重试');
        pushSoon(Math.min(60000, 5000 * outBad));
      }
      break;
    }
  }
  outBusy = false;
  if (TOSAVE.size && !outT) pushSoon(3000);
}

/* 打开小库，把上次存的拼回来。库开不了、或者太慢，就当没有，这次也不往里写，免得盖掉上次的 */
export async function openBank() {
  if (LS || !window.claude || !claude.use) return;
  let late = false;
  const t = new Promise<void>((r) =>
    setTimeout(() => {
      late = true;
      r();
    }, 3000),
  );
  await Promise.race([
    t,
    (async () => {
      const db = await claude.use('db');
      if (!db) return;
      let me = null;
      try {
        const u = await claude.use('user');
        me = u && (await u.id());
      } catch (e) {
        /* 没有就放公用的那格 */
      }
      const at = me ? `data/users/${me}` : 'save',
        D = [],
        V1 = {};
      for (let q = db.collection(at).limit(500), z = null; ;) {
        const r = await (z ? q.startAfter(z) : q).get();
        D.push(...r.docs.map((d) => ({ ...d.data(), id: d.id })));
        if (r.size < 500) break;
        z = r.docs[r.size - 1];
      }
      if (late) return;
      for (const x of D) if (x && x.g && x.v !== undefined) (V1[x.g] = V1[x.g] || [])[x.i] = x.v;
      for (const x of D)
        if (x && x.g && x.k && x.n) {
          const a = Array.from({ length: x.n }, (_, i) => (V1[x.g] || [])[i]);
          if (!a.includes(undefined)) MEM[x.k] = a.join('');
        }
      BANK = { db, at };
      const on = new Set(D.filter((x) => x.g && x.n).map((x) => x.g)),
        junk = D.filter((x) => x.v !== undefined && !on.has(x.g) && Date.now() - (x.t || 0) > 6e5).slice(0, 400); // 写到一半断掉、没人认的，过十分钟收走
      if (junk.length) {
        const w = db.writeBatch();
        junk.forEach((x) => w.delete(db.collection(at).doc(x.id)));
        w.commit().catch(() => {});
      }
    })().catch(() => {}),
  ]);
}
