'use strict';
/* شاشات: المدارس، إعدادات المجموعة، مديرو النظام، هوية المدرسة، الرئيسية، حول التطبيق */
const colorField = (k, label, v) => ({ k, label, type: 'color', value: v });
async function readLogo(file) { return file ? shrinkImage(file, 160, .8, 30000) : null; }

function schoolFields(s, isNew) {
  s = s || {};
  if (isNew) return [
    { k: 'name', label: 'اسم المدرسة', req: 1 },
    { k: 'type', label: 'نوع المدرسة', type: 'select', value: 'primary', options: Object.entries(SCHOOL_TYPES) },
    { k: 'gender', label: 'الجنس', type: 'select', value: 'mixed', options: Object.entries(GENDERS) },
    { k: 'nsec', label: 'عدد الشعب في كل صف (تُنشأ تلقائياً)', type: 'number', value: 2 },
    { k: 'credit', label: 'الاسم الذي يظهر أسفل الصفحات بصيغة «بواسطة …» (اختياري)' },
    { k: 'logoFile', label: 'شعار المدرسة (اختياري)', type: 'file' }
  ];
  const f = [
    { k: 'name', label: 'اسم المدرسة', value: s.name, req: 1 },
    { k: 'nameEn', label: 'اسم المدرسة بالإنكليزية (للهويات)', value: s.nameEn },
    { k: 'type', label: 'نوع المدرسة', type: 'select', value: s.type || 'primary', options: Object.entries(SCHOOL_TYPES) },
    { k: 'gender', label: 'الجنس', type: 'select', value: s.gender || 'mixed', options: Object.entries(GENDERS) },
    { k: 'key', label: 'رمز المدرسة (2–4 أحرف إنكليزية/أرقام، يدخل في رموز التفعيل)', value: s.key, req: 1, hint: isNew ? 'لا يمكن تغييره لاحقاً' : '' },
    { k: 'principalName', label: 'اسم مدير/ة المدرسة (للطباعة)', value: s.principalName }, { k: 'phone', label: 'هاتف المدرسة', type: 'tel', value: s.phone }, { k: 'address', label: 'العنوان', value: s.address },
    { k: 'motto', label: 'عبارة تظهر في الترويسات (اختياري)', value: s.motto },
    { k: 'credit', label: 'الاسم الذي يظهر أسفل الصفحات بصيغة «بواسطة …» (اختياري، يختلف لكل مدرسة)', value: s.credit },
    { k: 'devName', label: 'اسم «تصميم وتطوير» (اختياري)', value: s.devName, placeholder: CFG.SUPERVISOR },
    { k: 'devContact', label: 'بيانات التواصل الصغيرة (بريد · هاتف) (اختياري)', value: s.devContact, placeholder: CFG.SUPERVISOR_EMAIL + ' · ' + CFG.SUPERVISOR_PHONE },
    colorField('color', 'اللون الأساسي', s.color || '#0f766e'), colorField('color2', 'اللون الثانوي', s.color2 || '#f59e0b'),
    { k: 'logoFile', label: 'شعار المدرسة (صورة)', type: 'file' }
  ];
  return f;
}
async function saveSchool(v, old) {
  if (!old && !v.key) { const used = new Set(live('schools').map(x => x.key)); let k; do { k = Array.from(crypto.getRandomValues(new Uint8Array(3)), x => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[x % 24]).join(''); } while (used.has(k)); v.key = k; }
  if (!/^[A-Za-z0-9]{2,4}$/.test(v.key)) throw new Error('رمز المدرسة: 2 إلى 4 أحرف إنكليزية أو أرقام');
  const key = v.key.toUpperCase();
  if (live('schools').some(x => x.key === key && (!old || x.id !== old.id))) throw new Error('رمز المدرسة مستخدم');
  const logo = await readLogo(v.logoFile);
  const rec = Object.assign({ deleted: false, sid: '' }, old || {}, { name: v.name, nameEn: v.nameEn !== undefined ? v.nameEn : (old && old.nameEn) || '', devName: v.devName !== undefined ? v.devName : (old && old.devName) || '', devContact: v.devContact !== undefined ? v.devContact : (old && old.devContact) || '', type: v.type || (old && old.type), gender: v.gender, key: old ? old.key : key, principalName: v.principalName, phone: v.phone, address: v.address, motto: v.motto, credit: (v.credit || '').trim(), color: v.color, color2: v.color2 });
  if (logo) rec.logo = logo;
  if (!old) rec.id = 's' + uid().slice(0, 8);
  await saveRec('schools', rec);
  if (!old) { const gs = await seedSchool(rec); await autoStructure(rec, Math.max(1, Math.min(10, Number(v.nsec) || 2)), gs); }
  return rec;
}
/* تشغيل المدرسة بخطوة واحدة: الشعب (أ، ب، ج…) لكل صف + المواد الافتراضية */
async function autoStructure(s, n, gs) {
  const secs = [];
  gs.forEach(g => { for (let i = 0; i < n; i++) secs.push({ id: uid('sc'), sid: s.id, gradeId: g.id, name: SEC_LETTERS[i] || String(i + 1), order: i + 1 }); });
  if (secs.length) await saveRecs('sections', secs);
  const subs = (DEFAULT_SUBJECTS[s.type] || []).map(nm => ({ id: uid('sb'), sid: s.id, name: nm, gradeIds: [] }));
  if (subs.length) await saveRecs('subjects', subs);
}
/* عند تغيير نوع المدرسة: تُضاف المراحل والصفوف الناقصة فقط دون مسّ الموجود */
async function topUpStructure(s) {
  const wantStages = s.type === 'secondary' ? ['intermediate', 'preparatory'] : [s.type];
  const stages = live('stages').filter(x => x.sid === s.id), grades = live('grades').filter(x => x.sid === s.id);
  for (const k of wantStages) {
    let st = stages.find(x => x.name === STAGE_NAMES[k]);
    if (!st) { st = { id: uid('st'), sid: s.id, name: STAGE_NAMES[k], order: stages.length + 1 }; stages.push(st); await saveRec('stages', st); }
    const have = new Set(grades.filter(g => g.stageId === st.id).map(g => g.name)), add = [];
    DEFAULT_GRADES[k].forEach(n => { if (!have.has(n) && !grades.some(g => g.name === n)) add.push({ id: uid('g'), sid: s.id, stageId: st.id, name: n, order: grades.length + add.length + 1 }); });
    if (add.length) await saveRecs('grades', add);
  }
}
async function seedSchool(s) {
  const mk = (name, order) => ({ id: uid('st'), sid: s.id, name, order });
  const stages = s.type === 'secondary' ? [mk(STAGE_NAMES.intermediate, 1), mk(STAGE_NAMES.preparatory, 2)] : [mk(STAGE_NAMES[s.type], 1)];
  const grades = [];
  if (s.type === 'secondary') {
    DEFAULT_GRADES.intermediate.forEach(n => grades.push({ id: uid('g'), sid: s.id, stageId: stages[0].id, name: n, order: grades.length + 1 }));
    DEFAULT_GRADES.preparatory.forEach(n => grades.push({ id: uid('g'), sid: s.id, stageId: stages[1].id, name: n, order: grades.length + 1 }));
  } else DEFAULT_GRADES[s.type].forEach((n, i) => grades.push({ id: uid('g'), sid: s.id, stageId: stages[0].id, name: n, order: i + 1 }));
  for (const st of stages) await saveRec('stages', st); await saveRecs('grades', grades);
  await saveRec('settings', { id: 'main@' + s.id, sid: s.id, periods: DEFAULT_PERIODS[s.type], attMode: 'both', passMark: 50, terms: ['الفصل الأول', 'الفصل الثاني'], year: schoolYear() });
  return grades;
}
const schoolYear = () => { const d = new Date(), y = d.getFullYear(); return d.getMonth() >= 8 ? y + '-' + (y + 1) : (y - 1) + '-' + y; };

reg('schools', {
  title: 'المدارس',
  render(m) {
    const list = live('schools').sort(byName);
    m.innerHTML = `<div class="row"><h2 class="grow">مجموعة المدارس (${list.length})</h2><button class="btn" id="addS">+ إضافة مدرسة</button></div>
    ${list.length ? `<div class="grid schools">${list.map(s => `<div class="scard" data-id="${s.id}" style="--c:${esc(s.color || '#0f766e')}"><div class="sband">${s.logo ? `<img src="${s.logo}">` : '🏫'}</div><div class="sbody"><b>${esc(s.name)}</b><div class="muted">${esc(SCHOOL_TYPES[s.type])} — ${esc(GENDERS[s.gender || 'mixed'])}</div><div class="sstats"><span>🎓 ${(s.stats || {}).students || 0}</span><span>👥 ${(s.stats || {}).staff || 0}</span></div><div class="row"><button class="btn sm" data-open="${s.id}">دخول</button><button class="btn ghost sm" data-edit="${s.id}">تعديل</button><button class="btn ghost sm danger-t" data-del="${s.id}">حذف</button></div></div></div>`).join('')}</div>` : '<div class="card empty">لا توجد مدارس بعد. اضغط «إضافة مدرسة».</div>'}`;
    $('#addS').onclick = () => formModal({ title: 'مدرسة جديدة', fields: schoolFields(null, true), onSubmit: async v => { const r = await saveSchool(v); toast('أُضيفت المدرسة بصفوفها وشعبها ومواده — استورد الآن ملف الطلبة'); setTimeout(() => { setCur(r.id); renderShell(); go('students'); setTimeout(() => { const b = $('#impStu'); if (b) b.click(); }, 700); }, 50); } });
    $$('[data-open]', m).forEach(b => b.onclick = () => { setCur(b.dataset.open); renderShell(); go('home'); });
    $$('[data-edit]', m).forEach(b => b.onclick = () => { const s = get('schools', b.dataset.edit); formModal({ title: 'تعديل: ' + s.name, fields: schoolFields(s), onSubmit: v => saveSchool(v, s).then(() => toast('تم الحفظ')) }); });
    $$('[data-del]', m).forEach(b => b.onclick = async () => { const s = get('schools', b.dataset.del); if (await confirmBox('حذف المدرسة «' + s.name + '» من القائمة؟ تبقى بياناتها محفوظة في ملف Google Sheets ويمكن استعادتها.', 'حذف', true)) { await removeRec('schools', s); } });
  }
});

reg('gsettings', {
  title: 'إعدادات المجموعة',
  render(m) {
    const g = groupSettings();
    m.innerHTML = `<div class="card"><h2>هوية مجموعة المدارس</h2><p class="muted">تظهر في واجهة المدارس وشاشة الدخول.</p><div id="gf"></div></div>`;
    $('#gf').innerHTML = `<label class="f">اسم المجموعة<input id="gn" value="${esc(g.name || '')}"></label><label class="f">الشعار<input type="file" id="gl" accept="image/*"></label><button class="btn" id="gs">حفظ</button>`;
    $('#gs').onclick = async () => { const logo = await readLogo($('#gl').files[0]); await saveRec('settings', Object.assign({ id: 'group@', sid: '' }, g, { name: $('#gn').value.trim() }, logo ? { logo } : {})); toast('تم الحفظ'); renderShell(); };
  }
});

reg('admins', {
  title: 'مديرو النظام', noSoft: true,
  async render(m) {
    m.innerHTML = '<div class="card">جارٍ التحميل…</div>';
    let list = []; try { const r = await api('adminList'); if (!r.ok) throw new Error(r.error); list = r.users; } catch (e) { m.innerHTML = `<div class="card err">${esc(e.message)}</div>`; return; }
    m.innerHTML = `<div class="row"><h2 class="grow">مديرو النظام</h2><button class="btn" id="addA">+ مدير نظام</button></div><div class="card">${tableHtml([{ h: 'الاسم', f: u => esc(u.name) }, { h: 'اسم المستخدم', f: u => esc(u.username) }, { h: '', nosort: 1, f: u => `<button class="btn ghost sm" data-pw="${u.id}">كلمة مرور</button> ${u.id === me().id ? '' : `<button class="btn ghost sm" data-rm="${u.id}">حذف</button>`}` }], list)}</div>`;
    $('#addA').onclick = () => formModal({ title: 'مدير نظام جديد', fields: [{ k: 'name', label: 'الاسم', req: 1 }, { k: 'username', label: 'اسم المستخدم', req: 1 }, { k: 'password', label: 'كلمة المرور', type: 'password', req: 1 }], onSubmit: async v => { const r = await api('userSave', { user: { role: 'admin', name: v.name, username: v.username }, password: v.password }); if (!r.ok) throw new Error(r.error); render(m); } });
    $$('[data-pw]', m).forEach(b => b.onclick = () => formModal({ title: 'كلمة مرور جديدة', fields: [{ k: 'password', label: 'كلمة المرور', type: 'password', req: 1 }], onSubmit: async v => { const r = await api('userPassword', { userId: b.dataset.pw, password: v.password }); if (!r.ok) throw new Error(r.error); toast('تم'); } }));
    $$('[data-rm]', m).forEach(b => b.onclick = async () => { if (await confirmBox('حذف هذا المدير؟', 'حذف', true)) { const r = await api('userDelete', { userId: b.dataset.rm }); if (!r.ok) return toast(r.error, true); render(m); } });
  }
});

reg('school', {
  title: 'هوية المدرسة وإعداداتها',
  render(m) {
    const s = school(), S = SET();
    m.innerHTML = `<div class="card"><h2>هوية المدرسة</h2><div class="row"><div class="idprev" style="--c:${esc(s.color || '#0f766e')}">${s.logo ? `<img src="${s.logo}">` : '🏫'}<b>${esc(s.name)}</b></div></div><button class="btn" id="eId">تعديل الاسم والشعار والألوان</button></div>
    <div class="card"><h2>إعدادات الدوام والتقييم</h2><div id="sf"></div></div>
    <div class="card"><h2>بوابة أولياء الأمور</h2><div id="pf"></div></div>`;
    $('#eId').onclick = () => formModal({ title: 'هوية المدرسة', fields: schoolFields(s).filter(f => f.k !== 'key'), onSubmit: async v => { const was = s.type; const r = await saveSchool(Object.assign({ key: s.key, type: s.type }, v), s); if (v.type && v.type !== was) await topUpStructure(r || Object.assign({}, s, { type: v.type })); toast('تم الحفظ'); renderShell(); render(); } });
    const save = async patch => { await saveRec('settings', Object.assign({ id: 'main@' + state.cur, sid: state.cur }, S, patch)); toast('تم الحفظ'); };
    $('#sf').innerHTML = `<div class="grid2"><label class="f">السنة الدراسية<input id="sy" value="${esc(S.year || schoolYear())}"></label><label class="f">عدد الحصص اليومية<input id="sp" type="number" min="1" max="10" value="${periodsCount()}"></label>
    <label class="f">طريقة تسجيل الحضور<select id="sm"><option value="both"${attMode() === 'both' ? ' selected' : ''}>يومي وحصصي</option><option value="period"${attMode() === 'period' ? ' selected' : ''}>حصصي فقط (معلم المادة)</option><option value="daily"${attMode() === 'daily' ? ' selected' : ''}>يومي فقط (مربّي الصف)</option></select></label>
    <label class="f">درجة النجاح (من 100)<input id="pm" type="number" value="${S.passMark || 50}"></label>
    <label class="f">الفصل الأول<input id="t1" value="${esc((S.terms || [])[0] || 'الفصل الأول')}"></label><label class="f">الفصل الثاني<input id="t2" value="${esc((S.terms || [])[1] || 'الفصل الثاني')}"></label></div>
    <label class="f">شكل بطاقة الهوية<select id="cs">${[['classic', 'كلاسيكي'], ['modern', 'عصري'], ['compact', 'مبسّط']].map(x => `<option value="${x[0]}"${(S.cardStyle || 'classic') === x[0] ? ' selected' : ''}>${x[1]}</option>`).join('')}</select></label><button class="btn" id="sS">حفظ</button>`;
    $('#sS').onclick = () => save({ year: $('#sy').value.trim(), periods: Math.max(1, Math.min(10, +$('#sp').value || 7)), attMode: $('#sm').value, passMark: +$('#pm').value || 50, terms: [$('#t1').value.trim() || 'الفصل الأول', $('#t2').value.trim() || 'الفصل الثاني'], cardStyle: $('#cs').value });
    const P = S.parent || {};
    $('#pf').innerHTML = `<label class="f chk"><input type="checkbox" id="pa" ${P.att === false ? '' : 'checked'}> إظهار الحضور والغياب للأهل</label><label class="f chk"><input type="checkbox" id="pg" ${P.marks === false ? '' : 'checked'}> إظهار الدرجات للأهل</label><label class="f chk"><input type="checkbox" id="pe" ${P.excuse === false ? '' : 'checked'}> السماح للأهل بإرسال أعذار الغياب</label><label class="f chk"><input type="checkbox" id="pn" ${P.push === false ? '' : 'checked'}> إشعارات فورية عند غياب الابن/الابنة</label><button class="btn" id="sP">حفظ</button>`;
    $('#sP').onclick = () => save({ parent: { att: $('#pa').checked, marks: $('#pg').checked, excuse: $('#pe').checked, push: $('#pn').checked } });
  }
});

reg('about', {
  title: 'حول التطبيق',
  render(m) {
    m.innerHTML = `<div class="card about"><div class="abig">🎓</div><h2>${esc(CFG.APP_NAME)}</h2><p>الإصدار ${esc(CFG.VERSION)}</p><p>نظام متابعة الطلبة في المدارس الابتدائية والمتوسطة والإعدادية: الحضور والغياب، الدرجات والشهادات، السلوك، التبليغات وبوابة أولياء الأمور، ويعمل دون إنترنت ويزامن عند الاتصال.</p>
    <div class="credit"><b>بواسطة ${esc((state.cur && school() && school().credit) || CFG.DESIGNER)}</b><div class="fine">${devHtml(state.cur && school())}</div></div></div>`;
  }
});

/* ---------- الرئيسية ---------- */
reg('home', {
  title: 'الرئيسية',
  render(m) {
    const t = today(), secs = mySections(), ids = new Set(secs.map(s => s.id));
    const recs = live('attendance').filter(r => r.date === t && ids.has(r.sectionId));
    const absentToday = new Set(); recs.forEach(r => (r.absent || []).forEach(x => absentToday.add(x)));
    const pend = live('excuses').filter(e => e.status === 'pending').length;
    const stuCount = live('students').filter(s => s.status !== 'left' && ids.has(s.sectionId)).length;
    const dow = new Date().getDay(), mySlots = [];
    live('timetable').filter(tt => ids.has(tt.id)).forEach(tt => Object.entries(tt.slots || {}).forEach(([k, v]) => { const [d, p] = k.split('-').map(Number); if (d === dow && (isAdmin() || v.userId === me().id)) mySlots.push({ sec: tt.id, p, v }); }));
    mySlots.sort((a, b) => a.p - b.p);
    const noRec = secs.filter(s => !recs.some(r => r.sectionId === s.id));
    m.innerHTML = `<div class="grid kpis" data-blk="kpis"><div class="kpi" data-k="st"><b>${stuCount}</b><span>الطلبة</span></div><div class="kpi" data-k="sec"><b>${secs.length}</b><span>الشعب</span></div><div class="kpi" data-k="abs"><b>${absentToday.size}</b><span>غائبون اليوم</span></div><div class="kpi" data-k="ex"><b>${pend}</b><span>أعذار بانتظار المراجعة</span></div></div>
    ${can('takeAttendance') ? `<div class="card" data-blk="todo"><h2>شعب لم يُسجَّل حضورها اليوم</h2>${noRec.length ? noRec.sort((a, b) => sectionName(a.id).localeCompare(sectionName(b.id), 'ar')).map(s => `<a class="chip" href="#/attendance?sec=${s.id}">${esc(sectionName(s.id))}</a>`).join('') : '<span class="muted">تم تسجيل جميع الشعب 👍</span>'}</div>` : ''}
    ${mySlots.length ? `<div class="card" data-blk="today"><h2>${isAdmin() ? 'حصص اليوم' : 'حصصي اليوم'} (${esc(DAYNAMES[dow])})</h2>${mySlots.map(x => `<div class="slot"><b>الحصة ${x.p}</b> ${esc(subjectName(x.v.subjectId))} — ${esc(sectionName(x.sec))} <a class="btn sm" href="#/attendance?sec=${x.sec}&p=${x.p}">تسجيل الحضور</a></div>`).join('')}</div>` : ''}
    <div class="card" data-blk="top"><h2>الأكثر غياباً (آخر 30 يوماً)</h2>${topAbsent(ids)}</div>`;
  }
});
function topAbsent(ids) {
  const from = addDays(today(), -30);
  const rows = live('students').filter(s => ids.has(s.sectionId) && s.status !== 'left').map(s => ({ s, st: studentStats(s.id, from, today()) })).filter(x => x.st && x.st.absDays > 0).sort((a, b) => b.st.absDays - a.st.absDays).slice(0, 8);
  if (!rows.length) return '<span class="muted">لا توجد حالات غياب مسجّلة</span>';
  return tableHtml([{ h: 'الطالب', f: x => esc(x.s.name) }, { h: 'الشعبة', f: x => esc(sectionName(x.s.sectionId)) }, { h: 'أيام الغياب', f: x => x.st.absDays, s: x => x.st.absDays }], rows);
}
