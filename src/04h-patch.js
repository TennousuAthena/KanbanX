/* =========================================================
   原地更新：照着新的 HTML 和上一次写的比，只把不一样的地方改到页面上。
   整块重建会让转圈、跳动、图片、视频、悬停、光标全部从头来，agent 一直在动，看着就是在闪。
   比的是“上次写的”和“这次写的”，不看页面上现在的样子，所以运行中加的类名、换过的提示文字不会被抹掉
   ========================================================= */
const ptSig = n => n.nodeType !== 1 ? '#' : n.dataset && n.dataset.ref ? n.nodeName + ' @' + n.dataset.ref : n.nodeName + ' ' + (n.getAttribute('data-k') || n.id || n.getAttribute('data-key') || n.getAttribute('data-id') || '') + ' ' + (n.getAttribute('class') || '').split(' ', 1)[0];   // 图片按自己的编号认：加载完会少一个类名，不能因此当成另一张换掉
/* 把一段 HTML 变成一棵不上屏的树。放在惰性文档里，图片不会因此多加载一次；SVG 里的要在 SVG 里解析 */
function ptTree(el, html) {
  if (el.namespaceURI && el.namespaceURI !== 'http://www.w3.org/1999/xhtml') { const s = el.cloneNode(false); s.innerHTML = html; return s; }
  const t = document.createElement('template'); t.innerHTML = html; return t.content;
}
const ptTie = (t, n) => { t._n = n; for (let a = t.firstChild, b = n.firstChild; a && b; a = a.nextSibling, b = b.nextSibling) ptTie(a, b); };   // 树上每个节点记着自己对应页面上的哪个
const ptMake = t => { const n = document.importNode(t, true); ptTie(t, n); return n; };
const ptFill = (el, tree) => { const L = [...tree.childNodes].map(ptMake); el.replaceChildren(...L); };
/* 属性：只动变了的。类名按一个个词比，样式按一条条比，别的代码加上去的不碰 */
function ptAttr(o, n, el) {
  for (const { name, value } of n.attributes) {
    const was = o.getAttribute(name); if (was === value) continue;
    if (name === 'class') { const A = new Set((was || '').split(/\s+/)), Z = new Set(value.split(/\s+/)); for (const k of A) if (k && !Z.has(k)) el.classList.remove(k); for (const k of Z) if (k && !A.has(k)) el.classList.add(k); }
    else if (name === 'style') { if ((el.getAttribute('style') || '') === (was || '')) el.setAttribute('style', value); else { for (const k of [...o.style]) if (!n.style.getPropertyValue(k)) el.style.removeProperty(k); for (const k of [...n.style]) el.style.setProperty(k, n.style.getPropertyValue(k), n.style.getPropertyPriority(k)); } }
    else if (name === 'title' && el.dataset && el.dataset.tip !== undefined && !el.hasAttribute('title')) { el.dataset.tip = value; el.setAttribute('aria-label', value); }   // 提示已经换成自己的那种，跟着改
    else if (name === 'value' && 'value' in el) { if (document.activeElement !== el) el.value = value; el.setAttribute(name, value); }
    else if (el.getAttribute(name) !== value) el.setAttribute(name, value);   // 图片的地址是取到以后才填上的，已经一样就别再写一遍
  }
  for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) { if (name === 'class') for (const k of o.classList) el.classList.remove(k); else if (name === 'title') { el.removeAttribute('title'); delete el.dataset.tip; } else el.removeAttribute(name); }
}
/* 一对节点：字变了改字，元素先对属性再对里面 */
function ptPair(o, n) {
  const el = n._n = o._n; if (n.nodeType !== 1) { if (o.data !== n.data) el.data = n.data; return; }
  ptAttr(o, n, el); ptKids(o, n, el);
}
/* 一串子节点：两头一样的跳过，中间按次序对上能对的，剩下的该加加、该删删 */
function ptKids(o, n, el) {
  const A = [...o.childNodes], Z = [...n.childNodes];
  if (A.some(x => !x._n || x._n.parentNode !== el)) { ptFill(el, n); return; }   // 页面上被别的代码换掉过，对不上了：这一小块重来。别的代码临时加进来的（正在添加的提示、播放器）留着不碰
  const keep = (x, z) => { z.replaceWith(x); }; let i = 0, a = A.length, z = Z.length;   // 一样的，把旧的那棵接过来，对应关系就还在
  while (i < a && i < z && A[i].isEqualNode(Z[i])) { keep(A[i], Z[i]); i++; }
  while (a > i && z > i && A[a - 1].isEqualNode(Z[z - 1])) { a--; z--; keep(A[a], Z[z]); }
  if (i === a && i === z) return;
  const M = A.slice(i, a), Q = Z.slice(i, z), ms = M.map(ptSig), qs = Q.map(ptSig), to = new Array(Q.length).fill(-1);
  if (M.length === Q.length && ms.every((s, k) => s === qs[k])) to.forEach((_, k) => { to[k] = k; });
  else if (M.length * Q.length <= 60000) {   // 最长的一串能对上的；内容完全一样的优先
    const w = Q.length + 1, T = new Int32Array((M.length + 1) * w), hit = (p, q) => ms[p] === qs[q] ? M[p].isEqualNode(Q[q]) ? 3 : 2 : 0;
    for (let p = M.length - 1; p >= 0; p--) for (let q = Q.length - 1; q >= 0; q--) { const h = hit(p, q); T[p * w + q] = Math.max(T[(p + 1) * w + q], T[p * w + q + 1], h ? h + T[(p + 1) * w + q + 1] : 0); }
    for (let p = 0, q = 0; p < M.length && q < Q.length;) { const h = hit(p, q); if (h && T[p * w + q] === h + T[(p + 1) * w + q + 1]) to[q++] = p++; else if (T[(p + 1) * w + q] >= T[p * w + q + 1]) p++; else q++; }
  }
  const used = new Set(to); M.forEach((x, p) => { if (!used.has(p)) x._n.remove(); });
  let next = a < A.length ? A[a]._n : null;
  for (let q = Q.length - 1; q >= 0; q--) { if (to[q] >= 0) { ptPair(M[to[q]], Q[q]); next = Q[q]._n; } else { const x = ptMake(Q[q]); el.insertBefore(x, next); next = x; } }
}
/* 全站都用这一个写内容。返回有没有真的变 */
function setHTML(el, h) {
  if (el._h === h) return false; const n = ptTree(el, h);
  if (el._tree && el._h) ptKids(el._tree, n, el); else ptFill(el, n);
  el._h = h; el._tree = n; return true;
}
/* 直接换成别的东西之前（比如进编辑），把记着的那棵树丢掉 */
const dropHTML = el => { el._h = el._tree = null; };
/* 换次序时不拆不装：新浏览器有 moveBefore，动画和播放进度都不断 */
const putBefore = (host, el, next) => { if (el.parentNode === host && host.moveBefore) host.moveBefore(el, next); else host.insertBefore(el, next); };
const setText = (el, t) => { t = String(t); if (el.textContent !== t) el.textContent = t; };
