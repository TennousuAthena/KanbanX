/* =========================================================
   原地更新：照着新的 HTML 和上一次写的比，只把不一样的地方改到页面上。
   整块重建会让转圈、跳动、图片、视频、悬停、光标全部从头来，agent 一直在动，看着就是在闪。
   比的是“上次写的”和“这次写的”，不看页面上现在的样子，所以运行中加的类名、换过的提示文字不会被抹掉
   ========================================================= */
const ptSig = (n) =>
  n.nodeType !== 1
    ? '#'
    : n.dataset && n.dataset.ref
      ? n.nodeName + ' @' + n.dataset.ref
      : n.nodeName +
        ' ' +
        (n.getAttribute('data-k') || n.id || n.getAttribute('data-key') || n.getAttribute('data-id') || '') +
        ' ' +
        (n.getAttribute('class') || '').split(' ', 1)[0]; // 图片按自己的编号认：加载完会少一个类名，不能因此当成另一张换掉

/* 把一段 HTML 变成一棵不上屏的树。放在惰性文档里，图片不会因此多加载一次；SVG 里的要在 SVG 里解析 */
function ptTree(el, html) {
  if (el.namespaceURI && el.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
    const s = el.cloneNode(false);
    s.innerHTML = html;
    return s;
  }
  const t = document.createElement('template');
  t.innerHTML = html;
  return t.content;
}

const ptTie = (t, n) => {
  t._n = n;
  for (let a = t.firstChild, b = n.firstChild; a && b; a = a.nextSibling, b = b.nextSibling) ptTie(a, b);
}; // 树上每个节点记着自己对应页面上的哪个

const ptMake = (t) => {
  const n = document.importNode(t, true);
  ptTie(t, n);
  return n;
};

const ptFill = (el, tree) => {
  const L = [...tree.childNodes].map(ptMake);
  el.replaceChildren(...L);
};

/* 属性：只动变了的。类名按一个个词比，样式按一条条比，别的代码加上去的不碰 */
function ptAttr(o, n, el) {
  for (const { name, value } of n.attributes) {
    const was = o.getAttribute(name);
    if (was === value) continue;
    if (name === 'class') {
      const A = new Set((was || '').split(/\s+/)),
        Z = new Set(value.split(/\s+/));
      for (const k of A) if (k && !Z.has(k)) el.classList.remove(k);
      for (const k of Z) if (k && !A.has(k)) el.classList.add(k);
    } else if (name === 'style') {
      if ((el.getAttribute('style') || '') === (was || '')) el.setAttribute('style', value);
      else {
        for (const k of [...o.style]) if (!n.style.getPropertyValue(k)) el.style.removeProperty(k);
        for (const k of [...n.style])
          el.style.setProperty(k, n.style.getPropertyValue(k), n.style.getPropertyPriority(k));
      }
    } else if (name === 'title' && el.dataset && el.dataset.tip !== undefined && !el.hasAttribute('title')) {
      el.dataset.tip = value;
      el.setAttribute('aria-label', value);
    } // 提示已经换成自己的那种，跟着改
    else if (name === 'value' && 'value' in el) {
      if (document.activeElement !== el) el.value = value;
      el.setAttribute(name, value);
    } else if (el.getAttribute(name) !== value) el.setAttribute(name, value); // 图片的地址是取到以后才填上的，已经一样就别再写一遍
  }
  for (const { name } of [...o.attributes])
    if (!n.hasAttribute(name)) {
      if (name === 'class') for (const k of o.classList) el.classList.remove(k);
      else if (name === 'title') {
        el.removeAttribute('title');
        delete el.dataset.tip;
      } else el.removeAttribute(name);
    }
}

/* 一对节点：字变了改字，元素先对属性再对里面 */
function ptPair(o, n) {
  const el = (n._n = o._n);
  if (n.nodeType !== 1) {
    if (o.data !== n.data) el.data = n.data;
    return;
  }
  ptAttr(o, n, el);
  ptKids(o, n, el);
}

/* 一串子节点：两头一样的跳过，中间按 O(M+Q) 键/签名桶对齐，不丢任意长度列表的状态 */
function ptKey(n) {
  if (n.nodeType !== 1) return '';
  return (
    (n.dataset && n.dataset.ref) ||
    n.getAttribute('data-k') ||
    n.getAttribute('data-id') ||
    n.getAttribute('data-key') ||
    n.getAttribute('data-edge') ||
    n.id ||
    ''
  );
}

function ptKids(o, n, el) {
  const A = [...o.childNodes],
    Z = [...n.childNodes];
  if (A.some((x) => !x._n || x._n.parentNode !== el)) {
    ptFill(el, n);
    return;
  }
  const keep = (x, z) => {
    z.replaceWith(x);
  };
  let i = 0,
    a = A.length,
    z = Z.length;
  while (i < a && i < z && A[i].isEqualNode(Z[i])) {
    keep(A[i], Z[i]);
    i++;
  }
  while (a > i && z > i && A[a - 1].isEqualNode(Z[z - 1])) {
    a--;
    z--;
    keep(A[a], Z[z]);
  }
  if (i === a && i === z) return;
  const M = A.slice(i, a),
    Q = Z.slice(i, z),
    to = new Array(Q.length).fill(-1),
    taken = new Uint8Array(M.length);
  const kMap = new Map(),
    sMap = new Map();
  for (let p = 0; p < M.length; p++) {
    const k = ptKey(M[p]);
    if (k) {
      const tag = M[p].nodeName + '#' + k;
      if (!kMap.has(tag)) kMap.set(tag, p);
    }
    const s = ptSig(M[p]);
    let b = sMap.get(s);
    if (!b) sMap.set(s, (b = []));
    b.push(p);
  }
  const sCur = new Map();
  for (let q = 0; q < Q.length; q++) {
    const k = ptKey(Q[q]);
    if (k) {
      const p = kMap.get(Q[q].nodeName + '#' + k);
      if (p !== undefined && !taken[p]) {
        to[q] = p;
        taken[p] = 1;
        continue;
      }
    }
    const s = ptSig(Q[q]),
      b = sMap.get(s);
    if (!b) continue;
    let j = sCur.get(s) || 0;
    while (j < b.length && taken[b[j]]) j++;
    if (j < b.length) {
      to[q] = b[j];
      taken[b[j]] = 1;
      j++;
    }
    sCur.set(s, j);
  }
  for (let p = 0; p < M.length; p++) if (!taken[p]) M[p]._n.remove();
  let next = a < A.length ? A[a]._n : null;
  for (let q = Q.length - 1; q >= 0; q--) {
    if (to[q] >= 0) {
      const m = M[to[q]];
      if (m._n.nextSibling !== next) putBefore(el, m._n, next);
      ptPair(m, Q[q]);
      next = Q[q]._n;
    } else {
      const x = ptMake(Q[q]);
      el.insertBefore(x, next);
      next = x;
    }
  }
}

/* 全站都用这一个写内容。返回有没有真的变 */
export function setHTML(el, h) {
  if (el._h === h) return false;
  const n = ptTree(el, h);
  if (el._tree && el._h) ptKids(el._tree, n, el);
  else ptFill(el, n);
  el._h = h;
  el._tree = n;
  return true;
}

/* 直接换成别的东西之前（比如进编辑），把记着的那棵树丢掉 */
export const dropHTML = (el) => {
  el._h = el._tree = null;
};

/* 换次序时不拆不装：新浏览器有 moveBefore，动画和播放进度都不断 */
export const putBefore = (host, el, next) => {
  if (el.parentNode === host && host.moveBefore) host.moveBefore(el, next);
  else host.insertBefore(el, next);
};

export const setText = (el, t) => {
  t = String(t);
  if (el.textContent !== t) el.textContent = t;
};
