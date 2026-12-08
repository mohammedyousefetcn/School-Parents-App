'use strict';
/* الامتحانات والدرجات والشهادات والواجبات */
const terms = () => SET().terms || ['الفصل الأول', 'الفصل الثاني'];
const passMark = () => SET().passMark || 50;
const gradeOptions = () => live('grades').sort(byOrder).map(g => [g.id, g.name]);

/* ================= الامتحانات ================= */
reg('exams', {
  title: 'الامتحانات والتقييمات',
  render(m) {
    const exams = live('exams').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    m.innerHTML = `<div class="row"><h2 class="grow">الامتحانات والتقييمات</h2><button class="btn" id="addE">+ امتحان</button></div><div class="card">${tableHtml([{ h: 'الاسم', f: e => esc(e.name), s: e => e.name }, { h: 'النوع', f: e => esc(e.kind || '') }, { h: 'الصف', f: e => esc(gradeName(e.gradeId)) }, { h: 'المادة', f: e => esc(subjectName(e.subjectId)) }, { h: 'الفصل', f: e => esc(e.term || '') }, { h: 'العظمى', f: e => e.max, s: e => e.max }, { h: 'التاريخ', f: e => esc(e.date || ''), s: e => e.date || '' }, { h: '', nosort: 1, f: e => `<button class="btn ghost sm" data-e="${e.id}">تعديل</button>` }], exams, { empty: 'لا امتحانات بعد' })}</div>`;
    const form = e => ({ title: e ? 'تعديل امتحان' : 'امتحان جديد', fields: [{ k: 'name', label: 'اسم الامتحان', value: e && e.name, req: 1, ph: 'مثال: امتحان الشهر الأول' }, { k: 'kind', label: 'النوع', type: 'select', value: e && e.kind || EXAM_KINDS[0], options: EXAM_KINDS.map(x => [x, x]) }, { k: 'gradeId', label: 'الصف', type: 'select', value: e && e.gradeId, options: gradeOptions() }, { k: 'subjectId', label: 'المادة', type: 'select', value: e && e.subjectId, options: live('subjects').sort(byName).map(s => [s.id, s.name]) }, { k: 'term', label: 'الفصل', type: 'select', value: e && e.term || terms()[0], options: terms().map(t => [t, t]) }, { k: 'max', label: 'الدرجة العظمى', type: 'number', value: e ? e.max : 100, req: 1 }, { k: 'date', label: 'التاريخ', type: 'date', value: e && e.date || today() }], extra: e ? '<button class="btn danger sm" id="delE" type="button">حذف الامتحان</button>' : '', onSubmit: v => { if (!(v.max > 0)) throw new Error('الدرجة العظمى غير صالحة'); return saveRec('exams', Object.assign({ id: uid('ex') }, e || {}, v)).then(() => toast('تم')); }, onOpen: (ov, close) => { const d = $('#delE', ov); if (d) d.onclick = async () => { if (await confirmBox('حذف الامتحان ودرجاته؟', 'حذف', true)) { await removeRec('exams', e); live('marks').filter(x => x.examId === e.id).forEach(x => removeRec('marks', x)); close(); } }; } });
    $('#addE').onclick = () => { if (!live('subjects').length) return toast('أضف المواد أولاً من «الصفوف والشعب والمواد»', true); formModal(form()); };
    $$('[data-e]', m).forEach(b => b.onclick = () => formModal(form(get('exams', b.dataset.e))));
  }
});

/* ================= الدرجات ================= */
function canMarkFor(exam, sec) {
  if (!can('enterMarks')) return false; if (isAdmin() || can('viewMarksAll')) return true;
  return live('assign').some(a => a.userId === me().id && a.sectionId === sec.id && a.subjectId === exam.subjectId) || sec.mentorId === me().id;
}
reg('marks', {
  title: 'الدرجات', noSoft: true,
  render(m) {
    const q = qparams(), secs = mySections(), secIds = new Set(secs.map(s => s.id));
    const exams = live('exams').filter(e => secs.some(s => s.gradeId === e.gradeId)).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    if (!exams.length) { m.innerHTML = '<div class="card empty">لا توجد امتحانات لشعبك بعد.</div>'; return; }
    const eid = q.get('e') || exams[0].id, ex = get('exams', eid) || exams[0], opts = secs.filter(s => s.gradeId === ex.gradeId).sort(byOrder);
    const sid = q.get('sec') && opts.some(s => s.id === q.get('sec')) ? q.get('sec') : (opts[0] || {}).id;
    m.innerHTML = `<div class="card"><div class="filters"><select id="mE">${exams.map(e => `<option value="${e.id}"${e.id === ex.id ? ' selected' : ''}>${esc(e.name + ' — ' + gradeName(e.gradeId) + ' — ' + subjectName(e.subjectId))}</option>`).join('')}</select><select id="mS">${opts.map(s => `<option value="${s.id}"${s.id === sid ? ' selected' : ''}>${esc(sectionName(s.id))}</option>`).join('')}</select></div><div id="mBox"></div></div>`;
    const nav = () => { location.hash = '#/marks?e=' + $('#mE').value + '&sec=' + ($('#mE').value === ex.id ? $('#mS').value : ''); };
    $('#mE').onchange = nav; $('#mS').onchange = nav;
    if (!sid) { $('#mBox').innerHTML = '<div class="empty">لا شعب لهذا الصف</div>'; return; }
    const sec = get('sections', sid), mid = ex.id + '|' + sid, rec = get('marks', mid), stu = studentsOf(sid), editable = canMarkFor(ex, sec);
    $('#mBox').innerHTML = `<div class="muted">العظمى: ${ex.max} — ${esc(ex.term || '')}</div>${tableHtml([{ h: '#', f: (s, i) => i + 1, nosort: 1 }, { h: 'الطالب', f: s => esc(s.name), s: s => s.name }, { h: 'رقمه', f: s => esc(s.code), cls: 'ltr' }, { h: 'الدرجة', nosort: 1, f: s => editable ? `<input class="mk" type="number" step="any" min="0" max="${ex.max}" data-id="${s.id}" value="${scoreOf(rec, s.id) === null ? '' : scoreOf(rec, s.id)}">` : (scoreOf(rec, s.id) === null ? '—' : scoreOf(rec, s.id)) }], stu)}
    ${editable ? `<div class="sticky-save"><button class="btn" id="mSave">حفظ الدرجات</button><button class="btn ghost" id="mTpl">تصدير Excel</button><label class="btn ghost">استيراد Excel<input type="file" id="mImp" accept=".xlsx,.csv" hidden></label><span class="muted" id="mAvg"></span></div>` : ''}`;
    if (!editable) return;
    const avg = () => { const v = $$('.mk').map(i => i.value).filter(x => x !== '').map(Number); $('#mAvg').textContent = v.length ? 'المعدل: ' + (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) + ' (' + v.length + ' درجة)' : ''; }; avg();
    $$('.mk').forEach(i => i.oninput = avg);
    $('#mSave').onclick = async () => {
      const scores = {}; let bad = '';
      $$('.mk').forEach(i => { if (i.value === '') return; const n = Number(toEnDigits(i.value)); if (isNaN(n) || n < 0 || n > ex.max) bad = 'درجة غير صالحة (0–' + ex.max + ')'; else scores[i.dataset.id] = n; });
      if (bad) return toast(bad, true);
      await saveRec('marks', Object.assign({ id: mid }, rec || {}, { examId: ex.id, sectionId: sid, scores, userId: me().id }));
      audit('marks', mid, rec ? 'edit' : 'add', ex.name + ' — ' + sectionName(sid)); toast('تم حفظ الدرجات');
    };
    $('#mTpl').onclick = () => exportXlsx(ex.name + ' ' + sectionName(sid), [{ name: 'الدرجات', rows: [['رقم الطالب', 'الاسم', 'الدرجة (من ' + ex.max + ')']].concat(stu.map(s => [s.code, s.name, scoreOf(rec, s.id) === null ? '' : scoreOf(rec, s.id)])), widths: [16, 30, 16] }]);
    $('#mImp').onchange = async e => {
      const f = e.target.files[0]; if (!f) return; let rows = await readTable(f); let n = 0, miss = 0; if (rows.length && /رقم|code/i.test(rows[0][0])) rows = rows.slice(1);
      const byCode = {}; stu.forEach(s => byCode[String(s.code)] = s);
      rows.forEach(r => { const s = byCode[String(r[0]).trim()]; if (!s) { miss++; return; } const v = String(r[2] == null ? '' : r[2]).trim(); const inp = $(`.mk[data-id="${s.id}"]`); if (inp && v !== '') { inp.value = toEnDigits(v); n++; } });
      avg(); toast('قُرئت ' + n + ' درجة' + (miss ? ' — ' + miss + ' صفاً بلا طالب مطابق' : '') + '؛ راجعها ثم احفظ');
    };
  }
});

/* ================= الشهادات ================= */
function certHtml(s, term) {
  const sc = school() || {}, sec = get('sections', s.sectionId) || {}, S = SET();
  const subs = live('subjects').filter(x => !(x.gradeIds || []).length || x.gradeIds.includes(sec.gradeId)).sort(byName);
  const rows = []; let tot = 0, cnt = 0, failN = 0;
  subs.forEach(sb => {
    const r = subjectTotal(s.id, sb.id, term); if (!r || !r.parts.length) return;
    const pass = r.pct !== null && r.pct >= passMark(); if (r.pct !== null) { tot += r.pct; cnt++; if (!pass) failN++; }
    rows.push(`<tr><td style="text-align:right">${esc(sb.name)}</td><td style="text-align:right;font-size:11px">${r.parts.map(p => esc(p.exam.name) + ': <b>' + (p.score === null ? '—' : p.score) + '</b>/' + p.exam.max).join(' — ')}</td><td><b>${r.pct === null ? '—' : r.pct}</b></td><td>${r.pct === null ? '' : pass ? 'ناجح' : '<b>راسب</b>'}</td></tr>`);
  });
  const st = studentStats(s.id, null, null) || {}, avg = cnt ? Math.round(tot / cnt * 10) / 10 : null;
  const notes = live('conduct').filter(c => c.studentId === s.id && c.visible && c.type !== 'counsel').length;
  return `<div class="cert pb" style="--c:${esc(sc.color || '#0f766e')}">${printHead('شهادة الدرجات — ' + (term || 'السنة الدراسية ' + (S.year || '')))}
  <table class="info"><tr><td><b>اسم الطالب:</b> ${esc(s.name)}</td><td><b>رقمه:</b> ${esc(s.code)}</td></tr><tr><td><b>الصف والشعبة:</b> ${esc(sectionName(s.sectionId))}</td><td><b>السنة الدراسية:</b> ${esc(S.year || '')}</td></tr></table>
  <table><thead><tr><th>المادة</th><th>تفاصيل الدرجات</th><th>المجموع (100)</th><th>النتيجة</th></tr></thead><tbody>${rows.join('') || '<tr><td colspan="4">لا درجات</td></tr>'}</tbody></table>
  <p><b>المعدل العام:</b> ${avg === null ? '—' : avg} &nbsp; <b>النتيجة:</b> ${avg === null ? '—' : failN ? 'راسب في ' + failN + ' مادة' : 'ناجح'} &nbsp; <b>أيام الغياب:</b> ${st.absDays || 0} (بعذر ${st.excDays || 0})</p>
  <div class="sigs"><div>مربّي الصف<br><br>......................</div><div>${sc.principalName ? esc(sc.principalName) + '<br>' : ''}مدير المدرسة<br><br>......................</div></div></div>`;
}
reg('certs', {
  title: 'الشهادات',
  render(m) {
    const secs = mySections().sort((a, b) => sectionName(a.id).localeCompare(sectionName(b.id), 'ar')), sid = qparams().get('sec') || (secs[0] || {}).id;
    m.innerHTML = `<div class="card"><div class="filters"><select id="cS">${secs.map(s => `<option value="${s.id}"${s.id === sid ? ' selected' : ''}>${esc(sectionName(s.id))}</option>`).join('')}</select><select id="cT"><option value="">كل السنة</option>${terms().map(t => `<option>${esc(t)}</option>`).join('')}</select><button class="btn" id="cAll">طباعة شهادات الشعبة كلها</button></div><div id="cList"></div></div>`;
    $('#cS').onchange = e => { location.hash = '#/certs?sec=' + e.target.value; };
    const stu = sid ? studentsOf(sid) : [];
    $('#cList').innerHTML = tableHtml([{ h: '#', f: (s, i) => i + 1, nosort: 1 }, { h: 'الطالب', f: s => esc(s.name), s: s => s.name }, { h: 'المعدل', f: s => { let t = 0, c = 0; live('subjects').forEach(sb => { const r = subjectTotal(s.id, sb.id, $('#cT').value); if (r && r.pct !== null) { t += r.pct; c++; } }); return c ? Math.round(t / c * 10) / 10 : '—'; } }, { h: '', nosort: 1, f: s => `<button class="btn ghost sm" data-p="${s.id}">طباعة</button> <button class="btn ghost sm" data-v="${s.id}">معاينة</button>` }], stu, { empty: 'لا طلبة' });
    const css = '.cert{padding:6mm 4mm}.info td{border:0;text-align:right}.sigs{display:flex;justify-content:space-around;margin-top:30px;text-align:center}';
    $$('[data-p]', m).forEach(b => b.onclick = () => printHtml('شهادة', certHtml(get('students', b.dataset.p), $('#cT').value), css));
    $$('[data-v]', m).forEach(b => b.onclick = () => modal({ title: 'معاينة الشهادة', wide: true, body: `<style>${PRINT_CSS.replace(/body\{[^}]*\}/, '').replace(/@page\{[^}]*\}/, '')}${css}</style>` + certHtml(get('students', b.dataset.v), $('#cT').value) }));
    $('#cAll').onclick = () => { if (!stu.length) return; printHtml('شهادات ' + sectionName(sid), stu.map(s => certHtml(s, $('#cT').value)).join(''), css); };
  }
});

/* ================= الواجبات ================= */
reg('homework', {
  title: 'الواجبات',
  render(m) {
    const secIds = new Set(mySections().map(s => s.id)), list = live('homework').filter(h => (h.sectionIds || []).some(x => secIds.has(x))).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    m.innerHTML = `<div class="row"><h2 class="grow">الواجبات</h2><button class="btn" id="addH">+ واجب</button></div><div class="card">${tableHtml([{ h: 'التاريخ', f: h => esc(h.date || ''), s: h => h.date }, { h: 'الواجب', f: h => esc(h.title), cls: 'wrap' }, { h: 'المادة', f: h => esc(subjectName(h.subjectId)) }, { h: 'الشعب', f: h => esc((h.sectionIds || []).map(sectionName).join('، ')), cls: 'wrap' }, { h: 'التسليم', f: h => esc(h.due || ''), s: h => h.due || '' }, { h: 'المعلم', f: h => esc(userName(h.userId)) }, { h: '', nosort: 1, f: h => (isAdmin() || h.userId === me().id || can('manageStructure')) ? `<button class="btn ghost sm" data-e="${h.id}">تعديل</button>` : '' }], list, { empty: 'لا واجبات' })}</div>`;
    const form = h => { const mine = mySections().sort((a, b) => sectionName(a.id).localeCompare(sectionName(b.id), 'ar')); return { title: h ? 'تعديل واجب' : 'واجب جديد', fields: [{ k: 'title', label: 'عنوان الواجب', value: h && h.title, req: 1 }, { k: 'text', label: 'التفاصيل', type: 'textarea', value: h && h.text }, { k: 'subjectId', label: 'المادة', type: 'select', value: h && h.subjectId, options: live('subjects').sort(byName).map(s => [s.id, s.name]) }, { k: 'sectionIds', label: 'الشعب', type: 'multi', value: (h && h.sectionIds) || [qparams().get('sec')].filter(Boolean), options: mine.map(s => [s.id, sectionName(s.id)]), req: 1 }, { k: 'due', label: 'موعد التسليم', type: 'date', value: h && h.due }], extra: h ? '<button class="btn danger sm" id="delH" type="button">حذف</button>' : '', onSubmit: async v => { await saveRec('homework', Object.assign({ id: uid('hw'), date: today(), userId: me().id }, h || {}, v)); toast('تم'); }, onOpen: (ov, close) => { const d = $('#delH', ov); if (d) d.onclick = async () => { if (await confirmBox('حذف الواجب؟', 'حذف', true)) { await removeRec('homework', h); close(); } }; } }; };
    $('#addH').onclick = () => formModal(form());
    $$('[data-e]', m).forEach(b => b.onclick = () => formModal(form(get('homework', b.dataset.e))));
  }
});
