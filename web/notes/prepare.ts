import { app } from '../../core/context.ts';
import { extOf, fmtSize, mediaKind } from '../../core/notes.ts';
import { fileName, uid } from '../../core/util.ts';

/* ---------- 放进来之前：认出是什么，量好大小，大图另备一张小的 ---------- */
const M_TOP = app.live ? 200e6 : 100e6;

const M_FAT = 12e6;

const M_PRE = 1600;

const M_LONG = 4096; // 单个文件上限；演示页里超过这么大先压一压；预览的最长边，压过以后的最长边

export const loadURL = (u: string) =>
  new Promise<{ im: HTMLImageElement; w: number; h: number }>((ok, no) => {
    const im = new Image();
    im.onload = () => ok({ im, w: im.naturalWidth, h: im.naturalHeight });
    im.onerror = () => no(new Error('decode'));
    im.src = u;
  });

const loadPic = async (blob) => {
  const u = URL.createObjectURL(blob),
    off = () => URL.revokeObjectURL(u);
  try {
    return { ...(await loadURL(u)), off };
  } catch (e) {
    off();
    throw e;
  }
};

type Pic = Blob & { w?: number; h?: number };
async function shrink(im, w: number, h: number, max: number, q: number): Promise<Pic | null> {
  const k = Math.min(1, max / Math.max(w, h)),
    cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w * k));
  cv.height = Math.max(1, Math.round(h * k));
  if (im.arrayBuffer) {
    try {
      im = await createImageBitmap(im, { resizeWidth: cv.width, resizeHeight: cv.height, resizeQuality: 'high' });
    } catch (e) {
      im = (await loadPic(im)).im;
    }
  } // 解码和缩小都在后台做，几千万像素的图也不卡住页面
  const x = cv.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(im, 0, 0, cv.width, cv.height);
  if (im.close) im.close();
  /* Safari 不会写 webp；JPEG 没有透明，先垫白底 */
  let b = await new Promise<Pic | null>((r) => cv.toBlob(r, 'image/webp', q));
  if (!b || b.type !== 'image/webp') {
    x.globalCompositeOperation = 'destination-over';
    x.fillStyle = '#fff';
    x.fillRect(0, 0, cv.width, cv.height);
    b = await new Promise<Pic | null>((r) => cv.toBlob(r, 'image/jpeg', q));
  }
  if (b) {
    b.w = cv.width;
    b.h = cv.height;
  }
  return b;
}

/* 视频：量尺寸和时长，截一帧当封面。音频只量时长 */
type Clip = { w?: number; h?: number; dur: number; pre?: Pic | null };
const probeClip = (blob: Blob, kind: 'video' | 'audio') =>
  new Promise<Clip | null>((ok) => {
    const u = URL.createObjectURL(blob),
      v = document.createElement(kind) as HTMLVideoElement; // 声音也用它的一套写法
    let over = false;
    const end = (r) => {
        if (over) return;
        over = true;
        clearTimeout(tm);
        URL.revokeObjectURL(u);
        v.removeAttribute('src');
        v.load();
        ok(r);
      },
      dur = () => (isFinite(v.duration) ? +v.duration.toFixed(1) : 0),
      tm = setTimeout(() => end(v.readyState ? { w: v.videoWidth, h: v.videoHeight, dur: dur() } : null), 8000);
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onerror = () => end(null);
    if (kind === 'audio') v.onloadedmetadata = () => end({ dur: dur() });
    else {
      v.onloadeddata = () => {
        v.currentTime = Math.min(0.1, (dur() || 1) / 2);
      };
      v.onseeked = async () => {
        let pre = null;
        try {
          pre = v.videoWidth ? await shrink(v, v.videoWidth, v.videoHeight, M_PRE, 0.82) : null;
        } catch (e) {
          /* 截不到就没有封面 */
        }
        end({ w: v.videoWidth, h: v.videoHeight, dur: dur(), pre });
      };
    }
    v.src = u;
  });

export const nope = (code, more?) => Object.assign(new Error(code), { code, more });

export async function readyMedia(f) {
  const name =
      String(f.name || '')
        .replace(/[\r\n\t]/g, ' ')
        .trim()
        .slice(-120) || '附件',
    type = f.type || '',
    m: Record<string, any> = { id: uid('m'), t: mediaKind(type, name), name, type, size: f.size };
  let blob = f,
    pre = null;
  if (!f.size) throw nope('empty');
  if (f.size > M_TOP) throw nope('big', fmtSize(f.size));
  if (m.t === 'image') {
    const p = await loadPic(f).catch(() => null);
    if (!p) {
      m.t = 'file';
      m.odd = 1;
    } else {
      const line = /svg/.test(type) || extOf(name) === 'svg';
      m.w = p.w || 640;
      m.h = p.h || 480;
      const L = Math.max(m.w, m.h);
      if (!line && !app.live && f.size > M_FAT) {
        const s = await shrink(f, m.w, m.h, M_LONG, 0.9);
        if (s && s.size < f.size) {
          blob = s;
          m.w = s.w;
          m.h = s.h;
          m.size = s.size;
          m.type = s.type;
          m.name = name.replace(/(\.[^.]*)?$/, s.type === 'image/webp' ? '.webp' : '.jpg');
        }
      }
      if (!line && L > M_PRE) pre = await shrink(blob, m.w, m.h, M_PRE, 0.82);
      p.off();
    }
  } else if (m.t === 'video' || m.t === 'audio') {
    const p = await probeClip(f, m.t as 'video' | 'audio');
    if (!p) {
      m.t = 'file';
      m.odd = 1;
    } else {
      if (p.dur) m.dur = p.dur;
      if (p.w) {
        m.w = p.w;
        m.h = p.h;
      }
      pre = p.pre || null;
    }
  }
  return { m, blob, pre };
}

const WHY_NOT = {
  empty: '为空文件',
  folder: '为文件夹，暂不支持',
  big: `超过 ${M_TOP / 1e6} MB 上限`,
  too_large: '超过 20 MB 上限',
  unsupported_type: '的格式不受支持',
  quota_or_state: '无法保存，附件空间已满',
  store_unavailable: '无法保存，附件库暂不可用',
  QuotaExceededError: '无法保存，浏览器存储空间不足',
  nostore: '无法保存，当前环境不提供附件存储',
};

export const whyNot = (e, f) => {
  const w = WHY_NOT[e && e.code] || WHY_NOT[e && e.name];
  return app.live && !w && e && /[\u4e00-\u9fff]/.test(e.message || '')
    ? `“${fileName(f.name || '附件', 26)}”：${e.message}`
    : `“${fileName(f.name || '附件', 26)}”${w || '读取失败'}，未添加`;
};
