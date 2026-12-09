'use strict';
/* النواة: IndexedDB + قائمة الانتظار (outbox) + المزامنة «آخر كتابة تفوز» مع خادم Apps Script.
   كل سجل يحمل sid (معرّف المدرسة)، والسجلات العامة (المدارس وإعدادات المجموعة) sid = ''. */
const REG_TABLES = ['schools', 'settings'];
const SCHOOL_TABLES = ['stages', 'grades', 'sections', 'students', 'subjects', 'users', 'assign', 'timetable', 'attendance', 'exams', 'marks', 'homework', 'notices', 'conduct', 'excuses', 'audit', 'inbox', 'posts', 'pAtt', 'pMarks'];
const TABLES = ['schools', 'settings'].concat(SCHOOL_TABLES);
const state = { token: '', user: null, cur: '', offset: 0, pending: 0, status: 'idle', lastSync: 0, error: '', vapid: '' };
const DB = {};
TABLES.forEach(t => DB[t] = new Map());
let idb = null;
const listeners = [];
const onChange = fn => listeners.push(fn);
const emit = k => listeners.forEach(f => { try { f(k); } catch (e) { console.error(e); } });
const nowTs = () => Date.now() + state.offset;
function uid(p) { const a = new Uint8Array(9); crypto.getRandomValues(a); return (p || '') + Array.from(a, b => (b % 36).toString(36)).join(''); }

function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('school-app', 2);
    r.onupgradeneeded = () => {
      const db = r.result;
      TABLES.forEach(t => { if (!db.objectStoreNames.contains(t)) db.createObjectStore(t, { keyPath: 'id' }); });
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'k' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'k' });
    };
    r.onsuccess = () => { idb = r.result; res(); };
    r.onerror = () => rej(r.error);
  });
}
function txMulti(names, mode, fn) {
  return new Promise((res, rej) => {
    const t = idb.transaction(names, mode);
    const st = {}; names.forEach(n => st[n] = t.objectStore(n));
    let out; try { out = fn(st); } catch (e) { rej(e); return; }
    t.oncomplete = () => res(out);
    t.onerror = t.onabort = () => rej(t.error);
  });
}
const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const dbAll = async s => { let out; await txMulti([s], 'readonly', st => { out = reqP(st[s].getAll()); }); return out; };
const metaGet = async k => { let out; await txMulti(['meta'], 'readonly', st => { out = reqP(st.meta.get(k)); }); const v = await out; return v ? v.v : undefined; };
const metaSet = (k, v) => txMulti(['meta'], 'readwrite', st => { st.meta.put({ k, v }); });

async function loadAll() {
  for (const t of TABLES) DB[t] = new Map((await dbAll(t)).map(r => [r.id, r]));
  const s = await metaGet('session');
  if (s) { state.token = s.token; state.user = s.user; state.vapid = s.vapid || ''; }
  state.apiUrl = (window.APP_CONFIG && window.APP_CONFIG.API_URL) || (await metaGet('apiUrl')) || '';
  state.offset = (await metaGet('offset')) || 0;
  try { state.cur = localStorage.getItem('sch_cur') || ''; } catch (e) { }
  if (state.user && state.user.role !== 'admin' && state.user.role !== 'parent') state.cur = state.user.sid;
  await refreshPending();
}
async function refreshPending() { state.pending = (await dbAll('outbox')).length; }
function setCur(sid) { state.cur = sid || ''; try { sid ? localStorage.setItem('sch_cur', sid) : localStorage.removeItem('sch_cur'); } catch (e) { } emit('cur'); if (sid) syncNow(); }

/** سجلات المدرسة الحالية فقط (أو العامة للجداول العامة) */
const inCur = (t, r) => REG_TABLES.includes(t) && !r.sid ? true : r.sid === state.cur;
const live = t => { const o = []; DB[t].forEach(r => { if (!r.deleted && inCur(t, r)) o.push(r); }); return o; };
const get = (t, id) => { const r = DB[t].get(id); return r && !r.deleted ? r : null; };
const school = () => get('schools', state.cur) || null;
/** إعدادات المدرسة الحالية */
const SET = () => get('settings', 'main@' + state.cur) || {};

async function saveRecs(table, recs) {
  const ts = nowTs();
  recs.forEach(r => {
    const old = DB[table].get(r.id);
    if (r.sid === undefined) r.sid = (table === 'schools') ? '' : (REG_TABLES.includes(table) && !state.cur ? '' : state.cur);
    r.updatedAt = Math.max(ts, (old && old.updatedAt || 0) + 1);
    if (r.deleted === undefined) r.deleted = false;
    DB[table].set(r.id, r);
  });
  await txMulti([table, 'outbox'], 'readwrite', st => {
    recs.forEach(r => { st[table].put(r); st.outbox.put({ k: table + ':' + r.id, table, rec: r }); });
  });
  await refreshPending();
  emit('local');
  scheduleSync();
}
const saveRec = (t, r) => saveRecs(t, [r]);
const removeRec = (t, r) => saveRec(t, Object.assign({}, r, { deleted: true }));

/* ---------- الشبكة ---------- */
async function api(action, payload) {
  if (!state.apiUrl) throw new Error('لم يُضبط رابط الخدمة (API_URL في config.js)');
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 60000);
  let r;
  try {
    const go = () => fetch(state.apiUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ac.signal, body: JSON.stringify(Object.assign({ action, token: state.token }, payload || {})) });
    try { r = await go(); } catch (e0) { if (e0.name === 'AbortError' || !navigator.onLine) throw e0; await new Promise(x => setTimeout(x, 1500)); r = await go(); }
  } catch (e) { throw new Error(e.name === 'AbortError' ? 'انتهت مهلة الاتصال' : 'تعذّر الاتصال بالخادم'); } finally { clearTimeout(to); }
  if (!r.ok) throw new Error('خطأ في الاتصال (' + r.status + ')');
  return r.json();
}

async function resetSince(kids) {
  const sids = new Set(['']); (kids || []).forEach(k => sids.add(k.sid || ''));
  for (const sid of sids) { await metaSet('since:' + sid, 0); await metaSet('epoch:' + sid, 0); }
}
async function applyLogin(res) {
  const prev = state.user;
  if (prev && prev.id !== res.user.id) {
    if (state.pending && !confirm('توجد تعديلات غير مزامَنة لمستخدم آخر وستُحذف. متابعة؟')) throw new Error('أُلغي الدخول');
    await wipeLocal();
  }
  state.token = res.token; state.user = res.user; state.vapid = res.vapid || '';
  if (res.user.role === 'parent') await resetSince(res.user.kids);
  if (res.user.role !== 'admin' && res.user.role !== 'parent') setCur(res.user.sid); else if (res.user.role === 'parent') setCur((res.user.kids[0] || {}).sid || '');
  await metaSet('session', { token: res.token, user: res.user, vapid: state.vapid });
  emit('login'); syncNow();
}
async function login(username, password) {
  const res = await api('login', { username, password });
  if (!res.ok) throw new Error(res.error || 'فشل الدخول');
  await applyLogin(res);
}
async function parentLogin(username, password) {
  const res = await api('parentLogin', { username, password });
  if (!res.ok) throw new Error(res.error || 'فشل الدخول');
  await applyLogin(res);
}
async function parentRegister(f) {
  const res = await api('parentRegister', f);
  if (!res.ok) throw new Error(res.error || 'تعذّر إنشاء الحساب');
  await applyLogin(res);
}
async function staffActivate(f) {
  const res = await api('staffActivate', f);
  if (!res.ok) throw new Error(res.error || 'تعذّر التفعيل');
  await applyLogin(res);
}
async function parentActivate(phone, code, password) {
  const res = await api('parentActivate', { phone, code, password });
  if (!res.ok) throw new Error(res.error || 'تعذّر التفعيل');
  await applyLogin(res);
}
async function wipeLocal() {
  await txMulti([...TABLES, 'outbox'], 'readwrite', st => { Object.values(st).forEach(s => s.clear()); });
  TABLES.forEach(t => DB[t] = new Map());
  state.pending = 0;
  const ks = ['since:', 'epoch:'];
  for (const k of (await dbAll('meta'))) if (ks.some(p => k.k.startsWith(p))) await txMulti(['meta'], 'readwrite', st => st.meta.delete(k.k));
}
async function logout() {
  await wipeLocal();
  state.token = ''; state.user = null; setCur('');
  await metaSet('session', null);
  emit('logout');
}

/* ---------- المزامنة ---------- */
let syncing = false, syncStart = 0, timer = null, errCount = 0;
function scheduleSync(ms) { clearTimeout(timer); timer = setTimeout(syncNow, ms || 2500); }
async function scopes() {
  const out = new Set(); const u = state.user; if (!u) return [];
  if (u.role === 'admin') out.add('');
  if (u.role === 'parent') (u.kids || []).forEach(k => out.add(k.sid));
  else if (state.cur) out.add(state.cur);
  (await dbAll('outbox')).forEach(o => out.add(o.rec.sid || ''));
  return [...out];
}
async function uploadPending(recs) {
  for (const o of recs) {
    if (o.rec._photo) {
      const r = await api('uploadPhoto', { sid: o.rec.sid, dataUrl: o.rec._photo });
      if (!r.ok) throw new Error(r.error || 'فشل رفع الصورة');
      o.rec.photoId = r.id; delete o.rec._photo;
      DB[o.table].set(o.rec.id, o.rec);
      await txMulti([o.table, 'outbox'], 'readwrite', st => { st[o.table].put(o.rec); st.outbox.put(o); });
    }
  }
}
async function syncNow() {
  if (syncing && Date.now() - syncStart < 90000) return;
  if (!state.token || !state.apiUrl) return;
  if (!navigator.onLine) { setStatus('offline'); return; }
  syncing = true; syncStart = Date.now(); setStatus('syncing');
  let changed = false;
  try {
    for (const sc of await scopes()) {
      const since = (await metaGet('since:' + sc)) || 0, epoch = (await metaGet('epoch:' + sc)) || '';
      let curSince = since;
      for (let round = 0; round < 50; round++) {
        const outbox = (await dbAll('outbox')).filter(o => (o.rec.sid || '') === sc).slice(0, 300);
        await uploadPending(outbox);
        const res = await api('sync', { school: sc, since: curSince, epoch, ops: outbox.map(o => ({ table: o.table, rec: o.rec })) });
        if (!res.ok) {
          if (res.code === 'auth') { state.token = ''; await metaSet('session', { token: '', user: state.user }); emit('auth'); return; }
          throw new Error(res.error || 'فشلت المزامنة');
        }
        if (res.reset) { await wipeLocal(); await metaSet('epoch:' + sc, res.epoch); changed = true; curSince = 0; continue; }
        if (res.epoch && res.epoch !== epoch) await metaSet('epoch:' + sc, res.epoch);
        state.offset = res.serverTime - Date.now(); await metaSet('offset', state.offset);
        if (res.me && state.user) { if (state.user.role === 'parent' && JSON.stringify(res.me.kids || []) !== JSON.stringify(state.user.kids || [])) await resetSince(res.me.kids); state.user = Object.assign({}, state.user, res.me); await metaSet('session', { token: state.token, user: state.user, vapid: state.vapid }); }
        await txMulti(['outbox'], 'readwrite', st => outbox.forEach(o => { const cur = DB[o.table].get(o.rec.id); if (!cur || cur.updatedAt === o.rec.updatedAt) st.outbox.delete(o.k); }));
        const keys = new Set((await dbAll('outbox')).map(o => o.k));
        const writes = {};
        TABLES.forEach(t => ((res.changes || {})[t] || []).forEach(r => { if (!keys.has(t + ':' + r.id)) (writes[t] = writes[t] || []).push(r); }));
        const names = Object.keys(writes);
        if (names.length) {
          await txMulti(names, 'readwrite', st => names.forEach(t => writes[t].forEach(r => st[t].put(r))));
          names.forEach(t => writes[t].forEach(r => DB[t].set(r.id, r)));
          changed = true;
        }
        if (res.rejected && res.rejected.length) { toast('رُفض ' + res.rejected.length + ' تعديل: ' + res.rejected[0].reason, true); await metaSet('since:' + sc, 0); }
        else { curSince = res.serverTime; await metaSet('since:' + sc, curSince); }
        if (outbox.length < 300) break;
      }
    }
    await refreshPending();
    state.lastSync = Date.now(); state.error = ''; errCount = 0;
    setStatus(state.pending ? 'pending' : 'ok');
    if (changed) emit('remote');
    if (state.pending) scheduleSync(8000);
  } catch (e) {
    state.error = e.message || String(e);
    await refreshPending();
    setStatus(!navigator.onLine ? 'offline' : errCount < 1 ? (state.pending ? 'pending' : 'ok') : 'error');
    errCount++; if (navigator.onLine && state.token) scheduleSync(Math.min(60000, 4000 * Math.pow(2, errCount)));
  } finally { syncing = false; }
}
function setStatus(s) { state.status = s; emit('status'); }
window.addEventListener('online', () => syncNow());
window.addEventListener('offline', () => setStatus('offline'));
setInterval(() => { if (state.token && navigator.onLine) syncNow(); }, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.token) syncNow(); });
window.addEventListener('focus', () => { if (state.token) syncNow(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'sync') syncNow(); });

/* ---------- أدوات عامة ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dstr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => dstr(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return dstr(d); };
const DAYNAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const dayName = s => DAYNAMES[new Date(s + 'T12:00:00').getDay()];
const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'ar');
const byOrder = (a, b) => (a.order || 0) - (b.order || 0) || byName(a, b);
const me = () => state.user;
function qNorm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)); }
function qm(text, q) { q = qNorm(q).trim(); if (!q) return true; const t = qNorm(text); return q.split(/\s+/).every(w => t.includes(w)); }
const toEnDigits = s => String(s == null ? '' : s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
const normPhone = s => { let p = toEnDigits(s).replace(/[^0-9]/g, ''); if (p.startsWith('00964')) p = p.slice(5); else if (p.startsWith('964')) p = p.slice(3); if (p.length === 10 && p[0] === '7') p = '0' + p; return p; };

/* حقول إثبات الطالب (مشتركة بين التسجيل الأول وإضافة طالب): المدرسة + اسم الطالب + الرقم الوطني + رمز الطالب أو الهاتف.
   ملاحظة: متصفحات الويب لا تستطيع قراءة شريحة البطاقة الوطنية عبر NFC (تدعم NDEF فقط)، لذا الإدخال يدوي. */
async function loadPublicSchools(sel) {
  try { const r = await api('publicSchools', {}); const l = (r && r.schools) || []; sel.innerHTML = l.length ? l.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('') : '<option value="">لا توجد مدارس</option>'; sel.dataset.n = l.length; }
  catch (e) { sel.innerHTML = '<option value="">تعذّر تحميل المدارس (تحقق من الاتصال)</option>'; }
}
const kidFieldsHtml = p => `<label class="f">المدرسة<select id="${p}sch"><option>جارٍ التحميل…</option></select></label><label class="f">اسم الطالب/ة كما في البطاقة الوطنية<input id="${p}nm" required></label><label class="f">رقم البطاقة الوطنية للطالب/ة<input id="${p}nat" inputmode="numeric" dir="ltr" required></label><label class="f">رمز الطالب من المدرسة أو رقم هاتفك المسجّل لديها<input id="${p}pf" dir="ltr" placeholder="مثال: NR250001 أو 07xxxxxxxxx" required></label><div id="${p}nfc"></div><p class="muted" style="font-size:.8rem">على هاتف أندرويد يدعم NFC اضغط «مسح بطاقة NFC» وقرّب بطاقة الطالب (التي ربطتها المدرسة)، أو اكتب الرمز/الهاتف يدوياً. الاسم والرقم الوطني يُدخلان يدوياً ويُطابَقان مع قوائم المدرسة.</p>`;
function bindKidNfc(p, root) { const h = (root || document).querySelector('#' + p + 'nfc'); if (!h) return; const b = nfcButton(sn => { (root || document).querySelector('#' + p + 'pf').value = sn; }); if (b) h.appendChild(b); }
const kidVals = (p, root) => { const q = i => (root || document).querySelector('#' + p + i); return { schoolId: q('sch').value, name: q('nm').value.trim(), nationalId: toEnDigits(q('nat').value), proof: toEnDigits(q('pf').value.trim()) }; };
