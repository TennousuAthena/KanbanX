/* =========================================================
   便签：随手贴的一张纸。图和文件在上，字在下，字按 Markdown 排版；只有图、没有字的，就是照片，不垫纸。
   图片和文件本身不进事件日志（日志要存好几份，还要回放），日志里只记一个引用：
   idb: 存在这个浏览器里，asset: 放在 magpie 的附件库，srv: 放在看板服务那边，demo: 示例自带、用代码画的
   ========================================================= */
const N_TONES = [['', '黄色'], ['white', '白色'], ['blue', '蓝色'], ['green', '绿色'], ['pink', '粉色']], toneCls = t => t && N_TONES.some(x => x[0] === t) ? ' to-' + t : '';
const M_ZH = { image: ['图片', '张'], video: ['视频', '个'], audio: ['音频', '段'], file: ['文件', '个'] }, M_IC = { image: 'Image', video: 'Video', audio: 'MusicNote' };
const M_EXT = { image: /^(png|jpe?g|jfif|gif|webp|avif|bmp|svg|ico|heic|heif|tiff?)$/, video: /^(mp4|m4v|mov|webm|ogv|mkv)$/, audio: /^(mp3|m4a|aac|wav|ogg|oga|opus|flac|aiff?)$/ };
const extOf = n => ((String(n || '').match(/\.([^./\\\s]{1,8})$/) || [])[1] || '').toLowerCase();
const mediaKind = (type, name) => { const t = String(type || '').split('/')[0]; return t !== 'file' && M_ZH[t] ? t : Object.keys(M_EXT).find(k => M_EXT[k].test(extOf(name))) || 'file'; };
const isPic = m => m.t === 'image' || m.t === 'video', notePics = c => (c.media || []).filter(isPic);
const fmtSize = n => !(n > 0) ? '' : n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB';
const fmtLen = s => !(s > 0) || !isFinite(s) ? '' : `${Math.floor(s / 60)}:${pad2(Math.floor(s % 60))}`;
const toneVar = c => ({ white: '--line2', blue: '--note-blue-l', green: '--note-green-l', pink: '--note-pink-l' })[c.tone] || '--note-line';   // 小地图上用的颜色
/* 只有附件的便签也要有个叫法：删除、撤销、搜索、关联里都用它 */
function mediaSay(A) {
  if (!A || !A.length) return ''; const zh = m => M_ZH[m.t] || M_ZH.file, k = new Set(A.map(m => m.t));
  return A.length === 1 ? (A[0].name || '').startsWith(zh(A[0])[0]) ? A[0].name : `${zh(A[0])[0]}：${A[0].name || '未命名'}` : k.size === 1 ? `${A.length} ${zh(A[0])[1]}${zh(A[0])[0]}` : `${A.length} 个附件`;
}
const noteNames = (text, A) => { const p = mdPlain(text || ''), t = p ? '' : mediaSay(A); return { title: t, short: shortT(p || t, 10) }; };
/* 摘要里写一句附了什么，agent 才知道还有图要看 */
const mediaTail = c => { const A = c.media || [], G = Object.keys(M_ZH).map(k => [k, A.filter(m => (M_ZH[m.t] ? m.t : 'file') === k)]).filter(x => x[1].length); return A.length ? `（附${G.map(([k, a]) => `${M_ZH[k][0]} ${a.length} ${M_ZH[k][1]}：${a.slice(0, 5).map(m => m.name).join('、')}${a.length > 5 ? ' 等' : ''}`).join('；')}）` : ''; };

/* ---------- 多宽 ---------- */
/* 你拉过的听你的；没拉过的，图按长宽比定，字按多少定。写字的时候宽度不变，写完也不变 */
const ratioOf = m => clamp((m.w || 4) / (m.h || 3), 0.5, 3), photoW = m => Math.round(clamp(Math.min(Math.sqrt(62000 * ratioOf(m)), m.w || 420), 144, 420));   // 小图不硬放大
const wideOf = s => [...s].reduce((a, x) => a + (x > '~' ? 13.2 : 7.4), 0);   // 13 号字大约多宽
function tableW(s) { const R = s.split('\n').filter(l => /^ {0,3}\|.*\|/.test(l) && !mdRule(l)).map(l => mdCells(l).map(x => wideOf(mdPlain(x)))); return R.length ? clamp(Math.round(R[0].reduce((a, _, j) => a + Math.max(28, ...R.map(r => r[j] || 0)) + 14, 34)), 240, 460) : 0; }
function noteW(c) {
  if (EDIT && EDIT.id === c.id && EDIT.w) return EDIT.w;
  if (c.lane === 'anchor' && !c.free) return 296;
  if (c.w) return clamp(Math.round(c.w), 140, 960);
  const P = notePics(c), s = c.text || '', n = s ? textLen(c) : 0;
  if (P.length) { const w = P.length > 1 ? 360 : photoW(P[0]); return s ? clamp(w, 248, 420) : w; }
  return Math.max(tableW(s), n > 130 ? 372 : n > 64 ? 324 : n > 30 || (c.media || []).length ? 268 : 240);
}

/* ---------- 平时的样子 ---------- */
const mediaBox = P => { const n = P.length, a = P.map(ratioOf); return n === 1 ? a[0] : n === 2 ? clamp(a[0] + a[1], 1.2, 4) : n === 3 ? 1.5 : 1.34; };
/* 头一次出现的淡入；见过的当场画出来，卡片重画时图不会闪 */
const picTag = m => { const ref = m.pre || (m.t === 'video' ? '' : m.src), u = refURL(ref); return ref ? `<img${u ? ` src="${esc(u)}"` : ''} data-ref="${esc(ref)}" alt="${esc(m.name || '')}" draggable="false"${MSEEN.has(ref) ? ' decoding="sync"' : ' class="wait"'}>` : ''; };
/* 一格：图，或者一段视频的封面。ed 是正在改，more 是后面还有几张没露出来 */
function tileHTML(c, m, ed, more) {
  const k = `${B.id}/${c.id}/${m.id}`, id = esc(c.id), mid = esc(m.id), u = refURL(m.pre || m.src); if (!ed && VID && VID.k === k) return `<div class="np-t on" data-act="none" data-vslot="${esc(k)}"></div>`;
  return `<div class="np-t${u === null ? ' gone' : ''}${m.t === 'video' ? ' vd' : ''}" data-mid="${mid}"${ed ? '' : ` data-f="media:${mid}" data-m="${mid}"`}>${picTag(m)}<span class="np-no">${icon(M_IC[m.t] || 'file')}附件不可用</span>`
    + (more ? `<button class="np-m" data-nz="${mid}" data-id="${id}" title="查看全部附图">+${more}</button>` : '')
    + (ed ? `<button class="np-x" data-nrm="${mid}" title="移除附件">${icon('x')}</button>`
      : more ? '' : m.t === 'video' ? `<button class="np-p" data-nv="${mid}" data-id="${id}" title="播放">${icon('play')}</button>${m.dur ? `<time>${fmtLen(m.dur)}</time>` : ''}` : '')
    + (ed || more ? '' : `<button class="np-z" data-nz="${mid}" data-id="${id}" title="查看大图" data-why="${esc(m.name || '')}">${icon('fit')}</button>`) + '</div>';
}
function picsHTML(c, P, ed) {
  const n = P.length, all = ed && n > 4, show = all ? P : P.slice(0, 4), st = all ? '' : `aspect-ratio:${mediaBox(P).toFixed(3)}${n === 2 ? `;grid-template-columns:${ratioOf(P[0]).toFixed(2)}fr ${ratioOf(P[1]).toFixed(2)}fr` : ''}`;
  return `<div class="np-g ${all ? 'n9' : 'n' + Math.min(n, 4)}"${st ? ` style="${st}"` : ''}>${show.map((m, i) => tileHTML(c, m, ed, !all && i === 3 && n > 4 ? n - 4 : 0)).join('')}</div>`;
}
/* 音频和其他文件：一个一行 */
function rowHTML2(c, m, ed) {
  const k = `${B.id}/${c.id}/${m.id}`, id = esc(c.id), mid = esc(m.id), name = esc(fileName(m.name || '未命名', 26)), x = ed ? `<button class="mini" data-nrm="${mid}" title="移除附件">${icon('x')}</button>` : `<button class="mini" data-ndl="${mid}" data-id="${id}" title="下载">${icon('dl')}</button>`;
  if (m.t === 'audio') { const on = AUD && AUD.k === k; return `<div class="np-f np-a${on && !AUD.el.paused ? ' on' : ''}" data-ak="${esc(k)}"><button class="np-pl" data-na="${mid}" data-id="${id}" title="播放、暂停">${icon(on && !AUD.el.paused ? 'pause' : 'play')}</button><span><b title="${esc(m.name || '')}">${name}</b><button class="np-bar" data-nseek="${mid}" data-id="${id}" title="调整播放位置"><i style="width:${on ? audAt() : 0}%"></i></button></span><time>${audTime(on, m)}</time>${x}</div>`; }
  return `<div class="np-f${ed ? '' : ' go'}"${ed ? '' : ` data-nf="${mid}" data-id="${id}" role="button" tabindex="0"`}>${fileIcon(m.name || '')}<span><b title="${esc(m.name || '')}" data-why="${ed ? '' : '点击打开'}">${name}</b><small>${[extOf(m.name).toUpperCase(), fmtSize(m.size)].filter(Boolean).join(' · ') || '文件'}</small></span>${x}</div>`;
}
const mediaHTML = (c, A, ed) => { const P = A.filter(isPic), R = A.filter(m => !isPic(m)); return (P.length ? picsHTML(c, P, ed) : '') + (R.length ? `<div class="np-fs">${R.map(m => rowHTML2(c, m, ed)).join('')}</div>` : ''); };
/* 清单的勾直接能点：第几个勾对着原文里的第几行，靠数出来 */
const CK = /^((?:\s|>)*(?:[-*+]|\d{1,9}[.)])\s+\[)([ xX])(\]\s+\S)/;
function ckLines(s) { const L = String(s || '').replace(/\r\n?/g, '\n').split('\n'), at = []; let f = ''; L.forEach((l, i) => { const m = l.match(/^[\s>]*(`{3,}|~{3,})/); if (f) { if (m && m[1].startsWith(f)) f = ''; return; } if (m) { f = m[1]; return; } if (CK.test(l)) at.push(i); }); return { L, at }; }
const tickable = (h, c) => { let n = 0; return h.replace(/<li class="ck( on)?"><svg[\s\S]*?<\/svg>/g, (_, on) => `<li class="ck${on || ''}"><button class="np-ck" data-ck="${n++}" data-id="${esc(c.id)}" role="checkbox" aria-checked="${!!on}"${live() ? '' : ' disabled'} title="${on ? '标记为未完成' : '标记为已完成'}">${on ? solid('done') : icon('plan')}</button>`); };
const noteRows = (s, w) => String(s || '').split('\n').reduce((n, l) => n + Math.max(l.trim() ? 1 : 0.4, Math.ceil([...mdPlain(l)].reduce((a, x) => a + (x > '~' ? 1 : 0.55), 0) * 14.5 / Math.max(90, w - 30))), 0);
function noteText(c) {
  const key = `t:${c.id}:text`, tall = noteRows(c.text, noteW(c)) > 18, open = !!B.open[key];
  return `<div class="np-tx" data-f="text"><div class="md${tall && !open ? ' np-cut' : ''}">${tickable(md(c.text), c)}</div>${tall ? `<button class="lnk fx" data-fold="${key}">${open ? icon('upc') + '收起' : '展开全文' + icon('down')}</button>` : ''}</div>`;
}
/* 谁会读到。读过的头像是彩色的，没读到的是灰的 */
const noteFoot = c => { const ok = c.ack ? c.ack.by : []; return `<div class="np-ft reads">${readersOf(c).map(a => av(a, true, ok.includes(a) ? '' : 'off')).join('')}${c.ack && c.ack.text ? `<span>${esc(c.ack.text)}</span>` : ''}<span class="hd-r">${lkHTML(c)}</span></div>`; };
function noteHTML(c) {
  const on = live(), A = c.media || [], P = notePics(c), s = (c.text || '').trim(), more = impactHTML(c) + tellHTML(c) + waitRow(c), kept = keptHTML(c), pic = P.length > 0 && P.length === A.length && !s && !more && !kept, ts = openOnly(threadsOf(V, c.id)), n = msgCount(ts), lead = mdPlain(s) || (P.length ? '' : c.title || '');
  if (VID) queueMicrotask(seatVideo);
  return `<div class="cbar">${n || on ? `<button class="cb${n ? ' has' : ''}${ts.some(isUnread) ? ' new' : ''}" data-act="thread" data-whole="1" data-id="${c.id}" title="评论">${icon('comment')}${n || ''}</button>` : ''}${on ? `<button class="cb" data-act="edit" data-id="${c.id}" title="编辑">${icon('edit')}</button>` : ''}</div>`
    + `<div class="np${pic ? ' pic' : ''}${P.length ? ' im' : ''}${toneCls(c.tone)}">${mediaHTML(c, A)}${lead ? `<p class="np-far">${esc(shortT(firstSay(lead)[0], 72))}</p>` : ''}${kept}${s ? noteText(c) : ''}${more}${noteFoot(c)}</div>` + (P.length ? '' : `<div class="far-ic">${solid('note')}</div>`);
}
/* 便签转成的任务、贴了便签的卡：附件缩成一条小图 */
const stripHTML = c => { const A = c.media || []; return A.length ? `<div class="np-s detail">${A.slice(0, 5).map((m, i) => i === 4 && A.length > 5 ? `<button data-nz="${esc(m.id)}" data-id="${c.id}" title="查看全部附件">+${A.length - 4}</button>` : isPic(m) ? `<button class="np-t" data-nz="${esc(m.id)}" data-id="${c.id}" title="${esc(m.name || '')}" data-why="查看大图">${picTag(m)}${m.t === 'video' ? icon('play') : ''}</button>` : `<button data-nf="${esc(m.id)}" data-id="${c.id}" title="${esc(m.name || '')}" data-why="打开文件">${m.t === 'audio' ? icon('MusicNote') : fileIcon(m.name || '')}</button>`).join('')}</div>` : ''; };

/* 右侧“详情”里的整张：附件全部列出，字不折叠 */
function noteFull(c) { const v = VID, A = c.media || []; VID = null; try { return (A.length ? `<div class="np-dt">${mediaHTML(c, A)}</div>` : '') + ((c.text || '').trim() ? `<div class="md">${md(c.text)}</div>` : ''); } finally { VID = v; } }

/* ---------- 改：就地写字，附件和颜色先攒着，写完一起存，撤销也是一次撤完 ---------- */
const NOTE_PH = '输入内容，支持 Markdown\n可粘贴或拖入图片、文件';
function noteEditHTML(c) {
  const E = EDIT, mod = /Mac|iP/.test(navigator.platform || '') ? '⌘' : 'Ctrl+';
  return `<div class="np ed${toneCls(E.tone)}"><div class="np-med">${mediaHTML(c, E.media, true)}</div><label class="ef np-tx"><textarea rows="1" class="area" data-ef="text" placeholder="${E.media.length ? '添加说明，支持 Markdown' : NOTE_PH}" style="max-height:${noteTall()}">${esc(E.orig.text)}</textarea></label>${c.id === 'new' ? '<div class="np-ft reads"></div>' : noteFoot(c)}</div>`
    + `<div class="np-tb"><button data-ned="pick" title="添加图片或文件" data-why="也可直接粘贴或拖入">${icon('Image')}${word('图片')}</button><button data-ned="todo" title="清单" data-why="将所选行设为待办项">${icon('task')}${word('清单')}</button><span class="np-tn">${N_TONES.map(([k, t]) => `<button data-ned="tone" data-v="${k}" class="${toneCls(k).trim()}${(E.tone || '') === k ? ' on' : ''}" title="${t}"><i></i></button>`).join('')}</span><button class="ok" data-ed="save" title="完成 ${mod}↵">${icon('check')}${word('完成')}</button></div>`;
}
/* 写长了，便签下沿和工具条跑到屏幕外：镜头跟着往上让一点。字太多时在框里滚，工具条始终够得着 */
function seeEdit() {
  const id = EDIT && EDIT.kind === 'note' && EDIT.id, el = id && EL[id], tb = el && $('.np-tb', el), v = id && (VIS[id] || POS[id]); if (!tb || !v) return; const r = vpRect(), cam = camAnim && !camAnim.wall ? camAnim.t : CAM, z = cam.z, top = cam.y + v.y * z, low = top + (el.offsetHeight + 11) * z + tb.offsetHeight - (r.height - (NARROW() ? 74 : 86)), up = Math.min(low, top - 16);
  if (up > 0) { cam.y -= up; if (cam === CAM) applyCam(true); } const x = cam.x + v.x * z; tb.style.left = ((clamp(x, 8, Math.max(8, r.width - tb.offsetWidth - 8)) - x) / z).toFixed(1) + 'px';
}
const NARROW = () => vpRect().width < 640, noteTall = () => Math.max(230, Math.round((vpRect().height - 210) / Math.max(CAM.z, 0.85))) + 'px';
/* 正写着，图多了或少了：没定过宽度的，跟着图换宽度，写完就不用再变 */
function refitEdit() { const c = EDIT.id === 'new' ? NEW.card : S.cards[EDIT.id]; if (c && c.free && !c.w && EDIT.media.some(isPic)) { EDIT.w = noteW({ ...c, id: '', text: 'x', media: EDIT.media }); needSync = true; } }
/* 附件或颜色变了，只换那一块，正在写的字和光标不动 */
function paintNoteEdit() {
  const el = EDIT && EL[EDIT.id], c = EDIT && (EDIT.id === 'new' ? NEW && NEW.card : S.cards[EDIT.id]); if (!el || !c || !$('.np.ed', el)) return;
  $('.np-med', el).innerHTML = mediaHTML(c, EDIT.media, true); $('.np', el).className = 'np ed' + toneCls(EDIT.tone); $('textarea', el).placeholder = EDIT.media.length ? '添加说明，支持 Markdown' : NOTE_PH;
  $$('.np-tn button', el).forEach(b => b.classList.toggle('on', b.dataset.v === (EDIT.tone || ''))); sizeEdit(); seeEdit();
}
const NED = { pick: () => pickMedia({ id: EDIT.id }), todo: () => { const t = $('textarea', EL[EDIT.id]); t.focus({ preventScroll: true }); listLines(t); }, tone: b => { EDIT.tone = b.dataset.v; paintNoteEdit(); } };
function finishNote(E, c, text) {
  const A = E.media, tone = E.tone || null, empty = !text && !A.length, nm = noteNames(text, A);
  if (E.id === 'new') {
    if (empty) return; const { v, hist, title, ...base } = c, id = uid('u'), card = { ...base, id, text, ...nm, ...(A.length ? { media: A } : {}), ...(tone ? { tone } : {}), edited: { at: Date.now(), fields: ['new'] } }; if (card.free && !notePics(card).length && noteW({ ...card }) !== E.w) card.w = E.w;   // 刚才写的时候多宽，存下来还是多宽；有图的听图的
    for (const m of [EL, VIS, HGT, HN, POS]) if (m.new) { m[id] = m.new; delete m.new; } if (EL[id]) EL[id].dataset.id = id;   // 接着用写字的那张，不再冒一次
    emit({ type: 'place', by: 'user', card, pos: null }); let snap = null; E.done = id; SEL = id;
    did('新建便签', () => { snap = snapshot(id); emit({ type: 'remove', by: 'user', id }); }, () => emit({ type: 'restore', by: 'user', ...snap })); return;
  }
  E.done = E.id; if (empty) { removeCard(E.id); return; } const p = {};
  if (text !== (c.text || '').trim()) p.text = text; if (!same(A, c.media || [])) p.media = A; if (tone !== (c.tone || null)) p.tone = tone; if (!Object.keys(p).length) return;
  if ((c.title || '') !== nm.title) p.title = nm.title; if ('text' in p || 'media' in p) p.short = nm.short; if (c.free && !c.w && !A.some(isPic) && noteW({ ...c, ...p, id: '' }) !== E.w) p.w = E.w;
  userEdit(E.id, p, 'text' in p ? '修改便签' : 'media' in p ? '修改附件' : '更改颜色');
}
function noteTone(id, tone) { const t = N_TONES.some(x => x[0] === tone) ? tone : ''; if (EDIT && EDIT.id === id) { EDIT.tone = t; paintNoteEdit(); return; } const c = S.cards[id]; if (!c || c.kind !== 'note' || !live() || (c.tone || '') === t) return; userEdit(id, { tone: t || null }, '更改颜色'); }
function noteCheck(id, n) {
  const c = S.cards[id]; if (!c || !live()) return; const { L, at } = ckLines(c.text), i = at[n]; if (i === undefined) return; let on;
  L[i] = L[i].replace(CK, (_, a, x, z) => { on = x === ' '; return a + (on ? 'x' : ' ') + z; }); userEdit(id, { text: L.join('\n') }, on ? '勾选清单' : '取消勾选');
}

/* ---------- 写字时的几个快捷键 ---------- */
const typeIn = (t, s) => { if (s ? !document.execCommand('insertText', false, s) : t.selectionStart < t.selectionEnd && !document.execCommand('delete')) { t.setRangeText(s, t.selectionStart, t.selectionEnd, 'end'); t.dispatchEvent(new Event('input', { bubbles: true })); } };   // 走系统的输入，⌘Z 才退得回去
function wrapSel(t, q) {
  const { value: v, selectionStart: a, selectionEnd: b } = t, n = q.length, s = v.slice(a, b), out = v.slice(a - n, a) === q && v.slice(b, b + n) === q && !(q === '*' && v[a - 2] === '*' && v[a - 3] !== '*');
  if (out) { t.setSelectionRange(a - n, b + n); typeIn(t, s); t.setSelectionRange(a - n, b - n); return; }
  if (!s && v.slice(b, b + n) === q && v.slice(v.lastIndexOf('\n', a - 1) + 1, a).split(q).length % 2 === 0) { t.setSelectionRange(b + n, b + n); return; }   // 光标就在收尾的记号前面：跳出去，接着写普通字
  if (s.length > 2 * n && s.startsWith(q) && s.endsWith(q) && !(q === '*' && s[1] === '*' && s[2] !== '*')) { typeIn(t, s.slice(n, -n)); t.setSelectionRange(a, b - 2 * n); return; }
  typeIn(t, q + s + q); t.setSelectionRange(a + n, b + n);
}
const LI = /^(\s*)(?:([-*+])|(\d{1,9})([.)]))(\s+)(\[[ xX]\]\s+)?/, lineAt = t => { const a = t.value.lastIndexOf('\n', t.selectionStart - 1) + 1, z = t.value.indexOf('\n', t.selectionEnd); return [a, z < 0 ? t.value.length : z]; };
/* 选中的几行变成清单；已经都是清单就变回普通文字 */
function listLines(t) {
  const [a, z] = lineAt(t), L = t.value.slice(a, z).split('\n'), all = L.every(l => !l.trim() || CK.test(l + 'x')), to = L.map(l => all ? l.replace(LI, '$1') : !l.trim() && L.length > 1 ? l : CK.test(l + 'x') ? l : l.replace(LI, '$1').replace(/^(\s*)/, '$1- [ ] ')).join('\n');
  t.setSelectionRange(a, z); typeIn(t, to); t.setSelectionRange(a + to.length, a + to.length);
}
function noteKey(e) {
  const t = e.target, mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase(), hit = f => { e.preventDefault(); f(); return true; };
  if (k === 'escape') { e.stopPropagation(); return hit(commitEdit); }   // 写下的字留着；不想要就 ⌘Z
  if (mod && !e.altKey && !e.shiftKey && (k === 'b' || k === 'i')) return hit(() => wrapSel(t, k === 'b' ? '**' : '*'));
  if (k === 'tab') { const [a] = lineAt(t), l = t.value.slice(a), p = t.selectionStart; if (!LI.test(l)) return false; return hit(() => { if (e.shiftKey) { const n = l.match(/^ {0,2}/)[0].length; if (!n) return; t.setSelectionRange(a, a + n); typeIn(t, ''); t.setSelectionRange(p - n, p - n); } else { t.setSelectionRange(a, a); typeIn(t, '  '); t.setSelectionRange(p + 2, p + 2); } }); }
  if (k === 'enter' && !mod && !e.shiftKey && t.selectionStart === t.selectionEnd) {
    const [a] = lineAt(t), p = t.selectionStart, l = t.value.slice(a, p), m = l.match(LI), q = !m && l.match(/^(\s*>\s?)+/); if (!m && !q) return false; const head = m ? m[0] : q[0];
    if (l.trim() === head.trim()) return hit(() => { t.setSelectionRange(a, p); typeIn(t, ''); });   // 空着的一项再回车：列表到此为止
    if (p < a + head.length) return false; return hit(() => typeIn(t, '\n' + (m ? m[1] + (m[2] || +m[3] + 1 + m[4]) + m[5] + (m[6] ? '[ ] ' : '') : head)));
  }
  return false;
}
/* 行首打“[] ”就是一条待办 */
document.addEventListener('input', e => { const t = e.target; if (!EDIT || EDIT.kind !== 'note' || t.tagName !== 'TEXTAREA' || !t.closest('.np')) return; const p = t.selectionStart, [a] = lineAt(t); if (e.data === ' ' && /^\s*\[ ?\] $/.test(t.value.slice(a, p))) { t.setSelectionRange(a, p); typeIn(t, '- [ ] '); return; } requestAnimationFrame(seeEdit); });
/* 字多到框里要滚的时候，滚轮先归它；滚到头了再动白板 */
addEventListener('wheel', e => { const t = !NV && !e.ctrlKey && !e.metaKey && e.target.closest && e.target.closest('.np.ed textarea'); if (t && t.scrollHeight > t.clientHeight + 2 && (e.deltaY < 0 ? t.scrollTop > 0 : t.scrollTop + t.clientHeight < t.scrollHeight - 1)) e.stopImmediatePropagation(); }, { capture: true, passive: true });

/* ---------- 附件存在哪 ---------- */
const MURL = new Map(), MGET = new Map(), MSEEN = new Set();   // 引用 → 能放进 src 的地址，'' 是正在取，null 是取不到；正在取的那些；已经画出来过的
let MDB = null;
const openMDB = () => MDB || (MDB = new Promise((ok, no) => { let r; try { r = indexedDB.open('agent-board-media', 1); } catch (e) { no(e); return; } r.onupgradeneeded = () => r.result.createObjectStore('m'); r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); MDB = null; }; ok(r.result); }; r.onerror = () => no(r.error); }).catch(e => { MDB = null; throw e; }));
const mdb = (mode, fn) => openMDB().then(d => new Promise((ok, no) => { const t = d.transaction('m', mode), q = fn(t.objectStore('m')); t.oncomplete = () => ok(q && q.result); t.onabort = t.onerror = () => no(t.error || (q && q.error) || new Error('abort')); }));
function pullRef(ref, key) { MURL.set(ref, ''); const p = mdb('readonly', s => s.get(key)).then(x => x && x.b ? URL.createObjectURL(x.b) : null, () => null).then(u => { MURL.set(ref, u); MGET.delete(ref); fillRef(ref, u); return u; }); MGET.set(ref, p); return p; }
/* 引用换成地址。存在浏览器里的要等一下，取到了自己补进画面上的图 */
function refURL(ref) {
  const i = String(ref || '').indexOf(':'); if (i < 1) return null; const k = ref.slice(0, i), v = ref.slice(i + 1);
  if (k === 'asset') return '/_blob/' + encodeURIComponent(v); if (k === 'srv') return LIVE ? lvMediaURL(ref) : ranPic(ref); if (k === 'demo') return demoPic(v); if (k !== 'idb') return null;
  if (!MURL.has(ref)) pullRef(ref, v); return MURL.get(ref);
}
const urlOf = async ref => { const u = refURL(ref); return u === '' ? MGET.get(ref) : u; };
const mediaURL = (m, small) => refURL(small && m.pre || m.src) || '';
function fillRef(ref, u) { for (const im of document.querySelectorAll('[data-ref]')) if (im.dataset.ref === ref) { if (u) im.src = u; else { const t = im.closest('.np-t'); if (t) t.classList.add('gone'); } } }
document.addEventListener('load', e => { const t = e.target; if (t && t.dataset && t.dataset.ref) { MSEEN.add(t.dataset.ref); t.classList.remove('wait'); } }, true);
const dropURL = ref => { const u = MURL.get(ref); if (u) URL.revokeObjectURL(u); MURL.delete(ref); };
const ranPic = ref => { if (typeof RANS !== 'undefined') for (const k in RANS) { const u = (RANS[k].pics || {})[ref]; if (u) return u; } return null; };   // 导进演示页的真实记录，图是一起带过来的
const demoPic = n => { const k = 'demo:' + n; if (!MURL.has(k)) { const f = typeof DEMO_PIC !== 'undefined' && DEMO_PIC[n]; MURL.set(k, f ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(f()) : null); } return MURL.get(k); };
const blobOf = async m => { if (/^idb:/.test(m.src)) { const x = await mdb('readonly', s => s.get(m.src.slice(4))); if (!x) throw new Error('none'); return x.b; } const r = await fetch(await urlOf(m.src)); if (!r.ok) throw new Error(r.status); return r.blob(); };
document.addEventListener('error', e => { const t = e.target; if (t && t.dataset && t.dataset.ref && t.getAttribute('src')) { const p = t.closest('.np-t'); if (p) p.classList.add('gone'); } }, true);
/* 真服务交给服务，magpie 交给附件库，其余存在浏览器里。附件库用不了就退一步，再不行就说明白 */
const ASSETS = 'agent-board/assets';
async function storeOne(blob, info) {
  let why = null; if (HOSTED) { const A = await claude.use('assets').catch(() => null); if (A) { try { if (blob.size > 20971520) throw nope('too_large'); const a = await A.upload(blob.type ? blob : new Blob([blob], { type: info.type })); if (!a || !a.id) throw nope('store_unavailable'); put(ASSETS, [...(get(ASSETS) || []), a.id]); return { src: 'asset:' + a.id }; } catch (e) { why = e; } } }
  const key = uid('f'); try { await mdb('readwrite', s => { s.put({ b: blob, t: Date.now(), n: info.name }, key); }); } catch (e) { throw why || (e && /Quota/.test(e.name || '') ? e : nope('nostore')); }
  MURL.set('idb:' + key, URL.createObjectURL(blob)); return { src: 'idb:' + key };
}
async function putMedia(blob, info = {}) {
  if (LIVE) return lvPutMedia(blob, { ...info, pre: info.pre || undefined });   // 没给预览的，服务那边自己看要不要
  const { pre, ...o } = info, r = await storeOne(blob, o); if (pre) { try { r.pre = (await storeOne(pre, { ...o, name: o.name.replace(/(\.[^.]*)?$/, '-预览.' + (extOf('.' + pre.type.split('/')[1]) || 'webp')), type: pre.type, w: pre.w, h: pre.h })).src; } catch (e) { /* 预览存不下，就用原图 */ } } return { src: r.src, ...(r.pre ? { pre: r.pre } : {}) };
}
/* 没有哪块看板还用着的附件，清掉。day 之内新加的先留着，另一个窗口可能刚放进来还没存 */
async function mediaSweep(day = 0) {
  if (LIVE) return; const used = new Set(), now = Date.now(), all = [...Object.values(BOARDS), ...Object.values(SHELF).map(x => x.b)]; for (const b of all) for (const m of JSON.stringify(b === B ? LOG : b.LOG).matchAll(/"(?:src|pre)":"((?:idb|asset):[^"]+)"/g)) used.add(m[1]);
  try { const gone = []; await mdb('readwrite', s => { const q = s.openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return; if (!used.has('idb:' + c.key) && now - (c.value.t || 0) >= day) { gone.push('idb:' + c.key); c.delete(); } c.continue(); }; }); gone.forEach(dropURL); } catch (e) { /* 这里没有浏览器存储 */ }
  if (HOSTED && !day) { try { const mine = get(ASSETS) || [], A = mine.length && await claude.use('assets'); if (A) { const left = []; for (const id of mine) if (used.has('asset:' + id)) left.push(id); else await A.delete(id).catch(() => left.push(id)); put(ASSETS, left); } } catch (e) { /* 下次再清 */ } }
}

/* ---------- 放进来之前：认出是什么，量好大小，大图另备一张小的 ---------- */
const M_TOP = LIVE ? 200e6 : 100e6, M_FAT = 12e6, M_PRE = 1600, M_LONG = 4096;   // 单个文件上限；演示页里超过这么大先压一压；预览的最长边，压过以后的最长边
const loadURL = u => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok({ im, w: im.naturalWidth, h: im.naturalHeight }); im.onerror = () => no(new Error('decode')); im.src = u; });
const loadPic = async blob => { const u = URL.createObjectURL(blob), off = () => URL.revokeObjectURL(u); try { return { ...await loadURL(u), off }; } catch (e) { off(); throw e; } };
async function shrink(im, w, h, max, q) {
  const k = Math.min(1, max / Math.max(w, h)), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
  if (im.arrayBuffer) { try { im = await createImageBitmap(im, { resizeWidth: cv.width, resizeHeight: cv.height, resizeQuality: 'high' }); } catch (e) { im = (await loadPic(im)).im; } }   // 解码和缩小都在后台做，几千万像素的图也不卡住页面
  const x = cv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, cv.width, cv.height); if (im.close) im.close();
  /* Safari 不会写 webp；JPEG 没有透明，先垫白底 */
  let b = await new Promise(r => cv.toBlob(r, 'image/webp', q)); if (!b || b.type !== 'image/webp') { x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); b = await new Promise(r => cv.toBlob(r, 'image/jpeg', q)); } if (b) { b.w = cv.width; b.h = cv.height; } return b;
}
/* 视频：量尺寸和时长，截一帧当封面。音频只量时长 */
const probeClip = (blob, kind) => new Promise(ok => {
  const u = URL.createObjectURL(blob), v = document.createElement(kind); let over = false; const end = r => { if (over) return; over = true; clearTimeout(tm); URL.revokeObjectURL(u); v.removeAttribute('src'); v.load(); ok(r); }, dur = () => isFinite(v.duration) ? +v.duration.toFixed(1) : 0, tm = setTimeout(() => end(v.readyState ? { w: v.videoWidth, h: v.videoHeight, dur: dur() } : null), 8000);
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.onerror = () => end(null); if (kind === 'audio') v.onloadedmetadata = () => end({ dur: dur() });
  else { v.onloadeddata = () => { v.currentTime = Math.min(0.1, (dur() || 1) / 2); }; v.onseeked = async () => { let pre = null; try { pre = v.videoWidth ? await shrink(v, v.videoWidth, v.videoHeight, M_PRE, 0.82) : null; } catch (e) { /* 截不到就没有封面 */ } end({ w: v.videoWidth, h: v.videoHeight, dur: dur(), pre }); }; } v.src = u;
});
const nope = (code, more) => Object.assign(new Error(code), { code, more });
async function readyMedia(f) {
  const name = String(f.name || '').replace(/[\r\n\t]/g, ' ').trim().slice(-120) || '附件', type = f.type || '', m = { id: uid('m'), t: mediaKind(type, name), name, type, size: f.size }; let blob = f, pre = null;
  if (!f.size) throw nope('empty'); if (f.size > M_TOP) throw nope('big', fmtSize(f.size));
  if (m.t === 'image') {
    const p = await loadPic(f).catch(() => null); if (!p) { m.t = 'file'; m.odd = 1; } else {
      const line = /svg/.test(type) || extOf(name) === 'svg'; m.w = p.w || 640; m.h = p.h || 480; const L = Math.max(m.w, m.h);
      if (!line && !LIVE && f.size > M_FAT) { const s = await shrink(f, m.w, m.h, M_LONG, 0.9); if (s && s.size < f.size) { blob = s; m.w = s.w; m.h = s.h; m.size = s.size; m.type = s.type; m.name = name.replace(/(\.[^.]*)?$/, s.type === 'image/webp' ? '.webp' : '.jpg'); } }
      if (!line && L > M_PRE) pre = await shrink(blob, m.w, m.h, M_PRE, 0.82); p.off();
    }
  } else if (m.t === 'video' || m.t === 'audio') { const p = await probeClip(f, m.t); if (!p) { m.t = 'file'; m.odd = 1; } else { if (p.dur) m.dur = p.dur; if (p.w) { m.w = p.w; m.h = p.h; } pre = p.pre || null; } }
  return { m, blob, pre };
}
const WHY_NOT = { empty: '为空文件', folder: '为文件夹，暂不支持', big: `超过 ${M_TOP / 1e6} MB 上限`, too_large: '超过 20 MB 上限', unsupported_type: '的格式不受支持', quota_or_state: '无法保存，附件空间已满', store_unavailable: '无法保存，附件库暂不可用', QuotaExceededError: '无法保存，浏览器存储空间不足', nostore: '无法保存，当前环境不提供附件存储' };
const whyNot = (e, f) => { const w = WHY_NOT[e && e.code] || WHY_NOT[e && e.name]; return LIVE && !w && e && /[\u4e00-\u9fff]/.test(e.message || '') ? `“${fileName(f.name || '附件', 26)}”：${e.message}` : `“${fileName(f.name || '附件', 26)}”${w || '读取失败'}，未添加`; };

/* ---------- 放进来 ---------- */
const spotNow = () => { const r = vpRect(), p = PTR || { x: r.width / 2, y: r.height * 0.44 }; return { x: (p.x - CAM.x) / CAM.z, y: (p.y - CAM.y) / CAM.z }; };
/* 存大文件要一会儿，先在落点上占个位置 */
function holdSpot(b, o, n) {
  const el = document.createElement('div'); el.className = 'np-w'; el.innerHTML = `${icon('load', 'spin')}<span>正在添加${n > 1 ? ` ${n} 个附件` : ''}…</span>`; const card = o.id && b === B && EL[o.id];
  const tm = setTimeout(() => { if (card && card.isConnected) { el.classList.add('in'); card.append(el); } else if (o.x !== undefined) { el.style.transform = `translate(${o.x - 100}px,${o.y - 60}px)`; b.dom.cards.append(el); } }, 140); return () => { clearTimeout(tm); el.remove(); };
}
/* 新贴一张。at 是指针在看板上的位置，便签的中间落在那里 */
function stickNew(o, at, label) {
  const id = uid('u'), A = o.media || [], c = { kind: 'note', free: true, text: o.text || '', ...(A.length ? { media: A } : {}), ...(o.w ? { w: o.w } : {}), ...(o.tone ? { tone: o.tone } : {}) }, w = noteW({ ...c }), P = A.filter(isPic), h = P.length ? w / mediaBox(P) : 90, x = Math.round(at.x - w / 2), y = Math.round(at.y - Math.min(h / 2, 220)), a = readerAt(at.x, at.y);
  emit({ type: 'place', by: 'user', card: { id, ...c, x, y, z: Date.now(), ...noteNames(c.text, A), agent: a, edited: { at: Date.now(), fields: ['new'] } } }); let snap = null;
  did(label, () => { snap = snapshot(id); emit({ type: 'remove', by: 'user', id }); }, () => emit({ type: 'restore', by: 'user', ...snap })); if (!BG) { SEL = id; scheduleRender(); } return id;
}
/* 把文件放进便签。给了 id 就加进那张；没给就在 x、y（指针在看板上的位置）新贴一张 */
async function addMedia(files, o = {}) {
  const b = o.b || B, F = [...files].slice(0, 30), E = EDIT && EDIT.kind === 'note' && o.id === EDIT.id && b === B ? EDIT : null; if (!F.length) return null; if (!E && HIST !== null) { say('回放期间无法编辑'); return null; }
  const at = o.x !== undefined ? { x: o.x, y: o.y } : spotNow(), done = holdSpot(b, o.id ? { id: o.id } : at, F.length), out = [], bad = []; let odd = '';
  for (const f of F) { try { if (f.folder) throw nope('folder'); const p = await readyMedia(f), r = await putMedia(p.blob, { name: p.m.name, type: p.m.type || 'application/octet-stream', w: p.m.w, h: p.m.h, pre: p.pre, b: b.id }); if (!r.pre) delete r.pre; if (p.m.odd) { const q = r.pre && await loadURL(refURL(r.pre)).catch(() => null); if (q) Object.assign(p.m, { t: 'image', w: q.w, h: q.h }); else odd = odd || `“${fileName(p.m.name, 26)}”无法预览，已作为文件添加`; delete p.m.odd; } out.push({ ...p.m, ...r }); } catch (e) { if (!(e && e.stop)) bad.push(whyNot(e, f)); } }
  done(); if (bad.length) say(bad[0] + (bad.length > 1 ? `。另有 ${bad.length - 1} 个附件未添加` : '')); else if (odd) say(odd); if (!out.length) return null;
  if (E && EDIT === E) { E.media = [...E.media, ...out]; refitEdit(); paintNoteEdit(); return E.id; }
  return inBoard(b, () => { const id = E ? E.done : o.id, c = id && S.cards[id]; if (!c || c.kind !== 'note') return stickNew({ media: out }, at, '添加附件'); const A = [...(c.media || []), ...out], nm = noteNames(c.text, A); userEdit(id, { media: A, ...((c.title || '') !== nm.title ? { title: nm.title } : {}), short: nm.short }, '添加附件'); return id; });
}
/* 从剪贴板认文件：截图没有像样的名字，按时间起一个 */
const shotName = f => { const d = new Date(), n = `图片 ${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}.${pad2(d.getMinutes())}.${pad2(d.getSeconds())}`; return /^(image|粘贴的图片)\.\w+$/i.test(f.name || 'image.png') && /^image\//.test(f.type) ? new File([f], `${n}.${f.type.split('/')[1].replace(/\+.*/, '').replace('jpeg', 'jpg')}`, { type: f.type }) : f; };
/* 表格软件和文档复制出来的，既有字又有一张截图：要的是字。网页上复制的图，那段 HTML 里只有一个 <img> */
function clipOf(dt) {
  const F = [...dt.files].map(shotName), html = dt.getData('text/html'), text = dt.getData('text/plain'), said = html ? new DOMParser().parseFromString(html, 'text/html').body.textContent.trim() : '';
  return F.length && !(said && text.trim()) ? { files: F } : { text: (html && htmlMd(html)) || tabMd(text) || text.replace(/\r\n?/g, '\n').trim() };
}
/* 选中一张便签 ⌘C 或 ⌘X，再 ⌘V 就是另一张，换一块看板也行。剪贴板里的东西可能是别处来的，只认得出的字段才收 */
const N_CLIP = 'application/x-board-note', refOk = r => typeof r === 'string' && /^(idb|asset|srv|demo):[\w.-]+$/.test(r);
const cleanMedia = A => (Array.isArray(A) ? A : []).slice(0, 60).filter(m => m && refOk(m.src)).map(m => ({ id: uid('m'), t: M_ZH[m.t] ? m.t : 'file', name: String(m.name || '附件').slice(0, 120), type: String(m.type || '').slice(0, 80), size: +m.size || 0, ...(+m.w > 0 && +m.h > 0 ? { w: +m.w, h: +m.h } : {}), ...(+m.dur > 0 ? { dur: +m.dur } : {}), src: m.src, ...(refOk(m.pre) ? { pre: m.pre } : {}) }));
function noteCopy(e) {
  const c = SEL && MODE === 'board' && !LENS && !NV && V.cards[SEL]; if (!c || c.kind !== 'note' || isTyping() || String(getSelection()) || !e.clipboardData) return;
  e.preventDefault(); e.clipboardData.setData(N_CLIP, JSON.stringify({ text: c.text, media: c.media, tone: c.tone, w: c.w })); e.clipboardData.setData('text/plain', c.text || mediaSay(c.media)); if (e.type === 'cut' && live()) removeCard(c.id); else say('已复制便签');
}
/* 白板上直接 ⌘V：有图就贴图，有字就贴字，都在鼠标那里。正在写便签，图加进这张；光标在别的输入框里，不抢 */
function notePaste(e) {
  if (e.defaultPrevented || !STARTED || NV || !e.clipboardData || !$('#intro').hidden) return; const t = document.activeElement, own = EDIT && EDIT.kind === 'note' && EL[EDIT.id] && EL[EDIT.id].contains(t); if (isTyping() && !own) return;
  const c = clipOf(e.clipboardData); if (!c.files && !c.text) return;
  if (own) { if (c.files) { e.preventDefault(); addMedia(c.files, { id: EDIT.id }); } else if (t.tagName === 'TEXTAREA' && c.text !== e.clipboardData.getData('text/plain').trim()) { e.preventDefault(); typeIn(t, c.text); } return; }
  if (HELP || LENS || SW) return; e.preventDefault(); if (MODE !== 'board') { say('请先打开一块看板，再粘贴'); return; } if (!live()) { say('回放期间无法编辑'); return; } if (EDIT) commitEdit(); closePop();
  const at = spotNow(); let n = null; try { n = JSON.parse(e.clipboardData.getData(N_CLIP) || 'null'); } catch (z) { /* 不是便签 */ }
  if (n && typeof n === 'object') { const A = cleanMedia(n.media), t = String(n.text || ''); if (A.length || t) { stickNew({ text: t, media: A, tone: toneCls(n.tone) ? n.tone : '', w: +n.w > 0 ? clamp(+n.w, 140, 960) : 0 }, at, '粘贴便签'); return; } }
  if (c.files) addMedia(c.files, at); else if (c.text.length > 8000) addMedia([new File([c.text], '粘贴的文字.txt', { type: 'text/plain' })], at).then(id => id && say('文字较长，已作为文件添加', true)); else { stickNew({ text: c.text }, at, '粘贴便签'); say('已粘贴为便签', true); }
}
/* 从网页、文档里复制的标题、列表、表格、链接，换成 Markdown；没有这些结构就用纯文字 */
function htmlMd(html) {
  const d = new DOMParser().parseFromString(html, 'text/html').body; d.querySelectorAll('style,script,meta,title,template').forEach(x => x.remove()); if (!d.querySelector('table,ul,ol,h1,h2,h3,h4,h5,h6,pre,blockquote,a[href^=http],strong,b,em,i,code')) return '';
  const BLK = /^(P|DIV|H[1-6]|UL|OL|LI|PRE|BLOCKQUOTE|TABLE|HR|SECTION|ARTICLE|HEADER|FOOTER|MAIN|FIGURE|FIGCAPTION|DL|DT|DD)$/, light = el => /font-weight:\s*(normal|[1-4]00)/.test(el.getAttribute('style') || '');
  const one = c => { if (c.nodeType === 3) return c.nodeValue.replace(/\s+/g, ' '); if (c.nodeType !== 1) return ''; const t = c.tagName, x = () => inl(c), put1 = q => { const v = x(), m = v.match(/^(\s*)([\s\S]*?)(\s*)$/); return m[2] && !m[2].includes('\n') ? m[1] + q + m[2] + q + m[3] : v; };
    if (t === 'BR') return '\n'; if (t === 'IMG') return ''; if (/^(B|STRONG)$/.test(t) && !light(c)) return put1('**'); if (/^(I|EM)$/.test(t)) return put1('*'); if (/^(S|DEL|STRIKE)$/.test(t)) return put1('~~'); if (t === 'CODE') return '`' + c.textContent.trim() + '`';
    if (t === 'A' && /^https?:/i.test(c.getAttribute('href') || '')) { const u = c.getAttribute('href').replace(/\s/g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29'), w = x().replace(/[[\]\n]/g, ' ').trim(); return w && w !== u ? `[${w}](${u})` : u; } return x(); };
  const inl = n => [...n.childNodes].map(one).join('');
  const blk = n => { const out = []; let run = ''; const flush = () => { const s = run.split('\n').map(l => l.trim()).join('\n').trim(); if (s) out.push(s); run = ''; };
    for (const c of n.childNodes) {
      const t = c.nodeType === 1 ? c.tagName : ''; if (!BLK.test(t)) { if (t && c.querySelector('p,div,ul,ol,table,h1,h2,h3,pre')) { flush(); out.push(...blk(c)); } else run += one(c); continue; } flush();
      if (/^H\d$/.test(t)) { const s = inl(c).replace(/\s*\n\s*/g, ' ').replace(/\*\*/g, '').trim(); if (s) out.push('#'.repeat(Math.min(4, +t[1])) + ' ' + s); } else if (t === 'HR') out.push('---'); else if (t === 'PRE') out.push('```\n' + c.textContent.replace(/\n+$/, '') + '\n```'); else if (t === 'BLOCKQUOTE') out.push(blk(c).join('\n\n').split('\n').map(l => '> ' + l).join('\n')); else if (t === 'TABLE') out.push(cells([...c.rows].map(r => [...r.cells].map(x => inl(x).replace(/\s*\n\s*/g, ' ').trim()))));
      else if (t === 'UL' || t === 'OL') { let i = +c.getAttribute('start') || 1; out.push([...c.children].filter(x => x.tagName === 'LI').map(li => { const box = li.querySelector('input[type=checkbox]'), p = (t === 'OL' ? i++ + '. ' : '- ') + (box ? `[${box.checked || box.hasAttribute('checked') ? 'x' : ' '}] ` : ''), s = blk(li).join('\n').split('\n'); return p + (s[0] || '') + s.slice(1).map(l => '\n' + ' '.repeat(t === 'OL' ? 3 : 2) + l).join(''); }).join('\n')); } else out.push(...blk(c));
    } flush(); return out; };
  return blk(d).filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}
const cells = R => { R = R.filter(r => r.some(x => x)); if (!R.length) return ''; const n = Math.max(...R.map(r => r.length)), row = r => '| ' + Array.from({ length: n }, (_, i) => String(r[i] || '').replace(/\|/g, '\\|')).join(' | ') + ' |'; return n < 2 ? R.map(r => r[0]).join('\n') : [row(R[0]), '|' + ' --- |'.repeat(n), ...R.slice(1).map(row)].join('\n'); };
const tabMd = t => { const L = String(t || '').replace(/\r\n?/g, '\n').trim().split('\n').map(l => l.split('\t')); return L.length > 1 && L[0].length > 1 && L.every(r => r.length === L[0].length) ? cells(L.map(r => r.map(x => x.trim()))) : ''; };

/* ---------- 从访达拖进来：先告诉你会放到哪 ---------- */
let NDROP = 0;
const hasFiles = e => { const T = e.dataTransfer ? [...e.dataTransfer.types] : []; return T.includes('Files') || (T.includes('text/uri-list') && !(e.target.closest && e.target.closest('input,textarea,[contenteditable=true]'))); };   // 文件，或者从别的网页拖来的链接
function dropAt(e) {
  if (!STARTED || NV || !$('#intro').hidden) return null; const el = document.elementFromPoint(e.clientX, e.clientY), v = el && el.closest('#viewport'); if (!v || HELP || LENS) return null; if (MODE !== 'board') return { no: '请先打开一块看板' }; if (!live()) return { no: '回放期间无法编辑' };
  if (el.closest('#zoombar, #timeline, #minimap, #palette, #away')) return null; const id = cardAt(e.clientX, e.clientY), c = id && (id === 'new' ? NEW && NEW.card : S.cards[id]); return c && c.kind === 'note' ? { id, t: '添加到此便签' } : { ...worldOf(e.clientX, e.clientY), t: '放置于此' };
}
function dropHint(a, e) {
  let h = $('#npd'); if (!a) { if (h) h.hidden = true; $$('.np-in').forEach(x => x.classList.remove('np-in')); return; } if (!h) { h = document.createElement('div'); h.id = 'npd'; document.body.append(h); }
  h.hidden = false; const n = e.dataTransfer.items ? e.dataTransfer.items.length : 0; setHTML(h, `<span>${icon(a.no ? 'info' : a.id ? 'note' : 'Image')}<b>${a.no || a.t}</b>${n > 1 && !a.no ? `<small>${n} 个附件</small>` : ''}</span>`); h.className = a.no ? 'no' : a.id ? 'in' : 'new'; h.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
  const on = a.id && EL[a.id]; $$('.np-in').forEach(x => { if (x !== on) x.classList.remove('np-in'); }); if (on) on.classList.add('np-in');
}
for (const k of ['dragenter', 'dragover']) addEventListener(k, e => { if (!hasFiles(e)) return; e.preventDefault(); const a = dropAt(e); e.dataTransfer.dropEffect = a && !a.no ? 'copy' : 'none'; dropHint(a, e); clearTimeout(NDROP); NDROP = setTimeout(() => dropHint(null), 400); }, true);   // 网页任何地方都接住，不然浏览器会离开这一页去打开那个文件
addEventListener('drop', e => {
  if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); clearTimeout(NDROP); const a = dropAt(e); dropHint(null); if (!a) return; if (a.no) { say(a.no); return; }
  const it = [...(e.dataTransfer.items || [])], F = [...e.dataTransfer.files]; if (EDIT && a.id !== EDIT.id) commitEdit(); if (!F.length) { dropLink(e.dataTransfer, a); return; } const dir = it.filter(x => x.kind === 'file').map(x => { try { const y = x.webkitGetAsEntry(); return !!y && y.isDirectory; } catch (z) { return false; } }); window.focus(); addMedia(F.map((f, i) => dir[i] ? { folder: 1, name: f.name } : f), a.id ? { id: a.id } : { x: a.x, y: a.y });
}, true);
function dropLink(dt, a) {
  const u = (dt.getData('text/uri-list') || '').split(/\r?\n/).find(l => /^https?:/i.test(l)); if (!u) return; const x = new DOMParser().parseFromString(dt.getData('text/html') || '', 'text/html').querySelector('a'), t = x ? x.textContent.replace(/[[\]\s]+/g, ' ').trim() : '', s = t && t !== u && !/[()]/.test(u) ? `[${shortT(t, 60)}](${u})` : u;
  if (EDIT && a.id === EDIT.id) { const f = $('textarea', EL[a.id]); f.focus({ preventScroll: true }); typeIn(f, s); } else if (a.id) userEdit(a.id, { text: [(S.cards[a.id].text || '').trimEnd(), s].filter(Boolean).join('\n'), title: '' }, '添加链接'); else stickNew({ text: s }, a, '添加链接');
}
addEventListener('paste', notePaste); for (const k of ['copy', 'cut']) addEventListener(k, noteCopy);

/* ---------- 点：勾清单、放视频音频、看大图、开文件 ---------- */
const mediaIn = (id, mid) => { const c = V.cards[id]; return ((EDIT && EDIT.id === id && EDIT.media) || (c && c.media) || []).find(m => m.id === mid); };
let NDOWN = null; addEventListener('pointerdown', e => { NDOWN = { x: e.clientX, y: e.clientY }; }, true);
document.addEventListener('mousedown', e => { if (e.target.closest && e.target.closest('.np-tb,.np-x')) e.preventDefault(); });   // 点工具时光标还留在字里
document.addEventListener('click', e => {
  const q = s => e.target.closest ? e.target.closest(s) : null, go = f => { e.stopImmediatePropagation(); f(); }; let b; if (e.target.closest && !q('.np,.np-tb,.np-s,.np-dt,#pane-file')) return;
  if ((b = q('[data-ned]')) && EDIT && EDIT.kind === 'note') return go(() => NED[b.dataset.ned](b)); if ((b = q('[data-nrm]')) && EDIT && EDIT.kind === 'note') return go(() => { EDIT.media = EDIT.media.filter(m => m.id !== b.dataset.nrm); refitEdit(); paintNoteEdit(); });
  if ((b = q('[data-ck]'))) return go(() => noteCheck(b.dataset.id, +b.dataset.ck)); if ((b = q('[data-nz]'))) return go(() => openMedia(b.dataset.id, b.dataset.nz)); if ((b = q('[data-nv]'))) return go(() => (b.closest('.np-dt') ? openMedia : playVideo)(b.dataset.id, b.dataset.nv)); if ((b = q('[data-na]'))) return go(() => playAudio(b.dataset.id, b.dataset.na));
  if ((b = q('[data-nseek]'))) return go(() => { const r = b.getBoundingClientRect(); playAudio(b.dataset.id, b.dataset.nseek, clamp((e.clientX - r.left) / r.width, 0, 1)); }); if ((b = q('[data-ndl]'))) return go(() => saveMedia(mediaIn(b.dataset.id, b.dataset.ndl)));
  if ((b = q('[data-nf]')) && !(NDOWN && e.detail && Math.hypot(e.clientX - NDOWN.x, e.clientY - NDOWN.y) > 5)) return go(() => openNoteFile(b.dataset.id, b.dataset.nf)); if (q('[data-vslot]')) e.stopImmediatePropagation();
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches && e.target.matches('.np-f[data-nf]')) { e.preventDefault(); e.stopPropagation(); openNoteFile(e.target.dataset.id, e.target.dataset.nf); } });
/* 视频就在便签上放。便签重画时把原来那个播放器接回去，不会从头来 */
let VID = null, AUD = null;
function seatVideo() { if (!VID) return; for (const s of document.querySelectorAll('.board [data-vslot]')) if (s.dataset.vslot === VID.k && VID.el.parentNode !== s) s.append(VID.el); }
function stopVideo() { const v = VID; if (!v) return; VID = null; v.el.pause(); v.el.remove(); const b = BOARDS[v.b]; if (b) inBoard(b, () => redraw(v.id)); }
/* 不设 autoplay：量高度时会复制一份卡片，那一份不能跟着响 */
async function playVideo(id, mid) {
  const m = mediaIn(id, mid); if (!m) return; stopVideo(); if (AUD) AUD.el.pause(); const el = document.createElement('video'), k = `${B.id}/${id}/${mid}`; Object.assign(el, { controls: true, playsInline: true }); if (m.pre) el.poster = mediaURL(m, true); VID = { k, id, b: B.id, el }; el.onended = stopVideo;
  el.ontimeupdate = () => { if (!el.closest('.board.on') || MODE !== 'board' || LENS) el.pause(); }; redraw(id); const u = await urlOf(m.src); if (!VID || VID.el !== el) return; if (!u) { stopVideo(); say('视频不可用'); return; } el.src = u; el.play().catch(() => {});
}
const audAt = () => { const a = AUD && AUD.el; return a && a.duration && isFinite(a.duration) ? +(a.currentTime / a.duration * 100).toFixed(1) : 0; }, audTime = (on, m) => on && AUD.el.currentTime > 0 ? fmtLen(Math.max(1, AUD.el.currentTime)) : fmtLen(m.dur);
function paintAudio() { if (!AUD) return; for (const r of document.querySelectorAll('.np-a')) if (r.dataset.ak === AUD.k) { const on = !AUD.el.paused; if (r.classList.contains('on') !== on) { r.classList.toggle('on', on); $('.np-pl', r).innerHTML = icon(on ? 'pause' : 'play'); } $('.np-bar i', r).style.width = audAt() + '%'; $('time', r).textContent = audTime(true, AUD.m); } }
async function playAudio(id, mid, at) {
  const m = mediaIn(id, mid), k = `${B.id}/${id}/${mid}`; if (!m) return; if (AUD && AUD.k === k) { if (at !== undefined) { if (isFinite(AUD.el.duration)) AUD.el.currentTime = at * AUD.el.duration; if (AUD.el.paused) AUD.el.play().catch(() => {}); } else if (AUD.el.paused) AUD.el.play().catch(() => {}); else AUD.el.pause(); paintAudio(); return; }
  if (AUD) { const o = AUD; AUD.el.pause(); paintAudio(); AUD = null; o.el.removeAttribute('src'); } if (VID) VID.el.pause(); const el = new Audio(); AUD = { k, m, el }; for (const x of ['timeupdate', 'play', 'pause', 'ended']) el.addEventListener(x, () => { if (AUD && AUD.el === el) paintAudio(); });
  const u = await urlOf(m.src); if (!AUD || AUD.el !== el) return; if (!u) { AUD = null; say('音频不可用'); return; } el.src = u; if (at) el.addEventListener('loadedmetadata', () => { if (isFinite(el.duration)) el.currentTime = at * el.duration; }, { once: true }); el.play().catch(() => {}); paintAudio();
}
async function saveMedia(m) {
  if (!m) return; try {
    if (HOSTED) { const D = await claude.use('downloads').catch(() => null), u = await urlOf(m.src); if (D) { await D.save({ filename: m.name, data: await blobOf(m) }); return; } if (u) window.open(u, '_blank', 'noopener'); return; }
    const u = await urlOf(m.src); if (!u) throw new Error('none'); const a = document.createElement('a'); a.href = u; a.download = m.name || '附件'; document.body.append(a); a.click(); a.remove();
  } catch (e) { if (!e || e.code !== 'declined') say('下载失败，附件不可用'); }
}
/* 文件在右边打开，和结果里的文件用同一个面板 */
function openNoteFile(id, mid) { const m = mediaIn(id, mid); if (!m) return; if (isPic(m)) { openMedia(id, mid); return; } DOC = { b: B.id, id, mid }; openDrawer('file'); }
const NDOC = {}, READS = /^(md|markdown|txt|text|csv|tsv|json|ya?ml|log|xml|html?|css|m?[jt]sx?|py|rb|go|rs|java|c|h|cpp|sh|sql|toml|ini|tex|srt|vtt)$/;
function noteDoc(m) {
  const k = m.src; if (NDOC[k]) return NDOC[k]; const o = NDOC[k] = { wait: true }, ext = extOf(m.name), end = () => { o.wait = false; if (DOC && DOC.mid) renderFile(); }, pdf = !HOSTED && (ext === 'pdf' || m.type === 'application/pdf');
  if (!pdf && !READS.test(ext) && !/^text\//.test(m.type || '')) { o.wait = false; o.err = '此格式不支持预览，可下载后打开'; return o; } if (m.size > 6e6 && !pdf) { o.wait = false; o.err = `文件大小为 ${fmtSize(m.size)}，可下载后打开`; return o; }
  (pdf ? urlOf(m.src).then(u => { if (!u) throw 0; o.pdf = u; }) : blobOf(m).then(b => b.text()).then(t => { o.text = t; if (!t.trim()) o.err = '文件为空'; })).catch(() => { o.err = '附件不可用'; }).finally(end); return o;
}

/* ---------- 看大图：全屏，能放大、拖着看、左右翻 ---------- */
let NV = null;   // { id 便签, L 图和视频, i 第几个, w h 原来多大, s 放大倍数, x y 离正中多远 }
const nvBox = () => ({ w: innerWidth, h: innerHeight }), nvFit = () => { const v = nvBox(), slim = v.w < 700; return Math.min((v.w - (slim ? 0 : 140)) / NV.w, (v.h - (slim ? 150 : 128)) / NV.h, NV.line ? 6 : 1); };
const nvThumb = () => { const L = NV && $$(`.board.on .card[data-id="${NV.id}"] .np-t[data-mid], .board.on .card[data-id="${NV.id}"] .np-s [data-nz]`), k = x => x.dataset.mid || x.dataset.nz; if (!L || !L.length) return null; const el = L.find(x => k(x) === NV.L[NV.i].id) || last(L), r = el.getBoundingClientRect(); return r.width > 4 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight ? { el, r } : null; };
function nvPaint() { const v = nvBox(), el = $('#nv .nv-c'), w = NV.w * NV.s, h = NV.h * NV.s, mx = Math.max(0, (w - v.w) / 2 + 40), my = Math.max(0, (h - v.h) / 2 + 40); NV.x = w <= v.w ? 0 : clamp(NV.x, -mx, mx); NV.y = h <= v.h - 60 ? 0 : clamp(NV.y, -my, my); el.style.width = w + 'px'; el.style.height = h + 'px'; el.style.transform = `translate(${(v.w - w) / 2 + NV.x}px,${(v.h - h) / 2 + NV.y}px)`; $('#nv .nv-k').textContent = Math.round(NV.s * 100) + '%'; $('#nv').classList.toggle('far', NV.s > nvFit() * 1.01); }
function nvZoom(k, cx, cy) { if (!NV || NV.L[NV.i].t === 'video') return; const f = nvFit(), s = clamp(NV.s * k, Math.min(f, 1), Math.max(8, f * 4)), v = nvBox(), px = (cx ?? v.w / 2) - v.w / 2, py = (cy ?? v.h / 2) - v.h / 2, r = s / NV.s; NV.x = px - (px - NV.x) * r; NV.y = py - (py - NV.y) * r; NV.s = s; nvPaint(); }
function nvShow(i, dir = 0) {
  const n = NV.L.length; NV.i = (i + n) % n; const m = NV.L[NV.i], el = $('#nv'), box = $('.nv-c', el), at = NV.i; NV.w = m.w || 1200; NV.h = m.h || 800; NV.line = /svg/.test(m.type || '') || /^demo:/.test(m.src); NV.s = nvFit(); NV.x = NV.y = 0;
  $('.nv-n', el).textContent = m.name || ''; $('.nv-i', el).textContent = [n > 1 ? `${NV.i + 1} / ${n}` : '', m.w ? `${m.w} × ${m.h}` : '', fmtSize(m.size)].filter(Boolean).join(' · '); $$('.nv-a', el).forEach(b => { b.hidden = n < 2; }); $$('.nv-zs', el).forEach(b => { b.hidden = m.t === 'video'; });
  if (m.t === 'video') { box.innerHTML = `<video controls playsinline autoplay${m.pre ? ` poster="${esc(mediaURL(m, true))}"` : ''}></video>`; urlOf(m.src).then(u => { const v = $('video', box); if (NV && NV.i === at && v) { if (u) v.src = u; else nvGone(box); } }); }
  else { const u0 = mediaURL(m, true); box.innerHTML = `<img alt="${esc(m.name || '')}" draggable="false"${u0 ? ` src="${esc(u0)}"` : ''}>`; const im = $('img', box), sorry = () => { if (im.isConnected && (!m.pre || !u0)) nvGone(box); }; im.onerror = sorry; urlOf(m.src).then(async u => { if (!u) return sorry(); const big = new Image(); big.src = u; try { await big.decode(); } catch (e) { return sorry(); } if (im.isConnected) im.src = u; }); }   // 先用预览图垫着，原图好了再换；原图打不开（如 HEIC）就看预览
  nvPaint(); if (dir && !CALM) box.animate([{ opacity: 0, translate: `${dir * 40}px 0` }, { opacity: 1, translate: '0 0' }], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
const nvGone = box => { box.innerHTML = `<div class="nv-no">${icon('Image')}附件不可用</div>`; };
/* 从便签上那张图的位置放大出来，关掉时缩回去。缩略图是裁过的，边放大边把裁掉的露出来 */
function nvFly(t, back) {
  const box = $('#nv .nv-c'), a = box.getBoundingClientRect(), r = t.r, k = Math.max(r.width / a.width, r.height / a.height), ix = Math.max(0, (a.width - r.width / k) / 2), iy = Math.max(0, (a.height - r.height / k) / 2), from = { transform: `translate(${r.left + r.width / 2 - a.width * k / 2}px,${r.top + r.height / 2 - a.height * k / 2}px) scale(${k})`, clipPath: `inset(${iy}px ${ix}px round ${12 / k}px)` }, to = { transform: box.style.transform + ' scale(1)', clipPath: 'inset(0px 0px round 0px)' };
  return box.animate(back ? [to, from] : [from, to], { duration: back ? 200 : 240, easing: 'cubic-bezier(.2,.8,.2,1)', fill: back ? 'forwards' : 'none' });
}
function openMedia(id, mid) {
  const c = V.cards[id], L = c ? notePics(c) : []; if (!L.length) { const m = c && (c.media || []).find(x => x.id === mid); if (m) openNoteFile(id, mid); return; } closePop(); tipHide(); stopVideo(); if (NV) closeMedia(true); let el = $('#nv');
  if (!el) { el = document.createElement('div'); el.id = 'nv'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', '查看大图'); const b = (k, i, t, cl = '') => `<button data-nvb="${k}" class="${cl}" title="${t}">${icon(i)}</button>`; el.innerHTML = `<div class="nv-bg"></div><div class="nv-c"></div><header><div><b class="nv-n"></b><small class="nv-i"></small></div>${b('out', 'minus', '缩小 −', 'nv-zs')}<button data-nvb="fit" class="nv-k nv-zs" title="适合窗口 0"></button>${b('in', 'plus', '放大 +', 'nv-zs')}${b('dl', 'dl', '下载')}${b('x', 'x', '关闭 Esc')}</header>${b('prev', 'left', '上一张 ←', 'nv-a l')}${b('next', 'right', '下一张 →', 'nv-a r')}`; document.body.append(el); nvBind(el); }
  NV = { id, L, i: 0 }; el.hidden = false; el.classList.remove('off'); $('#app').classList.add('nv-on'); nvShow(Math.max(0, L.findIndex(m => m.id === mid))); const t = nvThumb(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if (CALM) return; $('.nv-bg', el).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 }); $$('header,.nv-a', el).forEach(x => x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 60, fill: 'backwards' })); if (t) { nvHide(t.el); nvFly(t); } else $('.nv-c', el).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
}
const nvHide = el => { if (NV.hid && NV.hid !== el) NV.hid.style.visibility = ''; NV.hid = el; if (el) el.style.visibility = 'hidden'; };
function closeMedia(now) {
  const v = NV, el = $('#nv'); if (!v) return; const t = now || CALM ? null : nvThumb(), end = () => { if (v.hid) v.hid.style.visibility = ''; if (NV && NV !== v) return; $('#app').classList.remove('nv-on'); el.hidden = true; $('.nv-c', el).textContent = ''; $('.nv-c', el).getAnimations().forEach(a => a.cancel()); for (const m of v.L) if (m.pre && /^idb:/.test(m.src)) dropURL(m.src); };   // 原图占地方，看完就放掉
  if (now || CALM) { NV = null; end(); return; } if (t) { nvHide(t.el); const a = nvFly(t, true); a.onfinish = end; } NV = null; el.classList.add('off'); if (!t) $('.nv-c', el).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).onfinish = end; $$('.nv-bg,header,.nv-a', el).forEach(x => x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }).onfinish = a => { setTimeout(() => a.target.cancel(), 40); });
}
const NVB = { x: () => closeMedia(), dl: () => saveMedia(NV.L[NV.i]), prev: () => nvShow(NV.i - 1, -1), next: () => nvShow(NV.i + 1, 1), in: () => nvZoom(1.4), out: () => nvZoom(1 / 1.4), fit: () => { NV.s = NV.s > nvFit() * 1.01 ? nvFit() : 1; NV.x = NV.y = 0; nvPaint(); } };
function nvBind(el) {
  const P = new Map(); let D = null, pin = null, tap = { t: 0 };
  el.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('[data-nvb]'); if (b && NV) NVB[b.dataset.nvb](); });
  el.addEventListener('contextmenu', e => e.stopPropagation());
  el.addEventListener('pointerdown', e => { if (!NV || e.button || e.target.closest('button,header,video')) return; e.preventDefault(); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); el.setPointerCapture(e.pointerId); if (P.size === 2) { const [a, b] = [...P.values()]; pin = { d: Math.hypot(a.x - b.x, a.y - b.y) }; D = null; } else if (P.size === 1) D = { x: e.clientX, y: e.clientY, x0: NV.x, y0: NV.y, on: !!e.target.closest('.nv-c'), far: 0 }; });
  el.addEventListener('pointermove', e => { if (!NV || !P.has(e.pointerId)) return; P.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pin && P.size > 1) { const [a, b] = [...P.values()], d = Math.hypot(a.x - b.x, a.y - b.y); nvZoom(d / pin.d, (a.x + b.x) / 2, (a.y + b.y) / 2); pin.d = d; return; } if (!D) return; D.dx = e.clientX - D.x; D.dy = e.clientY - D.y; D.far = Math.max(D.far, Math.hypot(D.dx, D.dy)); if (el.classList.contains('far')) { NV.x = D.x0 + D.dx; NV.y = D.y0 + D.dy; nvPaint(); } });
  const up = e => {
    P.delete(e.pointerId); if (P.size < 2) pin = null; const d = D; if (!d || P.size) return; D = null; if (!NV || e.type === 'pointercancel') return;
    if (d.far > 6) { if (!el.classList.contains('far') && e.pointerType === 'touch') { if (Math.abs(d.dx) > 56 && Math.abs(d.dx) > Math.abs(d.dy) && NV.L.length > 1) nvShow(NV.i - Math.sign(d.dx), -Math.sign(d.dx)); else if (d.dy > 90) closeMedia(); } return; } if (!d.on) { closeMedia(); return; }
    const n = performance.now(); if (n - tap.t < 360) { tap.t = 0; const f = nvFit(); if (NV.s > f * 1.01) NVB.fit(); else nvZoom(Math.max(2, 1 / NV.s), e.clientX, e.clientY); } else tap.t = n;
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
/* 看大图时，滚轮和按键都归它；下面的白板不跟着动。这两个监听比白板自己的先登记，所以先到 */
addEventListener('wheel', e => { if (!NV) return; e.preventDefault(); e.stopImmediatePropagation(); nvZoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : e.ctrlKey ? 0.01 : 0.0022)), e.clientX, e.clientY); }, { passive: false, capture: true });
addEventListener('keydown', e => { if (!NV) return; const k = e.key, f = { Escape: 'x', ArrowLeft: 'prev', ArrowRight: 'next', '+': 'in', '=': 'in', '-': 'out', 0: 'fit', ' ': 'x' }[k]; if (!(e.metaKey || e.ctrlKey) || f === 'in' || f === 'out' || f === 'fit') { e.stopImmediatePropagation(); if (f && (NV.L.length > 1 || !/prev|next/.test(f))) { e.preventDefault(); NVB[f](); } } }, true);
addEventListener('resize', () => { if (NV) { NV.s = Math.max(nvFit(), NV.s > nvFit() * 1.01 ? NV.s : 0); nvPaint(); } });

