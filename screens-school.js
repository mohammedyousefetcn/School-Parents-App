'use strict';
/* السلوك، التبليغات، الأعذار، أولياء الأمور، الهويات */
const secOptsFor = () => mySections().sort((a, b) => sectionName(a.id).localeCompare(sectionName(b.id), 'ar'));

/* ================= السلوك والملاحظات ================= */
reg('conduct', {
  title: 'السلوك والملاحظات',
  render(m) {
    const secs = secOptsFor(), ids = new Set(secs.map(s => s.id)), fs = qparams().get('sec') || '';
    const visibleType = c => c.type !== 'counsel' || can('viewPrivateNotes') || c.userId === me().id;
    m.innerHTML = `<div class="row"><h2 class="grow">السلوك والملاحظات</h2><button class="btn" id="addC">+ ملاحظة</button></div><div class="filters"><select id="cS"><option value="">كل الشعب</option>${secs.map(s => `<option value="${s.id}"${fs === s.id ? ' selected' : ''}>${esc(sectionName(s.id))}</option>`).join('')}</select><select id="cT"><option value="">كل الأنواع</option>${Object.entries(CONDUCT_TYPES).filter(x => x[0] !== 'counsel' || can('viewPrivateNotes')).map(x => `<option value="${x[0]}">${x[1]}</option>`).join('')}</select><input type="search" id="cQ" placeholder="بحث"></div><div class="card" id="cList"></div>`;
    const draw = () => {
      const rows = live('conduct').filter(c => { const s = get('students', c.studentId); return s && ids.has(s.sectionId) && visibleType(c) && (!$('#cS').value || s.sectionId === $('#cS').value) && (!$('#cT').value || c.type === $('#cT').value) && qm(s.name + ' ' + c.text, $('#cQ').value); }).sort((a, b) => b.date.localeCompare(a.date));
      $('#cList').innerHTML = tableHtml([{ h: 'التاريخ', f: c => esc(c.date), s: c => c.date }, { h: 'الطالب', f: c => esc((get('students', c.studentId) || {}).name), cls: 'wrap' }, { h: 'الشعبة', f: c => esc(sectionName((get('students', c.studentId) || {}).sectionId)) }, { h: 'النوع', f: c => badge(CONDUCT_TYPES[c.type], c.type === 'positive' ? 'ok' : c.type === 'negative' ? 'bad' : c.type === 'counsel' ? 'exc' : '') }, { h: 'التفاصيل', f: c => esc(c.text), cls: 'wrap' }, { h: 'الأهل', f: c => c.visible ? 'يظهر' : '—' }, { h: 'بواسطة', f: c => esc(userName(c.userId)) }, { h: '', nosort: 1, f: c => (c.userId === me().id || isAdmin() || can('viewAudit')) ? `<button class="btn ghost sm" data-d="${c.id}">حذف</button>` : '' }], rows, { empty: 'لا ملاحظات' });
      $$('[data-d]', m).forEach(b => b.onclick = async () => { if (await confirmBox('حذف الملاحظة؟', 'حذف', true)) removeRec('conduct', get('conduct', b.dataset.d)); });
    };
    ['cS', 'cT', 'cQ'].forEach(i => $('#' + i).oninput = draw); draw();
    $('#addC').onclick = () => formModal({
      title: 'ملاحظة جديدة', fields: [{ k: 'sec', label: 'الشعبة', type: 'select', value: fs || (secs[0] || {}).id, options: secs.map(s => [s.id, sectionName(s.id)]) }, { k: 'studentId', label: 'الطالب', type: 'select', options: [] }, { k: 'type', label: 'النوع', type: 'select', value: 'note', options: Object.entries(CONDUCT_TYPES).filter(x => x[0] !== 'counsel' || can('viewPrivateNotes')) }, { k: 'date', label: 'التاريخ', type: 'date', value: today() }, { k: 'text', label: 'التفاصيل', type: 'textarea', req: 1 }, { k: 'visible', label: 'يظهر لولي الأمر', type: 'checkbox', value: true }],
      onOpen: ov => { const fill = () => { $('#ff_studentId', ov).innerHTML = studentsOf($('#ff_sec', ov).value).map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join(''); }; $('#ff_sec', ov).onchange = fill; fill(); $('#ff_type', ov).onchange = e => { if (e.target.value === 'counsel') $('#ff_visible', ov).checked = false; }; },
      onSubmit: async v => { if (!v.studentId) throw new Error('اختر الطالب'); await saveRec('conduct', { id: uid('cd'), studentId: v.studentId, type: v.type, date: v.date, text: v.text, visible: v.type === 'counsel' ? false : v.visible, userId: me().id }); toast('تم'); }
    });
  }
});

/* ================= التبليغات ================= */
const audLabel = a => !a || a.t === 'all' ? 'كل أولياء الأمور' : a.t === 'grade' ? 'صف: ' + gradeName(a.id) : a.t === 'section' ? 'شعبة: ' + sectionName(a.id) : 'الطالب: ' + ((get('students', a.id) || {}).name || '');
reg('notices', {
  title: 'التبليغات لأولياء الأمور',
  render(m) {
    const list = live('notices').sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
    m.innerHTML = `<div class="row"><h2 class="grow">التبليغات</h2><button class="btn" id="addN">+ تبليغ جديد</button></div><div class="card">${tableHtml([{ h: 'التاريخ', f: n => esc(n.date), s: n => n.date }, { h: 'العنوان', f: n => (n.important ? '❗ ' : '') + esc(n.title), cls: 'wrap' }, { h: 'الموجَّه إليهم', f: n => esc(audLabel(n.aud)), cls: 'wrap' }, { h: 'المرسل', f: n => esc(userName(n.userId)) }, { h: '', nosort: 1, f: n => `<button class="btn ghost sm" data-v="${n.id}">عرض</button>${(n.userId === me().id || isAdmin() || can('manageSchool')) ? ` <button class="btn ghost sm" data-d="${n.id}">حذف</button>` : ''}` }], list, { empty: 'لا تبليغات بعد' })}</div>`;
    $$('[data-v]', m).forEach(b => b.onclick = () => { const n = get('notices', b.dataset.v); modal({ title: n.title, body: `<p class="muted">${esc(n.date)} — ${esc(audLabel(n.aud))}</p><p style="white-space:pre-line">${esc(n.body)}</p>` }); });
    $$('[data-d]', m).forEach(b => b.onclick = async () => { if (await confirmBox('حذف التبليغ؟', 'حذف', true)) removeRec('notices', get('notices', b.dataset.d)); });
    $('#addN').onclick = () => {
      const wide = seesAllSections(), secs = secOptsFor();
      const types = (wide ? [['all', 'كل أولياء الأمور'], ['grade', 'صف كامل']] : []).concat([['section', 'شعبة'], ['student', 'طالب بعينه']]);
      formModal({ title: 'تبليغ جديد', fields: [{ k: 'title', label: 'العنوان', req: 1 }, { k: 'body', label: 'نص التبليغ', type: 'textarea', req: 1 }, { k: 't', label: 'الموجَّه إلى', type: 'select', options: types }, { k: 'target', label: 'التحديد', type: 'select', options: [] }, { k: 'important', label: 'مهم (يظهر بعلامة تنبيه)', type: 'checkbox' }],
        onOpen: ov => { const fill = () => { const t = $('#ff_t', ov).value, el = $('#ff_target', ov); el.parentElement.style.display = t === 'all' ? 'none' : ''; el.innerHTML = t === 'grade' ? gradeOptions().map(g => `<option value="${g[0]}">${esc(g[1])}</option>`).join('') : t === 'section' ? secs.map(s => `<option value="${s.id}">${esc(sectionName(s.id))}</option>`).join('') : live('students').filter(s => secs.some(x => x.id === s.sectionId)).sort(byName).map(s => `<option value="${s.id}">${esc(s.name + ' — ' + sectionName(s.sectionId))}</option>`).join(''); }; $('#ff_t', ov).onchange = fill; fill(); },
        onSubmit: async v => { const aud = v.t === 'all' ? { t: 'all' } : { t: v.t, id: v.target }; await saveRec('notices', { id: uid('nt'), title: v.title, body: v.body, aud, date: today(), userId: me().id, important: v.important }); toast('أُرسل التبليغ وسيصل الأهل فور المزامنة'); } });
    };
  }
});

/* ================= أعذار الغياب (للكادر) ================= */
const EXC_ST = { pending: ['بانتظار المراجعة', 'warn'], approved: ['مقبول', 'ok'], rejected: ['مرفوض', 'bad'] };
async function showExcusePhoto(e) {
  modal({ title: 'صورة العذر', body: '<div id="exImg" class="muted">جارٍ التحميل…</div>' });
  try { const r = await api('getPhoto', { school: e.sid || state.cur, id: e.photoId }); if (!r.ok) throw new Error(r.error); $('#exImg').innerHTML = `<img src="${r.dataUrl}" style="max-width:100%">`; } catch (er) { $('#exImg').innerHTML = '<span class="err">' + esc(er.message) + '</span>'; }
}
reg('excuses', {
  title: 'أعذار الغياب',
  render(m) {
    const ids = new Set(secOptsFor().map(s => s.id)), st = qparams().get('st') || 'pending';
    const list = live('excuses').filter(e => { const s = get('students', e.studentId); return s && ids.has(s.sectionId) && (!st || e.status === st); }).sort((a, b) => b.updatedAt - a.updatedAt);
    m.innerHTML = `<div class="row"><h2 class="grow">أعذار الغياب</h2><button class="btn" id="addX">+ تسجيل عذر</button></div><div class="tabs">${[['pending', 'بانتظار المراجعة'], ['approved', 'المقبولة'], ['rejected', 'المرفوضة'], ['', 'الكل']].map(x => `<a class="tab${st === x[0] ? ' on' : ''}" href="#/excuses?st=${x[0]}">${x[1]}</a>`).join('')}</div><div class="card">${tableHtml([{ h: 'الطالب', f: e => esc((get('students', e.studentId) || {}).name), cls: 'wrap' }, { h: 'الشعبة', f: e => esc(sectionName((get('students', e.studentId) || {}).sectionId)) }, { h: 'من', f: e => esc(e.from), s: e => e.from }, { h: 'إلى', f: e => esc(e.to || e.from) }, { h: 'السبب', f: e => esc(e.reason || '') + (e.photoId ? ` <a href="#" data-ph="${e.id}">📎 صورة</a>` : ''), cls: 'wrap' }, { h: 'الحالة', f: e => badge(EXC_ST[e.status][0], EXC_ST[e.status][1]) + (e.reviewNote ? `<div class="muted">${esc(e.reviewNote)}</div>` : '') }, { h: '', nosort: 1, f: e => e.status === 'pending' ? `<button class="btn sm" data-ok="${e.id}">قبول</button> <button class="btn ghost sm" data-no="${e.id}">رفض</button>` : `<button class="btn ghost sm" data-re="${e.id}">إعادة النظر</button>` }], list, { empty: 'لا أعذار' })}</div>`;
    const review = (id, status) => formModal({ title: status === 'approved' ? 'قبول العذر' : status === 'rejected' ? 'رفض العذر' : 'إعادة العذر للمراجعة', fields: [{ k: 'note', label: 'ملاحظة (اختياري)', type: 'textarea' }], onSubmit: async v => { const e = get('excuses', id); await saveRec('excuses', Object.assign({}, e, { status, reviewNote: v.note, reviewedBy: me().id, reviewedAt: Date.now() })); audit('excuses', id, status, (get('students', e.studentId) || {}).name); toast('تم'); } });
    $$('[data-ok]', m).forEach(b => b.onclick = () => review(b.dataset.ok, 'approved'));
    $$('[data-no]', m).forEach(b => b.onclick = () => review(b.dataset.no, 'rejected'));
    $$('[data-re]', m).forEach(b => b.onclick = () => review(b.dataset.re, 'pending'));
    $$('[data-ph]', m).forEach(a => a.onclick = ev => { ev.preventDefault(); showExcusePhoto(get('excuses', a.dataset.ph)); });
    $('#addX').onclick = () => formModal({ title: 'تسجيل عذر غياب (بلاغ هاتفي أو ورقي)', fields: [{ k: 'sec', label: 'الشعبة', type: 'select', options: secOptsFor().map(s => [s.id, sectionName(s.id)]) }, { k: 'studentId', label: 'الطالب', type: 'select', options: [] }, { k: 'from', label: 'من تاريخ', type: 'date', value: today(), req: 1 }, { k: 'to', label: 'إلى تاريخ', type: 'date', value: today() }, { k: 'reason', label: 'السبب', type: 'textarea' }, { k: 'approved', label: 'قبوله مباشرة', type: 'checkbox', value: true }],
      onOpen: ov => { const fill = () => { $('#ff_studentId', ov).innerHTML = studentsOf($('#ff_sec', ov).value).map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join(''); }; $('#ff_sec', ov).onchange = fill; fill(); },
      onSubmit: async v => { if (!v.studentId) throw new Error('اختر الطالب'); await saveRec('excuses', { id: uid('xc'), studentId: v.studentId, from: v.from, to: v.to || v.from, reason: v.reason, status: v.approved ? 'approved' : 'pending', byStaff: me().id, reviewedBy: v.approved ? me().id : '', reviewedAt: Date.now() }); toast('تم'); } });
  }
});

/* ================= أولياء الأمور (رموز التفعيل) ================= */
function activationText(s, code) {
  const sc = school() || {}, url = location.origin + location.pathname.replace(/index\.html$/, '');
  return `مدرسة ${sc.name}\nولي أمر الطالب/ة: ${s.name}\nلتفعيل حسابكم في تطبيق متابعة الطلبة:\n1) افتحوا الرابط: ${url}\n2) اختاروا «ولي الأمر» ثم «أول مرة؟ فعّل حسابك»\n3) أدخلوا رقم هاتفكم ورمز التفعيل: ${code}\n4) اختاروا كلمة مرور.`;
}
reg('parents', {
  title: 'أولياء الأمور ورموز التفعيل', noSoft: true,
  async render(m) {
    const secs = secOptsFor(), sid = qparams().get('sec') || (secs[0] || {}).id;
    m.innerHTML = `<div class="card"><div class="filters"><select id="pS">${secs.map(s => `<option value="${s.id}"${s.id === sid ? ' selected' : ''}>${esc(sectionName(s.id))}</option>`).join('')}</select><button class="btn" id="pGen">توليد رموز لمن لا رمز له</button><button class="btn ghost" id="pPrint">طباعة قسائم الرموز</button><button class="btn ghost" id="pXls">تصدير Excel</button></div><div id="pList" class="muted">جارٍ تحميل الرموز…</div></div>`;
    $('#pS').onchange = e => { location.hash = '#/parents?sec=' + e.target.value; };
    let codes = {};
    const stu = sid ? studentsOf(sid) : [];
    const draw = () => {
      $('#pList').innerHTML = tableHtml([{ h: '#', f: (s, i) => i + 1, nosort: 1 }, { h: 'الطالب', f: s => esc(s.name), s: s => s.name }, { h: 'ولي الأمر', f: s => esc(s.guardian || '') }, { h: 'الهاتف', f: s => esc((s.phones || []).join(' / ')), cls: 'ltr' }, { h: 'الحالة', f: s => s.parentLinked ? badge('مُفعّل', 'ok') : badge('بانتظار التفعيل', 'warn') }, { h: 'رمز التفعيل', f: s => `<code class="ltr">${esc(codes[s.id] || '—')}</code>`, s: s => codes[s.id] || '' }, { h: '', nosort: 1, f: s => codes[s.id] && !s.parentLinked ? `<a class="btn ghost sm" target="_blank" rel="noopener" href="https://wa.me/964${normPhone((s.phones || [])[0] || '').replace(/^0/, '')}?text=${encodeURIComponent(activationText(s, codes[s.id]))}">واتساب</a>` : '' }], stu, { empty: 'لا طلبة' });
    };
    const load = async () => { try { const r = await api('getCodes', { school: state.cur, sectionId: sid }); if (!r.ok) throw new Error(r.error); codes = r.codes || {}; } catch (e) { toast(e.message, true); } draw(); };
    await load();
    $('#pGen').onclick = async () => { const ids = stu.filter(s => !codes[s.id]).map(s => s.id); if (!ids.length) return toast('لكل الطلبة رموز'); if (state.pending) { toast('مزامنة الطلبة أولاً…'); await syncNow(); if (state.pending) return toast('تعذّرت المزامنة، تحقق من الاتصال ثم أعد المحاولة', true); } const r = await api('genCodes', { school: state.cur, studentIds: ids }); if (!r.ok) return toast(r.error, true); await load(); toast('وُلّدت ' + (r.added == null ? ids.length : r.added) + ' رمزاً'); };
    $('#pPrint').onclick = () => { const rows = stu.filter(s => codes[s.id] && !s.parentLinked); if (!rows.length) return toast('لا رموز للطباعة', true); const url = location.origin + location.pathname.replace(/index\.html$/, ''); printHtml('رموز التفعيل', `${printHead('قسائم تفعيل حسابات أولياء الأمور — ' + sectionName(sid))}<div class="slips">${rows.map(s => `<div class="slip"><b>${esc(s.name)}</b><div>${esc(sectionName(s.sectionId))}</div><div>رمز التفعيل: <span class="code">${esc(codes[s.id])}</span></div><div class="sm">${esc(url)}</div></div>`).join('')}</div>`, '.slips{display:grid;grid-template-columns:1fr 1fr;gap:8px}.slip{border:1px dashed #333;padding:8px;font-size:13px;page-break-inside:avoid}.code{font:bold 18px monospace;letter-spacing:1px;direction:ltr;display:inline-block}.sm{font-size:10px;direction:ltr;word-break:break-all}'); };
    $('#pXls').onclick = () => exportXlsx('رموز التفعيل ' + sectionName(sid), [{ name: 'الرموز', rows: [['الطالب', 'رقم الطالب', 'ولي الأمر', 'الهاتف', 'الحالة', 'رمز التفعيل']].concat(stu.map(s => [s.name, s.code, s.guardian || '', (s.phones || [])[0] || '', s.parentLinked ? 'مفعّل' : 'بانتظار', codes[s.id] || ''])), widths: [28, 14, 24, 16, 12, 18] }]);
  }
});

/* ================= هويات الطلبة ================= */
const ORD_AR = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر'];
const ORD_EN = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
/* اسم الصف/الشعبة بالإنكليزية (تقريبي): «الأول الابتدائي / أ» → «1st Primary / A» */
function classEn(text) {
  const t = String(text || ''); let out = t;
  const i = ORD_AR.findIndex(o => new RegExp('(^|\\s)' + o + '(\\s|$)').test(t));
  if (i >= 0) { const st = /ابتدائ/.test(t) ? 'Primary' : /متوسط/.test(t) ? 'Intermediate' : /إعداد|اعداد/.test(t) ? 'Preparatory' : /ثانو/.test(t) ? 'Secondary' : ''; out = ORD_EN[i] + (st ? ' ' + st : ''); const m = t.split('/')[1]; if (m) { const L = { 'أ': 'A', 'ب': 'B', 'ج': 'C', 'د': 'D', 'هـ': 'E', 'ه': 'E', 'و': 'F' }[m.trim()] || m.trim(); out += ' / ' + L; } }
  return out;
}
function defaultExpiry() { const y = String((SET() || {}).year || '').match(/(\d{4})\D+(\d{4})/); return y ? y[2] + '-06-30' : new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10); }
function cardOpts() {
  const S = SET(), o = S.cardOpt || {}, sc = school() || {};
  return Object.assign({ style: S.cardStyle || 'classic', color: sc.color || '#0f766e', color2: sc.color2 || '#f59e0b', logo: true, photo: true, section: true, year: true, qr: true, note: '', title: '', showExp: true, expiry: '', en: true }, o);
}
function cardHtml(s, op) {
  const sc = school() || {}, o = op || cardOpts(), st = o.style, c = esc(o.color), c2 = esc(o.color2), val = String(s.code), en = o.en !== false;
  const exp = o.expiry || defaultExpiry(), secT = sectionName(s.sectionId), L = (a, e) => en ? `<span class="lb">${a} / ${e}</span>` : `<span class="lb">${a}</span>`;
  const front = `<div class="idc front ${esc(st)}" style="--c:${c};--c2:${c2}"><div class="ih">${o.logo && sc.logo ? `<img src="${sc.logo}">` : ''}<div><b>${esc(sc.name || '')}</b>${en && sc.nameEn ? `<b class="en" dir="ltr">${esc(sc.nameEn)}</b>` : ''}<small>${esc(o.title || SCHOOL_TYPES[sc.type] || '')}${en ? ' · Student ID' : ''}${o.year ? ' — ' + esc(SET().year || '') : ''}</small></div></div><div class="ib">${o.photo ? (s.photo ? `<img class="ph" src="${s.photo}">` : `<div class="ph ph0">${esc((s.name || '؟')[0])}</div>`) : ''}<div class="in"><b>${esc(s.name)}</b>${en && s.nameEn ? `<div class="en" dir="ltr">${esc(s.nameEn)}</div>` : ''}${o.section ? `<div>${esc(secT)}</div>${en ? `<div class="en" dir="ltr">${esc(classEn(secT))}</div>` : ''}` : ''}<div class="cd">${esc(s.code)}</div>${o.showExp ? `<div class="ex">${L('صالحة حتى', 'Valid until')}: <span dir="ltr">${esc(exp)}</span></div>` : ''}</div></div></div>`;
  const back = `<div class="idc back ${esc(st)}" style="--c:${c};--c2:${c2}"><div class="bcw">${code128Svg(val, { height: 34 })}</div><div class="cd">${esc(val)}</div>${o.qr ? `<div class="bq">${qrSvg(val, 62)}</div>` : ''}<small>${esc(o.note || ((sc.phone || '') + ' ' + (sc.address || '')))}</small>${o.showExp ? `<small class="ex2">${L('تُستعمل هذه البطاقة للتعريف والخدمات المدعومة للطلبة حتى', 'Valid for student services until')} <span dir="ltr">${esc(exp)}</span></small>` : ''}</div>`;
  return `<div class="idpair">${front}${back}</div>`;
}
const CARD_CSS = `.idc .en{font:700 10.5px Arial,sans-serif;color:#222;display:block;text-align:left}.idc .ih .en{color:#fff;font-size:10px;opacity:1}.idc .ih b{font-size:13px}.idc .in div{font-size:12px;font-weight:600}.idc .ib{padding:2mm 3mm;gap:2.5mm}.idc .ph{width:19mm!important;height:23mm!important;line-height:23mm!important;font-size:18px!important;flex:none}.idc .in{flex:1;min-width:0;line-height:1.25}.idc .in b{font-size:14px!important;font-weight:800!important;margin-bottom:.5mm!important}.idc .cd{font-size:11px!important;margin-top:.5mm!important}.idc .ex{font-size:10px;margin-top:.5mm;font-weight:700;white-space:nowrap}.idc .lb{font-weight:400}.idc .ex2{display:block;font-size:7.5px;margin-top:1mm}.idpair{display:flex;gap:4mm;margin:0 0 4mm;page-break-inside:avoid}.idc{flex:none;width:85.6mm;height:54mm;border:.3mm solid #666;border-radius:3mm;overflow:hidden;position:relative;background:#fff;font-size:11px}.idc .ih{background:var(--c);color:#fff;display:flex;gap:6px;align-items:center;padding:2mm 3mm}.idc .ih img{height:11mm}.idc .ih small{display:block;font-size:8px;opacity:.9}.idc .ib{display:flex;gap:3mm;padding:3mm}.idc .ph{width:22mm;height:26mm;object-fit:cover;border:.3mm solid var(--c);border-radius:1mm;background:#eee;text-align:center;line-height:26mm;font-size:22px}.idc .in b{font-size:13px;display:block;margin-bottom:2mm}.idc .cd{font:bold 12px monospace;direction:ltr;text-align:center;margin-top:1mm}.idc.front:after{content:"";position:absolute;inset-inline:0;bottom:0;height:3mm;background:var(--c2)}.idc.back{text-align:center;padding:4mm}.idc .bcw{height:14mm}.idc .bcw svg,.idc .bc{width:100%;height:100%}.idc .bq{margin-top:1mm}.idc.modern .ih{background:linear-gradient(90deg,var(--c),var(--c2))}.idc.compact .ph{width:18mm;height:22mm;line-height:22mm}`;
reg('cards', {
  title: 'هويات الطلبة (باركود / RFID)', noSoft: true,
  render(m) {
    const secs = secOptsFor(), sid = qparams().get('sec') || (secs[0] || {}).id, stu = sid ? studentsOf(sid) : [];
    m.innerHTML = `<style>${CARD_CSS}</style><div class="card"><div class="filters"><select id="kS">${secs.map(s => `<option value="${s.id}"${s.id === sid ? ' selected' : ''}>${esc(sectionName(s.id))}</option>`).join('')}</select><button class="btn" id="kPrint">طباعة هويات الشعبة</button><button class="btn ghost" id="kDes">🎨 تصميم الهوية ومعاينتها</button><button class="btn ghost" id="kBulk">ربط بطاقات RFID بالتتابع</button></div><p class="muted">الباركود يحمل رقم الطالب. بطاقات RFID/NFC تُربط برمز البطاقة عبر المسح بالقارئ.</p>
    ${tableHtml([{ h: '#', f: (s, i) => i + 1, nosort: 1 }, { h: 'الطالب', f: s => esc(s.name), s: s => s.name }, { h: 'الرقم', f: s => esc(s.code), cls: 'ltr' }, { h: 'بطاقة RFID', f: s => s.cardCode ? `<code class="ltr">${esc(s.cardCode)}</code>` : '—' }, { h: '', nosort: 1, f: s => `<button class="btn ghost sm" data-r="${s.id}">ربط بطاقة</button> <button class="btn ghost sm" data-p="${s.id}">هوية</button>` }], stu, { empty: 'لا طلبة' })}</div>`;
    $('#kS').onchange = e => { location.hash = '#/cards?sec=' + e.target.value; };
    $('#kPrint').onclick = () => { if (stu.length) printHtml('هويات ' + sectionName(sid), stu.map(cardHtml).join(''), CARD_CSS); };
    $$('[data-p]', m).forEach(b => b.onclick = () => printHtml('هوية', cardHtml(get('students', b.dataset.p)), CARD_CSS));
    const link = async (s, code, close) => { code = code.trim(); if (!code) return; const other = live('students').find(x => x.cardCode === code && x.id !== s.id); if (other) { beep(false); return toast('الرمز مرتبط بـ ' + other.name, true); } await saveRec('students', Object.assign({}, s, { cardCode: code })); beep(true); toast('رُبطت بطاقة ' + s.name); };
    $$('[data-r]', m).forEach(b => b.onclick = () => { const s = get('students', b.dataset.r); const close = modal({ title: 'ربط بطاقة: ' + s.name, body: `<p class="muted">امسح البطاقة بالقارئ (يكتب الرمز تلقائياً) أو اكتبه يدوياً.</p>${scanInputHtml('lnk')}`, onOpen: ov => { const i = $('#lnk', ov); bindScanInput(i, async v => { await link(s, v); close(); render(m); }); i.focus(); } }); });
    $('#kDes').onclick = () => {
      const sample = stu[0] || { name: 'اسم الطالب الكامل', code: 'NR250001', sectionId: (secs[0] || {}).id };
      const o0 = cardOpts(), chk = (k, t) => `<label class="f chk"><input type="checkbox" id="d_${k}"${o0[k] ? ' checked' : ''}> ${t}</label>`;
      modal({ title: "تصميم هوية الطالب", wide: true, body: `<style>${CARD_CSS}</style><div id="dPrev" style="overflow:auto;padding:4px;background:#f3f4f6;border-radius:8px;margin-bottom:8px"></div>
        <div class="grid2"><label class="f">الشكل<select id="d_style">${[['classic', 'كلاسيكي'], ['modern', 'عصري'], ['compact', 'مبسّط']].map(x => `<option value="${x[0]}"${o0.style === x[0] ? ' selected' : ''}>${x[1]}</option>`).join('')}</select></label>
        <label class="f">اللون الأساسي<input type="color" id="d_color" value="${esc(o0.color)}"></label><label class="f">اللون الثانوي<input type="color" id="d_color2" value="${esc(o0.color2)}"></label>
        <label class="f">تاريخ نفاذ البطاقة (اتركه فارغاً ليُحسب من نهاية السنة الدراسية)<input type="date" id="d_expiry" value="${esc(o0.expiry)}"></label><label class="f">العنوان تحت اسم المدرسة<input id="d_title" value="${esc(o0.title)}" placeholder="مثال: هوية طالب"></label></div>
        <div class="row">${chk('logo', 'الشعار')}${chk('photo', 'الصورة')}${chk('section', 'الصف والشعبة')}${chk('year', 'السنة الدراسية')}${chk('qr', 'رمز QR')}${chk('showExp', 'تاريخ النفاذ')}${chk('en', 'اللغة الإنكليزية')}</div>
        <label class="f">نص خلف البطاقة (هاتف/عنوان…)<input id="d_note" value="${esc(o0.note)}"></label>`,
        buttons: [{ t: 'حفظ التصميم', close: true, fn: async () => { await saveRec('settings', Object.assign({ id: 'main@' + state.cur, sid: state.cur }, SET(), { cardOpt: gather() })); toast('حُفظ تصميم الهوية'); render(m); } }], cancel: true,
        onOpen: ov => { const g = k => $('#d_' + k, ov); window.gather = () => ({ style: g('style').value, color: g('color').value, color2: g('color2').value, title: g('title').value.trim(), note: g('note').value.trim(), expiry: g('expiry').value, showExp: g('showExp').checked, en: g('en').checked, logo: g('logo').checked, photo: g('photo').checked, section: g('section').checked, year: g('year').checked, qr: g('qr').checked }); const pv = () => { $('#dPrev', ov).innerHTML = cardHtml(sample, window.gather()); }; $$('input,select', ov).forEach(e => e.oninput = e.onchange = pv); pv(); } });
    };
    $('#kBulk').onclick = () => { let i = stu.findIndex(s => !s.cardCode); if (i < 0) return toast('كل الطلبة لديهم بطاقات'); const close = modal({ title: 'ربط البطاقات بالتتابع', body: `<div id="bkS" style="font-size:1.2rem"></div>${scanInputHtml('bkIn')}<p class="muted">امسح بطاقة كل طالب بحسب الظاهر.</p>`, buttons: [], onOpen: ov => { const show = () => { const s = stu[i]; $('#bkS', ov).innerHTML = s ? `الطالب: <b>${esc(s.name)}</b> (${i + 1}/${stu.length})` : 'انتهى'; }; show(); const inp = $('#bkIn', ov); inp.focus(); bindScanInput(inp, async v => { const s = stu[i]; if (!s) return; await link(s, v); i++; while (stu[i] && stu[i].cardCode) i++; show(); inp.focus(); if (i >= stu.length) { close(); render(m); } }); } }); };
  }
});
