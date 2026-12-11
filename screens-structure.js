'use strict';
/* الصفوف والشعب والمواد، الطلبة، الكادر، التوزيع والجدول */
const qparams = () => new URLSearchParams(location.hash.split('?')[1] || '');
const SEC_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];
const teachers = () => live('users').filter(u => ['teacher', 'mentor', 'principal', 'assistant'].includes(u.role)).sort(byName);
const sectionsOfGrade = gid => live('sections').filter(s => s.gradeId === gid).sort(byOrder);

/* ================= الصفوف والشعب والمواد ================= */
reg('structure', {
  title: 'الصفوف والشعب والمواد',
  render(m) {
    const stages = live('stages').sort(byOrder), grades = live('grades').sort(byOrder), subs = live('subjects').sort(byName);
    m.innerHTML = `<div class="card"><div class="row"><h2 class="grow">المراحل والصفوف والشعب</h2><button class="btn ghost sm" id="addSt">+ مرحلة</button><button class="btn ghost sm" id="addG">+ صف</button></div>
    ${stages.map(st => `<div class="stage" data-blk="st${st.id}"><div class="row"><h3 class="grow">${esc(st.name)}</h3><button class="btn ghost sm" data-est="${st.id}">تعديل</button></div>
      ${grades.filter(g => g.stageId === st.id).map(g => `<div class="gradebox"><div class="row"><b class="grow">${esc(g.name)}</b><button class="btn ghost sm" data-addsec="${g.id}">+ شعبة</button><button class="btn ghost sm" data-multisec="${g.id}">إنشاء شعب تلقائياً</button><button class="btn ghost sm" data-eg="${g.id}">تعديل</button></div>
      <div>${sectionsOfGrade(g.id).map(s => `<span class="chip sec" data-es="${s.id}">${esc(s.name)} <small>(${studentsOf(s.id).length} طالب${s.mentorId ? ' — ' + esc(userName(s.mentorId)) : ''})</small></span>`).join('') || '<span class="muted">لا شعب</span>'}</div></div>`).join('') || '<div class="muted">لا صفوف</div>'}</div>`).join('')}</div>
    <div class="card"><div class="row"><h2 class="grow">المواد الدراسية</h2><button class="btn ghost sm" id="defSub">إضافة المواد الافتراضية</button><button class="btn sm" id="addSub">+ مادة</button></div>
    ${tableHtml([{ h: 'المادة', f: s => esc(s.name), s: s => s.name }, { h: 'الصفوف', f: s => (s.gradeIds || []).length ? esc((s.gradeIds || []).map(gradeName).join('، ')) : 'كل الصفوف', cls: 'wrap' }, { h: 'حصص أسبوعياً', f: s => s.weekly || '—', s: s => s.weekly || 0 }, { h: '', nosort: 1, f: s => `<button class="btn ghost sm" data-esub="${s.id}">تعديل</button> <button class="btn ghost sm" data-dsub="${s.id}">حذف</button>` }], subs, { empty: 'لا مواد بعد' })}</div>`;
    $('#addSt').onclick = () => formModal({ title: 'مرحلة جديدة', fields: [{ k: 'name', label: 'اسم المرحلة', req: 1 }], onSubmit: v => saveRec('stages', { id: uid('st'), name: v.name, order: stages.length + 1 }) });
    $$('[data-est]', m).forEach(b => b.onclick = () => { const st = get('stages', b.dataset.est); formModal({ title: 'تعديل المرحلة', fields: [{ k: 'name', label: 'الاسم', value: st.name, req: 1 }], ok: 'حفظ', onSubmit: v => saveRec('stages', Object.assign({}, st, v)) }); });
    $('#addG').onclick = () => formModal({ title: 'صف جديد', fields: [{ k: 'name', label: 'اسم الصف', req: 1 }, { k: 'stageId', label: 'المرحلة', type: 'select', options: stages.map(s => [s.id, s.name]) }], onSubmit: v => saveRec('grades', { id: uid('g'), name: v.name, stageId: v.stageId, order: grades.length + 1 }) });
    $$('[data-eg]', m).forEach(b => b.onclick = () => { const g = get('grades', b.dataset.eg); formModal({ title: 'تعديل الصف', fields: [{ k: 'name', label: 'الاسم', value: g.name, req: 1 }, { k: 'stageId', label: 'المرحلة', type: 'select', value: g.stageId, options: stages.map(s => [s.id, s.name]) }], onSubmit: v => saveRec('grades', Object.assign({}, g, v)), extra: '' }); });
    const mentors = () => [['', '— بلا مربٍّ —']].concat(live('users').filter(u => ['mentor', 'teacher'].includes(u.role)).sort(byName).map(u => [u.id, u.name + ' (' + userTitle(u) + ')']));
    $$('[data-addsec]', m).forEach(b => b.onclick = () => { const g = get('grades', b.dataset.addsec), n = sectionsOfGrade(g.id).length; formModal({ title: 'شعبة جديدة في ' + g.name, fields: [{ k: 'name', label: 'اسم الشعبة', value: SEC_LETTERS[n] || String(n + 1), req: 1 }, { k: 'mentorId', label: 'مربّي الصف', type: 'select', options: mentors() }, { k: 'room', label: 'القاعة (اختياري)' }], onSubmit: v => { if (sectionsOfGrade(g.id).some(s => s.name === v.name)) throw new Error('الاسم مستخدم'); return saveRec('sections', { id: uid('sc'), gradeId: g.id, name: v.name, mentorId: v.mentorId, room: v.room, order: n + 1 }); } }); });
    $$('[data-multisec]', m).forEach(b => b.onclick = () => { const g = get('grades', b.dataset.multisec); formModal({ title: 'إنشاء شعب تلقائياً — ' + g.name, fields: [{ k: 'n', label: 'عدد الشعب (يُنشأ ما ينقص فقط: أ، ب، ج…)', type: 'number', value: 3, req: 1 }], onSubmit: async v => { const have = sectionsOfGrade(g.id), recs = []; for (let i = have.length; i < Math.min(10, v.n); i++) recs.push({ id: uid('sc'), gradeId: g.id, name: SEC_LETTERS[i], order: i + 1 }); if (recs.length) await saveRecs('sections', recs); toast('أُنشئت ' + recs.length + ' شعبة'); } }); });
    $$('[data-es]', m).forEach(b => b.onclick = () => { const s = get('sections', b.dataset.es); formModal({ title: 'شعبة ' + sectionName(s.id), fields: [{ k: 'name', label: 'اسم الشعبة', value: s.name, req: 1 }, { k: 'mentorId', label: 'مربّي الصف', type: 'select', value: s.mentorId || '', options: mentors() }, { k: 'room', label: 'القاعة', value: s.room }], onSubmit: v => saveRec('sections', Object.assign({}, s, v)), extra: '<button class="btn danger sm" id="delSec" type="button">حذف الشعبة</button>', onOpen: (ov, close) => { $('#delSec', ov).onclick = async () => { if (studentsOf(s.id).length) return toast('في الشعبة طلبة؛ انقلهم أولاً', true); if (await confirmBox('حذف الشعبة؟', 'حذف', true)) { await removeRec('sections', s); close(); } }; } }); });
    const subForm = (s) => ({ title: s ? 'تعديل المادة' : 'مادة جديدة', fields: [{ k: 'name', label: 'اسم المادة', value: s && s.name, req: 1 }, { k: 'weekly', label: 'عدد الحصص أسبوعياً', type: 'number', value: s && s.weekly }, { k: 'gradeIds', label: 'الصفوف (اتركها فارغة لكل الصفوف)', type: 'multi', value: (s && s.gradeIds) || [], options: grades.map(g => [g.id, g.name]) }], onSubmit: v => saveRec('subjects', Object.assign({ id: uid('sb') }, s || {}, v)) });
    $('#addSub').onclick = () => formModal(subForm());
    $$('[data-esub]', m).forEach(b => b.onclick = () => formModal(subForm(get('subjects', b.dataset.esub))));
    $$('[data-dsub]', m).forEach(b => b.onclick = async () => { const s = get('subjects', b.dataset.dsub); if (await confirmBox('حذف المادة «' + s.name + '»؟', 'حذف', true)) removeRec('subjects', s); });
    $('#defSub').onclick = async () => { const have = new Set(subs.map(s => s.name)), add = DEFAULT_SUBJECTS[school().type].filter(n => !have.has(n)).map(n => ({ id: uid('sb'), name: n, gradeIds: [] })); if (add.length) await saveRecs('subjects', add); toast('أُضيفت ' + add.length + ' مادة'); };
  }
});

/* ================= الطلبة ================= */
const STU_HEAD = ['الاسم', 'رقم الطالب', 'الصف', 'الشعبة', 'الجنس', 'اسم ولي الأمر', 'هاتف ولي الأمر', 'هاتف آخر', 'تاريخ الميلاد', 'العنوان', 'رقم البطاقة الوطنية للطالب', 'الاسم بالإنكليزية'];
function nextStudentCode() {
  const key = (school() || {}).key || 'S', yy = String(new Date().getFullYear()).slice(2);
  let mx = 0; live('students').forEach(s => { const m = String(s.code).match(/(\d+)$/); if (m && String(s.code).startsWith(key + yy)) mx = Math.max(mx, +m[1].slice(-4)); });
  return key + yy + String(mx + 1).padStart(4, '0');
}
function studentFields(s) {
  const secs = live('sections').sort((a, b) => sectionName(a.id).localeCompare(sectionName(b.id), 'ar'));
  s = s || {};
  return [{ k: 'name', label: 'اسم الطالب', value: s.name, req: 1 }, { k: 'nameEn', label: 'اسم الطالب بالإنكليزية (للهوية)', value: s.nameEn, dir: 'ltr' }, { k: 'code', label: 'رقم الطالب', value: s.code || nextStudentCode(), req: 1 }, { k: 'sectionId', label: 'الصف والشعبة', type: 'select', value: s.sectionId || qparams().get('sec') || '', options: secs.map(x => [x.id, sectionName(x.id)]), req: 1 },
    { k: 'gender', label: 'الجنس', type: 'select', value: s.gender || 'm', options: [['m', 'ذكر'], ['f', 'أنثى']] }, { k: 'guardian', label: 'اسم ولي الأمر', value: s.guardian }, { k: 'nationalId', label: 'رقم البطاقة الوطنية للطالب (يستخدمه ولي الأمر للتسجيل)', value: s.nationalId, hint: 'اختياري، لكنه يسمح لولي الأمر بإنشاء حسابه بنفسه' }, { k: 'phone', label: 'هاتف ولي الأمر (يجب أن يطابق ما يكتبه ولي الأمر عند التسجيل)', type: 'tel', value: (s.phones || [])[0] }, { k: 'phone2', label: 'هاتف آخر', type: 'tel', value: (s.phones || [])[1] },
    { k: 'birth', label: 'تاريخ الميلاد', type: 'date', value: s.birth }, { k: 'address', label: 'العنوان', value: s.address }, { k: 'cardCode', label: 'رمز البطاقة (RFID) — اختياري', value: s.cardCode, hint: 'يمكن مسح البطاقة بالقارئ داخل الحقل' }, { k: 'photoFile', label: 'صورة الطالب', type: 'file', capture: false }];
}
async function saveStudent(v, old) {
  const code = v.code.trim();
  if (live('students').some(x => x.code === code && (!old || x.id !== old.id))) throw new Error('رقم الطالب مستخدم');
  if (v.cardCode && live('students').some(x => x.cardCode === v.cardCode && (!old || x.id !== old.id))) throw new Error('رمز البطاقة مستخدم لطالب آخر');
  const photo = v.photoFile ? await shrinkImage(v.photoFile, 120, .7, 12000, true) : null;
  const rec = Object.assign({ id: uid('stu'), status: 'active' }, old || {}, { name: v.name, nameEn: (v.nameEn || '').trim(), code, sectionId: v.sectionId, gender: v.gender, guardian: v.guardian, phones: [normPhone(v.phone), normPhone(v.phone2)].filter(Boolean), birth: v.birth, address: v.address, cardCode: v.cardCode, nationalId: toEnDigits(String(v.nationalId || '')).replace(/\D/g, '') });
  if (photo) rec.photo = photo;
  await saveRec('students', rec); return rec;
}
reg('students', {
  title: 'الطلبة',
  render(m) {
    const secs = mySections().sort((a, b) => sectionName(a.id).localeCompare(sectionName(b.id), 'ar')), q = qparams(), fs = q.get('sec') || '';
    const canEdit = can('manageStudents');
    m.innerHTML = `<div class="row"><h2 class="grow">الطلبة</h2>${canEdit ? '<button class="btn" id="addStu">+ طالب</button><button class="btn ghost" id="impStu">استيراد Excel</button><button class="btn ghost" id="tplStu">قالب الاستيراد</button>' : ''}${can('exportData') ? '<button class="btn ghost" id="expStu">تصدير Excel</button>' : ''}</div>
    <div class="filters"><select id="fSec"><option value="">كل الشعب</option>${secs.map(s => `<option value="${s.id}"${fs === s.id ? ' selected' : ''}>${esc(sectionName(s.id))}</option>`).join('')}</select><input type="search" id="fQ" placeholder="بحث بالاسم أو الرقم أو الهاتف"><select id="fSt"><option value="active">الحاليون</option><option value="left">المنقولون/المنسحبون</option><option value="">الكل</option></select></div><div class="card" id="stuList"></div>`;
    const draw = () => {
      const sec = $('#fSec').value, qq = $('#fQ').value, stt = $('#fSt').value, ids = new Set(secs.map(s => s.id));
      const rows = live('students').filter(s => ids.has(s.sectionId) && (!sec || s.sectionId === sec) && (!stt || (s.status || 'active') === stt) && qm([s.name, s.code, (s.phones || []).join(' '), s.guardian].join(' '), qq)).sort((a, b) => sectionName(a.sectionId).localeCompare(sectionName(b.sectionId), 'ar') || byName(a, b));
      $('#stuList').innerHTML = `<div class="muted">${rows.length} طالب</div>` + tableHtml([{ h: '#', f: (s, i) => i + 1, nosort: 1 }, { h: '', f: s => avatar(s), nosort: 1 }, { h: 'الاسم', f: s => `<a href="#" data-v="${s.id}">${esc(s.name)}</a>${s.status === 'left' ? ' ' + badge('منقول', 'warn') : ''}`, s: s => s.name }, { h: 'الرقم', f: s => esc(s.code), s: s => s.code }, { h: 'الصف/الشعبة', f: s => esc(sectionName(s.sectionId)) }, { h: 'ولي الأمر', f: s => esc(s.guardian || '') }, { h: 'الهاتف', f: s => esc((s.phones || []).join(' / ')), cls: 'ltr' }, { h: 'الحساب', f: s => s.parentLinked ? badge('مُفعّل', 'ok') : badge('غير مُفعّل', '') }, { h: '', nosort: 1, f: s => canEdit ? `<button class="btn ghost sm" data-e="${s.id}">تعديل</button>` : '' }], rows, { empty: 'لا يوجد طلبة مطابقون' });
      $$('[data-e]', m).forEach(b => b.onclick = () => editStudent(get('students', b.dataset.e)));
      $$('[data-v]', m).forEach(a => a.onclick = e => { e.preventDefault(); studentCard(a.dataset.v); });
    };
    ['fSec', 'fQ', 'fSt'].forEach(i => $('#' + i).oninput = draw); draw();
    const editStudent = s => formModal({ title: s ? 'تعديل بيانات طالب' : 'طالب جديد', fields: studentFields(s), wide: true, onSubmit: async v => { const r = await saveStudent(v, s); audit('students', r.id, s ? 'edit' : 'add', r.name); toast('تم الحفظ'); },
      extra: s ? `<div class="row"><button class="btn ghost sm" id="stLeft" type="button">${s.status === 'left' ? 'إعادة تفعيل' : 'تسجيله منقولاً/منسحباً'}</button><button class="btn danger sm" id="stDel" type="button">حذف</button></div>` : '',
      onOpen: (ov, close) => { if (!s) return; $('#stLeft', ov).onclick = async () => { await saveRec('students', Object.assign({}, s, { status: s.status === 'left' ? 'active' : 'left' })); close(); }; $('#stDel', ov).onclick = async () => { if (await confirmBox('حذف الطالب «' + s.name + '» نهائياً من القوائم؟', 'حذف', true)) { await removeRec('students', s); audit('students', s.id, 'delete', s.name); close(); } }; } });
    if (canEdit) {
      $('#addStu').onclick = () => editStudent(null);
      $('#tplStu').onclick = () => exportXlsx('قالب استيراد الطلبة', [{ name: 'الطلبة', rows: [STU_HEAD, ['محمد علي حسن', '', secs[0] ? gradeName(get('sections', secs[0].id).gradeId) : 'الأول الابتدائي', 'أ', 'ذكر', 'علي حسن', '07701234567', '', '2016-05-01', 'النجف', '201612345678']], widths: [28, 14, 22, 10, 8, 24, 16, 16, 14, 24, 22] }]);
      $('#impStu').onclick = () => importStudents();
    }
    const ex = $('#expStu'); if (ex) ex.onclick = () => { const sec = $('#fSec').value; const rows = live('students').filter(s => (!sec || s.sectionId === sec)).sort((a, b) => sectionName(a.sectionId).localeCompare(sectionName(b.sectionId), 'ar') || byName(a, b)); exportXlsx('الطلبة', [{ name: 'الطلبة', rows: [STU_HEAD].concat(rows.map(s => { const c = get('sections', s.sectionId) || {}; return [s.name, s.code, gradeName(c.gradeId), c.name || '', s.gender === 'f' ? 'أنثى' : 'ذكر', s.guardian || '', (s.phones || [])[0] || '', (s.phones || [])[1] || '', s.birth || '', s.address || '']; })), widths: [28, 14, 22, 10, 8, 24, 16, 16, 14, 24] }]); };
  }
});
function closeTop() { const o = $$('#modalRoot .ov'); const l = o[o.length - 1]; if (l) { l.remove(); if (!$$('#modalRoot .ov').length) document.body.classList.remove('mopen'); } }
function importStudents() {
  modal({ title: 'استيراد الطلبة من Excel', body: `<p class="muted">استخدم «قالب الاستيراد». الأعمدة: ${STU_HEAD.join('، ')}. تُنشأ الشعب غير الموجودة تلقائياً، ويُولَّد رقم الطالب إن تُرك فارغاً.</p><input type="file" id="impF" accept=".xlsx,.csv"><div id="impRes"></div>`, buttons: [{
    t: 'استيراد', close: false, fn: async () => {
      const f = $('#impF').files[0]; if (!f) throw new Error('اختر ملفاً'); let rows = await readTable(f);
      if (rows.length && /الاسم|name/i.test(String(rows[0][0]))) rows = rows.slice(1);
      const errs = [], recs = [], newSecs = [], codes = new Set(live('students').map(s => s.code));
      const gmap = {}; live('grades').forEach(g => gmap[qNorm(g.name)] = g);
      rows.forEach((r, i) => {
        const [name, code0, gname, sname, gen, guard, ph1, ph2, birth, addr, natId, nameEn] = r.map(x => String(x == null ? '' : x).trim());
        if (!name) return; const g = gmap[qNorm(gname)]; if (!g) { errs.push('صف ' + (i + 2) + ': الصف «' + gname + '» غير موجود'); return; }
        let sec = live('sections').concat(newSecs).find(s => s.gradeId === g.id && qNorm(s.name) === qNorm(sname || 'أ'));
        if (!sec) { sec = { id: uid('sc'), gradeId: g.id, name: sname || 'أ', order: 9 }; newSecs.push(sec); }
        let code = code0 || ''; if (!code) { do { code = nextStudentCode(); const n = +code.slice(-4) + recs.length + 1; code = code.slice(0, -4) + String(n).padStart(4, '0'); } while (codes.has(code)); }
        if (codes.has(code)) { errs.push('صف ' + (i + 2) + ': الرقم ' + code + ' مكرر'); return; } codes.add(code);
        recs.push({ id: uid('stu'), name, nameEn: nameEn || '', code, sectionId: sec.id, gender: /أنث|f/i.test(gen) ? 'f' : 'm', guardian: guard, phones: [normPhone(ph1), normPhone(ph2)].filter(Boolean), birth: toEnDigits(birth), address: addr, nationalId: toEnDigits(natId || '').replace(/\D/g, ''), status: 'active' });
      });
      if (newSecs.length) await saveRecs('sections', newSecs);
      if (recs.length) await saveRecs('students', recs);
      audit('students', '', 'import', recs.length + ' طالب');
      $('#impRes').innerHTML = `<p class="ok-t">تم استيراد ${recs.length} طالب${newSecs.length ? ' وإنشاء ' + newSecs.length + ' شعبة' : ''}.</p>${errs.length ? `<div class="err">${errs.slice(0, 20).map(esc).join('<br>')}</div>` : ''}`;
    }
  }] });
}
function studentCard(id) {
  const s = get('students', id); if (!s) return;
  const st = studentStats(id, null, null) || {}, notes = live('conduct').filter(c => c.studentId === id && (c.type !== 'counsel' || can('viewPrivateNotes'))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  modal({ title: s.name, wide: true, cancel: true, body: `<div class="row">${avatar(s, 72)}<div><div>${esc(sectionName(s.sectionId))} — رقم ${esc(s.code)}</div><div class="muted">ولي الأمر: ${esc(s.guardian || '—')} ${esc((s.phones || []).join(' / '))}</div></div></div>
  <div class="grid kpis"><div class="kpi"><b>${st.absDays || 0}</b><span>أيام غياب</span></div><div class="kpi"><b>${st.excDays || 0}</b><span>منها بعذر</span></div><div class="kpi"><b>${st.absPeriods || 0}</b><span>حصص غياب</span></div><div class="kpi"><b>${st.latePeriods || 0}</b><span>حصص تأخر</span></div><div class="kpi"><b>${st.pct == null ? 100 : st.pct}%</b><span>نسبة الحضور</span></div></div>
  <h3>آخر الملاحظات</h3>${notes.map(c => `<div class="note ${c.type}"><b>${esc(CONDUCT_TYPES[c.type])}</b> ${esc(c.date)} — ${esc(c.text)}</div>`).join('') || '<span class="muted">لا ملاحظات</span>'}` });
}

/* ================= الكادر ================= */
reg('staff', {
  title: 'الكادر', noSoft: false,
  render(m) {
    const list = live('users').filter(u => u.role !== 'parent').sort(byName);
    m.innerHTML = `<div class="row"><h2 class="grow">الكادر (${list.length})</h2><button class="btn" id="addU">+ مستخدم</button><button class="btn ghost" id="impU">استيراد Excel</button><button class="btn ghost" id="tplU">قالب</button><button class="btn ghost" id="expU">تصدير</button>${can('forceLogout') ? '<button class="btn ghost" id="fLo">إجبار على الخروج</button>' : ''}</div>
    <div class="card">${tableHtml([{ h: 'الاسم', f: u => esc(u.name), s: u => u.name }, { h: 'اسم المستخدم', f: u => esc(u.username), cls: 'ltr' }, { h: 'المسمّى', f: u => esc(userTitle(u)) }, { h: 'الهاتف', f: u => esc(u.phone || ''), cls: 'ltr' }, { h: 'التوزيع', f: u => { const n = live('assign').filter(a => a.userId === u.id).length; return n ? n + ' توزيع' : '—'; } }, { h: '', nosort: 1, f: u => `<button class="btn ghost sm" data-e="${u.id}">تعديل</button> <button class="btn ghost sm" data-p="${u.id}">كلمة مرور</button>` }], list)}</div>`;
    const roleOpts = TITLES.filter(t => t[0] !== 'principal' || isAdmin()).map(t => [t[0] + '|' + t[1], t[1]]);
    const form = u => ({ title: u ? 'تعديل: ' + u.name : 'مستخدم جديد', fields: [{ k: 'name', label: 'الاسم', value: u && u.name, req: 1 }, { k: 'username', label: u ? 'اسم المستخدم (إنكليزي)' : 'اسم المستخدم (اتركه فارغاً ليُنشأ تلقائياً)', value: u && u.username, req: u ? 1 : 0 }, { k: 'role', label: 'المسمّى الوظيفي', type: 'select', value: u ? (u.role + '|' + (u.title || (TITLES.find(t => t[0] === u.role) || [0, ''])[1])) : 'teacher|معلم', options: roleOpts }, { k: 'phone', label: 'الهاتف (مطلوب للتفعيل الذاتي)', type: 'tel', value: u && u.phone }, { k: 'nationalId', label: 'رقم البطاقة الوطنية للشخص (اختياري، يلزم للتفعيل الذاتي)', value: u && u.nationalId, type: 'text' }].concat(u ? [] : [{ k: 'self', label: 'طريقة التفعيل', type: 'select', value: 'auto', options: [['auto', 'تلقائي: أرسل له اسم المستخدم وكلمة المرور'], ['self', 'يفعّل حسابه بنفسه ببطاقته الوطنية (شاشة «أول مرة؟»)']] }, { k: 'password', label: 'كلمة المرور (اتركها فارغة لتُنشأ تلقائياً)', type: 'text' }]), onSubmit: async v => { const taken = new Set(live('users').map(x => x.username)), role0 = v.role.split('|')[0]; const self = !u && v.self === 'self'; if (self && (String(v.nationalId || '').replace(/\D/g, '').length < 8 || !(v.phone || '').trim())) throw new Error('التفعيل الذاتي يتطلب الرقم الوطني والهاتف'); if (!u) { v.username = (v.username || '').trim() || (self ? 'p' + Math.random().toString(36).slice(2, 8) : autoUsername(role0, taken)); v.password = v.password || genPassword(); } const r = await api('userSave', { school: state.cur, user: Object.assign({}, u || {}, { name: v.name, username: v.username, role: v.role.split('|')[0], title: v.role.split('|')[1] || '', phone: v.phone, nationalId: toEnDigits(v.nationalId || ''), selfActivate: self }), password: v.password }); if (!r.ok) throw new Error(r.error); await syncNow(); toast(self ? 'سُجّل الكادر، وسيفعّل حسابه ببطاقته الوطنية' : 'تم الحفظ'); if (!u && !self) setTimeout(() => showCreds([{ name: v.name, title: v.role.split('|')[1], username: v.username, password: v.password, phone: v.phone }]), 200); } });
    $('#addU').onclick = () => formModal(form());
    $$('[data-e]', m).forEach(b => b.onclick = () => { const u = get('users', b.dataset.e); formModal(Object.assign(form(u), { extra: u.id === me().id ? '' : '<button class="btn danger sm" id="rmU" type="button">حذف المستخدم</button>', onOpen: (ov, close) => { const r = $('#rmU', ov); if (r) r.onclick = async () => { if (await confirmBox('حذف المستخدم «' + u.name + '»؟', 'حذف', true)) { const x = await api('userDelete', { school: state.cur, userId: u.id }); if (!x.ok) return toast(x.error, true); await syncNow(); close(); } }; } })); });
    $$('[data-p]', m).forEach(b => b.onclick = () => formModal({ title: 'كلمة مرور جديدة', fields: [{ k: 'password', label: 'كلمة المرور (6 أحرف فأكثر)', type: 'password', req: 1 }], onSubmit: async v => { const r = await api('userPassword', { school: state.cur, userId: b.dataset.p, password: v.password }); if (!r.ok) throw new Error(r.error); toast('تم'); } }));
    const head = ['الاسم', 'اسم المستخدم', 'كلمة المرور', 'الدور', 'الهاتف'];
    $('#tplU').onclick = () => exportXlsx('قالب استيراد الكادر', [{ name: 'الكادر', rows: [head, ['أحمد كاظم', 'ahmed.k', 'Pass1234', 'مدرسة', '07701234567']], widths: [26, 18, 16, 22, 16] }, { name: 'الأدوار', rows: [['الأدوار المسموحة'], ...TITLES.map(t => [t[1]])], widths: [24] }]);
    $('#expU').onclick = () => exportXlsx('الكادر', [{ name: 'الكادر', rows: [['الاسم', 'اسم المستخدم', 'الدور', 'الهاتف']].concat(list.map(u => [u.name, u.username, userTitle(u), u.phone || ''])), widths: [26, 18, 22, 16] }]);
    $('#impU').onclick = () => modal({ title: 'استيراد الكادر', body: '<p class="muted">الأعمدة: الاسم، اسم المستخدم، كلمة المرور، المسمّى، الهاتف. يكفي الاسم فقط: يُنشأ اسم المستخدم وكلمة المرور تلقائياً ثم تظهر لك للإرسال.</p><input type="file" id="uF" accept=".xlsx,.csv"><div id="uR"></div>', buttons: [{ t: 'استيراد', close: false, fn: async () => { const f = $('#uF').files[0]; if (!f) throw new Error('اختر ملفاً'); let rows = await readTable(f); if (rows.length && /الاسم/.test(rows[0][0])) rows = rows.slice(1); const taken = new Set(live('users').map(x => x.username)), exist = new Set(taken), fresh = []; const users = rows.filter(r => r[0]).map(r => { const role = parseRole(r[3]); let un = String(r[1] || '').trim() || autoUsername(role, taken), pw = String(r[2] || '').trim(); if (!exist.has(un) && !pw) pw = genPassword(); const o = { name: String(r[0]).trim(), username: un, password: pw, role, title: titleOf(r[3]), phone: normPhone(r[4]) }; if (!exist.has(un)) fresh.push(o); return o; }); const res = await api('usersImport', { school: state.cur, users }); if (!res.ok) throw new Error(res.error); await syncNow(); const bad = new Set((res.errors || []).map(x => String(x))); $('#uR').innerHTML = `<p class="ok-t">أُضيف/حُدّث ${res.done} مستخدم</p>${(res.errors || []).length ? '<div class="err">' + res.errors.map(esc).join('<br>') + '</div>' : ''}`; if (fresh.length && !(res.errors || []).length) setTimeout(() => showCreds(fresh.map(o => Object.assign({}, o, { title: o.title || roleName(o.role) }))), 300); } }] });
    const fl = $('#fLo'); if (fl) fl.onclick = () => formModal({ title: 'إجبار على الخروج', fields: [{ k: 'ids', label: 'المستخدمون (اتركه فارغاً لإخراج الجميع)', type: 'multi', options: list.filter(u => u.id !== me().id).map(u => [u.id, u.name]) }], ok: 'إجبار على الخروج', onSubmit: async v => { const r = await api('forceLogout', { school: state.cur, userIds: v.ids }); if (!r.ok) throw new Error(r.error); toast('تم'); } });
  }
});

/* ===== حسابات الكادر التلقائية ===== */
const PW_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const genPassword = (n = 8) => { const a = new Uint32Array(n); crypto.getRandomValues(a); return Array.from(a, x => PW_CHARS[x % PW_CHARS.length]).join(''); };
function autoUsername(role, taken) {
  const k = ((school() || {}).key || 'sc').toLowerCase(), pre = { principal: 'p', assistant: 'a', counselor: 'c', teacher: 't', mentor: 'm' }[role] || 'u';
  let i = 1, u; do { u = k + pre + i++; } while (taken.has(u)); taken.add(u); return u;
}
function credText(c) {
  const url = location.origin + location.pathname.replace(/index\.html$/, '');
  return `مدرسة ${(school() || {}).name || ''}\nتطبيق متابعة الطلبة\nالرابط: ${url}\nاسم المستخدم: ${c.username}\nكلمة المرور: ${c.password}\nيُرجى تغيير كلمة المرور بعد أول دخول.`;
}
function showCreds(list) {
  if (!list.length) return;
  const rows = list.map(c => `<tr><td>${esc(c.name)}</td><td>${esc(c.title)}</td><td class="ltr"><code>${esc(c.username)}</code></td><td class="ltr"><code>${esc(c.password)}</code></td><td>${c.phone ? `<a class="btn ghost sm" target="_blank" rel="noopener" href="https://wa.me/964${esc(normPhone(c.phone).replace(/^0/, ''))}?text=${encodeURIComponent(credText(c))}">واتساب</a>` : ''}</td></tr>`).join('');
  modal({ title: 'بيانات دخول الكادر (احتفظ بها الآن)', wide: true, body: `<p class="muted">كلمات المرور تُعرض هنا مرة واحدة فقط. أرسلها لكل موظف أو صدّرها في ملف.</p><div class="tblwrap"><table><thead><tr><th>الاسم</th><th>المسمّى</th><th>اسم المستخدم</th><th>كلمة المرور</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`,
    buttons: [{ t: 'تصدير Excel', close: false, fn: () => exportXlsx('بيانات دخول الكادر', [{ name: 'الكادر', rows: [['الاسم', 'المسمّى', 'اسم المستخدم', 'كلمة المرور', 'الهاتف']].concat(list.map(c => [c.name, c.title, c.username, c.password, c.phone || ''])), widths: [26, 16, 18, 16, 16] }]) }, { t: 'نسخ الكل', close: false, fn: () => { navigator.clipboard.writeText(list.map(c => c.name + '\n' + credText(c)).join('\n\n')).then(() => toast('نُسخ')); } }], cancel: true });
}
const titleOf = s => { s = String(s || '').trim(); const t = TITLES.find(x => x[1] === s); return t ? t[1] : ''; };
function parseRole(s) { s = String(s || '').trim(); if (STAFF_ROLES.includes(s)) return s; const hit = (TITLES.find(x => x[1] === s) || [])[0] || STAFF_ROLES.find(r => roleName(r) === s) || (/مدير/.test(s) ? 'principal' : /معاون/.test(s) ? 'assistant' : /مرشد/.test(s) ? 'counselor' : /مرب/.test(s) ? 'mentor' : 'teacher'); return hit; }

/* ================= التوزيع والجدول ================= */
reg('assign', {
  title: 'التوزيع والجدول الأسبوعي',
  render(m) {
    const canEdit = can('manageAssign'), tab = qparams().get('tab') || (canEdit ? 'assign' : 'mine');
    m.innerHTML = `<div class="tabs"><a class="tab${tab === 'mine' ? ' on' : ''}" href="#/assign?tab=mine">جدولي</a><a class="tab${tab === 'tt' ? ' on' : ''}" href="#/assign?tab=tt">جدول شعبة</a>${canEdit ? `<a class="tab${tab === 'assign' ? ' on' : ''}" href="#/assign?tab=assign">توزيع المعلمين</a>` : ''}</div><div id="tabBody"></div>`;
    const body = $('#tabBody');
    if (tab === 'assign' && canEdit) assignTab(body); else if (tab === 'tt') ttTab(body, canEdit); else mineTab(body);
  }
});
function assignTab(b) {
  const as = live('assign'), secs = live('sections').sort((x, y) => sectionName(x.id).localeCompare(sectionName(y.id), 'ar'));
  b.innerHTML = `<div class="row"><h2 class="grow">توزيع المعلمين على الشعب والمواد</h2><button class="btn" id="addA">+ توزيع</button></div><div class="card">${tableHtml([{ h: 'المعلم', f: a => esc(userName(a.userId)), s: a => userName(a.userId) }, { h: 'الشعبة', f: a => esc(sectionName(a.sectionId)), s: a => sectionName(a.sectionId) }, { h: 'المادة', f: a => esc(subjectName(a.subjectId)) }, { h: '', nosort: 1, f: a => `<button class="btn ghost sm" data-d="${a.id}">حذف</button>` }], as.sort((x, y) => userName(x.userId).localeCompare(userName(y.userId), 'ar')), { empty: 'لا يوجد توزيع بعد' })}</div>`;
  $('#addA').onclick = () => formModal({ title: 'توزيع جديد', fields: [{ k: 'userId', label: 'المعلم', type: 'select', options: teachers().map(u => [u.id, u.name + ' — ' + userTitle(u)]), req: 1 }, { k: 'subjectId', label: 'المادة', type: 'select', options: live('subjects').sort(byName).map(s => [s.id, s.name]), req: 1 }, { k: 'sections', label: 'الشعب', type: 'multi', options: secs.map(s => [s.id, sectionName(s.id)]), req: 1 }], onSubmit: async v => { const have = new Set(as.map(a => a.userId + '|' + a.sectionId + '|' + a.subjectId)); const recs = v.sections.filter(sid => !have.has(v.userId + '|' + sid + '|' + v.subjectId)).map(sid => ({ id: uid('as'), userId: v.userId, sectionId: sid, subjectId: v.subjectId })); if (recs.length) await saveRecs('assign', recs); toast('أُضيف ' + recs.length + ' توزيع'); } });
  $$('[data-d]', b).forEach(x => x.onclick = () => removeRec('assign', get('assign', x.dataset.d)));
}
function ttTab(b, canEdit) {
  const secs = mySections().concat(canEdit ? live('sections').filter(s => !mySections().includes(s)) : []).sort((x, y) => sectionName(x.id).localeCompare(sectionName(y.id), 'ar')), sid = qparams().get('sec') || (secs[0] || {}).id;
  const P = periodsCount(), tt = get('timetable', sid) || { id: sid, slots: {} };
  const subs = [...new Set(live('assign').filter(a => a.sectionId === sid).map(a => a.subjectId))];
  b.innerHTML = `<div class="filters"><select id="ttSec">${secs.map(s => `<option value="${s.id}"${s.id === sid ? ' selected' : ''}>${esc(sectionName(s.id))}</option>`).join('')}</select></div><div class="card tblwrap"><table class="st tt"><thead><tr><th></th>${WEEK.map(d => `<th>${DAYNAMES[d]}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: P }, (_, i) => `<tr><th>الحصة ${i + 1}</th>${WEEK.map(d => { const v = (tt.slots || {})[d + '-' + (i + 1)]; return `<td>${canEdit ? `<select data-k="${d}-${i + 1}"><option value="">—</option>${subs.map(x => `<option value="${x}"${v && v.subjectId === x ? ' selected' : ''}>${esc(subjectName(x))}</option>`).join('')}</select>` : esc(v ? subjectName(v.subjectId) : '')}${v ? `<div class="muted">${esc(userName(v.userId))}</div>` : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table>${canEdit && !subs.length ? '<p class="muted">وزّع المعلمين على هذه الشعبة أولاً ليظهروا هنا.</p>' : ''}</div>`;
  $('#ttSec').onchange = e => { location.hash = '#/assign?tab=tt&sec=' + e.target.value; };
  if (canEdit) $$('select[data-k]', b).forEach(s => s.onchange = async () => {
    const slots = Object.assign({}, tt.slots); if (!s.value) delete slots[s.dataset.k]; else { const a = live('assign').find(x => x.sectionId === sid && x.subjectId === s.value); slots[s.dataset.k] = { subjectId: s.value, userId: a ? a.userId : '' }; }
    await saveRec('timetable', Object.assign({}, tt, { slots })); toast('حُفظ');
  });
}
function mineTab(b) {
  const u = me(), my = {}; live('timetable').forEach(tt => Object.entries(tt.slots || {}).forEach(([k, v]) => { if (isAdmin() || v.userId === u.id) (my[k] = my[k] || []).push(sectionName(tt.id) + ' — ' + subjectName(v.subjectId)); }));
  const P = periodsCount();
  b.innerHTML = `<div class="card tblwrap"><table class="st tt"><thead><tr><th></th>${WEEK.map(d => `<th>${DAYNAMES[d]}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: P }, (_, i) => `<tr><th>الحصة ${i + 1}</th>${WEEK.map(d => `<td>${(my[d + '-' + (i + 1)] || []).map(esc).join('<br>')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
