/* =========================================================
   带看：镜头一站一站走，字幕说清这张是什么、现在怎样。
   刚接手、离开几天、问了原因想看清楚的时候用。随时能停，按左右键翻
   ========================================================= */
let TOUR = null;   // { stops: [{ id, say }], i, b 哪块看板, who 谁在讲 }
function startTour(stops, who) {
  stops = (stops || []).filter(x => S.cards[x.id]); if (!stops.length || MODE === 'wall') return;
  if (LENS) closeLens(true); if (EDIT) commitEdit(); closePop(); SEL = null; const t = $('#ch-q'); if (t && t === document.activeElement && !t.value.trim()) t.blur();   // 不然左右键都进了输入框
  if (innerWidth <= 760) closeDrawer();
  TOUR = { stops, i: 0, b: B.id, who: who || 'board' }; $('#app').classList.add('touring'); renderAway(); showStop();
}
function showStop() {
  const T = TOUR; if (!T) return; while (T.stops[T.i] && !S.cards[T.stops[T.i].id]) T.stops.splice(T.i, 1);
  const s = T.stops[T.i]; if (!s) { endTour(); return; }
  T.id = s.id; reveal(s.id); HOV = s.id; edgesDirty = true; scheduleRender();
  const p = POS[s.id], r = vpRect(), z = clamp(CAM.z, 0.8, 1), h = Math.min(nh(s.id) * z, r.height - 250);   // 字幕在底下，卡片放偏上一点
  if (p) flyTo({ z, x: r.width / 2 - (p.x + p.w / 2) * z, y: Math.max(64, (r.height - 170 - h) / 2) - p.y * z });
  const a = agentOf(S.cards[s.id]), n = T.stops.length, el = $('#tour'); if (a) cheer(a, 'excited', 1100, 1);
  el.hidden = false; el.innerHTML = `${av(a && S.cards[s.id].kind !== 'goal' ? a : T.who, false, '', 'excited')}<p>${mdi(s.say)}</p><div class="to-n"><span>${T.i + 1} / ${n}</span><button class="btn icon" data-tour="-1" title="上一张 ←" ${T.i ? '' : 'disabled'}>${icon('left')}</button><button class="btn on" data-tour="1">${T.i < n - 1 ? '下一张' : '完成'}${icon(T.i < n - 1 ? 'right' : 'check')}</button><button class="mini" data-tour="0" title="结束浏览 Esc">${icon('x')}</button></div>`;
  if (!CALM) $('p', el).animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
function stepTour(d) { if (!TOUR) return; if (!d) return endTour(); if (TOUR.i + d < 0) return; if (TOUR.i + d >= TOUR.stops.length) return endTour(true); TOUR.i += d; showStop(); }
function endTour(fit) { if (!TOUR) return; TOUR = null; HOV = null; edgesDirty = true; $('#tour').hidden = true; $('#app').classList.remove('touring'); renderAway(); scheduleRender(); if (fit && MODE === 'board') fitAll(700); }
/* 指给你看：聊天里提到的卡，在白板上描个边 */
function peek(ids) {
  for (const x of $$('.peek', $('#world'))) x.classList.remove('peek');
  for (const id of ids || []) { const el = EL[rep(id)]; if (el) el.classList.add('peek'); }
}
