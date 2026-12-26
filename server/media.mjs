/* =========================================================
   便签里的图片和文件：存在哪、怎么取。
   名字就是内容的指纹，同一张图贴多少次都只存一份；看板的记录里只写名字，不会越存越大，换文件夹、换端口、重启都不会断。
   放在 BOARD_HOME/media/<看板>/，只有带着钥匙的本机页面能取
   ========================================================= */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';

export const MAX = 200e6,
  SEE = 1.5e6; // 一个文件最多多大；交给 agent 看的图，一张最多多大
const DAY = 864e5,
  NAME = /^[0-9a-f]{24}\.[a-z0-9]{1,8}$/,
  BOARD = /^[\w-]{1,40}$/,
  CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";
/* 能在页面里直接显示的只有这些，别的一律当附件下载。网页和脚本按纯文字给；SVG 关在沙盒里：都跑不了脚本 */
const TEXT = 'text/plain; charset=utf-8',
  TYPE = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    avif: 'image/avif',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    mov: 'video/mp4',
    webm: 'video/webm',
    ogv: 'video/ogg',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    opus: 'audio/ogg',
    flac: 'audio/flac',
    pdf: 'application/pdf',
    ...Object.fromEntries(
      ['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'log', 'html', 'htm', 'xml', 'js', 'css', 'yml', 'yaml'].map(
        (k) => [k, TEXT],
      ),
    ),
  };
const FROM = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/tiff': 'tiff',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/markdown': 'md',
  'text/csv': 'csv',
  'application/json': 'json',
};
const oops = (status, message) => Object.assign(new Error(message), { status });
const extOf = (name, type) => {
  const e = path
      .extname(String(name || ''))
      .slice(1)
      .toLowerCase(),
    t =
      FROM[
        String(type || '')
          .split(';')[0]
          .trim()
          .toLowerCase()
      ];
  return /^[a-z0-9]{1,8}$/.test(e) ? e : t || 'bin';
};
export const mimeOf = (f) => (TYPE[path.extname(f).slice(1)] || 'application/octet-stream').split(';')[0],
  bare = (ref) => String(ref || '').replace(/^srv:/, '');

export function mediaStore({ home, boards, logOf, say = () => {}, days = 30 }) {
  const root = path.join(home, 'media'),
    boot = Date.now(),
    dirs = () => {
      try {
        return fs
          .readdirSync(root, { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => d.name);
      } catch (e) {
        return [];
      }
    },
    has = (p) => {
      try {
        return fs.statSync(p).isFile();
      } catch (e) {
        return false;
      }
    };
  /* 便签搬到别的看板后，图还在原来那块的文件夹里。名字是指纹，同名就是同一份，所以换个文件夹找也不会拿错 */
  const find = (b, ref) => {
    const f = bare(ref);
    if (!NAME.test(f)) return null;
    for (const d of [b, ...dirs()]) {
      if (!BOARD.test(d || '')) continue;
      const p = path.join(root, d, f);
      if (has(p)) return p;
    }
    return null;
  };

  /* 边收边写在旁边，收全了才改成正式的名字：断在半路不会留下半个文件 */
  async function keep(from, dir, ext) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = path.join(dir, '.up-' + crypto.randomBytes(8).toString('hex')),
      h = crypto.createHash('sha256');
    let n = 0;
    try {
      await pipeline(
        from,
        async function* (src) {
          for await (const d of src) {
            n += d.length;
            if (n > MAX) throw oops(413, `文件超过 ${MAX / 1e6} MB，无法添加`);
            h.update(d);
            yield d;
          }
        },
        fs.createWriteStream(tmp, { flags: 'wx', mode: 0o600 }),
      );
      if (!n) throw oops(400, '文件为空');
      const f = `${h.digest('hex').slice(0, 24)}.${ext}`,
        p = path.join(dir, f);
      if (has(p)) {
        const t = new Date();
        fs.utimesSync(p, t, t);
      } else fs.renameSync(tmp, p);
      return { f, p, size: n };
    } catch (e) {
      throw e.status ? e : e.code === 'ENOSPC' ? oops(507, '磁盘空间不足，无法保存') : e;
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
  async function save(req, { b, name, type }) {
    if (!BOARD.test(b || '')) throw oops(400, '看板编号无效');
    if (+req.headers['content-length'] > MAX) throw oops(413, `文件超过 ${MAX / 1e6} MB，无法添加`);
    const ext = extOf(name, type),
      r = await keep(req, path.join(root, b), ext),
      pre = /^(?:heic|heif|tiff?)$/.test(ext) ? await photo(r.p, path.join(root, b)) : null;
    return { f: r.f, size: r.size, ...(pre ? { pre } : {}) };
  }
  /* 苹果手机拍的 HEIC、扫描件的 TIFF，浏览器打不开：Mac 上自带的 sips 转一张 JPEG 当预览 */
  const photo = (p, dir) =>
    process.platform !== 'darwin'
      ? null
      : new Promise((ok) => {
          const out = path.join(dir, '.up-' + crypto.randomBytes(8).toString('hex') + '.jpg'),
            c = spawn(
              '/usr/bin/sips',
              ['-s', 'format', 'jpeg', '-s', 'formatOptions', '82', '-Z', '1568', p, '--out', out],
              { stdio: 'ignore', timeout: 20e3 },
            ),
            end = async () => {
              let f = null;
              try {
                if (has(out)) f = (await keep(fs.createReadStream(out), dir, 'jpg')).f;
              } catch (e) {
                /* 转不了就只留原件 */
              }
              fs.rmSync(out, { force: true });
              ok(f);
            };
          c.on('error', () => ok(null));
          c.on('exit', end);
        });

  /* 视频要能拖进度，所以支持只取一段。名字是指纹，内容不会变，浏览器可以一直留着，卡片重画时不用再取 */
  function serve(req, res, b, ref) {
    const p = find(b, ref);
    if (!p) return false;
    const f = path.basename(p),
      size = fs.statSync(p).size,
      ext = path.extname(f).slice(1),
      type = TYPE[ext],
      tag = `"${f}"`,
      head = {
        'Content-Type': type || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': ext === 'pdf' ? CSP : CSP + '; sandbox',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Referrer-Policy': 'no-referrer',
        'Cache-Control': 'private, max-age=31536000, immutable',
        'Accept-Ranges': 'bytes',
        ETag: tag,
        ...(type ? {} : { 'Content-Disposition': 'attachment' }),
      };
    if (req.headers['if-none-match'] === tag) {
      res.writeHead(304, head);
      res.end();
      return true;
    }
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim()),
      r =
        m && (m[1] || m[2])
          ? m[1]
            ? [+m[1], m[2] ? Math.min(+m[2], size - 1) : size - 1]
            : [Math.max(0, size - +m[2]), size - 1]
          : null;
    if (r && (r[0] > r[1] || r[0] >= size)) {
      res.writeHead(416, { ...head, 'Content-Range': `bytes */${size}` });
      res.end();
      return true;
    }
    const [a, z] = r || [0, size - 1];
    res.writeHead(r ? 206 : 200, {
      ...head,
      'Content-Length': z - a + 1,
      ...(r ? { 'Content-Range': `bytes ${a}-${z}/${size}` } : {}),
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    const s = fs.createReadStream(p, { start: a, end: z });
    s.on('error', () => res.destroy());
    res.on('close', () => s.destroy());
    s.pipe(res);
    return true;
  }

  /* 给 agent 看的图：先用预览图，没有再用原图；太大的、它认不了的格式，只给路径 */
  const EYES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
  function look(b, m) {
    for (const ref of [m.pre, m.src]) {
      const p = ref && find(b, ref);
      if (!p || !EYES.has(mimeOf(p))) continue;
      try {
        if (fs.statSync(p).size <= SEE)
          return { type: 'image', data: fs.readFileSync(p).toString('base64'), mimeType: mimeOf(p) };
      } catch (e) {
        /* 换下一个 */
      }
    }
    return null;
  }

  /* 收拾：删掉满一个月的看板，附件一起清掉；传了却一直没用上的、上次服务停下时断在半路的也清。还有便签在用的不动，删了又撤销回来的便签也算在用 */
  function sweep(now = Date.now()) {
    const L = dirs();
    if (!L.length) return 0;
    const all = boards(),
      used = new Set(),
      old = days * DAY;
    let n = 0;
    for (const x of all)
      if (!x.gone || now - x.gone < old)
        for (const m of logOf(x.id).matchAll(/srv:([0-9a-f]{24}\.[a-z0-9]{1,8})/g)) used.add(m[1]);
    for (const d of L) {
      const dir = path.join(root, d);
      for (const f of fs.readdirSync(dir)) {
        const p = path.join(dir, f);
        let t;
        try {
          t = fs.statSync(p).mtimeMs;
        } catch (e) {
          continue;
        }
        if (f.startsWith('.up-') ? t < boot - 1000 || now - t > DAY : NAME.test(f) && !used.has(f) && now - t > old) {
          fs.rmSync(p, { force: true });
          n++;
        }
      }
      try {
        if (!fs.readdirSync(dir).length) fs.rmdirSync(dir);
      } catch (e) {
        /* 刚好又放进来一个 */
      }
    }
    if (n) say('清理附件', n, '个');
    return n;
  }
  return { save, serve, find, look, sweep };
}
