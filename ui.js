'use strict';
const ROUTES = {};
let route = 'home';
const reg = (name, cfg) => { ROUTES[name] = cfg; };
/* أدوات الواجهة: إشعارات، نوافذ، نماذج، جداول قابلة للفرز، طباعة، صور */
function toast(msg, err) {
  const r = $('#toasts'); if (!r) return;
  const d = document.createElement('div'); d.className = 'toast' + (err ? ' err' : ''); d.textContent = msg; r.appendChild(d);
  setTimeout(() => d.remove(), err ? 6000 : 3000);
}
let _mCount = 0;
/** نافذة منبثقة. تعيد دالة إغلاق. buttons: [{t, cls, fn}] */
function modal({ title, body, buttons, wide, onOpen, cancel = true }) {
  const root = $('#modalRoot'), ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true">${title ? `<h3>${esc(title)}</h3>` : ''}<div class="mbody">${body || ''}</div><div class="row end mbtns"></div></div>`;
  root.appendChild(ov); _mCount++; document.body.classList.add('mopen');
  const close = () => { ov.remove(); _mCount--; if (!_mCount) document.body.classList.remove('mopen'); };
  const bar = $('.mbtns', ov);
  (buttons || []).forEach(b => { const e = document.createElement('button'); e.className = 'btn ' + (b.cls || ''); e.textContent = b.t; e.onclick = async () => { try { const r = await (b.fn && b.fn(close, ov)); if (r !== false && b.close !== false) close(); } catch (er) { toast(er.message || String(er), true); } }; bar.appendChild(e); });
  if (cancel) { const c = document.createElement('button'); c.className = 'btn ghost'; c.textContent = (buttons && buttons.length) ? 'إلغاء' : 'إغلاق'; c.onclick = close; bar.appendChild(c); }
  if (onOpen) onOpen(ov, close);
  return close;
}
const confirmBox = (msg, okText = 'تأكيد', danger = false) => new Promise(res => {
  let done = false; const fin = v => { if (!done) { done = true; res(v); } };
  const close = modal({ title: 'تأكيد', body: `<p style="white-space:pre-line">${esc(msg)}</p>`, cancel: false, buttons: [{ t: okText, cls: danger ? 'danger' : '', fn: () => { fin(true); } }, { t: 'إلغاء', cls: 'ghost', fn: () => { fin(false); } }] });
  setTimeout(() => { const ov = $('#modalRoot').lastElementChild; if (ov) new MutationObserver(() => { if (!ov.isConnected) fin(false); }).observe($('#modalRoot'), { childList: true }); }, 0);
});
/** نموذج عام. fields: [{k,label,type,options,value,req,ph,hint}] — options: [[value,label]] */
function formModal({ title, fields, ok = 'حفظ', onSubmit, wide, extra, onOpen }) {
  const f = x => {
    const id = 'ff_' + x.k, v = x.value == null ? '' : x.value, req = x.req ? ' *' : '';
    if (x.type === 'html') return x.html;
    if (x.type === 'select') return `<label class="f">${esc(x.label)}${req}<select id="${id}">${(x.options || []).map(o => `<option value="${esc(o[0])}"${String(o[0]) === String(v) ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select></label>`;
    if (x.type === 'textarea') return `<label class="f">${esc(x.label)}${req}<textarea id="${id}" rows="3" placeholder="${esc(x.ph || '')}">${esc(v)}</textarea></label>`;
    if (x.type === 'checkbox') return `<label class="f chk"><input type="checkbox" id="${id}"${v ? ' checked' : ''}> ${esc(x.label)}</label>`;
    if (x.type === 'multi') return `<div class="f">${esc(x.label)}<div class="checks" id="${id}">${(x.options || []).map(o => `<label class="chk"><input type="checkbox" value="${esc(o[0])}"${(v || []).includes(o[0]) ? ' checked' : ''}> ${esc(o[1])}</label>`).join('')}</div></div>`;
    if (x.type === 'file') return `<label class="f">${esc(x.label)}${req}<input type="file" id="${id}" accept="${esc(x.accept || 'image/*')}"${x.capture ? ' capture' : ''}></label>`;
    return `<label class="f">${esc(x.label)}${req}<input id="${id}" type="${x.type || 'text'}" value="${esc(v)}" placeholder="${esc(x.ph || '')}"${x.type === 'number' ? ' step="any"' : ''}${x.type === 'tel' ? ' inputmode="tel"' : ''}>${x.hint ? `<small class="muted">${esc(x.hint)}</small>` : ''}</label>`;
  };
  return modal({
    title, wide, onOpen, body: fields.map(f).join('') + (extra || ''),
    buttons: [{
      t: ok, fn: async (close, ov) => {
        const out = {};
        for (const x of fields) {
          if (x.type === 'html') continue;
          const el = $('#ff_' + x.k, ov); if (!el) continue;
          if (x.type === 'checkbox') out[x.k] = el.checked;
          else if (x.type === 'multi') out[x.k] = $$('input:checked', el).map(i => i.value);
          else if (x.type === 'file') out[x.k] = el.files[0] || null;
          else if (x.type === 'number') out[x.k] = el.value === '' ? null : Number(toEnDigits(el.value));
          else out[x.k] = x.type === 'select' ? el.value : el.value.trim();
          if (x.req && (out[x.k] === '' || out[x.k] == null || (Array.isArray(out[x.k]) && !out[x.k].length))) { el.focus && el.focus(); throw new Error('«' + x.label + '» مطلوب'); }
        }
        return onSubmit(out, close, ov);
      }
    }]
  });
}
/** جدول: cols [{h, f:(row)=>html, s:(row)=>sortKey, cls}] */
function tableHtml(cols, rows, opts = {}) {
  if (!rows.length) return `<div class="empty">${esc(opts.empty || 'لا توجد بيانات')}</div>`;
  return `<div class="tblwrap"><table class="st"${opts.id ? ` id="${opts.id}"` : ''}><thead><tr>${cols.map((c, i) => `<th data-i="${i}" class="${c.nosort ? '' : 'sortable'}">${c.h}</th>`).join('')}</tr></thead><tbody>${rows.map((r, ri) => `<tr${opts.rowAttr ? ' ' + opts.rowAttr(r) : ''}>${cols.map(c => `<td class="${c.cls || ''}" data-s="${esc(c.s ? c.s(r) : '')}">${c.f(r, ri)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
document.addEventListener('click', e => {
  const th = e.target.closest('th.sortable'); if (!th) return;
  const tb = th.closest('table'), i = +th.dataset.i, dir = th.dataset.dir === 'asc' ? 'desc' : 'asc';
  $$('th', tb).forEach(x => { delete x.dataset.dir; x.classList.remove('asc', 'desc'); });
  th.dataset.dir = dir; th.classList.add(dir);
  const body = $('tbody', tb), rows = [...body.rows];
  const key = r => { const c = r.cells[i]; const s = c.dataset.s !== '' ? c.dataset.s : c.textContent.trim(); return s; };
  rows.sort((a, b) => { const x = key(a), y = key(b), nx = parseFloat(toEnDigits(x)), ny = parseFloat(toEnDigits(y)); const r = (!isNaN(nx) && !isNaN(ny) && /^[\d.\-٠-٩]+$/.test(String(x).trim()) && /^[\d.\-٠-٩]+$/.test(String(y).trim())) ? nx - ny : String(x).localeCompare(String(y), 'ar'); return dir === 'asc' ? r : -r; });
  rows.forEach(r => body.appendChild(r));
});
const badge = (t, cls) => `<span class="badge ${cls || ''}">${esc(t)}</span>`;
const opt = (list, sel, f) => list.map(x => `<option value="${esc(x.id != null ? x.id : x[0])}"${String(x.id != null ? x.id : x[0]) === String(sel) ? ' selected' : ''}>${esc(f ? f(x) : (x.name || x[1]))}</option>`).join('');

/* ---------- الطباعة (iframe معزول) ---------- */
function printHtml(title, html, css) {
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:-9999px;width:0;height:0;border:0';
  document.body.appendChild(f);
  const d = f.contentDocument;
  d.open(); d.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}${css || ''}</style></head><body>${html}</body></html>`); d.close();
  const go = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('تعذّرت الطباعة', true); } setTimeout(() => f.remove(), 60000); };
  const imgs = [...d.images]; let n = imgs.filter(i => !i.complete).length;
  if (!n) setTimeout(go, 150); else imgs.forEach(i => { if (!i.complete) i.onload = i.onerror = () => { if (!--n) setTimeout(go, 100); }; });
}
const PRINT_CSS = `*{box-sizing:border-box}body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;margin:0;color:#111}table{width:100%;border-collapse:collapse}th,td{border:1px solid #555;padding:4px 6px;text-align:center;font-size:12px}th{background:#eee}h1,h2,h3{margin:4px 0}.ph{display:flex;align-items:center;gap:12px;border-bottom:3px solid var(--c,#0f766e);padding-bottom:6px;margin-bottom:10px}.ph img{height:60px}.ph .t{flex:1;text-align:center}.pb{page-break-after:always}@page{size:A4;margin:12mm}`;
/** ترويسة مطبوعة بهوية المدرسة */
function printHead(title) {
  const s = school() || {};
  return `<div class="ph" style="--c:${esc(s.color || '#0f766e')}">${s.logo ? `<img src="${s.logo}">` : ''}<div class="t"><h2>${esc(s.name || '')}</h2><div>${esc(s.motto || '')}</div><h3>${esc(title)}</h3></div>${s.logo ? '<div style="width:60px"></div>' : ''}</div>`;
}

/* ---------- الصور ---------- */
/** تصغير صورة إلى JPEG أقل من maxChars حرفاً (حد خلية الجدول 50 ألف) */
function shrinkImage(file, maxDim = 480, quality = 0.7, maxChars = 140000, square) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let dim = maxDim, q = quality;
      for (let i = 0; i < 12; i++) {
        let w = img.width, h = img.height, sx = 0, sy = 0, sw = w, sh = h;
        if (square) { const m = Math.min(w, h); sx = (w - m) / 2; sy = (h - m) / 2; sw = sh = m; w = h = m; }
        const k = Math.min(1, dim / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
        const out = c.toDataURL('image/jpeg', q);
        if (out.length <= maxChars) return res(out);
        dim = Math.round(dim * .8); q = Math.max(.4, q - .07);
      }
      rej(new Error('تعذّر تصغير الصورة'));
    };
    img.onerror = () => rej(new Error('ملف الصورة غير صالح'));
    img.src = url;
  });
}
const avatar = (st, sz = 36) => st && st.photo ? `<img class="av" style="width:${sz}px;height:${sz}px" src="${st.photo}">` : `<span class="av ph0" style="width:${sz}px;height:${sz}px;line-height:${sz}px">${esc(((st && st.name) || '؟').trim()[0] || '؟')}</span>`;
const download = (name, text, type) => saveBlob(name, new Blob([text], { type: type || 'text/plain' }));

/* سطر «تصميم وتطوير» وبيانات التواصل: قابلان للتعديل لكل مدرسة من «هوية المدرسة» */
function devHtml(s) {
  const n = (s && s.devName) || CFG.SUPERVISOR, c = (s && s.devContact) || (CFG.SUPERVISOR_EMAIL + ' · ' + CFG.SUPERVISOR_PHONE);
  return `<div>تصميم وتطوير: ${esc(n)}</div><div dir="ltr">${esc(c)}</div>`;
}
