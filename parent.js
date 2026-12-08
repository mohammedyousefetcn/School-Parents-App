'use strict';
/* بوابة ولي الأمر: يرى أبناءه فقط (الخادم يرشّح البيانات) */
let _kid = '';
const kids = () => ((me() || {}).kids || []).map(k => ({ k, st: DB.students.get(k.studentId) })).filter(x => x.st && !x.st.deleted);
function selKid() {
  const ks = kids(); if (!ks.length) return null;
  let pick = ks.find(x => x.k.studentId === _kid) || ks.find(x => x.k.studentId === localStorage.getItem('par_kid')) || ks[0];
  _kid = pick.k.studentId;
  if (state.cur !== pick.k.sid) { state.cur = pick.k.sid; applyTheme(); }
  return pick.st;
}
function kidBar() {
  const ks = kids(); if (!ks.length) return '';
  const nm = x => { const w = x.st.name.split(' '); return ks.filter(y => y.st.name.split(' ')[0] === w[0]).length > 1 ? w.slice(0, 2).join(' ') : w[0]; };
  return `<div class="kidbar">${ks.map(x => `<button class="chip${x.k.studentId === _kid ? ' on' : ''}" data-kid="${x.k.studentId}">${esc(nm(x))}</button>`).join('')}<a class="chip sec" href="#/p-account">+ إضافة طالب</a></div>`;
}
function bindKidBar(m) { $$('[data-kid]', m).forEach(b => b.onclick = () => { _kid = b.dataset.kid; try { localStorage.setItem('par_kid', _kid); } catch (e) { } const k = ((me() || {}).kids || []).find(x => x.studentId === _kid); if (k) setCur(k.sid); renderShell(); render(); }); }
const pAttOf = id => live('pAtt').filter(a => a.studentId === id).sort((a, b) => b.date.localeCompare(a.date) || a.period - b.period);
const parentFlag = k => (SET().parent || {})[k] !== false;
function pg(name, title, fn, needsKid = true) {
  reg(name, { title, noSoft: false, render(m) { const s = selKid(); if (!s && needsKid) { m.innerHTML = '<div class="card empty">لا يوجد أبناء مرتبطون بحسابك بعد. اطلب رمز تفعيل من المدرسة.</div>'; return; } m.innerHTML = kidBar() + '<div id="pgBody"></div>'; bindKidBar(m); fn($('#pgBody'), s); } });
}
const statusBadge = (st, date) => st === 'absent' ? (excusedOn(_kid, date) ? badge('غياب بعذر', 'exc') : badge('غائب', 'bad')) : badge('متأخر', 'warn');

pg('p-home', 'الرئيسية', (b, s) => {
  const t = today(), ev = pAttOf(s.id), todayEv = ev.filter(e => e.date === t), month = ev.filter(e => e.date.slice(0, 7) === t.slice(0, 7));
  const hw = live('homework').filter(h => (h.sectionIds || []).includes(s.sectionId) && (!h.due || h.due >= t)).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).slice(0, 3);
  const nts = live('notices').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  b.innerHTML = `<div class="card kidcard">${avatar(s, 64)}<div><h2>${esc(s.name)}</h2><div class="muted">${esc(sectionName(s.sectionId))} — ${esc((school() || {}).name || '')}</div></div></div>
  <div class="card ${todayEv.length ? 'alert' : ''}"><h3>اليوم (${esc(dayName(t))} ${t})</h3>${todayEv.length ? todayEv.map(e => `<div>${statusBadge(e.status, e.date)} ${e.period ? 'الحصة ' + e.period + (e.subjectId ? ' — ' + esc(subjectName(e.subjectId)) : '') : 'اليوم كاملاً'}</div>`).join('') : '<span class="ok-t">لا غياب ولا تأخر مسجّل اليوم ✔</span>'}</div>
  <div class="grid kpis"><div class="kpi"><b>${new Set(month.filter(e => e.status === 'absent').map(e => e.date)).size}</b><span>أيام غياب هذا الشهر</span></div><div class="kpi"><b>${month.filter(e => e.status === 'late').length}</b><span>مرات تأخر هذا الشهر</span></div><div class="kpi"><b>${hw.length}</b><span>واجبات قادمة</span></div></div>
  <div class="card"><h3>آخر التبليغات</h3>${nts.map(n => `<div class="note"><b>${n.important ? '❗ ' : ''}${esc(n.title)}</b> <span class="muted">${esc(n.date)}</span><div>${esc(n.body).slice(0, 160)}</div></div>`).join('') || '<span class="muted">لا تبليغات</span>'}</div>
  <div class="card"><h3>واجبات قادمة</h3>${hw.map(h => `<div class="note"><b>${esc(subjectName(h.subjectId))}</b>: ${esc(h.title)} <span class="muted">${h.due ? 'التسليم ' + esc(h.due) : ''}</span></div>`).join('') || '<span class="muted">لا واجبات</span>'}</div>
  <div class="card" id="pushCard"></div>`;
  pushCard($('#pushCard', b));
});

function urlB64(s) { const p = '='.repeat((4 - s.length % 4) % 4), b = (s + p).replace(/-/g, '+').replace(/_/g, '/'), r = atob(b); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); }
async function enablePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('هذا المتصفح لا يدعم الإشعارات الفورية. على آيفون: أضف التطبيق إلى الشاشة الرئيسية أولاً.');
  if (!state.vapid) throw new Error('الإشعارات الفورية غير مفعّلة على الخادم بعد');
  const perm = await Notification.requestPermission(); if (perm !== 'granted') throw new Error('لم يُسمح بالإشعارات');
  const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(state.vapid) });
  const r = await api('pushSubscribe', { sub: sub.toJSON() }); if (!r.ok) throw new Error(r.error);
  try { localStorage.setItem('push_on_' + me().id, '1'); } catch (e) { }
}
function pushCard(el) {
  const on = (() => { try { return localStorage.getItem('push_on_' + me().id) === '1' && Notification.permission === 'granted'; } catch (e) { return false; } })();
  el.innerHTML = `<h3>الإشعارات الفورية</h3>${on ? '<span class="ok-t">مفعّلة على هذا الجهاز ✔ ستصلك رسالة فور تسجيل غياب ابنك/ابنتك.</span>' : '<p class="muted">فعّل الإشعارات لتصلك رسالة فور تسجيل غياب ابنك/ابنتك أو صدور تبليغ جديد.</p><button class="btn" id="pushOn">تفعيل الإشعارات على هذا الجهاز</button>'}`;
  const b = $('#pushOn', el); if (b) b.onclick = async () => { try { await enablePush(); toast('تم تفعيل الإشعارات'); pushCard(el); } catch (e) { toast(e.message, true); } };
}

pg('p-att', 'الحضور والغياب', (b, s) => {
  if (!parentFlag('att')) { b.innerHTML = '<div class="card empty">عرض الحضور غير مفعّل من المدرسة.</div>'; return; }
  const ev = pAttOf(s.id), months = [...new Set(ev.map(e => e.date.slice(0, 7)).concat([today().slice(0, 7)]))].sort().reverse(), mo = qparams().get('mo') || months[0];
  const list = ev.filter(e => e.date.slice(0, 7) === mo), absDays = new Set(list.filter(e => e.status === 'absent').map(e => e.date));
  const excD = [...absDays].filter(d => excusedOn(s.id, d)).length;
  b.innerHTML = `<div class="filters"><select id="moS">${months.map(x => `<option${x === mo ? ' selected' : ''}>${x}</option>`).join('')}</select></div><div class="grid kpis"><div class="kpi"><b>${absDays.size}</b><span>أيام فيها غياب</span></div><div class="kpi"><b>${excD}</b><span>منها بعذر</span></div><div class="kpi"><b>${list.filter(e => e.status === 'absent').length}</b><span>حصص غياب</span></div><div class="kpi"><b>${list.filter(e => e.status === 'late').length}</b><span>حالات تأخر</span></div></div><div class="card">${tableHtml([{ h: 'التاريخ', f: e => esc(e.date) + ' <span class="muted">' + esc(dayName(e.date)) + '</span>', s: e => e.date }, { h: 'الحصة', f: e => e.period ? 'الحصة ' + e.period : 'يومي' }, { h: 'المادة', f: e => esc(e.subjectId ? subjectName(e.subjectId) : '—') }, { h: 'الحالة', f: e => statusBadge(e.status, e.date) }], list, { empty: 'لا غياب ولا تأخر في هذا الشهر 👍' })}</div><p class="muted">تُعرض هنا الحالات غير الحاضرة فقط.</p>`;
  $('#moS').onchange = e => { location.hash = '#/p-att?mo=' + e.target.value; };
});

pg('p-marks', 'الدرجات', (b, s) => {
  if (!parentFlag('marks')) { b.innerHTML = '<div class="card empty">عرض الدرجات غير مفعّل من المدرسة.</div>'; return; }
  const sec = get('sections', s.sectionId) || {}, term = qparams().get('t') || '', exams = live('exams').filter(e => e.gradeId === sec.gradeId && (!term || e.term === term));
  const mk = {}; live('pMarks').filter(x => x.studentId === s.id).forEach(x => mk[x.examId] = x.score);
  const subs = [...new Set(exams.map(e => e.subjectId))].map(i => get('subjects', i)).filter(Boolean).sort(byName);
  b.innerHTML = `<div class="filters"><select id="tS"><option value="">كل السنة</option>${terms().map(t => `<option${t === term ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>` + (subs.map(sb => { const ex = exams.filter(e => e.subjectId === sb.id).sort((a, c) => (a.date || '').localeCompare(c.date || '')); let g = 0, mx = 0; ex.forEach(e => { if (mk[e.id] != null) { g += mk[e.id]; mx += Number(e.max); } }); const pct = mx ? Math.round(g / mx * 1000) / 10 : null; return `<div class="card"><div class="row"><h3 class="grow">${esc(sb.name)}</h3>${pct === null ? '' : badge(pct + '%', pct >= passMark() ? 'ok' : 'bad')}</div>${tableHtml([{ h: 'الامتحان', f: e => esc(e.name) }, { h: 'التاريخ', f: e => esc(e.date || '') }, { h: 'الدرجة', f: e => mk[e.id] == null ? '—' : `<b>${mk[e.id]}</b> / ${e.max}` }], ex)}</div>`; }).join('') || '<div class="card empty">لا درجات بعد</div>');
  $('#tS').onchange = e => { location.hash = '#/p-marks?t=' + encodeURIComponent(e.target.value); };
});

pg('p-hw', 'الواجبات', (b, s) => {
  const t = today(), list = live('homework').filter(h => (h.sectionIds || []).includes(s.sectionId)).sort((a, c) => (c.date || '').localeCompare(a.date || '')).slice(0, 60);
  b.innerHTML = list.length ? list.map(h => `<div class="card"><div class="row"><b class="grow">${esc(subjectName(h.subjectId))}: ${esc(h.title)}</b>${h.due ? badge('التسليم ' + h.due, h.due < t ? '' : 'warn') : ''}</div><div style="white-space:pre-line">${esc(h.text || '')}</div><div class="muted">${esc(h.date)} — ${esc(userName(h.userId))}</div></div>`).join('') : '<div class="card empty">لا واجبات</div>';
});
pg('p-notices', 'التبليغات', (b, s) => {
  const list = live('notices').sort((a, c) => c.date.localeCompare(a.date));
  b.innerHTML = list.length ? list.map(n => `<div class="card ${n.important ? 'alert' : ''}"><b>${n.important ? '❗ ' : ''}${esc(n.title)}</b> <span class="muted">${esc(n.date)}</span><div style="white-space:pre-line">${esc(n.body)}</div></div>`).join('') : '<div class="card empty">لا تبليغات</div>';
});
pg('p-tt', 'الجدول', (b, s) => {
  const tt = get('timetable', s.sectionId) || { slots: {} }, P = periodsCount();
  b.innerHTML = `<div class="card tblwrap"><table class="st tt"><thead><tr><th></th>${WEEK.map(d => `<th>${DAYNAMES[d]}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: P }, (_, i) => `<tr><th>الحصة ${i + 1}</th>${WEEK.map(d => { const v = (tt.slots || {})[d + '-' + (i + 1)]; return `<td>${v ? esc(subjectName(v.subjectId)) + `<div class="muted">${esc(userName(v.userId))}</div>` : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
});
pg('p-conduct', 'السلوك والملاحظات', (b, s) => {
  const list = live('conduct').filter(c => c.studentId === s.id).sort((a, c) => c.date.localeCompare(a.date));
  b.innerHTML = list.length ? list.map(c => `<div class="card note ${c.type}"><b>${esc(CONDUCT_TYPES[c.type])}</b> <span class="muted">${esc(c.date)} — ${esc(userName(c.userId))}</span><div>${esc(c.text)}</div></div>`).join('') : '<div class="card empty">لا ملاحظات</div>';
});
pg('p-excuse', 'عذر غياب', (b, s) => {
  const mine = live('excuses').filter(e => e.studentId === s.id).sort((a, c) => c.updatedAt - a.updatedAt);
  b.innerHTML = `${parentFlag('excuse') ? `<div class="card"><h3>إرسال عذر غياب</h3><label class="f">من تاريخ<input type="date" id="xF" value="${today()}"></label><label class="f">إلى تاريخ<input type="date" id="xT" value="${today()}"></label><label class="f">السبب<textarea id="xR" rows="3"></textarea></label><label class="f">صورة (تقرير طبي مثلاً) — اختياري<input type="file" id="xP" accept="image/*"></label><button class="btn" id="xS">إرسال إلى المدرسة</button></div>` : '<div class="card empty">إرسال الأعذار غير مفعّل</div>'}<div class="card"><h3>أعذاري السابقة</h3>${tableHtml([{ h: 'من', f: e => esc(e.from), s: e => e.from }, { h: 'إلى', f: e => esc(e.to || e.from) }, { h: 'السبب', f: e => esc(e.reason || ''), cls: 'wrap' }, { h: 'الحالة', f: e => badge(EXC_ST[e.status][0], EXC_ST[e.status][1]) + (e.reviewNote ? `<div class="muted">${esc(e.reviewNote)}</div>` : '') }], mine, { empty: 'لا أعذار' })}</div>`;
  const sb = $('#xS', b); if (sb) sb.onclick = async () => {
    const from = $('#xF').value, to = $('#xT').value || from, reason = $('#xR').value.trim(); if (!from) return toast('حدّد التاريخ', true); if (to < from) return toast('تاريخ النهاية قبل البداية', true); if (!reason) return toast('اكتب سبب الغياب', true);
    const f = $('#xP').files[0], rec = { id: uid('xc'), studentId: s.id, from, to, reason, status: 'pending', parentId: me().id };
    if (f) rec._photo = await shrinkImage(f, 1100, .72, 160000);
    await saveRec('excuses', rec); toast('أُرسل العذر وسيصل المدرسة عند المزامنة'); render();
  };
});
pg('p-inbox', 'الإشعارات', (b, s) => {
  const list = live('inbox').sort((a, c) => c.ts - a.ts).slice(0, 80);
  b.innerHTML = `<div class="card" id="pushCard2"></div>` + (list.length ? list.map(i => `<div class="card"><b>${esc(i.title)}</b> <span class="muted">${esc(new Date(i.ts).toLocaleString('ar-IQ'))}</span><div>${esc(i.body)}</div></div>`).join('') : '<div class="card empty">لا إشعارات</div>');
  pushCard($('#pushCard2', b));
}, false);

/* حسابي: تحديث البيانات وإضافة طالب آخر بنفس الحساب */
pg('p-account', 'حسابي', (b, s) => {
  const u = me();
  b.innerHTML = `<div class="card"><h2>بياناتي</h2><p class="muted">اسم المستخدم: <b dir="ltr">${esc(u.username || u.phone || '')}</b></p>
  <form id="prf"><label class="f">الاسم<input id="prn" value="${esc(u.name || '')}"></label><label class="f">رقم الهاتف<input id="prc" inputmode="tel" dir="ltr" value="${esc(u.phone || '')}"></label><button class="btn">حفظ</button></form></div>
  <div class="card"><h2>تغيير كلمة المرور</h2><form id="ppf"><label class="f">كلمة المرور الحالية<input id="pop" type="password" autocomplete="current-password" required></label><label class="f">كلمة المرور الجديدة (6 أحرف فأكثر)<input id="pnp" type="password" autocomplete="new-password" required></label><button class="btn">تغيير</button></form></div>
  <div class="card"><h2>إضافة طالب/ة آخر بنفس الحساب</h2><p class="muted">أدخل رقم البطاقة الوطنية للطالب ورقم هاتفك المسجّل لدى مدرسته، وسيظهر بجانب أبنائك ويمكنك التنقل بينهم.</p>
  <form id="pak"><label class="f">رقم البطاقة الوطنية للطالب/ة<input id="pan" inputmode="numeric" dir="ltr" required></label><label class="f">رقم هاتفك المسجّل لدى المدرسة<input id="pap" inputmode="tel" dir="ltr" required></label><button class="btn">إضافة</button></form></div>`;
  const done = async (res, msg) => { if (!res.ok) throw new Error(res.error || 'تعذّر الحفظ'); await applyLogin(res); toast(msg); };
  $('#prf', b).onsubmit = async e => { e.preventDefault(); try { await done(await api('parentProfile', { name: $('#prn', b).value, contact: normPhone($('#prc', b).value) }), 'تم الحفظ'); } catch (er) { toast(er.message, true); } };
  $('#ppf', b).onsubmit = async e => { e.preventDefault(); try { await done(await api('parentProfile', { oldPassword: $('#pop', b).value, newPassword: $('#pnp', b).value }), 'تم تغيير كلمة المرور'); $('#ppf', b).reset(); } catch (er) { toast(er.message, true); } };
  $('#pak', b).onsubmit = async e => { e.preventDefault(); try { const n = (me().kids || []).length; await done(await api('parentAddKid', { nationalId: toEnDigits($('#pan', b).value), phone: normPhone($('#pap', b).value) }), 'أُضيف الطالب'); if ((me().kids || []).length > n) { const k = me().kids[me().kids.length - 1]; _kid = k.studentId; setCur(k.sid); renderShell(); go('p-home'); } } catch (er) { toast(er.message, true); } };
}, false);
