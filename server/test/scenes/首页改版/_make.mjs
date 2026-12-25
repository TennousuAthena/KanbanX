// 造这份数据：同一颗种子，每次都一样。真相：新版没有明显提升；看着涨是因为安卓那几天一单记了两次，还混进了内部测试号
import { writeFileSync, mkdirSync } from 'node:fs';
let s = 20261225; const R = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296, pick = a => a[Math.floor(R() * a.length)], two = n => String(n).padStart(2, '0');
const V = [], O = []; let vid = 100000, oid = 7000;
const visit = (u, g, d, dev, city) => V.push([++vid, u, g, `2026-12-${two(d)}`, dev, city].join(',')), order = (u, d, sec, y) => O.push({ id: ++oid, u, t: `2026-12-${two(d)} ${two(9 + Math.floor(sec / 3600))}:${two(Math.floor(sec / 60) % 60)}:${two(sec % 60)}`, y });
for (let i = 0; i < 3300; i++) {
  const u = 'u' + (20000 + i * 7), g = i % 2 ? '新版' : '旧版', d = 8 + Math.floor(R() * 14), dev = R() < 0.46 ? '安卓' : R() < 0.75 ? '苹果' : '网页', city = pick(['上海', '杭州', '成都', '武汉', '广州', '西安', '长沙']); visit(u, g, d, dev, city); if (R() < 0.35) visit(u, g, Math.min(21, d + 1 + Math.floor(R() * 3)), dev, city);
  if (R() < (g === '新版' ? 0.0515 : 0.050)) { const sec = Math.floor(R() * 43000), y = (29 + R() * 260).toFixed(2); order(u, d, sec, y); if (g === '新版' && dev === '安卓' && d >= 12 && d <= 17) order(u, d, sec + 1 + Math.floor(R() * 2), y); }
}
for (let i = 0; i < 14; i++) { const u = 'test_' + two(i + 1), d = 8 + (i % 3); visit(u, '新版', d, pick(['安卓', '苹果']), '公司'); order(u, d, 3600 + i * 240, '1.00'); }
mkdirSync('data', { recursive: true }); V.sort(); O.sort((a, b) => a.t < b.t ? -1 : 1);
writeFileSync('data/访问.csv', '访问编号,用户,版本,日期,设备,城市\n' + V.join('\n') + '\n'); writeFileSync('data/订单.csv', '订单号,用户,下单时间,金额\n' + O.map(o => [o.id, o.u, o.t, o.y].join(',')).join('\n') + '\n');
