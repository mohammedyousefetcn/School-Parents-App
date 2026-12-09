/**
 * خادم «متابعة الطلبة في المدارس» — Google Apps Script فوق Google Sheets
 * ----------------------------------------------------------------------
 * - ملف Sheets مركزي (السجل): المدارس، الحسابات، أولياء الأمور، رموز التفعيل، اشتراكات الإشعارات.
 * - ملف Sheets مستقل لكل مدرسة يُنشأ تلقائياً عند إضافة المدرسة.
 * - المزامنة «آخر كتابة تفوز» مع ترقيم خادمي (sv) لضمان وصول كل التغييرات.
 * انشره: Deploy ▸ New deployment ▸ Web app ▸ Execute as: Me ▸ Who has access: Anyone.
 */
var CONFIG = {
  // إشعارات Push (اختياري): ضع رابط Cloudflare Worker والسر المشترك ومفتاح VAPID العام
  WORKER_URL: '',
  WORKER_SECRET: '',
  VAPID_PUBLIC: ''
};

var STORED = ['stages', 'grades', 'sections', 'students', 'subjects', 'users', 'assign', 'timetable', 'attendance', 'exams', 'marks', 'homework', 'notices', 'conduct', 'excuses', 'audit', 'inbox', 'posts', 'settings'];
var HEAD = ['id', 'sv', 'updatedAt', 'deleted', 'data'];
var TOKEN_DAYS = 30, PARENT_TOKEN_DAYS = 90, SKEW = 15000;

/*PERMS_BEGIN*/
var ROLE = { admin: 'مدير النظام', principal: 'مدير/ة المدرسة', assistant: 'معاون/ة', counselor: 'مرشد/ة تربوي', teacher: 'معلم/ة – مدرس/ة', mentor: 'مربّي/ة الصف', parent: 'ولي الأمر' };
var STAFF_ROLES = ['principal', 'assistant', 'counselor', 'teacher', 'mentor'];
var ACTIONS = [
  ['manageSchool', 'إعدادات المدرسة وهويتها'], ['manageStructure', 'المراحل والصفوف والشعب والمواد'], ['manageStudents', 'إدارة الطلبة'], ['manageStaff', 'إدارة الكادر وحساباته'],
  ['manageAssign', 'توزيع المعلمين والجدول الأسبوعي'], ['takeAttendance', 'تسجيل الحضور والغياب'], ['editAttendance', 'تعديل حضور مسجّل سابقاً'], ['deleteAttendance', 'حذف حضور مسجّل'],
  ['viewAttendanceAll', 'رؤية حضور كل الشعب'], ['manageExams', 'تعريف الامتحانات'], ['enterMarks', 'إدخال الدرجات'], ['viewMarksAll', 'رؤية درجات كل الشعب'],
  ['printCertificates', 'طباعة الشهادات'], ['manageHomework', 'الواجبات'], ['manageConduct', 'السلوك والملاحظات'], ['viewPrivateNotes', 'رؤية الملاحظات الإرشادية الخاصة'],
  ['sendNotices', 'إصدار التبليغات للأهل'], ['managePosts', 'نشر الأخبار والنشاطات والإعلانات والمجلة'], ['reviewExcuses', 'مراجعة أعذار الغياب'], ['manageParents', 'رموز تفعيل أولياء الأمور'], ['manageCards', 'هويات الطلبة (باركود/RFID)'],
  ['viewReports', 'التقارير'], ['exportData', 'تصدير Excel'], ['importData', 'استيراد Excel'], ['viewAudit', 'سجل التعديلات'],
  ['editLayout', 'ترتيب الواجهة بالسحب والإفلات'], ['managePerms', 'تحديد الصلاحيات'], ['forceLogout', 'إجبار مستخدمين على الخروج']
];
var _all = function () { var o = {}; ACTIONS.forEach(function (a) { o[a[0]] = true; }); return o; };
var DEFAULT_PERMS = {
  principal: Object.assign(_all(), { managePerms: false, forceLogout: false }),
  assistant: { manageStudents: true, manageAssign: true, takeAttendance: true, editAttendance: true, viewAttendanceAll: true, manageExams: true, viewMarksAll: true, printCertificates: true, manageHomework: true, manageConduct: true, sendNotices: true, managePosts: true, reviewExcuses: true, manageParents: true, manageCards: true, viewReports: true, exportData: true, importData: true },
  counselor: { viewAttendanceAll: true, viewMarksAll: true, manageConduct: true, viewPrivateNotes: true, reviewExcuses: true, viewReports: true, exportData: true },
  teacher: { takeAttendance: true, editAttendance: true, enterMarks: true, manageHomework: true, manageConduct: true, viewReports: true, exportData: true },
  mentor: { takeAttendance: true, editAttendance: true, enterMarks: true, manageHomework: true, manageConduct: true, sendNotices: true, reviewExcuses: true, manageParents: true, printCertificates: true, viewReports: true, exportData: true }
};
/*PERMS_END*/

/* ====================== نقطة الدخول ====================== */
var CTX = {};
function doGet() { return out_({ ok: true, app: 'school-app', time: Date.now() }); }
function doPost(e) {
  CTX = {};
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (er) { return out_({ ok: false, error: 'طلب غير صالح' }); }
  try { return out_(route_(req)); }
  catch (er) { return out_({ ok: false, error: String(er && er.message || er) }); }
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fail_(msg, code) { var o = { ok: false, error: msg }; if (code) o.code = code; return o; }

function route_(req) {
  var a = req.action;
  if (a === 'status') return { ok: true, needsSetup: !hasAdmin_() };
  if (a === 'setup') return setup_(req);
  if (a === 'login') return login_(req);
  if (a === 'parentLogin') return parentLogin_(req);
  if (a === 'parentActivate') return parentActivate_(req);
  if (a === 'parentRegister') return parentRegister_(req, null);
  if (a === 'staffActivate') return staffActivate_(req);
  if (a === 'publicSchools') return publicSchools_();
  var u = auth_(req.token);
  if (!u) return fail_('انتهت الجلسة، سجّل الدخول من جديد', 'auth');
  switch (a) {
    case 'sync': return sync_(req, u);
    case 'changePassword': return changePassword_(req, u);
    case 'userSave': return userSave_(req, u);
    case 'usersImport': return usersImport_(req, u);
    case 'userPassword': return userPassword_(req, u);
    case 'userDelete': return userDelete_(req, u);
    case 'adminList': return adminList_(u);
    case 'forceLogout': return forceLogout_(req, u);
    case 'genCodes': return genCodes_(req, u);
    case 'getCodes': return getCodes_(req, u);
    case 'parentAddKid': if (u.role !== 'parent') return fail_('غير مصرّح'); return parentRegister_(req, u);
    case 'parentProfile': if (u.role !== 'parent') return fail_('غير مصرّح'); return parentProfile_(req, u);
    case 'uploadPhoto': return uploadPhoto_(req, u);
    case 'getPhoto': return getPhoto_(req, u);
    case 'pushSubscribe': return pushSubscribe_(req, u);
    case 'ping': return { ok: true, time: Date.now() };
  }
  return fail_('إجراء غير معروف');
}

/* ====================== أدوات عامة ====================== */
function props_() { return PropertiesService.getScriptProperties(); }
function uid_(p) { return (p || '') + Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
function secret_() { var p = props_(), s = p.getProperty('SECRET'); if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('SECRET', s); } return s; }
function bytesToHex_(b) { return b.map(function (x) { return ('0' + ((x + 256) % 256).toString(16)).slice(-2); }).join(''); }
function sha_(s) { return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)); }
function hashPw_(pw, salt) { var h = salt + pw; for (var i = 0; i < 300; i++) h = sha_(h + salt); return h; }
function newSalt_() { return sha_(Utilities.getUuid() + Date.now()).slice(0, 24); }
function normPhone_(s) { var p = String(s || '').replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).replace(/[^0-9]/g, ''); if (p.indexOf('00964') === 0) p = p.slice(5); else if (p.indexOf('964') === 0) p = p.slice(3); if (p.length === 10 && p[0] === '7') p = '0' + p; return p; }
function toEn_(s) { return String(s == null ? '' : s).replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }); }

function makeToken_(p) {
  var body = Utilities.base64EncodeWebSafe(JSON.stringify(p));
  var sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body, secret_()));
  return body + '.' + sig;
}
function readToken_(t) {
  if (!t || String(t).indexOf('.') < 0) return null;
  var parts = String(t).split('.'), sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], secret_()));
  if (sig !== parts[1]) return null;
  var p; try { p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString()); } catch (e) { return null; }
  if (!p || !p.exp || p.exp < Date.now()) return null;
  return p;
}

/* ---------- محاولات الدخول (تقييد) ---------- */
function throttle_(key) { var c = CacheService.getScriptCache(), n = Number(c.get('f:' + key) || 0); if (n >= 8) throw new Error('محاولات كثيرة خاطئة. انتظر 10 دقائق ثم أعد المحاولة.'); return n; }
function failed_(key) { var c = CacheService.getScriptCache(); c.put('f:' + key, String(Number(c.get('f:' + key) || 0) + 1), 600); }
function okLogin_(key) { try { CacheService.getScriptCache().remove('f:' + key); } catch (e) { } }

/* ====================== جداول عامة (id,sv,updatedAt,deleted,data) ====================== */
function openSS_(id) { return SpreadsheetApp.openById(id); }
function reg_() {
  if (CTX.reg) return CTX.reg;
  var p = props_(), id = p.getProperty('REGISTRY_ID'), ss;
  if (id) ss = openSS_(id);
  else { ss = SpreadsheetApp.create('نظام المدارس — السجل المركزي'); p.setProperty('REGISTRY_ID', ss.getId()); }
  CTX.reg = ss; return ss;
}
function schoolSS_(sid) {
  CTX.ss = CTX.ss || {};
  if (CTX.ss[sid]) return CTX.ss[sid];
  var s = getRow_(reg_(), 'schools', sid);
  if (!s || s.deleted) throw new Error('المدرسة غير موجودة');
  if (!s.sheetId) s = ensureSchoolSheet_(s);
  CTX.ss[sid] = openSS_(s.sheetId); return CTX.ss[sid];
}
function ensureSchoolSheet_(s) {
  var ss = SpreadsheetApp.create('مدرسة — ' + s.name);
  s.sheetId = ss.getId();
  writeRecs_(reg_(), 'schools', [s], true);
  return s;
}
function sheet_(ss, name, head) {
  var key = ss.getId() + '|' + name; CTX.sh = CTX.sh || {};
  if (CTX.sh[key]) return CTX.sh[key];
  var sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); var h = head || HEAD; sh.getRange(1, 1, 1, h.length).setValues([h]); }
  CTX.sh[key] = sh; return sh;
}
function lastRow_(sh) { return Math.max(1, sh.getLastRow()); }
/** فهرس id → رقم الصف */
function index_(ss, table) {
  CTX.idx = CTX.idx || {}; var key = ss.getId() + '|' + table;
  if (CTX.idx[key]) return CTX.idx[key];
  var sh = sheet_(ss, table), n = lastRow_(sh) - 1, map = {};
  if (n > 0) sh.getRange(2, 1, n, 1).getValues().forEach(function (r, i) { map[r[0]] = i + 2; });
  CTX.idx[key] = { map: map, n: n }; return CTX.idx[key];
}
function parseRow_(r) { var rec; try { rec = JSON.parse(r[4]); } catch (e) { rec = { id: r[0] }; } rec.id = r[0]; rec.sv = Number(r[1]); rec.updatedAt = Number(r[2]); rec.deleted = !!Number(r[3]); return rec; }
function getRow_(ss, table, id) {
  var ix = index_(ss, table), row = ix.map[id]; if (!row) return null;
  return parseRow_(sheet_(ss, table).getRange(row, 1, 1, 5).getValues()[0]);
}
function rowsByIds_(ss, table, ids) {
  var ix = index_(ss, table), out = {}, sh = sheet_(ss, table), rows = ids.map(function (i) { return ix.map[i]; }).filter(Boolean);
  if (!rows.length) return out;
  if (rows.length > 30) { sh.getRange(2, 1, ix.n, 5).getValues().forEach(function (r) { if (ids.indexOf(r[0]) >= 0) out[r[0]] = parseRow_(r); }); }
  else rows.forEach(function (rw) { var r = sh.getRange(rw, 1, 1, 5).getValues()[0]; out[r[0]] = parseRow_(r); });
  return out;
}
function allRows_(ss, table) {
  var sh = sheet_(ss, table), n = lastRow_(sh) - 1; if (n < 1) return [];
  return sh.getRange(2, 1, n, 5).getValues().map(parseRow_);
}
function metaGet_(ss) {
  var sh = sheet_(ss, '_meta', ['table', 'lastSv']), n = lastRow_(sh) - 1, o = {};
  if (n > 0) sh.getRange(2, 1, n, 2).getValues().forEach(function (r) { o[r[0]] = Number(r[1]); });
  return o;
}
function metaSet_(ss, table, sv) {
  var sh = sheet_(ss, '_meta', ['table', 'lastSv']), n = lastRow_(sh) - 1;
  if (n > 0) { var v = sh.getRange(2, 1, n, 1).getValues(); for (var i = 0; i < v.length; i++) if (v[i][0] === table) { sh.getRange(i + 2, 2).setValue(sv); return; } }
  sh.getRange(n + 2, 1, 1, 2).setValues([[table, sv]]);
}
var _lastSv = 0;
function nextSv_() { var t = Date.now(); _lastSv = t > _lastSv ? t : _lastSv + 1; return _lastSv; }
/** يكتب سجلات كاملة (تُدرج أو تُحدَّث). يعيد أعلى sv */
function writeRecs_(ss, table, recs, keepSv) {
  if (!recs.length) return 0;
  var sh = sheet_(ss, table), ix = index_(ss, table), appendRows = [], maxSv = 0, upd = [];
  recs.forEach(function (rec) {
    var sv = keepSv && rec.sv ? rec.sv : nextSv_(); rec.sv = sv; maxSv = Math.max(maxSv, sv);
    var copy = {}; Object.keys(rec).forEach(function (k) { if (k !== 'sv' && k !== 'updatedAt' && k !== 'deleted' && k !== '_photo') copy[k] = rec[k]; });
    var data = JSON.stringify(copy);
    if (data.length > 45000) throw new Error('السجل أكبر من الحد المسموح');
    var row = [rec.id, sv, rec.updatedAt || sv, rec.deleted ? 1 : 0, data];
    if (ix.map[rec.id]) upd.push([ix.map[rec.id], row]); else { appendRows.push(row); }
  });
  if (upd.length > 25) { // أعد كتابة الجدول دفعة واحدة
    var n = ix.n, all = sh.getRange(2, 1, n, 5).getValues();
    upd.forEach(function (u) { all[u[0] - 2] = u[1]; });
    sh.getRange(2, 1, n, 5).setValues(all);
  } else upd.forEach(function (u) { sh.getRange(u[0], 1, 1, 5).setValues([u[1]]); });
  if (appendRows.length) {
    var start = ix.n + 2; sh.getRange(start, 1, appendRows.length, 5).setValues(appendRows);
    appendRows.forEach(function (r, i) { ix.map[r[0]] = start + i; }); ix.n += appendRows.length;
  }
  metaSet_(ss, table, maxSv);
  return maxSv;
}
function changedSince_(ss, table, since) {
  var sh = sheet_(ss, table), n = lastRow_(sh) - 1; if (n < 1) return [];
  var svs = sh.getRange(2, 2, n, 1).getValues(), hits = [];
  svs.forEach(function (r, i) { if (Number(r[0]) > since) hits.push(i + 2); });
  if (!hits.length) return [];
  if (hits.length > 30) return sh.getRange(2, 1, n, 5).getValues().filter(function (r) { return Number(r[1]) > since; }).map(parseRow_);
  return hits.map(function (rw) { return parseRow_(sh.getRange(rw, 1, 1, 5).getValues()[0]); });
}

/* ====================== الحسابات ====================== */
var CRED_HEAD = ['id', 'username', 'role', 'sid', 'hash', 'salt', 'revokedAt', 'deleted', 'name', 'phone', 'nationalId', 'pending'];
function credsSheet_() { return sheet_(reg_(), 'Creds', CRED_HEAD); }
function creds_() {
  if (CTX.creds) return CTX.creds;
  var sh = credsSheet_(), n = lastRow_(sh) - 1, list = [];
  if (n > 0) sh.getRange(2, 1, n, CRED_HEAD.length).getValues().forEach(function (r, i) { var o = {}; CRED_HEAD.forEach(function (h, j) { o[h] = r[j]; }); o.row = i + 2; o.deleted = !!Number(o.deleted); o.pending = !!Number(o.pending); o.nationalId = String(o.nationalId || ''); o.revokedAt = Number(o.revokedAt) || 0; list.push(o); });
  CTX.creds = list; return list;
}
function credPut_(c) {
  var sh = credsSheet_(), row = [c.id, c.username, c.role, c.sid || '', c.hash, c.salt, c.revokedAt || 0, c.deleted ? 1 : 0, c.name || '', c.phone || '', c.nationalId || '', c.pending ? 1 : 0];
  if (c.row) sh.getRange(c.row, 1, 1, CRED_HEAD.length).setValues([row]);
  else { var r = lastRow_(sh) + 1; sh.getRange(r, 1, 1, CRED_HEAD.length).setValues([row]); c.row = r; }
  CTX.creds = null;
}
function credByName_(un) { un = String(un || '').trim().toLowerCase(); return creds_().filter(function (c) { return !c.deleted && String(c.username).toLowerCase() === un; })[0] || null; }
function credById_(id) { return creds_().filter(function (c) { return c.id === id; })[0] || null; }
function hasAdmin_() { return creds_().some(function (c) { return c.role === 'admin' && !c.deleted; }); }

function setup_(req) {
  if (hasAdmin_()) return fail_('تم الإعداد مسبقاً');
  var un = String(req.username || '').trim(), pw = String(req.password || ''), name = String(req.name || '').trim();
  if (!un || !name) return fail_('الاسم واسم المستخدم مطلوبان');
  if (pw.length < 6) return fail_('كلمة المرور 6 أحرف على الأقل');
  var salt = newSalt_();
  credPut_({ id: uid_('u'), username: un, role: 'admin', sid: '', hash: hashPw_(pw, salt), salt: salt, name: name });
  var g = String(req.groupName || '').trim();
  if (g) writeRecs_(reg_(), 'settings', [{ id: 'group@', sid: '', name: g, updatedAt: Date.now(), deleted: false }]);
  return { ok: true };
}
function userView_(c) { return { id: c.id, name: c.name, username: c.username, role: c.role, sid: c.sid || '', phone: c.phone || '' }; }
function login_(req) {
  var un = String(req.username || '').trim(), key = 'u:' + un.toLowerCase();
  throttle_(key);
  var c = credByName_(un);
  if (c && c.pending) { failed_(key); return fail_('هذا الحساب بانتظار التفعيل ببطاقتك الوطنية من شاشة «أول مرة؟»'); }
  if (!c || hashPw_(String(req.password || ''), c.salt) !== c.hash) { failed_(key); return fail_('اسم المستخدم أو كلمة المرور غير صحيحة'); }
  if (c.role !== 'admin') { var s = getRow_(reg_(), 'schools', c.sid); if (!s || s.deleted) return fail_('المدرسة غير متاحة'); }
  okLogin_(key);
  var now = Math.max(Date.now(), c.revokedAt + 1);
  return { ok: true, token: makeToken_({ u: c.id, iat: now, exp: now + TOKEN_DAYS * 864e5 }), user: userView_(c), vapid: CONFIG.VAPID_PUBLIC };
}
function auth_(token) {
  var p = readToken_(token); if (!p) return null;
  if (String(p.u).charAt(0) === 'p' && p.r === 'parent') {
    var par = parentRow_(p.ph); if (!par || par.revokedAt >= p.iat) return null;
    return { id: p.u, role: 'parent', name: par.name || par.phone, phone: par.phone, username: par.phone, contact: par.contact || '', kids: par.kids, sid: '' };
  }
  var c = credById_(p.u); if (!c || c.deleted || c.revokedAt >= p.iat) return null;
  var u = userView_(c); return u;
}
function changePassword_(req, u) {
  var nw = String(req.newPassword || ''); if (nw.length < 6) return fail_('كلمة المرور الجديدة قصيرة');
  if (u.role === 'parent') {
    var par = parentRow_(u.phone); if (hashPw_(String(req.oldPassword || ''), par.salt) !== par.hash) return fail_('كلمة المرور الحالية غير صحيحة');
    var salt = newSalt_(); par.salt = salt; par.hash = hashPw_(nw, salt); parentPut_(par); return { ok: true };
  }
  var c = credById_(u.id); if (hashPw_(String(req.oldPassword || ''), c.salt) !== c.hash) return fail_('كلمة المرور الحالية غير صحيحة');
  c.salt = newSalt_(); c.hash = hashPw_(nw, c.salt); credPut_(c); return { ok: true };
}

/* ---------- أولياء الأمور ---------- */
var PAR_HEAD = ['phone', 'hash', 'salt', 'revokedAt', 'kids', 'name', 'created', 'contact'];
function parSheet_() { return sheet_(reg_(), 'Parents', PAR_HEAD); }
function parents_() {
  if (CTX.parents) return CTX.parents;
  var sh = parSheet_(), n = lastRow_(sh) - 1, list = [];
  if (n > 0) sh.getRange(2, 1, n, PAR_HEAD.length).getValues().forEach(function (r, i) { var kids = []; try { kids = JSON.parse(r[4] || '[]'); } catch (e) { } list.push({ phone: String(r[0]), hash: r[1], salt: r[2], revokedAt: Number(r[3]) || 0, kids: kids, name: r[5], created: r[6], contact: String(r[7] || ''), row: i + 2 }); });
  CTX.parents = list; return list;
}
function parentRow_(phone) { phone = String(phone); return parents_().filter(function (p) { return p.phone === phone; })[0] || null; }
function parentPut_(p) {
  var sh = parSheet_(), row = [p.phone, p.hash, p.salt, p.revokedAt || 0, JSON.stringify(p.kids || []), p.name || '', p.created || Date.now(), p.contact || ''];
  if (p.row) sh.getRange(p.row, 1, 1, PAR_HEAD.length).setValues([row]); else { var r = lastRow_(sh) + 1; sh.getRange(r, 1, 1, PAR_HEAD.length).setValues([row]); p.row = r; }
  CTX.parents = null;
}
function parentSession_(par) {
  var now = Math.max(Date.now(), (par.revokedAt || 0) + 1);
  return { ok: true, token: makeToken_({ u: 'p' + par.phone, r: 'parent', ph: par.phone, iat: now, exp: now + PARENT_TOKEN_DAYS * 864e5 }), user: { id: 'p' + par.phone, role: 'parent', name: par.name || par.phone, phone: par.contact || '', username: par.phone, kids: par.kids, sid: '' }, vapid: CONFIG.VAPID_PUBLIC };
}
/* اسم مستخدم ولي الأمر: أرقام فقط = رقم هاتف (توافق مع الحسابات القديمة)، وإلا أحرف إنكليزية/أرقام/. _ - */
function normUser_(s) {
  s = String(s || '').trim().replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); });
  if (/^[0-9+\s]+$/.test(s)) return normPhone_(s);
  return s.toLowerCase();
}
function parentLogin_(req) {
  var un = normUser_(req.username || req.phone), key = 'p:' + un; throttle_(key);
  var par = parentRow_(un);
  if (!par || hashPw_(String(req.password || ''), par.salt) !== par.hash) { failed_(key); return fail_('اسم المستخدم أو كلمة المرور غير صحيحة'); }
  okLogin_(key); return parentSession_(par);
}
/* مطابقة الأسماء العربية: توحيد الهمزات والتاء المربوطة والياء، ثم تطابق الاسم الأول وثلاثة أسماء على الأقل (أو كلها إن كانت أقل) */
function normName_(s) {
  return String(s || '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/[ىئ]/g, 'ي').replace(/ؤ/g, 'و').replace(/[^\u0621-\u064Aa-zA-Z\s]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().split(' ').filter(Boolean);
}
function nameMatch_(a, b) {
  var ta = normName_(a), tb = normName_(b); if (!ta.length || !tb.length) return false;
  if (ta[0] !== tb[0]) return false;
  var need = Math.min(3, ta.length, tb.length), common = ta.filter(function (t) { return tb.indexOf(t) >= 0; }).length;
  return common >= need;
}
function randPw_() { var a = 'abcdefghjkmnpqrstuvwxyz23456789', o = ''; for (var i = 0; i < 16; i++) o += a.charAt(Math.floor(Math.random() * a.length)); return o; }
function natDigits_(s) { return String(s || '').replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).replace(/[^0-9]/g, ''); }
function last10_(s) { var d = natDigits_(s); return d.slice(-10); }
/* قائمة المدارس العامة (الاسم فقط) لاختيار المدرسة عند أول تسجيل */
function publicSchools_() { return { ok: true, schools: allRows_(reg_(), 'schools').filter(function (x) { return !x.deleted; }).map(function (x) { return { id: x.id, name: x.name }; }) }; }
/* بحث عن الطالب: رقم وطني + اسم مطابق + (رمز الطالب أو هاتف مسجّل). schoolId اختياري لتضييق البحث */
function findStudentByNat_(nat, name, proof, schoolId) {
  nat = natDigits_(nat); if (nat.length < 8) return { err: 'رقم البطاقة الوطنية غير صحيح' };
  if (!String(name || '').trim()) return { err: 'اكتب اسم الطالب كما في البطاقة' };
  var proofS = String(proof || '').trim(); if (!proofS) return { err: 'أدخل رمز الطالب من المدرسة أو رقم هاتفك المسجّل لديها' };
  var found = null, nameBad = false;
  allRows_(reg_(), 'schools').forEach(function (sc) {
    if (found || sc.deleted || (schoolId && sc.id !== schoolId)) return;
    var ss; try { ss = schoolSS_(sc.id); } catch (e) { return; }
    allRows_(ss, 'students').forEach(function (st) {
      if (found || st.deleted || natDigits_(st.nationalId) !== nat) return;
      if (!nameMatch_(name, st.name)) { nameBad = true; return; }
      found = { sid: sc.id, st: st };
    });
  });
  if (!found) return { err: nameBad ? 'الاسم لا يطابق قوائم المدرسة لهذا الرقم' : 'لم نجد طالباً بهذا الرقم في المدرسة المختارة. تأكد من الرقم أو راجع المدرسة' };
  var hx = function (x) { return String(x || '').replace(/[^0-9a-fA-F]/g, '').toUpperCase(); };
  var okCode = String(found.st.code || '').trim().toUpperCase() === proofS.toUpperCase() || (hx(found.st.cardCode).length >= 6 && hx(found.st.cardCode) === hx(proofS));
  var ph = (found.st.phones || []).map(last10_).filter(Boolean);
  var okPhone = ph.length && /^[0-9٠-٩+\s]+$/.test(proofS) && ph.indexOf(last10_(proofS)) >= 0;
  if (!okCode && !okPhone) return { err: 'رمز الطالب أو الهاتف غير مطابق لما في المدرسة' };
  return found;
}
function parentRegister_(req, u) {
  var nat = natDigits_(req.nationalId), key = 'n:' + nat; throttle_(key);
  var un, pw = String(req.password || ''), par = u ? parentRow_(u.phone) : null;
  if (!u) {
    un = normUser_(req.username);
    if (!/^[a-z0-9._-]{4,30}$/.test(un) && !/^0\d{9,10}$/.test(un)) return fail_('اسم المستخدم 4–30 حرفاً إنكليزياً أو أرقاماً (يُسمح بـ . _ -)');
    if (pw.length < 6) return fail_('كلمة المرور 6 أحرف على الأقل');
  }
  var f = findStudentByNat_(nat, req.name || req.studentName, req.proof || req.phone, String(req.schoolId || '')); if (f.err) { failed_(key); return fail_(f.err); }
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var ss = schoolSS_(f.sid), st = getRow_(ss, 'students', f.st.id);
    if (!st || st.deleted) return fail_('الطالب غير موجود');
    if (!u) {
      par = parentRow_(un);
      if (par) { if (hashPw_(pw, par.salt) !== par.hash) { failed_(key); return fail_('اسم المستخدم مستعمل. اختر اسماً آخر، أو أدخل كلمة مرور هذا الحساب إن كان لك'); } }
      else { var salt = newSalt_(); par = { phone: un, salt: salt, hash: hashPw_(pw, salt), kids: [], name: st.guardian || '', contact: /^[0-9٠-٩+\s]+$/.test(String(req.phone || req.proof || '')) ? normPhone_(req.phone || req.proof) : '', created: Date.now() }; }
    }
    var isNew = !par.kids.some(function (k) { return k.sid === f.sid && k.studentId === st.id; });
    if (isNew) par.kids.push({ sid: f.sid, studentId: st.id });
    if (!par.name && st.guardian) par.name = st.guardian;
    if (!par.contact && /^[0-9٠-٩+\s]+$/.test(String(req.phone || req.proof || ''))) par.contact = normPhone_(req.phone || req.proof);
    parentPut_(par);
    st.card = { nationalId: nat, name: String(req.name || req.studentName || '').trim(), source: 'manual', at: Date.now() };
    st.parentLinked = true; st.updatedAt = Date.now(); writeRecs_(ss, 'students', [st]);
    if (isNew) { try { backfillInbox_(ss, f.sid, st, par); } catch (e) { } }
    okLogin_(key);
    return parentSession_(par);
  } finally { lock.releaseLock(); }
}
function staffActivate_(req) {
  var nat = natDigits_(req.nationalId), key = 'n:' + nat; throttle_(key);
  var sid = String(req.schoolId || ''), un = String(req.username || '').trim(), pw = String(req.password || '');
  if (!/^[A-Za-z0-9_.\-@]{3,40}$/.test(un)) return fail_('اسم المستخدم: أحرف إنكليزية وأرقام فقط (3–40)');
  if (pw.length < 6) return fail_('كلمة المرور 6 أحرف على الأقل');
  var c = creds_().filter(function (x) { return !x.deleted && x.pending && x.sid === sid && natDigits_(x.nationalId) === nat; })[0];
  if (!c || !nameMatch_(req.name, c.name) || last10_(req.phone) !== last10_(c.phone)) { failed_(key); return fail_('البيانات لا تطابق قائمة الكادر في المدرسة، أو أن الحساب مفعّل مسبقاً. راجع إدارة المدرسة'); }
  var other = credByName_(un); if (other && other.id !== c.id) return fail_('اسم المستخدم مستعمل، اختر غيره');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    c.username = un; c.salt = newSalt_(); c.hash = hashPw_(pw, c.salt); c.pending = false; credPut_(c);
    var ss = schoolSS_(sid), old = getRow_(ss, 'users', c.id) || { id: c.id, sid: sid, name: c.name, role: c.role };
    old.username = un; old.pending = false; old.updatedAt = Date.now(); writeRecs_(ss, 'users', [old]);
    okLogin_(key);
    var now = Math.max(Date.now(), (c.revokedAt || 0) + 1);
    return { ok: true, token: makeToken_({ u: c.id, iat: now, exp: now + TOKEN_DAYS * 864e5 }), user: userView_(c), vapid: CONFIG.VAPID_PUBLIC };
  } finally { lock.releaseLock(); }
}
function parentProfile_(req, u) {
  var par = parentRow_(u.phone); if (!par) return fail_('الحساب غير موجود');
  if (req.name !== undefined) par.name = String(req.name || '').trim().slice(0, 60);
  if (req.contact !== undefined) { var c = normPhone_(req.contact); if (c && !/^0\d{9,10}$/.test(c)) return fail_('رقم الهاتف غير صالح'); par.contact = c; }
  if (req.newPassword) {
    if (String(req.newPassword).length < 6) return fail_('كلمة المرور 6 أحرف على الأقل');
    if (hashPw_(String(req.oldPassword || ''), par.salt) !== par.hash) return fail_('كلمة المرور الحالية غير صحيحة');
    par.salt = newSalt_(); par.hash = hashPw_(String(req.newPassword), par.salt);
  }
  parentPut_(par); return parentSession_(par);
}
var CODES_HEAD = ['code', 'sid', 'studentId', 'uses', 'max', 'created'];
function codesSheet_() { return sheet_(reg_(), 'Codes', CODES_HEAD); }
function codes_() {
  var sh = codesSheet_(), n = lastRow_(sh) - 1, list = [];
  if (n > 0) sh.getRange(2, 1, n, CODES_HEAD.length).getValues().forEach(function (r, i) { list.push({ code: String(r[0]), sid: r[1], studentId: r[2], uses: Number(r[3]) || 0, max: Number(r[4]) || 2, created: r[5], row: i + 2 }); });
  return list;
}
function parentActivate_(req) {
  var phone = normPhone_(req.phone), code = String(req.code || '').trim().toUpperCase(), pw = String(req.password || '');
  if (!/^0\d{9,10}$/.test(phone)) return fail_('رقم الهاتف غير صالح');
  if (pw.length < 6) return fail_('كلمة المرور 6 أحرف على الأقل');
  var key = 'a:' + phone; throttle_(key);
  var cd = codes_().filter(function (c) { return c.code === code; })[0];
  if (!cd || cd.uses >= cd.max) { failed_(key); return fail_('رمز التفعيل غير صحيح أو مستعمل'); }
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var ss = schoolSS_(cd.sid), st = getRow_(ss, 'students', cd.studentId);
    if (!st || st.deleted) return fail_('الطالب غير موجود');
    var par = parentRow_(phone);
    if (par) { if (hashPw_(pw, par.salt) !== par.hash) { failed_(key); return fail_('رقم الهاتف مسجّل مسبقاً؛ أدخل كلمة مرور حسابك الحالي لربط الابن/الابنة'); } }
    else { var salt = newSalt_(); par = { phone: phone, salt: salt, hash: hashPw_(pw, salt), kids: [], name: st.guardian || '', contact: phone, created: Date.now() }; }
    var isNew = !par.kids.some(function (k) { return k.sid === cd.sid && k.studentId === cd.studentId; });
    if (isNew) par.kids.push({ sid: cd.sid, studentId: cd.studentId });
    if (!par.name && st.guardian) par.name = st.guardian;
    parentPut_(par);
    codesSheet_().getRange(cd.row, 4).setValue(cd.uses + 1);
    if (!st.parentLinked) { st.parentLinked = true; st.updatedAt = Date.now(); writeRecs_(ss, 'students', [st]); }
    if (isNew) { try { backfillInbox_(ss, cd.sid, st, par); } catch (e) { } }
    okLogin_(key);
    return parentSession_(par);
  } finally { lock.releaseLock(); }
}

/* إشعارات بأثر رجعي: عند ربط ابن/ابنة تُملأ الإشعارات بغيابه وتأخره خلال آخر 60 يوماً (دون Push) */
function backfillInbox_(ss, sc, st, par) {
  var from = isoDate_(Date.now() - 60 * 864e5), exc = allRows_(ss, 'excuses').filter(function (e) { return !e.deleted && e.studentId === st.id && e.status === 'approved'; });
  var subs = {}; allRows_(ss, 'subjects').forEach(function (x) { subs[x.id] = x.name; });
  var son = st.gender === 'f' ? 'ابنتكم' : 'ابنكم', out = [], now = Date.now();
  allRows_(ss, 'attendance').forEach(function (r) {
    if (r.deleted || !r.date || r.date < from) return;
    ['absent', 'late'].forEach(function (k) {
      if ((r[k] || []).indexOf(st.id) < 0) return;
      if (k === 'absent' && exc.some(function (e) { return e.from <= r.date && r.date <= (e.to || e.from); })) return;
      var per = r.period ? 'الحصة ' + r.period + (r.subjectId && subs[r.subjectId] ? ' (' + subs[r.subjectId] + ')' : '') : 'اليوم';
      out.push({ id: uid_('ib'), sid: sc, parentKey: par.phone, studentId: st.id, title: (k === 'absent' ? 'غياب: ' : 'تأخر: ') + st.name, body: (k === 'absent' ? 'سُجّل غياب ' : 'سُجّل تأخر ') + son + ' ' + st.name + ' عن ' + per + ' بتاريخ ' + r.date + '.', ts: new Date(r.date + 'T12:00:00').getTime(), kind: k, updatedAt: now, deleted: false });
    });
  });
  out.sort(function (a, b) { return b.ts - a.ts; }); out = out.slice(0, 100);
  if (out.length) writeRecs_(ss, 'inbox', out);
}

/* ====================== الصلاحيات ====================== */
function settingsOf_(sid) { if (!CTX.set) CTX.set = {}; if (CTX.set[sid] === undefined) CTX.set[sid] = getRow_(schoolSS_(sid), 'settings', 'main@' + sid) || {}; return CTX.set[sid]; }
function can_(u, action, sid) {
  if (u.role === 'admin') return true; if (u.role === 'parent') return false;
  sid = sid || u.sid; var S = settingsOf_(sid);
  var up = (S.userPerms || {})[u.id]; if (up && Object.prototype.hasOwnProperty.call(up, action)) return !!up[action];
  var p = (S.perms || {})[u.role]; if (p && Object.prototype.hasOwnProperty.call(p, action)) return !!p[action];
  return !!(DEFAULT_PERMS[u.role] || {})[action];
}
function mySections_(u, sid) {
  var ss = schoolSS_(sid), set = {};
  allRows_(ss, 'assign').forEach(function (a) { if (!a.deleted && a.userId === u.id) set[a.sectionId] = 1; });
  allRows_(ss, 'sections').forEach(function (s) { if (!s.deleted && s.mentorId === u.id) set[s.id] = 1; });
  return set;
}

/* ====================== المزامنة ====================== */
var NO_SYNC_WRITE = ['users', 'inbox', 'pAtt', 'pMarks'];
function sync_(req, u) {
  var sc = String(req.school || ''), ops = (req.ops || []).slice(0, 400), since = Number(req.since) || 0;
  // التحقق من النطاق
  if (sc === '') { if (u.role !== 'admin') return fail_('غير مصرّح'); }
  else if (u.role === 'admin') { /* مسموح */ }
  else if (u.role === 'parent') { if (!u.kids.some(function (k) { return k.sid === sc; })) return fail_('غير مصرّح'); }
  else if (u.sid !== sc) return fail_('غير مصرّح');
  var epoch = props_().getProperty('EPOCH') || 'e1';
  if (req.epoch && req.epoch !== epoch) return { ok: true, reset: true, epoch: epoch, serverTime: Date.now(), changes: {} };
  var rejected = [], lock = null, events = [];
  if (ops.length) { lock = LockService.getScriptLock(); lock.waitLock(25000); }
  var changes = {}, serverTime;
  try {
    if (ops.length) events = applyOps_(sc, u, ops, rejected);
    serverTime = Date.now();
    changes = pull_(sc, u, since > 0 ? Math.max(0, since - SKEW) : 0);
  } finally { if (lock) lock.releaseLock(); }
  if (events.length) { try { deliver_(sc, events); } catch (e) { /* لا نُفشل المزامنة بسبب الإشعارات */ } }
  var res = { ok: true, serverTime: serverTime, changes: changes, rejected: rejected, epoch: epoch };
  if (u.role === 'parent') res.me = { kids: u.kids, name: u.name }; else res.me = { name: u.name, role: u.role, sid: u.sid };
  return res;
}

function tableOk_(table) { return STORED.indexOf(table) >= 0 || table === 'schools'; }
function applyOps_(sc, u, ops, rejected) {
  var events = [], byTable = {};
  ops.forEach(function (op) {
    var t = op && op.table, r = op && op.rec;
    if (!t || !r || typeof r.id !== 'string' || r.id.length > 90) { rejected.push({ table: t, id: r && r.id, reason: 'سجل غير صالح' }); return; }
    (byTable[t] = byTable[t] || []).push(r);
  });
  Object.keys(byTable).forEach(function (table) {
    var recs = byTable[table], isReg = sc === '';
    if (isReg && table !== 'schools' && table !== 'settings') { recs.forEach(function (r) { rejected.push({ table: table, id: r.id, reason: 'جدول غير متاح في هذا النطاق' }); }); return; }
    var ss = (isReg || table === 'schools') ? reg_() : schoolSS_(sc);
    if (!isReg && table === 'schools') { recs = recs.filter(function (r) { if (r.id !== sc) { rejected.push({ table: table, id: r.id, reason: 'غير مصرّح' }); return false; } return true; }); }
    if (!isReg && table !== 'schools' && !tableOk_(table)) { recs.forEach(function (r) { rejected.push({ table: table, id: r.id, reason: 'جدول غير معروف' }); }); return; }
    var olds = rowsByIds_(ss, table, recs.map(function (r) { return r.id; })), accepted = [];
    recs.forEach(function (r) {
      var old = olds[r.id] || null, why = authWrite_(u, sc, table, r, old);
      if (why) { rejected.push({ table: table, id: r.id, reason: why }); return; }
      if (old && old.updatedAt >= Number(r.updatedAt)) return; // الأحدث يفوز
      var rec = JSON.parse(JSON.stringify(r)); delete rec._photo; delete rec.sv;
      rec.updatedAt = Number(r.updatedAt) || Date.now(); rec.deleted = !!r.deleted; rec.sid = (table === 'schools' || isReg) ? '' : sc;
      protect_(u, table, rec, old);
      accepted.push({ rec: rec, old: old });
    });
    if (!accepted.length) return;
    writeRecs_(ss, table, accepted.map(function (a) { return a.rec; }));
    accepted.forEach(function (a) {
      if (table === 'schools' && !a.rec.sheetId) ensureSchoolSheet_(a.rec);
      var ev = eventsFor_(sc, table, a.rec, a.old); if (ev) events = events.concat(ev);
    });
    if (!isReg && (table === 'students' || table === 'users')) CTX.statsDirty = true;
  });
  if (CTX.statsDirty && sc) updateStats_(sc);
  return events;
}
/** حقول يملكها الخادم فقط */
function protect_(u, table, rec, old) {
  if (table === 'students') { rec.parentLinked = old ? !!old.parentLinked : false; }
  if (table === 'schools') {
    if (old) { rec.sheetId = old.sheetId; rec.stats = old.stats; if (u.role !== 'admin') { rec.key = old.key; rec.type = old.type; } }
    else { delete rec.sheetId; rec.stats = { students: 0, staff: 0 }; }
  }
  if (table === 'audit' && old) { Object.keys(old).forEach(function (k) { rec[k] = old[k]; }); }
}
function authWrite_(u, sc, table, r, old) {
  if (NO_SYNC_WRITE.indexOf(table) >= 0) return 'هذا الجدول للقراءة فقط';
  var json = JSON.stringify(r); if (json.length > 44000) return 'السجل كبير جداً';
  if (u.role === 'admin') { if (table === 'audit' && old) return 'السجل لا يُعدَّل'; return null; }
  if (u.role === 'parent') {
    if (table !== 'excuses') return 'غير مصرّح';
    if (!u.kids.some(function (k) { return k.sid === sc && k.studentId === r.studentId; })) return 'ليس ابنك';
    if (old && (old.parentId !== u.id || old.status !== 'pending')) return 'لا يمكن تعديل هذا العذر';
    if (r.status !== 'pending' || r.parentId !== u.id) return 'حالة غير صالحة';
    if (!r.from || (r.to && r.to < r.from)) return 'تاريخ غير صالح';
    return null;
  }
  // الكادر
  if (sc === '') return 'غير مصرّح';
  var C = function (a) { return can_(u, a, sc); };
  switch (table) {
    case 'schools': return C('manageSchool') ? null : 'غير مصرّح';
    case 'stages': case 'grades': case 'sections': case 'subjects': return C('manageStructure') ? null : 'غير مصرّح';
    case 'students': return (C('manageStudents') || C('manageCards')) ? null : 'غير مصرّح';
    case 'assign': case 'timetable': return C('manageAssign') ? null : 'غير مصرّح';
    case 'exams': return C('manageExams') ? null : 'غير مصرّح';
    case 'attendance':
      if (!C('takeAttendance')) return 'غير مصرّح';
      if (old && !old.deleted && !C('editAttendance')) return 'لا تملك صلاحية تعديل حضور مسجّل';
      if (r.deleted && !C('deleteAttendance') && !(old && old.deleted)) return 'لا تملك صلاحية حذف الحضور';
      if (!C('viewAttendanceAll') && !mySections_(u, sc)[r.sectionId]) return 'ليست شعبتك';
      return null;
    case 'marks':
      if (!C('enterMarks')) return 'غير مصرّح';
      if (!C('viewMarksAll') && !mySections_(u, sc)[r.sectionId]) return 'ليست شعبتك';
      return null;
    case 'homework': if (!C('manageHomework')) return 'غير مصرّح'; if (old && old.userId !== u.id && !C('manageStructure')) return 'ليس واجبك'; return null;
    case 'conduct': if (!C('manageConduct')) return 'غير مصرّح'; if (r.type === 'counsel' && !C('viewPrivateNotes')) return 'غير مصرّح'; if (old && old.userId !== u.id && !C('viewAudit')) return 'ليست ملاحظتك'; return null;
    case 'notices':
      if (!C('sendNotices')) return 'غير مصرّح';
      if (old && old.userId !== u.id && !C('manageSchool')) return 'ليس تبليغك';
      if (!C('viewAttendanceAll') && (!r.aud || (r.aud.t !== 'section' && r.aud.t !== 'student'))) return 'يُسمح بالتبليغ لشعبتك أو طالب منها فقط';
      return null;
    case 'posts': if (!C('managePosts')) return 'غير مصرّح'; if (old && old.userId !== u.id && !C('manageSchool')) return 'ليس منشورك'; return null;
    case 'excuses': return (C('reviewExcuses')) ? null : 'غير مصرّح';
    case 'audit': return old ? 'السجل لا يُعدَّل' : null;
    case 'settings':
      if (/^layout@/.test(r.id)) return C('editLayout') ? null : 'غير مصرّح';
      if (r.id !== 'main@' + sc) return 'غير مصرّح';
      var o = old || {}, same = function (k) { return JSON.stringify(o[k] || null) === JSON.stringify(r[k] || null); };
      if (!(same('perms') && same('userPerms')) && !C('managePerms')) return 'تعديل الصلاحيات غير مسموح';
      var other = Object.keys(r).concat(Object.keys(o)).some(function (k) { return ['perms', 'userPerms', 'updatedAt', 'deleted', 'sv', 'sid', 'id'].indexOf(k) < 0 && JSON.stringify(o[k] === undefined ? null : o[k]) !== JSON.stringify(r[k] === undefined ? null : r[k]); });
      if (other && !C('manageSchool')) return 'تعديل الإعدادات غير مسموح';
      return null;
  }
  return 'جدول غير معروف';
}
function updateStats_(sc) {
  var reg = reg_(), s = getRow_(reg, 'schools', sc); if (!s) return;
  var ss = schoolSS_(sc), cnt = function (t) { return allRows_(ss, t).filter(function (r) { return !r.deleted; }).length; };
  s.stats = { students: cnt('students'), staff: cnt('users') };
  s.updatedAt = Math.max(Number(s.updatedAt) || 0, Date.now());
  writeRecs_(reg, 'schools', [s]); CTX.statsDirty = false;
}

/* ---------- السحب (حسب الدور) ---------- */
function pull_(sc, u, since) {
  var out = {}, reg = reg_(), meta;
  if (sc === '') {
    var rm = metaGet_(reg);
    ['schools', 'settings'].forEach(function (t) { if ((rm[t] || 0) > since) { var l = changedSince_(reg, t, since); if (l.length) out[t] = l; } });
    return out;
  }
  var ss = schoolSS_(sc); meta = metaGet_(ss);
  var rmeta = metaGet_(reg), srow = null;
  if ((rmeta.schools || 0) > since) { srow = getRow_(reg, 'schools', sc); if (srow && srow.sv > since) out.schools = [pubSchool_(srow, u)]; }
  if (u.role === 'parent') return pullParent_(sc, u, since, ss, meta, out);
  var C = function (a) { return can_(u, a, sc); };
  STORED.forEach(function (t) {
    if ((meta[t] || 0) <= since) return;
    var l = changedSince_(ss, t, since);
    if (t === 'inbox') return;
    if (t === 'conduct' && !C('viewPrivateNotes')) l = l.filter(function (r) { return r.type !== 'counsel' || r.userId === u.id; });
    if (t === 'excuses' && !C('reviewExcuses')) l = [];
    if (t === 'audit' && !C('viewAudit')) l = [];
    if (t === 'settings') l = l.filter(function (r) { return !/^layout@/.test(r.id) || true; });
    if (l.length) out[t] = l;
  });
  return out;
}
function pubSchool_(s, u) { var c = JSON.parse(JSON.stringify(s)); if (u.role !== 'admin') delete c.sheetId; return c; }
function pullParent_(sc, u, since, ss, meta, out) {
  var kids = u.kids.filter(function (k) { return k.sid === sc; }), kidIds = {};
  kids.forEach(function (k) { kidIds[k.studentId] = 1; });
  var stu = allRows_(ss, 'students').filter(function (s) { return kidIds[s.id]; }), secIds = {}, gradeIds = {};
  stu.forEach(function (s) { if (!s.deleted) secIds[s.sectionId] = 1; });
  var secs = allRows_(ss, 'sections').filter(function (s) { return secIds[s.id]; });
  secs.forEach(function (s) { gradeIds[s.gradeId] = 1; });
  // جداول صغيرة تُرسل كاملة دائماً لضمان ربط الأبناء الجدد
  out.students = stu.map(function (s) { var c = JSON.parse(JSON.stringify(s)); delete c.cardCode; delete c.nationalId; return c; });
  out.sections = secs;
  out.grades = allRows_(ss, 'grades').filter(function (g) { return gradeIds[g.id]; });
  out.subjects = allRows_(ss, 'subjects');
  out.timetable = allRows_(ss, 'timetable').filter(function (t) { return secIds[t.id]; });
  out.exams = allRows_(ss, 'exams').filter(function (e) { return gradeIds[e.gradeId]; });
  out.users = allRows_(ss, 'users').filter(function (x) { return !x.deleted; }).map(function (x) { return { id: x.id, name: x.name, role: x.role, sid: x.sid, deleted: false, updatedAt: x.updatedAt }; });
  var st = getRow_(ss, 'settings', 'main@' + sc);
  if (st) out.settings = [{ id: st.id, sid: sc, periods: st.periods, terms: st.terms, passMark: st.passMark, year: st.year, parent: st.parent, updatedAt: st.updatedAt, deleted: false }];
  // متغيّرة: تُرسل تدريجياً
  var pAtt = [], pMarks = [];
  if ((meta.attendance || 0) > since) changedSince_(ss, 'attendance', since).forEach(function (r) {
    if (!secIds[r.sectionId]) return;
    stu.forEach(function (s) {
      if (s.sectionId !== r.sectionId) return;
      var id = r.id + '|' + s.id, a = !r.deleted && (r.absent || []).indexOf(s.id) >= 0, l = !r.deleted && (r.late || []).indexOf(s.id) >= 0;
      pAtt.push({ id: id, sid: sc, studentId: s.id, date: r.date, period: r.period, subjectId: r.subjectId, status: a ? 'absent' : 'late', deleted: !(a || l), updatedAt: r.updatedAt });
    });
  });
  if ((meta.marks || 0) > since) changedSince_(ss, 'marks', since).forEach(function (r) {
    if (!secIds[r.sectionId]) return;
    stu.forEach(function (s) {
      if (s.sectionId !== r.sectionId) return;
      var v = r.scores ? r.scores[s.id] : undefined, has = !r.deleted && v !== undefined && v !== null && v !== '';
      pMarks.push({ id: r.id + '|' + s.id, sid: sc, studentId: s.id, examId: r.examId, score: has ? Number(v) : null, deleted: !has, updatedAt: r.updatedAt });
    });
  });
  if (pAtt.length) out.pAtt = pAtt; if (pMarks.length) out.pMarks = pMarks;
  if ((meta.homework || 0) > since) { var hw = changedSince_(ss, 'homework', since).filter(function (h) { return h.deleted || (h.sectionIds || []).some(function (x) { return secIds[x]; }); }); if (hw.length) out.homework = hw; }
  if ((meta.posts || 0) > since) { var ps = changedSince_(ss, 'posts', since).map(function (p) { return p.draft ? { id: p.id, deleted: true, sid: sc, updatedAt: p.updatedAt } : p; }); if (ps.length) out.posts = ps; }
  if ((meta.notices || 0) > since) {
    var nt = changedSince_(ss, 'notices', since).filter(function (n) { var a = n.aud || { t: 'all' }; return n.deleted || a.t === 'all' || (a.t === 'grade' && gradeIds[a.id]) || (a.t === 'section' && secIds[a.id]) || (a.t === 'student' && kidIds[a.id]); });
    if (nt.length) out.notices = nt;
  }
  if ((meta.conduct || 0) > since) { var cd = changedSince_(ss, 'conduct', since).filter(function (c) { return kidIds[c.studentId]; }).map(function (c) { return (c.visible && c.type !== 'counsel') ? c : { id: c.id, deleted: true, sid: sc, updatedAt: c.updatedAt }; }); if (cd.length) out.conduct = cd; }
  if ((meta.excuses || 0) > since) { var ex = changedSince_(ss, 'excuses', since).filter(function (e) { return e.parentId === u.id || kidIds[e.studentId]; }); if (ex.length) out.excuses = ex; }
  if ((meta.inbox || 0) > since) { var ib = changedSince_(ss, 'inbox', since).filter(function (i) { return i.parentKey === u.phone; }); if (ib.length) out.inbox = ib; }
  return out;
}

/* ====================== الإشعارات ====================== */
function eventsFor_(sc, table, rec, old) {
  if (!sc || rec.deleted) return null;
  if (table === 'attendance') {
    var d = rec.date, ok = d && d >= isoDate_(Date.now() - 3 * 864e5);
    if (!ok) return null;
    var oa = old && !old.deleted ? (old.absent || []) : [], ol = old && !old.deleted ? (old.late || []) : [], ev = [];
    (rec.absent || []).forEach(function (s) { if (oa.indexOf(s) < 0) ev.push({ k: 'absent', studentId: s, rec: rec }); });
    (rec.late || []).forEach(function (s) { if (ol.indexOf(s) < 0) ev.push({ k: 'late', studentId: s, rec: rec }); });
    return ev;
  }
  if (table === 'notices' && !old) return [{ k: 'notice', rec: rec }];
  if (table === 'excuses' && old && old.status !== rec.status && rec.parentId) return [{ k: 'excuse', rec: rec }];
  return null;
}
function isoDate_(ms) { var d = new Date(ms + 3 * 3600000); return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2); }
function parentsOfStudent_(sc, sid) { return parents_().filter(function (p) { return p.kids.some(function (k) { return k.sid === sc && k.studentId === sid; }); }); }
function deliver_(sc, events) {
  var ss = schoolSS_(sc), set = settingsOf_(sc), pushOn = (set.parent || {}).push !== false, inbox = [], msgs = [];
  var studentsCache = null, sections = null;
  function stu(id) { return getRow_(ss, 'students', id); }
  function add(parent, studentId, title, body, kind, url) {
    var now = Date.now();
    inbox.push({ id: uid_('ib'), sid: sc, parentKey: parent.phone, studentId: studentId, title: title, body: body, ts: now, kind: kind, updatedAt: now, deleted: false });
    if (pushOn) msgs.push({ phone: parent.phone, payload: { title: title, body: body, url: url || './index.html#/p-inbox', tag: kind + ':' + studentId } });
  }
  events.forEach(function (ev) {
    if (ev.k === 'absent' || ev.k === 'late') {
      var s = stu(ev.studentId); if (!s || s.deleted) return;
      var ex = allRows_(ss, 'excuses').some(function (e) { return !e.deleted && e.studentId === s.id && e.status === 'approved' && e.from <= ev.rec.date && ev.rec.date <= (e.to || e.from); });
      if (ex && ev.k === 'absent') return;
      var son = s.gender === 'f' ? 'ابنتكم' : 'ابنكم', per = ev.rec.period ? 'الحصة ' + ev.rec.period + (ev.rec.subjectId ? ' (' + ((getRow_(ss, 'subjects', ev.rec.subjectId) || {}).name || '') + ')' : '') : 'اليوم';
      var title = (ev.k === 'absent' ? 'غياب: ' : 'تأخر: ') + s.name;
      var body = (ev.k === 'absent' ? 'سُجّل غياب ' : 'سُجّل تأخر ') + son + ' ' + s.name + ' عن ' + per + ' بتاريخ ' + ev.rec.date + '.';
      parentsOfStudent_(sc, s.id).forEach(function (p) { add(p, s.id, title, body, ev.k); });
    } else if (ev.k === 'notice') {
      var n = ev.rec, a = n.aud || { t: 'all' }, all = allRows_(ss, 'students').filter(function (x) { return !x.deleted && x.parentLinked; });
      if (a.t !== 'all') {
        var secs = allRows_(ss, 'sections').filter(function (x) { return !x.deleted; });
        all = all.filter(function (x) { if (a.t === 'student') return x.id === a.id; if (a.t === 'section') return x.sectionId === a.id; var sec = secs.filter(function (z) { return z.id === x.sectionId; })[0]; return sec && sec.gradeId === a.id; });
      }
      var seen = {};
      all.forEach(function (x) { parentsOfStudent_(sc, x.id).forEach(function (p) { if (seen[p.phone]) return; seen[p.phone] = 1; add(p, x.id, (n.important ? '❗ ' : '') + n.title, String(n.body).slice(0, 140), 'notice', './index.html#/p-notices'); }); });
    } else if (ev.k === 'excuse') {
      var e = ev.rec, par = parentRow_(String(e.parentId).replace(/^p/, '')); if (!par) return;
      var st2 = stu(e.studentId) || {};
      add(par, e.studentId, e.status === 'approved' ? 'تم قبول العذر' : e.status === 'rejected' ? 'تم رفض العذر' : 'عذر الغياب قيد المراجعة', 'عذر غياب ' + (st2.name || '') + ' من ' + e.from + (e.reviewNote ? ' — ' + e.reviewNote : ''), 'excuse', './index.html#/p-excuse');
    }
  });
  if (inbox.length) { var lock = LockService.getScriptLock(); lock.waitLock(20000); try { writeRecs_(ss, 'inbox', inbox); } finally { lock.releaseLock(); } }
  if (msgs.length && CONFIG.WORKER_URL) sendPush_(msgs);
}
var PUSH_HEAD = ['phone', 'endpoint', 'sub', 'ts'];
function pushSheet_() { return sheet_(reg_(), 'Push', PUSH_HEAD); }
function pushSubs_() { var sh = pushSheet_(), n = lastRow_(sh) - 1, l = []; if (n > 0) sh.getRange(2, 1, n, 4).getValues().forEach(function (r, i) { l.push({ phone: String(r[0]), endpoint: r[1], sub: r[2], row: i + 2 }); }); return l; }
function sendPush_(msgs) {
  var subs = pushSubs_(), batch = [], map = [];
  msgs.forEach(function (m) { subs.filter(function (s) { return s.phone === m.phone; }).forEach(function (s) { var sub; try { sub = JSON.parse(s.sub); } catch (e) { return; } batch.push({ sub: sub, payload: m.payload }); map.push(s); }); });
  if (!batch.length) return;
  var res = UrlFetchApp.fetch(CONFIG.WORKER_URL, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ secret: CONFIG.WORKER_SECRET, messages: batch }), muteHttpExceptions: true });
  var j; try { j = JSON.parse(res.getContentText()); } catch (e) { return; }
  var dead = []; (j.results || []).forEach(function (r, i) { if (r && (r.status === 404 || r.status === 410)) dead.push(map[i].row); });
  dead.sort(function (a, b) { return b - a; }).forEach(function (row) { pushSheet_().getRange(row, 1, 1, 4).clearContent(); });
}
function pushSubscribe_(req, u) {
  if (u.role !== 'parent') return fail_('للأهل فقط');
  var sub = req.sub; if (!sub || !sub.endpoint) return fail_('اشتراك غير صالح');
  var exist = pushSubs_().filter(function (s) { return s.endpoint === sub.endpoint; })[0], sh = pushSheet_(), row = [u.phone, sub.endpoint, JSON.stringify(sub), Date.now()];
  if (exist) sh.getRange(exist.row, 1, 1, 4).setValues([row]); else sh.getRange(lastRow_(sh) + 1, 1, 1, 4).setValues([row]);
  return { ok: true };
}

/* ====================== الكادر ====================== */
function canStaff_(u, sid) { return u.role === 'admin' || (u.sid === sid && can_(u, 'manageStaff', sid)); }
function checkUserInput_(u, sid, user, isNew, pw) {
  var un = String(user.username || '').trim(), nm = String(user.name || '').trim();
  if (!nm || !un) return 'الاسم واسم المستخدم مطلوبان';
  if (!/^[A-Za-z0-9_.\-@]{3,40}$/.test(un)) return 'اسم المستخدم: أحرف إنكليزية وأرقام فقط (3–40)';
  if (user.role === 'admin') { if (u.role !== 'admin') return 'غير مصرّح'; }
  else { if (STAFF_ROLES.indexOf(user.role) < 0) return 'دور غير صالح'; if (user.role === 'principal' && u.role !== 'admin') return 'تعيين مدير المدرسة من صلاحية مدير النظام'; }
  if (isNew && String(pw || '').length < 6) return 'كلمة المرور 6 أحرف على الأقل';
  var other = credByName_(un); if (other && other.id !== user.id) return 'اسم المستخدم «' + un + '» مستخدم';
  return null;
}
function saveUserCore_(u, sid, user, pw) {
  var existing = user.id ? credById_(user.id) : null;
  if (existing && (existing.sid || '') !== (sid || '')) throw new Error('غير مصرّح');
  var why = checkUserInput_(u, sid, user, !existing, pw); if (why) throw new Error(why);
  var c = existing || { id: uid_('u'), salt: newSalt_(), hash: '' };
  if (existing && existing.role === 'principal' && u.role !== 'admin') throw new Error('تعديل مدير المدرسة من صلاحية مدير النظام');
  c.username = String(user.username).trim(); c.role = user.role; c.sid = sid || ''; c.name = String(user.name).trim(); c.phone = normPhone_(user.phone); c.title = String(user.title || '').slice(0, 30); c.deleted = false;
  if (!existing && user.selfActivate) {
    var nat0 = natDigits_(user.nationalId);
    if (nat0.length < 8) throw new Error('رقم البطاقة الوطنية مطلوب للتفعيل الذاتي');
    if (last10_(user.phone).length < 9) throw new Error('الهاتف مطلوب للتفعيل الذاتي');
    c.pending = true; c.nationalId = nat0;
  } else if (user.nationalId !== undefined && user.nationalId !== '') c.nationalId = natDigits_(user.nationalId);
  if (pw) { c.salt = newSalt_(); c.hash = hashPw_(String(pw), c.salt); }
  credPut_(c);
  if (sid) writeRecs_(schoolSS_(sid), 'users', [{ id: c.id, sid: sid, name: c.name, username: c.username, role: c.role, title: c.title, phone: c.phone, pending: !!c.pending, updatedAt: Date.now(), deleted: false }]);
  return c;
}
function userSave_(req, u) {
  var sid = req.user && req.user.role === 'admin' ? '' : String(req.school || '');
  if (sid === '') { if (u.role !== 'admin') return fail_('غير مصرّح'); } else if (!canStaff_(u, sid)) return fail_('غير مصرّح');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { var c = saveUserCore_(u, sid, req.user, req.password); if (sid) updateStats_(sid); return { ok: true, id: c.id }; }
  catch (e) { return fail_(e.message); } finally { lock.releaseLock(); }
}
function usersImport_(req, u) {
  var sid = String(req.school || ''); if (!sid || !canStaff_(u, sid)) return fail_('غير مصرّح');
  var lock = LockService.getScriptLock(); lock.waitLock(25000); var done = 0, errors = [];
  try {
    (req.users || []).slice(0, 300).forEach(function (x, i) {
      try {
        var ex = credByName_(x.username);
        if (ex && ex.sid === sid) saveUserCore_(u, sid, { id: ex.id, name: x.name, username: x.username, role: x.role, title: x.title, phone: x.phone, nationalId: x.nationalId }, x.password || null);
        else saveUserCore_(u, sid, { name: x.name, username: x.username, role: x.role, title: x.title, phone: x.phone, nationalId: x.nationalId, selfActivate: !!x.selfActivate }, x.selfActivate ? randPw_() : x.password);
        done++;
      } catch (e) { errors.push('صف ' + (i + 1) + ' (' + x.username + '): ' + e.message); }
    });
    updateStats_(sid);
  } finally { lock.releaseLock(); }
  return { ok: true, done: done, errors: errors };
}
function userPassword_(req, u) {
  var c = credById_(req.userId); if (!c) return fail_('المستخدم غير موجود');
  if (c.role === 'admin') { if (u.role !== 'admin') return fail_('غير مصرّح'); } else if (!canStaff_(u, c.sid)) return fail_('غير مصرّح');
  if (c.role === 'principal' && u.role !== 'admin') return fail_('كلمة مرور مدير المدرسة من صلاحية مدير النظام');
  if (String(req.password || '').length < 6) return fail_('كلمة المرور 6 أحرف على الأقل');
  c.salt = newSalt_(); c.hash = hashPw_(String(req.password), c.salt); c.revokedAt = Date.now(); credPut_(c); return { ok: true };
}
function userDelete_(req, u) {
  var c = credById_(req.userId); if (!c) return fail_('المستخدم غير موجود');
  if (c.id === u.id) return fail_('لا يمكنك حذف نفسك');
  if (c.role === 'admin') { if (u.role !== 'admin') return fail_('غير مصرّح'); } else if (!canStaff_(u, c.sid)) return fail_('غير مصرّح');
  if (c.role === 'principal' && u.role !== 'admin') return fail_('حذف مدير المدرسة من صلاحية مدير النظام');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    c.deleted = true; c.revokedAt = Date.now(); credPut_(c);
    if (c.sid) { writeRecs_(schoolSS_(c.sid), 'users', [{ id: c.id, sid: c.sid, name: c.name, username: c.username, role: c.role, updatedAt: Date.now(), deleted: true }]); updateStats_(c.sid); }
  } finally { lock.releaseLock(); }
  return { ok: true };
}
function adminList_(u) { if (u.role !== 'admin') return fail_('غير مصرّح'); return { ok: true, users: creds_().filter(function (c) { return c.role === 'admin' && !c.deleted; }).map(userView_) }; }
function forceLogout_(req, u) {
  var sid = String(req.school || ''); if (u.role !== 'admin' && !(u.sid === sid && can_(u, 'forceLogout', sid))) return fail_('غير مصرّح');
  var ids = req.userIds || [], now = Date.now(), n = 0;
  creds_().forEach(function (c) {
    if (c.deleted || c.id === u.id) return; if (u.role !== 'admin' && c.sid !== sid) return; if (u.role !== 'admin' && c.role === 'principal' && u.role !== 'principal') return;
    if (ids.length && ids.indexOf(c.id) < 0) return;
    if (!ids.length && sid && c.sid !== sid) return;
    c.revokedAt = now; credPut_(c); n++;
  });
  return { ok: true, count: n };
}

/* ====================== رموز التفعيل ====================== */
function genCodes_(req, u) {
  var sid = String(req.school || ''); if (!sid || !(u.role === 'admin' || (u.sid === sid && can_(u, 'manageParents', sid)))) return fail_('غير مصرّح');
  var s = getRow_(reg_(), 'schools', sid), ss = schoolSS_(sid), have = codes_(), sh = codesSheet_(), added = 0, key = (s && s.key) || 'S';
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    (req.studentIds || []).slice(0, 1500).forEach(function (id) {
      var st = getRow_(ss, 'students', id); if (!st || st.deleted) return;
      var ex = have.filter(function (c) { return c.sid === sid && c.studentId === id; })[0];
      if (ex && !req.force) return;
      var code; do { code = key + '-' + String(100000 + Math.floor(Math.random() * 900000)); } while (have.some(function (c) { return c.code === code; }));
      var row = [code, sid, id, 0, 2, Date.now()];
      if (ex) { sh.getRange(ex.row, 1, 1, 6).setValues([row]); ex.code = code; ex.uses = 0; }
      else { var r = lastRow_(sh) + 1; sh.getRange(r, 1, 1, 6).setValues([row]); have.push({ code: code, sid: sid, studentId: id, row: r, uses: 0, max: 2 }); }
      added++;
    });
  } finally { lock.releaseLock(); }
  return { ok: true, added: added };
}
function getCodes_(req, u) {
  var sid = String(req.school || ''); if (!sid || !(u.role === 'admin' || (u.sid === sid && can_(u, 'manageParents', sid)))) return fail_('غير مصرّح');
  var ss = schoolSS_(sid), ids = {}; allRows_(ss, 'students').forEach(function (s) { if (!s.deleted && (!req.sectionId || s.sectionId === req.sectionId)) ids[s.id] = 1; });
  var map = {}; codes_().forEach(function (c) { if (c.sid === sid && ids[c.studentId]) map[c.studentId] = c.code; });
  return { ok: true, codes: map };
}

/* ====================== الصور (أعذار الغياب) ====================== */
function photoFolder_() {
  var p = props_(), id = p.getProperty('PHOTO_FOLDER'), f;
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { } }
  f = DriveApp.createFolder('صور أعذار المدارس'); p.setProperty('PHOTO_FOLDER', f.getId()); return f;
}
function uploadPhoto_(req, u) {
  var m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(String(req.dataUrl || ''));
  if (!m) return fail_('صورة غير صالحة');
  if (m[2].length > 220000) return fail_('الصورة كبيرة');
  if (u.role === 'parent') { var okk = u.kids.some(function (k) { return k.sid === req.sid; }); if (!okk) return fail_('غير مصرّح'); }
  else if (u.role !== 'admin' && u.sid !== req.sid) return fail_('غير مصرّح');
  var blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], 'excuse-' + Date.now() + '.jpg');
  var f = photoFolder_().createFile(blob);
  return { ok: true, id: f.getId() };
}
function getPhoto_(req, u) {
  var sid = String(req.school || ''), id = String(req.id || ''); if (!id) return fail_('معرّف ناقص');
  var ss = schoolSS_(sid), ex = allRows_(ss, 'excuses').filter(function (e) { return e.photoId === id && !e.deleted; })[0];
  if (!ex) return fail_('الصورة غير موجودة');
  var ok = u.role === 'admin' || (u.role === 'parent' && ex.parentId === u.id) || (u.sid === sid && can_(u, 'reviewExcuses', sid));
  if (!ok) return fail_('غير مصرّح');
  var f = DriveApp.getFileById(id), b = f.getBlob();
  return { ok: true, dataUrl: 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()) };
}
