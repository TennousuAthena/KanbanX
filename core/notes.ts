import { mdPlain } from './md.ts';
import { pad2 } from './time.ts';
import { shortT } from './util.ts';

/* =========================================================
   便签：随手贴的一张纸。图和文件在上，字在下，字按 Markdown 排版；只有图、没有字的，就是照片，不垫纸。
   图片和文件本身不进事件日志（日志要存好几份，还要回放），日志里只记一个引用：
   idb: 存在这个浏览器里，asset: 放在 magpie 的附件库，srv: 放在看板服务那边，demo: 示例自带、用代码画的
   ========================================================= */
export const N_TONES = [
  ['', '黄色'],
  ['white', '白色'],
  ['blue', '蓝色'],
  ['green', '绿色'],
  ['pink', '粉色'],
];

export const toneCls = (t) => (t && N_TONES.some((x) => x[0] === t) ? ' to-' + t : '');

export const M_ZH = { image: ['图片', '张'], video: ['视频', '个'], audio: ['音频', '段'], file: ['文件', '个'] };

const M_EXT = {
  image: /^(png|jpe?g|jfif|gif|webp|avif|bmp|svg|ico|heic|heif|tiff?)$/,
  video: /^(mp4|m4v|mov|webm|ogv|mkv)$/,
  audio: /^(mp3|m4a|aac|wav|ogg|oga|opus|flac|aiff?)$/,
};

export const extOf = (n) => ((String(n || '').match(/\.([^./\\\s]{1,8})$/) || [])[1] || '').toLowerCase();

export const mediaKind = (type, name) => {
  const t = String(type || '').split('/')[0];
  return t !== 'file' && M_ZH[t] ? t : Object.keys(M_EXT).find((k) => M_EXT[k].test(extOf(name))) || 'file';
};

export const isPic = (m) => m.t === 'image' || m.t === 'video';

export const notePics = (c) => (c.media || []).filter(isPic);

export const fmtSize = (n) =>
  !(n > 0) ? '' : n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB';

export const fmtLen = (s) => (!(s > 0) || !isFinite(s) ? '' : `${Math.floor(s / 60)}:${pad2(Math.floor(s % 60))}`);

/* 只有附件的便签也要有个叫法：删除、撤销、搜索、关联里都用它 */
export function mediaSay(A) {
  if (!A || !A.length) return '';
  const zh = (m) => M_ZH[m.t] || M_ZH.file,
    k = new Set(A.map((m) => m.t));
  return A.length === 1
    ? (A[0].name || '').startsWith(zh(A[0])[0])
      ? A[0].name
      : `${zh(A[0])[0]}：${A[0].name || '未命名'}`
    : k.size === 1
      ? `${A.length} ${zh(A[0])[1]}${zh(A[0])[0]}`
      : `${A.length} 个附件`;
}

export const noteNames = (text, A) => {
  const p = mdPlain(text || ''),
    t = p ? '' : mediaSay(A);
  return { title: t, short: shortT(p || t, 10) };
};

/* 摘要里写一句附了什么，agent 才知道还有图要看 */
export const mediaTail = (c) => {
  const A = c.media || [],
    G = Object.keys(M_ZH)
      .map((k) => [k, A.filter((m) => (M_ZH[m.t] ? m.t : 'file') === k)])
      .filter((x) => x[1].length);
  return A.length
    ? `（附${G.map(
        ([k, a]) =>
          `${M_ZH[k][0]} ${a.length} ${M_ZH[k][1]}：${a
            .slice(0, 5)
            .map((m) => m.name)
            .join('、')}${a.length > 5 ? ' 等' : ''}`,
      ).join('；')}）`
    : '';
};

/* 清单的勾直接能点：第几个勾对着原文里的第几行，靠数出来 */
export const CK = /^((?:\s|>)*(?:[-*+]|\d{1,9}[.)])\s+\[)([ xX])(\]\s+\S)/;

export function ckLines(s) {
  const L = String(s || '')
      .replace(/\r\n?/g, '\n')
      .split('\n'),
    at = [];
  let f = '';
  L.forEach((l, i) => {
    const m = l.match(/^[\s>]*(`{3,}|~{3,})/);
    if (f) {
      if (m && m[1].startsWith(f)) f = '';
      return;
    }
    if (m) {
      f = m[1];
      return;
    }
    if (CK.test(l)) at.push(i);
  });
  return { L, at };
}
