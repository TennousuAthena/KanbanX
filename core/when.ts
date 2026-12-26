import { DAY, HOUR, MIN } from './time.ts';

/* “周五上午问财务”：听出什么时候，剩下的就是要做的事 */
const CN = {
  一: 1,
  两: 2,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
  十一: 11,
  十二: 12,
  半: 0.5,
};

const cn = (x) => {
  if (x in CN) return CN[x];
  const m = String(x).match(/^(二十|十)?([一二三四五六七八九]?)$/);
  if (m && (m[1] || m[2])) return (m[1] === '二十' ? 20 : m[1] === '十' ? 10 : 0) + (CN[m[2]] || 0);
  return +x;
};

export function parseWhen(q, now = Date.now()) {
  let t = String(q || ''),
    day = null,
    h = null,
    mi = 0,
    m,
    got = false,
    night = false;
  const d0 = new Date(now),
    N = '(\\d+|二十[一二三]?|十[一二三四五六七八九]?|[一两二三四五六七八九半])',
    cut = (x) => {
      t = t.replace(x, ' ');
      got = true;
    };
  const at = (off, hh = 9, mm = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() + off);
    d.setHours(hh, mm, 0, 0);
    return d.getTime();
  };
  if ((m = t.match(new RegExp(`(?:再?过)?${N}\\s*个?\\s*(分钟|小时|钟头|天|星期|礼拜|周|月)(?:以后|之后|后)`)))) {
    const n = cn(m[1]),
      u = m[2];
    cut(m[0]);
    if (!Number.isFinite(n) || n <= 0) return null;
    if (/分钟|小时|钟头/.test(u) || n < 1) {
      const r =
        now +
        n * (u === '分钟' ? MIN : /小时|钟头/.test(u) ? HOUR : u === '天' ? DAY : u === '月' ? 30 * DAY : 7 * DAY);
      return Number.isFinite(r) && r > now ? { at: r, rest: tidyWhen(t) } : null;
    }
    day = Math.round(n * (u === '天' ? 1 : u === '月' ? 30 : 7));
  }
  if (day === null && (m = t.match(/大后天|后天|明天|明早|明晚|今天|今晚/))) {
    day = { 大后天: 3, 后天: 2, 明天: 1, 明早: 1, 明晚: 1, 今天: 0, 今晚: 0 }[m[0]];
    if (/晚/.test(m[0])) {
      h = 20;
      night = true;
    }
    if (/早/.test(m[0])) h = 9;
    cut(m[0]);
  }
  if (day === null && (m = t.match(/(下下|下|这|本)?个?(?:周|星期|礼拜)([一二三四五六日天末])/))) {
    const w = '一二三四五六日'.indexOf(m[2] === '天' ? '日' : m[2] === '末' ? '六' : m[2]),
      cur = (d0.getDay() + 6) % 7,
      k = { 下下: 14, 下: 7 }[m[1]] || 0;
    day = w - cur + k;
    if (!m[1] && day <= 0) day += 7;
    if (day < 0) day += 7;
    cut(m[0]);
  }
  if (day === null && (m = t.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/))) {
    const mo = +m[1],
      da = +m[2];
    if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
    const d = new Date(d0.getFullYear(), mo - 1, da, 9);
    if (d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
    if (+d < now - DAY) d.setFullYear(d.getFullYear() + 1);
    day = Math.round((+d - at(0)) / DAY);
    cut(m[0]);
  }
  if (day === null && (m = t.match(/(?:^|[^\d])(\d{1,2})\s*[日号]/))) {
    const da = +m[1];
    if (da < 1 || da > 31) return null;
    const d = new Date(d0.getFullYear(), d0.getMonth(), da, 9);
    if (d.getDate() !== da) return null;
    if (+d < now) d.setMonth(d.getMonth() + 1);
    day = Math.round((+d - at(0)) / DAY);
    cut(m[0].replace(/^[^\d]/, ''));
  }
  if (day === null && (m = t.match(/月底|年底|下个?月初?|下周/))) {
    const d =
      m[0] === '月底'
        ? new Date(d0.getFullYear(), d0.getMonth() + 1, 0, 9)
        : m[0] === '年底'
          ? new Date(d0.getFullYear(), 11, 30, 9)
          : m[0] === '下周'
            ? new Date(at(7 - ((d0.getDay() + 6) % 7)))
            : new Date(d0.getFullYear(), d0.getMonth() + 1, 1, 9);
    day = Math.max(0, Math.round((+d - at(0)) / DAY));
    cut(m[0]);
  }
  if (
    (m = t.match(new RegExp(`(早上|上午|中午|下午|傍晚|晚上|晚)?\\s*${N}\\s*(?:点|[:：])\\s*(半|\\d{1,2})?\\s*分?`))) &&
    (day !== null || m[1] || /[:：]/.test(m[0]))
  ) {
    h = cn(m[2]);
    mi = m[3] === '半' ? 30 : +m[3] || 0;
    if (!Number.isInteger(h) || h < 0 || h > 23 || !Number.isInteger(mi) || mi < 0 || mi > 59) return null;
    if ((night || /下午|傍晚|晚/.test(m[1] || '')) && h < 12) h += 12;
    if (m[1] === '中午' && h < 3) h += 12;
    if (h > 23) return null;
    cut(m[0]);
  } else if ((m = t.match(/早上|上午|中午|下午|傍晚|晚上/))) {
    h = { 早上: 9, 上午: 10, 中午: 12, 下午: 15, 傍晚: 18, 晚上: 20 }[m[0]];
    cut(m[0]);
  }
  t = t.replace(/^(\s*)(之前|以前|前)/, '$1');
  if (!got) return null;
  let r = at(day ?? 0, h ?? 9, mi);
  if (!Number.isFinite(r)) return null;
  if (r <= now) r = day === null || day === 0 ? (h === null ? now + HOUR : r + DAY) : r + 7 * DAY;
  return Number.isFinite(r) && r > now ? { at: r, rest: tidyWhen(t) } : null;
}

export const tidyWhen = (t) =>
  t
    .replace(/(请|麻烦)?(你|帮我|记得|到时候|到时)*再?(提醒|叫|喊|通知)(一下|一声|我|下)*/g, ' ')
    .replace(/^[\s，,。、：:的]+|[\s，,。、：:！!]+$/g, '')
    .replace(/^(我)?\s*(记得|需要|打算|要|得|想|该|就)*\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
