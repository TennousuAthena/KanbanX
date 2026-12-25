// 图标全部来自 Reicon（https://reicon.dev，MIT）。
// 要加图标：在 https://reicon.dev/icons 找到名字，写进下面的表，再运行 npm run icons
// 只取用到的图标，压成一份内联图标表 src/03a-icons.html，页面不联网也能用。
import { writeFileSync } from 'node:fs';
const VER = '1.2.6';

// 描边 + 填充：卡片类型、看板、项目、agent 头像都从这里选
const BOTH = `
Play Pause Flag Lock Judge HelpCircle Bulb2 Pulse CheckCircle Chart2 Stickynote Record Checklist Hourglass PauseCircle CommentDots Coffee User Widget Folder Kanban
MoonSleep Flask DocumentText PresentationPlay Presentation2 Wallet CodeSquare Rocket Airplane Map Database TestTube BookOpen PenNib Palette2 Verified Microphone Window Server Bug Image ShieldCheck MapPoint Ticket Sparkles
Star Heart HeartPulse Home2 ShoppingBag MusicNote Video Gamepad GraduationCap Calendar Globe Cpu Pie LanguageCircle Bed Camera Users Fire Leaf Crown Compass Coins
Layers AlertCircle Subtitles Clapperboard Key Upload2 Archive2 Dialog Signpost Stop
`;
// 只要描边：按钮、菜单、字段
const LINE = `
Edit2 Trash2 Copy Link LinkBroken ArrowSwapHorizontal Shuffle Restart Undo Redo ArrowsUp FolderMove Magnet InfoCircle Convertshape Add Minus X Check Menu ArrowUp ArrowRight ArrowDoorIn Search MessageQuestion MagicWand Magicpen Bookmark
Fullscreen ChevronDown Moon Sun2 History TerminalSquare Inbox InboxIn Palette AlertTriangle QuoteUp CloseCircle ClipboardTick TextalignLeft Note2 ListSquare Text CalendarAdd CalendarEdit Stopwatch ClockCircle Loader
Bolt Book2 Package Paperclip Repeat3 Forbidden2 Bell File FileText FilePdf FileZip CodeFile BrowserCode Cursor Hand Mouse TextInput SearchZoomOut Eye
ChevronRight ChevronLeft ChevronUp HelpSquare Keyboard AlarmSleep SkipNext TrendUp TrendDown Bullseye Timer CalendarDay
Hierarchy3 Tuning2 BellRing AlarmClock Route Earth PinTack
Balloon BellOff ClipboardCheck Handshake Glasses Walk SearchZoomIn Clipboard Download2
`;
// 只要填充
const FILL = `FastForward MoreH`;

const words = s => s.trim().split(/\s+/);
const want = [...words(BOTH).map(n => [n, 'O', 'F']), ...words(LINE).map(n => [n, 'O']), ...words(FILL).map(n => [n, 'F'])];

async function load(name) {
  const r = await fetch(`https://unpkg.com/reicon@${VER}/icons/${name}.js`);
  if (!r.ok) throw new Error(`Reicon 里没有 ${name}`);
  const src = await r.text(), pick = w => (src.match(new RegExp(`\\b${w}: \`([\\s\\S]*?)\``)) || [])[1];
  return { O: pick('O'), F: pick('F') };
}
const slim = s => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\s*\n\s*/g, '').replace(/\d+\.\d{3,}/g, n => String(+(+n).toFixed(2)));
/* Reicon 有两种画法：线条的直接调线宽；已经转成轮廓的，在外面再描一圈补足差值。--w 是 24 网格上的线宽 */
function symbol(name, w, html) {
  if (!html) throw new Error(`${name} 没有 ${w === 'F' ? '填充' : '描边'} 样式`);
  if (/\sid="/.test(html)) throw new Error(`${name} 带内部编号，换一个`);
  html = slim(html);
  const id = `r-${name}${w === 'F' ? '-f' : ''}`;
  if (w === 'F') return `<symbol id="${id}" viewBox="0 0 24 24" fill="none">${html}</symbol>`;
  if (html.includes('stroke-width=')) return `<symbol id="${id}" viewBox="0 0 24 24" fill="none"><g style="stroke-width:calc(var(--w,2)*1px)">${html.replace(/\sstroke-width="[^"]*"/g, '')}</g></symbol>`;
  return `<symbol id="${id}" viewBox="0 0 24 24" fill="none"><g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" style="stroke-width:calc(var(--w,2)*1px - 1.5px)">${html}</g></symbol>`;
}

const out = [];
for (let i = 0; i < want.length; i += 12) out.push(...await Promise.all(want.slice(i, i + 12).map(async ([n, ...ws]) => { const d = await load(n); return ws.map(w => symbol(n, w, d[w])).join('\n'); })));
// 许可要求附上全文
const lic = await fetch('https://raw.githubusercontent.com/dqev/reicon/main/LICENSE').then(r => { if (!r.ok) throw new Error('取不到许可全文'); return r.text(); });
if (!/MIT/.test(lic) || lic.includes('--')) throw new Error('许可变了，先看一眼');
writeFileSync(new URL('../src/03a-icons.html', import.meta.url), `<!-- 由 scripts/icons.mjs 生成，别手改。Reicon ${VER}，https://reicon.dev\n\n${lic.trim()}\n-->\n<svg width="0" height="0" style="position:absolute" aria-hidden="true">\n${out.join('\n')}\n</svg>\n`);
console.log(`${want.length} 个图标，${out.join('').length} 字节`);
