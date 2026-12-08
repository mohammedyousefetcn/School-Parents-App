'use strict';
/* ====== ترتيب الواجهة بالسحب والإفلات (layout.js) ======
   يحفظ الترتيب في settings/layout ويُطبَّق على الجميع. للمدير ومن يمنحه صلاحية «تحرير ترتيب الواجهة». */
const LAY = { edit: false, drag: null, hold: false, obs: null, obsEl: null, busy: false };
const layId = () => 'layout@' + (state.cur || '');
const layoutCfg = () => get('settings', layId()) || {};
const layKey = c => c.dataset.blk || c.dataset.nav || c.dataset.k || c.dataset.att || (() => { const h = c.querySelector(':scope > h2, :scope > h3, :scope > .row > h2'); return h ? 'h:' + h.textContent.trim().replace(/[0-9٠-٩]+/g, '#').slice(0, 40) : ''; })();
/** الحاويات القابلة للترتيب في الشاشة الحالية: [العنصر، مفتاح الحفظ، المحدِّد العائد للعناصر] */
function layContainers() {
  const out = [];
  const side = document.getElementById('side'); if (side) out.push([side, 'nav', '[data-nav]']);
  const main = document.getElementById('main');
  if (main) {
    main.querySelectorAll('.kpis, .mygrid').forEach((g, i) => out.push([g, 'g:' + route + ':' + (g.classList.contains('kpis') ? 'kpi' : 'my') + i, ':scope > *']));
    out.push([main, 'b:' + route, ':scope > *']);
  }
  return out;
}
const layItems = (c, sel) => [...c.querySelectorAll(sel)].filter(x => x.parentElement === c && layKey(x) && !x.classList.contains('layhud') && !x.classList.contains('foot'));
function layOrderOf(key) { const L = layoutCfg(); return key === 'nav' ? (L.nav || []) : ((L.b || {})[key] || []); }
function layApplyOne(c, key, sel) {
  const order = layOrderOf(key); if (!order.length) return;
  const items = layItems(c, sel); if (items.length < 2) return;
  const idx = k => { const i = order.indexOf(k); return i < 0 ? 1e6 : i; };
  const sorted = items.map((x, i) => [x, i]).sort((a, b) => (idx(layKey(a[0])) - idx(layKey(b[0]))) || (a[1] - b[1])).map(x => x[0]);
  if (sorted.every((x, i) => x === items[i])) return;
  const ph = items.map(x => { const p = document.createComment(''); x.parentNode.insertBefore(p, x); return p; });
  ph.forEach((p, i) => p.replaceWith(sorted[i]));
}
function layoutApply() {
  if (LAY.busy || LAY.drag || LAY.hold) return;
  LAY.busy = true;
  try { layContainers().forEach(([c, k, s]) => layApplyOne(c, k, s)); } catch (e) { }
  LAY.busy = false;
  const main = document.getElementById('main');
  if (main && LAY.obsEl !== main) {
    if (LAY.obs) LAY.obs.disconnect();
    LAY.obsEl = main; let t = 0;
    LAY.obs = new MutationObserver(() => { if (LAY.busy || LAY.drag || LAY.hold) return; cancelAnimationFrame(t); t = requestAnimationFrame(layoutApply); });
    LAY.obs.observe(main, { childList: true, subtree: true });
  }
  layPaintBar();
}
function layPaintBar() {
  const top = document.querySelector('header.top'); if (!top) return;
  let b = document.getElementById('layBtn');
  if (!me() || me().role === 'parent' || !can('editLayout')) { if (b) b.remove(); document.body.classList.remove('layedit'); return; }
  if (!b) { b = document.createElement('button'); b.id = 'layBtn'; b.className = 'btn ghost sm'; b.onclick = () => { LAY.edit = !LAY.edit; layPaintBar(); }; top.insertBefore(b, document.getElementById('syncBadge')); }
  b.textContent = LAY.edit ? '✔ إنهاء الترتيب' : '🧩 ترتيب الواجهة';
  document.body.classList.toggle('layedit', LAY.edit);
  let h = document.getElementById('layHud');
  if (LAY.edit && !h) {
    h = document.createElement('div'); h.id = 'layHud'; h.className = 'layhud';
    h.innerHTML = '🧩 وضع ترتيب الواجهة: اسحب أي عنصر (القائمة الجانبية، الأرقام، البطاقات) وأفلته في المكان الذي تريده فيُرتَّب ما حوله تلقائياً ويُحفظ للجميع. <button class="btn sm" id="layDone">تم</button> <button class="btn ghost sm" id="layReset">استرجاع الترتيب الافتراضي</button>';
    document.body.appendChild(h);
    $('#layDone').onclick = () => { LAY.edit = false; layPaintBar(); };
    $('#layReset').onclick = async () => { if (!confirm('استرجاع الترتيب الافتراضي لكل الشاشات؟')) return; LAY.hold = true; await saveRec('settings', Object.assign({ id: layId(), deleted: false }, get('settings', layId()), { nav: [], b: {} })); LAY.hold = false; toast('تم استرجاع الترتيب'); renderShell(); render(); };
  } else if (!LAY.edit && h) h.remove();
}
function layTarget(t) {
  for (const [c, key, sel] of layContainers().reverse()) {
    if (!c.contains(t)) continue;
    let n = t; while (n && n.parentElement !== c) n = n.parentElement;
    if (n && layItems(c, sel).includes(n)) return { c, key, sel, item: n };
  }
  return null;
}
document.addEventListener('pointerdown', e => {
  if (!LAY.edit || e.button > 0 || e.target.closest('#layHud,#layBtn,#modalRoot,header.top')) return;
  const t = layTarget(e.target); if (!t) return;
  e.preventDefault();
  LAY.drag = Object.assign(t, { x: e.clientX, y: e.clientY, moved: false });
}, true);
document.addEventListener('pointermove', e => {
  const d = LAY.drag; if (!d) return;
  if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
  if (!d.moved) { d.moved = true; d.item.classList.add('laydrag'); }
  const sibs = layItems(d.c, d.sel).filter(x => x !== d.item); if (!sibs.length) return;
  let best = null, bd = 1e12;
  sibs.forEach(s => { const r = s.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, dx = e.clientX - cx, dy = e.clientY - cy, dist = (dx * dx) / Math.max(1, r.width * r.width) * 0.6 + (dy * dy) / Math.max(1, r.height * r.height); if (dist < bd) { bd = dist; best = [s, dx, dy, r]; } });
  const [s, dx, dy, r] = best, rtl = getComputedStyle(d.c).direction === 'rtl';
  const sameRow = Math.abs(dy) < r.height * 0.5 && sibs.some(o => o !== s && Math.abs(o.getBoundingClientRect().top - r.top) < 4);
  const before = sameRow ? (rtl ? dx > 0 : dx < 0) : dy < 0;
  const ref = before ? s : s.nextSibling;
  if (ref !== d.item) d.c.insertBefore(d.item, ref);
  const sc = e.clientY < 70 ? -12 : e.clientY > innerHeight - 70 ? 12 : 0; if (sc) window.scrollBy(0, sc);
}, true);
async function layEnd() {
  const d = LAY.drag; LAY.drag = null; if (!d) return;
  d.item.classList.remove('laydrag');
  if (!d.moved) return;
  const order = layItems(d.c, d.sel).map(layKey);
  LAY.hold = true;
  try {
    const L = Object.assign({ id: layId(), deleted: false }, get('settings', layId()));
    if (d.key === 'nav') L.nav = order; else L.b = Object.assign({}, L.b, { [d.key]: order });
    await saveRec('settings', L); toast('تم حفظ الترتيب');
  } catch (err) { toast(err.message, true); }
  LAY.hold = false;
}
document.addEventListener('pointerup', layEnd, true);
document.addEventListener('pointercancel', layEnd, true);
document.addEventListener('click', e => { if (LAY.edit && !e.target.closest('#layHud,#layBtn,#modalRoot,header.top')) { e.stopPropagation(); e.preventDefault(); } }, true);
