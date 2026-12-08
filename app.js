'use strict';
/* القشرة: التوجيه، القوائم، الدخول، الهوية البصرية لكل مدرسة */
const CFG = window.APP_CONFIG || {};
const go = r => { if (location.hash === '#/' + r) render(); else location.hash = '#/' + r; };
const setTitle = t => { const h = $('#pageTitle'); if (h) h.textContent = t; };

/* ---------- الهوية البصرية ---------- */
function shade(hex, k) { const n = parseInt(hex.slice(1), 16), f = c => Math.max(0, Math.min(255, Math.round(c * k))); return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(c => f(c).toString(16).padStart(2, '0')).join(''); }
function applyTheme() {
  const s = (state.cur && school()) || null, c = /^#[0-9a-f]{6}$/i.test((s || {}).color || '') ? s.color : '#0f766e';
  const r = document.documentElement.style;
  r.setProperty('--p', c); r.setProperty('--pd', shade(c, .72));
  const c2 = /^#[0-9a-f]{6}$/i.test((s || {}).color2 || '') ? s.color2 : '#f59e0b'; r.setProperty('--ac', c2);
  document.title = (s ? s.name + ' — ' : '') + CFG.APP_NAME;
  const tm = $('meta[name=theme-color]'); if (tm) tm.content = c;
}
const groupSettings = () => get('settings', 'group@') || {};

/* ---------- القوائم ---------- */
function navItems() {
  const u = me(); if (!u) return [];
  if (u.role === 'parent') return [['p-home', '🏠', 'الرئيسية'], ['p-att', '📅', 'الحضور والغياب'], ['p-marks', '📝', 'الدرجات'], ['p-hw', '📚', 'الواجبات'], ['p-notices', '📢', 'التبليغات'], ['p-news', '📰', 'الأخبار والنشاطات'], ['p-account', '👤', 'حسابي وإضافة طالب'], ['p-tt', '🗓', 'الجدول'], ['p-conduct', '⭐', 'السلوك والملاحظات'], ['p-excuse', '✉', 'عذر غياب'], ['p-inbox', '🔔', 'الإشعارات'], ['about', 'ℹ', 'حول التطبيق']];
  if (isAdmin() && !state.cur) return [['schools', '🏫', 'المدارس'], ['gsettings', '⚙', 'إعدادات المجموعة'], ['admins', '👤', 'مديرو النظام'], ['about', 'ℹ', 'حول التطبيق']];
  const L = [['home', '🏠', 'الرئيسية']];
  const add = (r, i, t, ok) => { if (ok) L.push([r, i, t]); };
  add('attendance', '✅', 'الحضور والغياب', can('takeAttendance') || can('viewAttendanceAll'));
  add('students', '🎓', 'الطلبة', true);
  add('structure', '🏛', 'الصفوف والشعب والمواد', can('manageStructure'));
  add('staff', '👥', 'الكادر', can('manageStaff'));
  add('assign', '🗓', 'التوزيع والجدول', true);
  add('exams', '🧾', 'الامتحانات', can('manageExams'));
  add('marks', '📝', 'الدرجات', can('enterMarks') || can('viewMarksAll'));
  add('certs', '📜', 'الشهادات', can('printCertificates'));
  add('homework', '📚', 'الواجبات', can('manageHomework'));
  add('conduct', '⭐', 'السلوك والملاحظات', can('manageConduct') || can('viewPrivateNotes'));
  add('notices', '📢', 'التبليغات', can('sendNotices'));
  add('posts', '📰', 'الإعلام المدرسي', can('managePosts'));
  add('excuses', '✉', 'أعذار الغياب', can('reviewExcuses'));
  add('parents', '👪', 'أولياء الأمور', can('manageParents'));
  add('cards', '🪪', 'هويات الطلبة', can('manageCards'));
  add('reports', '📊', 'التقارير', can('viewReports'));
  add('perms', '🔐', 'الصلاحيات', isAdmin() || can('managePerms'));
  add('audit', '🕘', 'سجل التعديلات', can('viewAudit'));
  add('school', '🎨', 'هوية المدرسة', can('manageSchool'));
  add('about', 'ℹ', 'حول التطبيق', true);
  return L;
}
function renderShell() {
  const u = me(), s = state.cur && school();
  const brandName = s ? s.name : (groupSettings().name || CFG.APP_NAME), logo = s ? s.logo : groupSettings().logo;
  $('#app').innerHTML = `<div class="shell"><nav class="side" id="side"><div class="brand">${logo ? `<img class="blogo" src="${logo}">` : '<div class="blogo ph0">🎓</div>'}<div>${esc(brandName)}<small>${s ? esc(SCHOOL_TYPES[s.type] + ' — ' + GENDERS[s.gender || 'mixed']) : esc(userTitle(u))}</small></div></div>${navItems().map(n => `<a data-nav="${n[0]}" href="#/${n[0]}"><span class="ic">${n[1]}</span> ${esc(n[2])}</a>`).join('')}</nav>
  <div class="content"><header class="top"><button id="menuBtn" aria-label="القائمة">☰</button><h1 id="pageTitle"></h1>${isAdmin() && state.cur ? '<button class="btn ghost sm" id="backGroup">↩ كل المدارس</button>' : ''}<span class="sync" id="syncBadge" title="مزامنة الآن"><span class="dot" id="syncDot"></span><span id="syncTxt"></span></span><button class="btn ghost sm" id="userBtn">${esc(u.name)}</button></header>
  <main id="main"></main><footer class="foot"><div class="by">بواسطة ${esc((s && s.credit) || CFG.DESIGNER)}</div><div class="fine"><div>تصميم وتطوير: ${esc(CFG.SUPERVISOR)}</div><div dir="ltr">${esc(CFG.SUPERVISOR_EMAIL)} · ${esc(CFG.SUPERVISOR_PHONE)}</div></div><div class="fine">الإصدار ${esc(CFG.VERSION)}</div></footer></div></div>`;
  $('#menuBtn').onclick = () => $('#side').classList.toggle('open');
  $('#side').onclick = e => { if (e.target.closest('a')) $('#side').classList.remove('open'); };
  $('#syncBadge').onclick = () => syncNow();
  $('#userBtn').onclick = userMenu;
  const bg = $('#backGroup'); if (bg) bg.onclick = () => { setCur(''); renderShell(); go('schools'); };
  paintStatus(); applyTheme();
}
function paintStatus() {
  const d = $('#syncDot'), t = $('#syncTxt'); if (!d) return;
  const m = { ok: ['ok', 'متزامن'], syncing: ['spin', 'مزامنة…'], pending: ['pend', state.pending + ' بانتظار الإرسال'], offline: ['pend', 'دون اتصال' + (state.pending ? ' (' + state.pending + ')' : '')], error: ['err', 'خطأ مزامنة'], idle: ['', ''] }[state.status] || ['', ''];
  d.className = 'dot ' + m[0]; t.textContent = m[1]; $('#syncBadge').title = state.error || 'مزامنة الآن';
}
function userMenu() {
  const u = me();
  modal({ title: u.name, body: `<p class="muted">${esc(userTitle(u))}${u.username ? ' — ' + esc(u.username) : ''}${u.phone ? ' — ' + esc(u.phone) : ''}</p>`, cancel: true, buttons: [
    { t: 'تغيير كلمة المرور', cls: 'ghost', fn: () => { changePassword(); } },
    { t: 'تسجيل الخروج', cls: 'danger', fn: async () => { if (state.pending && !await confirmBox('توجد ' + state.pending + ' تعديلات لم تُرسل بعد وستُفقد عند الخروج. المتابعة؟', 'خروج', true)) return false; await logout(); } }] });
}
function changePassword() {
  formModal({ title: 'تغيير كلمة المرور', fields: [{ k: 'o', label: 'كلمة المرور الحالية', type: 'password', req: 1 }, { k: 'n', label: 'كلمة المرور الجديدة (6 أحرف فأكثر)', type: 'password', req: 1 }], onSubmit: async v => {
    if (v.n.length < 6) throw new Error('كلمة المرور قصيرة');
    const r = await api('changePassword', { oldPassword: v.o, newPassword: v.n }); if (!r.ok) throw new Error(r.error); toast('تم تغيير كلمة المرور');
  } });
}

/* ---------- التوجيه ---------- */
function curRoute() { return (location.hash.replace(/^#\//, '') || '').split('?')[0]; }
function render() {
  if (!state.user) { renderLogin(); return; }
  if (!$('#main')) renderShell();
  let r = curRoute();
  const allowed = navItems().map(n => n[0]);
  if (!allowed.includes(r)) r = allowed[0];
  route = r;
  $$('#side a').forEach(a => a.classList.toggle('on', a.dataset.nav === r));
  const cfg = ROUTES[r]; if (!cfg) { $('#main').innerHTML = '<div class="card">الصفحة غير موجودة</div>'; return; }
  setTitle(cfg.title || '');
  try { cfg.render($('#main')); } catch (e) { console.error(e); $('#main').innerHTML = `<div class="card err">حدث خطأ: ${esc(e.message)}</div>`; }
  if (typeof layoutApply === 'function') layoutApply();
}
let _rt = 0;
function softRender() { // إعادة رسم هادئة بعد تغيّر البيانات إن لم يكن المستخدم يكتب
  clearTimeout(_rt); _rt = setTimeout(() => {
    if (!state.user || !$('#main')) return;
    if (document.querySelector('#modalRoot .ov')) return;
    const a = document.activeElement; if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && $('#main').contains(a)) return;
    const cfg = ROUTES[route]; if (cfg && !cfg.noSoft) render();
  }, 250);
}
onChange(k => {
  if (k === 'status') paintStatus();
  else if (k === 'login') { renderShell(); go(me().role === 'parent' ? 'p-home' : (isAdmin() && !state.cur ? 'schools' : 'home')); }
  else if (k === 'logout' || k === 'auth') renderLogin();
  else if (k === 'cur') { applyTheme(); }
  else if (k === 'remote' || k === 'local') { if (!document.querySelector('#side') && state.user) renderShell(); applyTheme(); softRender(); }
});
window.addEventListener('hashchange', () => { if (state.user) render(); });

/* ---------- الدخول ---------- */
async function renderLogin() {
  $('#app').innerHTML = `<div class="login"><div class="card"><div class="lbrand">🎓<h2>${esc(CFG.APP_NAME)}</h2></div>
  <div class="tabs"><button class="tab on" data-t="staff">الكادر</button><button class="tab" data-t="parent">ولي الأمر</button></div>
  <div id="lbox"></div><p class="muted" id="lmsg"></p></div><div class="foot"><div class="by">بواسطة ${esc(CFG.DESIGNER)}</div><div class="fine"><div>تصميم وتطوير: ${esc(CFG.SUPERVISOR)}</div><div dir="ltr">${esc(CFG.SUPERVISOR_EMAIL)} · ${esc(CFG.SUPERVISOR_PHONE)}</div></div></div></div>`;
  const box = $('#lbox');
  const show = t => {
    $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    if (t === 'staff') {
      box.innerHTML = `<form id="lf"><label class="f">اسم المستخدم<input id="lu" autocomplete="username" required></label><label class="f">كلمة المرور<input id="lp" type="password" autocomplete="current-password" required></label><button class="btn" style="width:100%">دخول</button></form>
      <details class="act"><summary>أول مرة؟ فعّل حسابك ببطاقتك الوطنية</summary><form id="stf"><label class="f">المدرسة<select id="ssch"><option>جارٍ التحميل…</option></select></label><label class="f">اسمك كما في البطاقة الوطنية<input id="snm" required></label><label class="f">رقم بطاقتك الوطنية<input id="snat" inputmode="numeric" dir="ltr" required></label><label class="f">رقم هاتفك المسجّل لدى المدرسة<input id="sph" inputmode="tel" dir="ltr" required></label><label class="f">اختر اسم مستخدم (إنكليزي)<input id="sun" autocapitalize="none" dir="ltr" required></label><label class="f">اختر كلمة مرور (6 أحرف فأكثر)<input id="spw" type="password" autocomplete="new-password" required></label><button class="btn" style="width:100%">تفعيل ودخول</button></form></details>`;
      loadPublicSchools($('#ssch'));
      $('#stf').onsubmit = async e => { e.preventDefault(); try { if ($('#spw').value.length < 6) throw new Error('كلمة المرور قصيرة'); $('#lmsg').textContent = 'جارٍ التفعيل…'; await staffActivate({ schoolId: $('#ssch').value, name: $('#snm').value.trim(), nationalId: toEnDigits($('#snat').value), phone: normPhone($('#sph').value), username: $('#sun').value.trim(), password: $('#spw').value }); } catch (er) { $('#lmsg').textContent = er.message; } };
      $('#lf').onsubmit = async e => { e.preventDefault(); try { $('#lmsg').textContent = 'جارٍ الدخول…'; await login($('#lu').value.trim(), $('#lp').value); } catch (er) { $('#lmsg').textContent = er.message; } };
    } else {
      box.innerHTML = `<form id="pf"><label class="f">اسم المستخدم<input id="pph" autocomplete="username" autocapitalize="none" dir="ltr" required></label><label class="f">كلمة المرور<input id="ppw" type="password" autocomplete="current-password" required></label><button class="btn" style="width:100%">دخول</button></form>
      <details class="act"><summary>أول مرة؟ أنشئ حسابك برقم البطاقة الوطنية للطالب</summary><form id="rf">${kidFieldsHtml('r')}<label class="f">اختر اسم مستخدم (إنكليزي)<input id="run" autocomplete="username" autocapitalize="none" dir="ltr" required></label><label class="f">اختر كلمة مرور (6 أحرف فأكثر)<input id="rpw" type="password" autocomplete="new-password" required></label><button class="btn" style="width:100%">إنشاء الحساب والدخول</button></form></details>
      <details class="act"><summary>لدي رمز تفعيل من المدرسة</summary><form id="af"><label class="f">رقم هاتفك<input id="aph" inputmode="tel" required></label><label class="f">رمز التفعيل<input id="acd" dir="ltr" required></label><label class="f">اختر كلمة مرور (6 أحرف فأكثر)<input id="apw" type="password" autocomplete="new-password" required></label><button class="btn" style="width:100%">تفعيل ودخول</button></form></details>`;
      loadPublicSchools($('#rsch'));
      $('#pf').onsubmit = async e => { e.preventDefault(); try { $('#lmsg').textContent = 'جارٍ الدخول…'; await parentLogin($('#pph').value.trim(), $('#ppw').value); } catch (er) { $('#lmsg').textContent = er.message; } };
      $('#rf').onsubmit = async e => { e.preventDefault(); try { if ($('#rpw').value.length < 6) throw new Error('كلمة المرور قصيرة'); $('#lmsg').textContent = 'جارٍ إنشاء الحساب…'; await parentRegister({ ...kidVals('r'), username: $('#run').value.trim(), password: $('#rpw').value }); } catch (er) { $('#lmsg').textContent = er.message; } };
      $('#af').onsubmit = async e => { e.preventDefault(); try { if ($('#apw').value.length < 6) throw new Error('كلمة المرور قصيرة'); $('#lmsg').textContent = 'جارٍ التفعيل…'; await parentActivate(normPhone($('#aph').value), $('#acd').value.trim().toUpperCase(), $('#apw').value); } catch (er) { $('#lmsg').textContent = er.message; } };
    }
  };
  $$('.tab').forEach(b => b.onclick = () => show(b.dataset.t));
  show('staff');
  if (navigator.onLine && state.apiUrl) { try { const r = await api('status'); if (r.needsSetup) setupForm(); } catch (e) { } }
  else if (!state.apiUrl) $('#lmsg').textContent = 'لم يُضبط API_URL في config.js بعد.';
}
function setupForm() {
  $('#lbox').innerHTML = `<h3>الإعداد الأول للنظام</h3><p class="muted">أنشئ حساب مدير النظام (يظهر هذا مرة واحدة فقط).</p><form id="sf"><label class="f">الاسم<input id="sn" required></label><label class="f">اسم المستخدم<input id="su" dir="ltr" required></label><label class="f">كلمة المرور (6 أحرف فأكثر)<input id="sp" type="password" required></label><label class="f">اسم مجموعة المدارس<input id="sg" placeholder="مثال: مدارس ..."></label><button class="btn" style="width:100%">إنشاء</button></form>`;
  $$('.tab').forEach(b => b.style.display = 'none');
  $('#sf').onsubmit = async e => { e.preventDefault(); try { const r = await api('setup', { name: $('#sn').value.trim(), username: $('#su').value.trim(), password: $('#sp').value, groupName: $('#sg').value.trim() }); if (!r.ok) throw new Error(r.error); await login($('#su').value.trim(), $('#sp').value); } catch (er) { $('#lmsg').textContent = er.message; } };
}

/* ---------- الإقلاع ---------- */
async function boot() {
  await openDB(); await loadAll();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { });
  if (state.user && state.token) { renderShell(); render(); syncNow(); } else if (state.user) { renderLogin(); } else renderLogin();
  window.__ready = true;
}
window.addEventListener('DOMContentLoaded', () => boot().catch(e => { document.body.innerHTML = '<pre>' + esc(e.stack || e) + '</pre>'; }));

/* ===== تثبيت التطبيق وتفعيل الإشعارات تلقائياً ===== */
let _instEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); _instEvt = e; setTimeout(showInstall, 800); });
window.addEventListener('appinstalled', () => { _instEvt = null; const b = document.getElementById('instBar'); if (b) b.remove(); });
const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
function showInstall() {
  try { if (isStandalone() || !state.user || document.getElementById('instBar')) return; if (Date.now() - Number(localStorage.getItem('inst_dismissed') || 0) < 7 * 864e5) return; } catch (e) { }
  if (!_instEvt && !isIOS()) return;
  const bar = document.createElement('div'); bar.id = 'instBar';
  bar.innerHTML = `<span>📲 ثبّت التطبيق على جهازك ليفتح مباشرة كبقية التطبيقات${_instEvt ? '' : ' — اضغط «مشاركة» ثم «إضافة إلى الشاشة الرئيسية»'}</span>${_instEvt ? '<button class="btn sm" id="instGo">تثبيت</button>' : ''}<button class="btn ghost sm" id="instNo">لاحقاً</button>`;
  document.body.appendChild(bar);
  const go1 = document.getElementById('instGo'); if (go1) go1.onclick = async () => { try { _instEvt.prompt(); await _instEvt.userChoice; } catch (e) { } _instEvt = null; bar.remove(); };
  document.getElementById('instNo').onclick = () => { try { localStorage.setItem('inst_dismissed', String(Date.now())); } catch (e) { } bar.remove(); };
}
listeners.push(k => { if (k === 'login') { setTimeout(showInstall, 1500); setTimeout(autoPush, 2500); } });
/* الأهل: تُفعَّل الإشعارات تلقائياً — إن كان الإذن ممنوحاً سابقاً بصمت، وإلا عند أول لمسة */
function autoPush() {
  const u = me(); if (!u || u.role !== 'parent' || !state.vapid || !('Notification' in window) || !('serviceWorker' in navigator)) return;
  if (Notification.permission === 'granted') { if (localStorage.getItem('push_on_' + u.id) !== '1') enablePush().catch(() => { }); return; }
  if (Notification.permission === 'default' && !window.__pushAsked) { window.__pushAsked = true; document.addEventListener('click', () => { enablePush().catch(() => { }); }, { once: true }); }
}
if (typeof listeners !== 'undefined') window.addEventListener('load', () => setTimeout(() => { try { autoPush(); showInstall(); } catch (e) { } }, 3000));
