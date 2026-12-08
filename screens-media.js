'use strict';
/* الإعلام المدرسي: نشرة الأخبار، النشاطات، الإعلانات، مجلة المدرسة — تُدار من الإدارة وتظهر لأولياء الأمور */
const POST_KINDS = { news: ['📰', 'نشرة الأخبار'], activity: ['🎭', 'النشاطات'], ad: ['📣', 'الإعلانات'], magazine: ['📖', 'مجلة المدرسة'] };
const POST_BODY_MAX = 6000;
const postVisible = p => !p.draft && !(p.kind === 'ad' && p.until && p.until < today());
const postSort = (a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.date || '').localeCompare(a.date || '') || (b.updatedAt || 0) - (a.updatedAt || 0);

function postCard(p, staff) {
  const k = POST_KINDS[p.kind] || ['📄', ''];
  const tags = [p.pinned ? '<span class="badge ok">📌 مثبّت</span>' : '', p.draft ? '<span class="badge warn">مسودة</span>' : '', p.kind === 'ad' && p.until ? `<span class="badge">حتى ${esc(p.until)}</span>` : '', p.kind === 'ad' && p.until && p.until < today() ? '<span class="badge bad">منتهي</span>' : ''].join(' ');
  return `<article class="card post">${p.image ? `<img class="pimg" src="${p.image}" alt="">` : ''}<div class="pbody"><div class="row"><b class="grow">${k[0]} ${esc(p.title)}</b>${tags}</div><div class="muted">${esc(p.date || '')}${p.kind === 'magazine' && p.issue ? ' — ' + esc(p.issue) : ''}${p.kind === 'activity' && p.place ? ' — ' + esc(p.place) : ''}</div><div class="ptxt" style="white-space:pre-line">${esc(p.body || '')}</div>${staff ? `<div class="row end"><button class="btn ghost sm" data-pe="${p.id}">تعديل</button><button class="btn ghost sm danger-t" data-pd="${p.id}">حذف</button></div>` : ''}</div></article>`;
}
function postsHtml(list, kind, staff) {
  if (!list.length) return '<div class="card empty">لا يوجد شيء منشور بعد</div>';
  if (kind !== 'magazine') return list.map(p => postCard(p, staff)).join('');
  const groups = {}; list.forEach(p => { (groups[p.issue || 'أعداد أخرى'] = groups[p.issue || 'أعداد أخرى'] || []).push(p); });
  return Object.entries(groups).map(([i, ps]) => `<h3 class="issue">📖 ${esc(i)}</h3>${ps.map(p => postCard(p, staff)).join('')}`).join('');
}
const postTabs = cur => `<div class="tabs">${Object.entries(POST_KINDS).map(([k, v]) => `<a class="chip${k === cur ? ' on' : ''}" href="#/%R%?k=${k}">${v[0]} ${v[1]}</a>`).join('')}</div>`;

reg('posts', {
  title: 'الإعلام المدرسي',
  render(m) {
    const kind = qparams().get('k') in POST_KINDS ? qparams().get('k') : 'news';
    const list = live('posts').filter(p => p.kind === kind).sort(postSort);
    m.innerHTML = `<div class="row"><h2 class="grow">${POST_KINDS[kind][0]} ${POST_KINDS[kind][1]}</h2><button class="btn" id="addP">+ إضافة</button></div>${postTabs(kind).replace('%R%', 'posts').replace(/%R%/g, 'posts')}<p class="muted">ما تنشره هنا يراه أولياء الأمور في تطبيقهم. «مسودة» تبقى للإدارة فقط.</p><div id="pList">${postsHtml(list, kind, true)}</div>`;
    const form = p => ({
      title: (p ? 'تعديل: ' : 'إضافة: ') + POST_KINDS[kind][1], wide: true,
      fields: [
        { k: 'title', label: 'العنوان', value: p && p.title, req: 1 },
        { k: 'body', label: 'النص (حتى ' + POST_BODY_MAX + ' حرف)', type: 'textarea', value: p && p.body },
        { k: 'date', label: kind === 'activity' ? 'تاريخ النشاط' : 'التاريخ', type: 'date', value: (p && p.date) || today() }
      ].concat(kind === 'ad' ? [{ k: 'until', label: 'ينتهي عرض الإعلان في (اختياري)', type: 'date', value: p && p.until }] : [])
        .concat(kind === 'activity' ? [{ k: 'place', label: 'المكان (اختياري)', value: p && p.place }] : [])
        .concat(kind === 'magazine' ? [{ k: 'issue', label: 'العدد (مثال: العدد الأول – كانون الأول)', value: p && p.issue }] : [])
        .concat([{ k: 'imgFile', label: 'صورة (اختياري)', type: 'file' }])
        .concat(p && p.image ? [{ k: 'rmImg', label: 'حذف الصورة الحالية', type: 'checkbox' }] : [])
        .concat([{ k: 'pinned', label: 'تثبيت في الأعلى', type: 'checkbox', value: p && p.pinned }, { k: 'draft', label: 'مسودة (لا تظهر لأولياء الأمور)', type: 'checkbox', value: p && p.draft }]),
      onSubmit: async v => {
        if ((v.body || '').length > POST_BODY_MAX) throw new Error('النص أطول من ' + POST_BODY_MAX + ' حرف');
        let image = p && !v.rmImg ? p.image : '';
        if (v.imgFile) image = await shrinkImage(v.imgFile, 640, .62, 28000);
        const rec = Object.assign({ id: uid('po'), kind, userId: me().id }, p || {}, { title: v.title.trim(), body: v.body || '', date: v.date || today(), image: image || '', pinned: !!v.pinned, draft: !!v.draft });
        if (kind === 'ad') rec.until = v.until || ''; if (kind === 'activity') rec.place = v.place || ''; if (kind === 'magazine') rec.issue = (v.issue || '').trim();
        await saveRec('posts', rec); toast('تم الحفظ'); render();
      }
    });
    $('#addP').onclick = () => formModal(form());
    $$('[data-pe]', m).forEach(b => b.onclick = () => formModal(form(get('posts', b.dataset.pe))));
    $$('[data-pd]', m).forEach(b => b.onclick = async () => { const p = get('posts', b.dataset.pd); if (await confirmBox('حذف «' + p.title + '»؟', 'حذف', true)) { await removeRec('posts', p); render(); } });
  }
});

/* ===== ولي الأمر ===== */
pg('p-news', 'الأخبار والنشاطات', (b, s) => {
  const kind = qparams().get('k') in POST_KINDS ? qparams().get('k') : 'news';
  const list = live('posts').filter(p => p.kind === kind && postVisible(p)).sort(postSort);
  b.innerHTML = postTabs(kind).replace(/%R%/g, 'p-news') + postsHtml(list, kind, false);
}, false);
