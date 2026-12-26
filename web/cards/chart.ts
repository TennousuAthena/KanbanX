import { esc } from '../../core/util.ts';
import { pa, partThreads } from './parts.ts';

export function barChart(c) {
  const ch = c.chart,
    W = 290,
    H = 112,
    pl = 22,
    pb = 17,
    pt = 13,
    n = ch.classes.length,
    m = ch.series.length;
  const gw = (W - pl) / n,
    bw = Math.min(18, (gw - 11) / m),
    y = (v) => pt + (H - pt - pb) * (1 - v);
  let g = '';
  for (const t of [0, 0.5, 1])
    g += `<line class="gl" x1="${pl}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text x="${pl - 5}" y="${y(t) + 3}" text-anchor="end">${t}</text>`;
  ch.classes.forEach((cl, i) => {
    const gx = pl + gw * i + (gw - bw * m - 2 * (m - 1)) / 2;
    ch.series.forEach((s, j) => {
      const v = s.values[i],
        x = gx + j * (bw + 2),
        key = `bar:${i}:${j}`,
        cx = (x + bw / 2).toFixed(1);
      g += `<rect class="bar" ${pa(key, `${cl} · ${s.name} ${v.toFixed(2)}`)} data-act="thread" data-id="${c.id}" x="${x.toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${(H - pb - y(v)).toFixed(1)}" rx="2" fill="${s.color}"><title>${cl} · ${esc(s.name)} ${v.toFixed(2)}（点击评论）</title></rect>`;
      if (m === 1)
        g += `<text class="vl" x="${cx}" y="${(y(v) - 3).toFixed(1)}" text-anchor="middle">${v.toFixed(2)}</text>`;
      if (partThreads(c, key).length) g += `<circle class="bdot" cx="${cx}" cy="${(y(v) + 1).toFixed(1)}" r="4.5"/>`;
    });
    g += `<text x="${(pl + gw * i + gw / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle">${cl}</text>`;
  });
  const lg =
    m > 1
      ? `<div class="chart-lg">${ch.series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`
      : '';
  return (ch.title ? `<div class="cap">${esc(ch.title)}</div>` : '') + `<svg viewBox="0 0 ${W} ${H}">${g}</svg>${lg}`;
}
