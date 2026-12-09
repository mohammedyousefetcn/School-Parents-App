'use strict';
/* تسجيل الحضور والغياب (يومي وحصصي) + سجل الحضور */
reg('attendance', {
  title: 'الحضور والغياب', noSoft: true,
  render(m) {
    const q = qparams(), secs = mySections().sort((a, b) => sectionName(a.id).localeCompare(sectionName(b.id), 'ar'));
    if (!secs.length) { m.innerHTML = '<div class="card empty">لا توجد شعب مرتبطة بك. اطلب من الإدارة توزيعك على الشعب.</div>'; return; }
    const mode = attMode(), P = periodsCount();
    let sid = q.get('sec') || localStorage.getItem('att_sec') || secs[0].id; if (!secs.some(s => s.id === sid)) sid = secs[0].id;
    let date = q.get('d') || today(), per = q.has('p') ? +q.get('p') : (mode === 'period' ? 1 : 0);
    if (mode === 'period' && per === 0) per = 1; if (mode === 'daily') per = 0;
    const canTake = can('takeAttendance');
    m.innerHTML = `<div class="card"><div class="filters"><input type="date" id="aD" value="${date}" max="${today()}"><select id="aS">${secs.map(s => `<option value="${s.id}"${s.id === sid ? ' selected' : ''}>${esc(sectionName(s.id))}</option>`).join('')}</select><select id="aP">${mode !== 'period' ? `<option value="0"${per === 0 ? ' selected' : ''}>يومي</option>` : ''}${mode !== 'daily' ? Array.from({ length: P }, (_, i) => `<option value="${i + 1}"${per === i + 1 ? ' selected' : ''}>الحصة ${i + 1}</option>`).join('') : ''}</select><select id="aSub"></select></div><div id="aBox"></div></div>
    <div class="card"><h2>آخر التسجيلات لهذه الشعبة</h2><div id="aLog"></div></div>`;
    const nav = () => { location.hash = '#/attendance?sec=' + $('#aS').value + '&d=' + $('#aD').value + '&p=' + $('#aP').value; try { localStorage.setItem('att_sec', $('#aS').value); } catch (e) { } };
    ['aD', 'aS', 'aP'].forEach(i => $('#' + i).onchange = nav);
    // المادة
    const asg = live('assign').filter(a => a.sectionId === sid && (isAdmin() || seesAllSections() || a.userId === me().id)), subIds = [...new Set(asg.map(a => a.subjectId))];
    const dow = new Date(date + 'T12:00:00').getDay(), slot = ((get('timetable', sid) || {}).slots || {})[dow + '-' + per];
    const subSel = $('#aSub'); const rec = attRec(sid, date, per);
    if (per === 0) subSel.style.display = 'none';
    else { const all = live('subjects').sort(byName); const opts = (subIds.length ? subIds.map(i => get('subjects', i)).filter(Boolean) : all); subSel.innerHTML = '<option value="">— المادة —</option>' + opts.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join(''); subSel.value = (rec && rec.subjectId) || (slot && slot.subjectId) || (opts.length === 1 ? opts[0].id : ''); }
    const stu = studentsOf(sid), editable = canTake && (!rec || can('editAttendance'));
    const A = new Set(rec ? rec.absent : []), L = new Set(rec ? rec.late : []);
    const box = $('#aBox');
    let scanMode = false;
    const row = (s, i) => {
      const ex = A.has(s.id) && excusedOn(s.id, date), cls = A.has(s.id) ? (ex ? 'excused' : 'absent') : L.has(s.id) ? 'late' : '';
      return `<div class="stu ${cls}" data-id="${s.id}"><span class="n">${i + 1}</span>${avatar(s, 32)}<span class="nm">${esc(s.name)}</span><span class="stl">${A.has(s.id) ? (ex ? 'غياب بعذر' : 'غائب') : L.has(s.id) ? 'متأخر' : 'حاضر'}</span></div>`;
    };
    const summary = () => { const a = A.size, l = L.size; return `حاضر ${stu.length - a - l} · غائب ${a} · متأخر ${l} من ${stu.length}`; };
    const draw = () => {
      box.innerHTML = `${rec ? `<div class="muted">سُجّل بواسطة ${esc(userName(rec.userId))} — ${new Date(rec.takenAt || rec.updatedAt).toLocaleString('ar-IQ')}${!editable ? ' (للعرض فقط)' : ''}</div>` : ''}${!stu.length ? '<div class="empty">لا طلبة في هذه الشعبة</div>' : `<div class="row">${editable ? '<button class="btn ghost sm" id="allP">الكل حاضر</button><button class="btn ghost sm" id="allA">الكل غائب</button><button class="btn ghost sm" id="scanB">وضع المسح: ' + (scanMode ? 'مفعّل' : 'متوقف') + '</button><button class="btn ghost sm" id="camB">📷 كاميرا</button>' : ''}<span class="muted grow" id="aSum">${summary()}</span></div>${scanMode ? scanInputHtml('scanIn') : ''}<div class="stulist">${stu.map(row).join('')}</div>`}
      ${editable && stu.length ? `<div class="sticky-save"><button class="btn" id="saveA">حفظ الحضور</button>${rec && can('deleteAttendance') ? '<button class="btn danger" id="delA">حذف السجل</button>' : ''}<span class="muted" id="aSum2">${summary()}</span></div>` : ''}`;
      if (!editable) return;
      const repaint = id => { const el = $(`.stu[data-id="${id}"]`, box); if (el) el.outerHTML = row(get('students', id), stu.findIndex(x => x.id === id)); $('#aSum').textContent = summary(); const s2 = $('#aSum2'); if (s2) s2.textContent = summary(); };
      box.onclick = e => { const el = e.target.closest('.stu'); if (!el) return; const id = el.dataset.id; if (A.has(id)) { A.delete(id); L.add(id); } else if (L.has(id)) L.delete(id); else A.add(id); repaint(id); };
      const ap = $('#allP'); if (ap) ap.onclick = () => { A.clear(); L.clear(); draw(); };
      const aa = $('#allA'); if (aa) aa.onclick = () => { stu.forEach(s => { A.add(s.id); L.delete(s.id); }); draw(); };
      const markPresent = code => { const s = findStudentByCode(code); if (!s) { beep(false); return toast('رمز غير معروف: ' + code, true); } if (s.sectionId !== sid) { beep(false); return toast(s.name + ' ليس من هذه الشعبة', true); } A.delete(s.id); L.delete(s.id); beep(true); repaint(s.id); toast('حضر: ' + s.name); };
      const scB = $('#scanB'); if (scB) scB.onclick = () => { scanMode = !scanMode; if (scanMode) { stu.forEach(s => { if (!L.has(s.id)) A.add(s.id); }); L.clear(); } Scan.handler = scanMode ? markPresent : null; draw(); };
      const cmB = $('#camB'); if (cmB) cmB.onclick = () => cameraScan(markPresent);
      if (scanMode) { const si = $('#scanIn'); if (si) { bindScanInput(si, markPresent); si.focus(); } }
      const sv = $('#saveA'); if (sv) sv.onclick = async () => {
        const subjectId = per ? $('#aSub').value : ''; if (per && !subjectId) return toast('اختر المادة', true);
        const r = { id: attId(sid, date, per), sectionId: sid, date, period: per, subjectId, userId: me().id, absent: [...A], late: [...L], total: stu.length, takenAt: Date.now() };
        await saveRec('attendance', Object.assign({}, rec || {}, r)); audit('attendance', r.id, rec ? 'edit' : 'add', sectionName(sid) + ' ' + date + (per ? ' ح' + per : '') + ' — غياب ' + A.size);
        Scan.handler = null; toast('تم حفظ الحضور'); render(m);
      };
      const dl = $('#delA'); if (dl) dl.onclick = async () => { if (await confirmBox('حذف سجل الحضور هذا؟', 'حذف', true)) { await removeRec('attendance', rec); audit('attendance', rec.id, 'delete', sectionName(sid) + ' ' + date); toast('حُذف'); render(m); } };
    };
    Scan.handler = null; draw();
    const log = live('attendance').filter(r => r.sectionId === sid).sort((a, b) => b.date.localeCompare(a.date) || b.period - a.period).slice(0, 20);
    $('#aLog').innerHTML = tableHtml([{ h: 'التاريخ', f: r => `<a href="#/attendance?sec=${sid}&d=${r.date}&p=${r.period}">${esc(r.date)}</a> <span class="muted">${esc(dayName(r.date))}</span>`, s: r => r.date }, { h: 'الحصة', f: r => r.period ? 'الحصة ' + r.period : 'يومي', s: r => r.period }, { h: 'المادة', f: r => esc(r.subjectId ? subjectName(r.subjectId) : '—') }, { h: 'غائب', f: r => (r.absent || []).length, s: r => (r.absent || []).length }, { h: 'متأخر', f: r => (r.late || []).length, s: r => (r.late || []).length }, { h: 'بواسطة', f: r => esc(userName(r.userId)) }], log, { empty: 'لا تسجيلات بعد' });
  }
});
