'use strict';
/* التقارير، الصلاحيات (مع قوالب Excel)، سجل التعديلات */
reg('reports', {
  title: 'التقارير', noSoft: true,
  render(m) {
    const q = qparams(), tab = q.get('r') || 'daily', secs = secOptsFor(), sid = q.get('sec') || '', d1 = q.get('from') || addDays(today(), -30), d2 = q.get('to') || today(), day = q.get('d') || today(), term = q.get('t') || '';
    const tabs = [['daily', 'الحضور اليومي'], ['range', 'غياب الطلبة لفترة'], ['marks', 'الدرجات'], ['top', 'الأكثر غياباً']];
    m.innerHTML = `<div class="tabs">${tabs.map(t => `<a class="tab${tab === t[0] ? ' on' : ''}" href="#/reports?r=${t[0]}">${t[1]}</a>`).join('')}</div><div class="card"><div class="filters">${tab === 'daily' ? `<input type="date" id="rD" value="${day}">` : `${tab !== 'top' ? `<select id="rS">${tab === 'daily' ? '' : '<option value="">كل الشعب</option>'}${secs.map(s => `<option value="${s.id}"${s.id === sid ? ' selected' : ''}>${esc(sectionName(s.id))}</option>`).join('')}</select>` : ''}${tab === 'range' || tab === 'top' ? `<input type="date" id="rF" value="${d1}"><input type="date" id="rT" value="${d2}">` : `<select id="rTm"><option value="">كل السنة</option>${terms().map(t => `<option${t === term ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`}`}<button class="btn ghost" id="rX">تصدير Excel</button><button class="btn ghost" id="rP">طباعة</button></div><div id="rOut"></div></div>`;
    const go2 = () => { const p = new URLSearchParams({ r: tab }); [['rD', 'd'], ['rS', 'sec'], ['rF', 'from'], ['rT', 'to'], ['rTm', 't']].forEach(([i, k]) => { const e = $('#' + i); if (e && e.value) p.set(k, e.value); }); location.hash = '#/reports?' + p; };
    ['rD', 'rS', 'rF', 'rT', 'rTm'].forEach(i => { const e = $('#' + i); if (e) e.onchange = go2; });
    let cols = [], rows = [], title = 'تقرير';
    const ids = new Set(secs.map(s => s.id));
    if (tab === 'daily') {
      title = 'الحضور اليومي ' + day;
      const recs = live('attendance').filter(r => r.date === day && ids.has(r.sectionId));
      rows = secs.sort((a, b) => sectionName(a.id).localeCompare(sectionName(b.id), 'ar')).map(s => {
        const rs = recs.filter(r => r.sectionId === s.id), A = new Set(), L = new Set(); rs.forEach(r => { (r.absent || []).forEach(x => A.add(x)); (r.late || []).forEach(x => L.add(x)); });
        return { sec: s, total: studentsOf(s.id).length, recs: rs.length, abs: [...A].map(id => (get('students', id) || {}).name).filter(Boolean), late: L.size };
      });
      cols = [{ h: 'الشعبة', f: r => esc(sectionName(r.sec.id)), s: r => sectionName(r.sec.id), x: r => sectionName(r.sec.id) }, { h: 'الطلبة', f: r => r.total, x: r => r.total }, { h: 'عدد التسجيلات', f: r => r.recs || '<span class="bad-t">لم يُسجَّل</span>', s: r => r.recs, x: r => r.recs }, { h: 'غائبون', f: r => r.abs.length, s: r => r.abs.length, x: r => r.abs.length }, { h: 'متأخرون', f: r => r.late, x: r => r.late }, { h: 'أسماء الغائبين', f: r => esc(r.abs.join('، ')), cls: 'wrap', x: r => r.abs.join('، ') }];
    } else if (tab === 'range') {
      title = 'غياب الطلبة من ' + d1 + ' إلى ' + d2;
      rows = live('students').filter(s => ids.has(s.sectionId) && s.status !== 'left' && (!sid || s.sectionId === sid)).map(s => ({ s, st: studentStats(s.id, d1, d2) })).sort((a, b) => sectionName(a.s.sectionId).localeCompare(sectionName(b.s.sectionId), 'ar') || byName(a.s, b.s));
      cols = [{ h: 'الطالب', f: r => esc(r.s.name), s: r => r.s.name, x: r => r.s.name }, { h: 'الشعبة', f: r => esc(sectionName(r.s.sectionId)), x: r => sectionName(r.s.sectionId) }, { h: 'أيام مسجّلة', f: r => r.st.recorded, x: r => r.st.recorded }, { h: 'أيام الغياب', f: r => r.st.absDays, s: r => r.st.absDays, x: r => r.st.absDays }, { h: 'منها بعذر', f: r => r.st.excDays, x: r => r.st.excDays }, { h: 'حصص الغياب', f: r => r.st.absPeriods, x: r => r.st.absPeriods }, { h: 'حصص التأخر', f: r => r.st.latePeriods, x: r => r.st.latePeriods }, { h: 'نسبة الحضور %', f: r => r.st.pct, s: r => r.st.pct, x: r => r.st.pct }];
    } else if (tab === 'top') {
      title = 'الأكثر غياباً ' + d1 + ' — ' + d2;
      rows = live('students').filter(s => ids.has(s.sectionId) && s.status !== 'left').map(s => ({ s, st: studentStats(s.id, d1, d2) })).filter(r => r.st.absDays > 0).sort((a, b) => b.st.absDays - a.st.absDays).slice(0, 50);
      cols = [{ h: 'الطالب', f: r => esc(r.s.name), x: r => r.s.name }, { h: 'الشعبة', f: r => esc(sectionName(r.s.sectionId)), x: r => sectionName(r.s.sectionId) }, { h: 'أيام الغياب', f: r => r.st.absDays, s: r => r.st.absDays, x: r => r.st.absDays }, { h: 'بعذر', f: r => r.st.excDays, x: r => r.st.excDays }, { h: 'هاتف ولي الأمر', f: r => esc((r.s.phones || [])[0] || ''), cls: 'ltr', x: r => (r.s.phones || [])[0] || '' }];
    } else {
      title = 'تقرير الدرجات ' + (term || '');
      const stu = live('students').filter(s => ids.has(s.sectionId) && s.status !== 'left' && (!sid || s.sectionId === sid)).sort((a, b) => sectionName(a.sectionId).localeCompare(sectionName(b.sectionId), 'ar') || byName(a, b));
      const gr = new Set(stu.map(s => (get('sections', s.sectionId) || {}).gradeId)), subs = live('subjects').filter(sb => live('exams').some(e => e.subjectId === sb.id && gr.has(e.gradeId))).sort(byName);
      rows = stu.map(s => { const t = subs.map(sb => (subjectTotal(s.id, sb.id, term) || {}).pct); const v = t.filter(x => x !== null && x !== undefined); return { s, t, avg: v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10 : null }; });
      cols = [{ h: 'الطالب', f: r => esc(r.s.name), s: r => r.s.name, x: r => r.s.name }, { h: 'الشعبة', f: r => esc(sectionName(r.s.sectionId)), x: r => sectionName(r.s.sectionId) }].concat(subs.map((sb, i) => ({ h: esc(sb.name), f: r => r.t[i] === null || r.t[i] === undefined ? '—' : (r.t[i] < passMark() ? `<span class="bad-t">${r.t[i]}</span>` : r.t[i]), s: r => r.t[i] == null ? -1 : r.t[i], x: r => r.t[i] == null ? '' : r.t[i] }))).concat([{ h: 'المعدل', f: r => r.avg === null ? '—' : r.avg, s: r => r.avg == null ? -1 : r.avg, x: r => r.avg == null ? '' : r.avg }]);
    }
    $('#rOut').innerHTML = `<div class="muted">${esc(title)} — ${rows.length} سجل</div>` + tableHtml(cols, rows, { empty: 'لا بيانات' });
    $('#rX').onclick = () => exportXlsx(title, [{ name: 'التقرير', rows: [cols.map(c => c.h.replace(/<[^>]+>/g, ''))].concat(rows.map(r => cols.map(c => c.x(r)))), widths: cols.map(() => 18) }]);
    $('#rP').onclick = () => printHtml(title, printHead(title) + `<table><thead><tr>${cols.map(c => `<th>${c.h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${cols.map(c => `<td>${String(c.x(r) == null ? '' : esc(c.x(r)))}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
  }
});

/* ================= الصلاحيات ================= */
reg('perms', {
  title: 'الصلاحيات', noSoft: true,
  render(m) {
    const S = SET(), q = qparams(), tab = q.get('t') || 'roles';
    const cleanP = P => { Object.keys(P.perms).forEach(r => { if (!Object.keys(P.perms[r]).length) delete P.perms[r]; }); Object.keys(P.userPerms).forEach(u => { if (!Object.keys(P.userPerms[u]).length) delete P.userPerms[u]; }); return P; };
    const cur = () => JSON.parse(JSON.stringify({ perms: S.perms || {}, userPerms: S.userPerms || {} }));
    const save = async P => { cleanP(P); await saveRec('settings', Object.assign({ id: 'main@' + state.cur, sid: state.cur }, SET(), { perms: P.perms, userPerms: P.userPerms })); };
    const users = live('users').filter(u => u.role !== 'admin' && u.role !== 'parent').sort(byName);
    m.innerHTML = `<div class="tabs"><a class="tab${tab === 'roles' ? ' on' : ''}" href="#/perms?t=roles">حسب الدور</a><a class="tab${tab === 'users' ? ' on' : ''}" href="#/perms?t=users">استثناءات المستخدمين</a></div><div class="card" id="pBody"></div>`;
    const body = $('#pBody');
    if (tab === 'roles') {
      body.innerHTML = `<p class="muted">القيم الافتراضية معلَّمة بـ ● ؛ عدّل حسب سياسة هذه المدرسة. (صلاحيات مدير النظام لا تظهر ولا تُعدَّل.)</p><div class="row"><button class="btn ghost sm" id="pXr">تصدير قالب Excel</button><label class="btn ghost sm">استيراد قالب<input type="file" id="pIr" accept=".xlsx,.csv" hidden></label><button class="btn ghost sm" id="pRst">استرجاع الافتراضي</button></div><div class="tblwrap"><table class="st perm"><thead><tr><th>الإجراء</th>${PERM_ROLES.map(r => `<th>${esc(roleName(r))}</th>`).join('')}</tr></thead><tbody>${ACTIONS.map(a => `<tr><td>${esc(a[1])}</td>${PERM_ROLES.map(r => `<td><input type="checkbox" data-r="${r}" data-a="${a[0]}" ${permBase(r, a[0]) ? 'checked' : ''}>${(DEFAULT_PERMS[r] || {})[a[0]] ? '<small>●</small>' : ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      $$('input[data-r]', body).forEach(i => i.onchange = async () => { const P = cur(); (P.perms[i.dataset.r] = P.perms[i.dataset.r] || {})[i.dataset.a] = i.checked; await save(P); toast('حُفظ'); });
      $('#pRst').onclick = async () => { if (await confirmBox('استرجاع صلاحيات الأدوار الافتراضية؟')) { const P = cur(); P.perms = {}; await save(P); render(m); } };
      $('#pXr').onclick = () => exportXlsx('قالب صلاحيات الأدوار', [{ name: 'الأدوار', rows: [['الإجراء'].concat(PERM_ROLES.map(roleName))].concat(ACTIONS.map(a => [a[1]].concat(PERM_ROLES.map(r => permBase(r, a[0]) ? 'نعم' : 'لا')))), widths: [38].concat(PERM_ROLES.map(() => 16)), valid: { sqref: 'B2:' + String.fromCharCode(65 + PERM_ROLES.length) + (ACTIONS.length + 1), list: 'نعم,لا' } }]);
      $('#pIr').onchange = async e => { const f = e.target.files[0]; if (!f) return; const rows = await readTable(f); const head = rows[0] || [], P = cur(); let n = 0; rows.slice(1).forEach(r => { const a = ACTIONS.find(x => x[1] === String(r[0]).trim()); if (!a) return; head.forEach((h, ci) => { const role = PERM_ROLES.find(x => roleName(x) === String(h).trim()); if (!role || ci === 0) return; const v = String(r[ci] || '').trim(); const yes = /^(نعم|yes|1|true|✔)$/i.test(v), no = /^(لا|no|0|false)$/i.test(v); if (yes || no) { (P.perms[role] = P.perms[role] || {})[a[0]] = yes; n++; } }); }); await save(P); toast('قُرئت ' + n + ' خلية'); render(m); };
    } else {
      const uid0 = q.get('u') || (users[0] || {}).id, u = get('users', uid0);
      body.innerHTML = `<div class="filters"><select id="pU">${users.map(x => `<option value="${x.id}"${x.id === uid0 ? ' selected' : ''}>${esc(x.name + ' — ' + roleName(x.role))}</option>`).join('')}</select><button class="btn ghost sm" id="pXu">تصدير قالب كل المستخدمين</button><label class="btn ghost sm">استيراد قالب<input type="file" id="pIu" accept=".xlsx,.csv" hidden></label></div>${u ? `<p class="muted">لكل إجراء: «افتراضي الدور» أو «السماح» أو «المنع» لهذا المستخدم فقط.</p><div class="tblwrap"><table class="st"><tbody>${ACTIONS.map(a => { const ov = ((S.userPerms || {})[u.id] || {})[a[0]]; const v = ov === undefined ? '' : ov ? '1' : '0'; return `<tr><td>${esc(a[1])}</td><td><select data-a="${a[0]}"><option value=""${v === '' ? ' selected' : ''}>افتراضي الدور (${permBase(u.role, a[0]) ? 'مسموح' : 'ممنوع'})</option><option value="1"${v === '1' ? ' selected' : ''}>السماح</option><option value="0"${v === '0' ? ' selected' : ''}>المنع</option></select></td></tr>`; }).join('')}</tbody></table></div>` : '<p class="muted">لا مستخدمين</p>'}`;
      $('#pU').onchange = e => { location.hash = '#/perms?t=users&u=' + e.target.value; };
      $$('select[data-a]', body).forEach(s => s.onchange = async () => { const P = cur(); P.userPerms[u.id] = P.userPerms[u.id] || {}; if (s.value === '') delete P.userPerms[u.id][s.dataset.a]; else P.userPerms[u.id][s.dataset.a] = s.value === '1'; await save(P); toast('حُفظ'); });
      $('#pXu').onclick = () => exportXlsx('قالب صلاحيات المستخدمين', [{ name: 'المستخدمون', rows: [['اسم المستخدم', 'الاسم', 'الدور'].concat(ACTIONS.map(a => a[1]))].concat(users.map(x => [x.username, x.name, roleName(x.role)].concat(ACTIONS.map(a => { const ov = ((S.userPerms || {})[x.id] || {})[a[0]]; return ov === undefined ? '' : ov ? 'نعم' : 'لا'; })))), widths: [18, 24, 18].concat(ACTIONS.map(() => 14)), valid: { sqref: 'D2:' + _colL(ACTIONS.length + 2) + (users.length + 1), list: 'نعم,لا' } }]);
      $('#pIu').onchange = async e => { const f = e.target.files[0]; if (!f) return; const rows = await readTable(f), head = rows[0] || [], P = cur(); let n = 0; rows.slice(1).forEach(r => { const us = users.find(x => x.username === String(r[0]).trim()); if (!us) return; P.userPerms[us.id] = {}; head.forEach((h, ci) => { const a = ACTIONS.find(x => x[1] === String(h).trim()); if (!a) return; const v = String(r[ci] || '').trim(); if (/^(نعم|yes|1|true)$/i.test(v)) P.userPerms[us.id][a[0]] = true; else if (/^(لا|no|0|false)$/i.test(v)) P.userPerms[us.id][a[0]] = false; }); n++; }); await save(P); toast('حُدِّث ' + n + ' مستخدم'); render(m); };
    }
  }
});

/* ================= سجل التعديلات ================= */
reg('audit', {
  title: 'سجل التعديلات',
  render(m) {
    const list = live('audit').sort((a, b) => b.at - a.at).slice(0, 300);
    const T = { attendance: 'الحضور', marks: 'الدرجات', students: 'الطلبة', excuses: 'الأعذار' }, A = { add: 'إضافة', edit: 'تعديل', delete: 'حذف', import: 'استيراد', approved: 'قبول', rejected: 'رفض', pending: 'إعادة نظر' };
    m.innerHTML = `<div class="card"><h2>آخر 300 عملية</h2>${tableHtml([{ h: 'الوقت', f: a => esc(new Date(a.at).toLocaleString('ar-IQ')), s: a => a.at }, { h: 'المستخدم', f: a => esc(a.userName) }, { h: 'القسم', f: a => esc(T[a.table] || a.table) }, { h: 'العملية', f: a => esc(A[a.action] || a.action) }, { h: 'التفاصيل', f: a => esc(a.summary || ''), cls: 'wrap' }], list, { empty: 'لا عمليات مسجّلة' })}</div>`;
  }
});
