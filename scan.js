'use strict';
/* المسح: قارئات الباركود/RFID (تعمل كلوحة مفاتيح) + الكاميرا (BarcodeDetector أو jsQR) */
const Scan = { handler: null, buf: '', last: 0 };
document.addEventListener('keydown', e => {
  if (!Scan.handler) return;
  const t = e.target;
  if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.dataset.scan) return;
  if (e.key === 'Enter') { const c = Scan.buf; Scan.buf = ''; if (c.length >= 3) { e.preventDefault(); Scan.handler(c); } return; }
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) { const n = Date.now(); if (n - Scan.last > 100) Scan.buf = ''; Scan.last = n; Scan.buf += e.key; }
}, true);
/** حقل مسح مرئي (للقارئات): ينفّذ المعالج عند Enter */
function scanInputHtml(id) { return `<input id="${id}" data-scan="1" class="scanin" placeholder="امسح البطاقة أو الباركود هنا ثم Enter" autocomplete="off" dir="ltr">`; }
function bindScanInput(el, fn) { el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const v = el.value.trim(); el.value = ''; if (v) fn(v); } }); }
function beep(ok) { try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = ok ? 880 : 220; g.gain.value = .08; o.connect(g); g.connect(a.destination); o.start(); setTimeout(() => { o.stop(); a.close(); }, ok ? 90 : 250); } catch (e) { } }
function findStudentByCode(code) {
  code = String(code).trim(); const lc = code.toLowerCase();
  return live('students').find(s => s.cardCode && s.cardCode === code) || live('students').find(s => String(s.code).toLowerCase() === lc) || null;
}
async function cameraScan(onCode) {
  let stream, stop = false, det = null;
  if ('BarcodeDetector' in window) { try { det = new BarcodeDetector({ formats: ['code_128', 'qr_code', 'ean_13', 'code_39'] }); } catch (e) { } }
  const close = modal({ title: 'مسح بالكاميرا', body: `<video id="camV" playsinline muted style="width:100%;border-radius:10px;background:#000"></video><canvas id="camC" hidden></canvas><p class="muted">${det ? 'يقرأ الباركود وQR.' : 'هذا المتصفح يقرأ رمز QR فقط (الباركود الخطي يحتاج متصفح كروم على أندرويد).'}</p>`, buttons: [], onOpen: async ov => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const v = $('#camV', ov); v.srcObject = stream; await v.play(); const c = $('#camC', ov), x = c.getContext('2d', { willReadFrequently: true });
      let lastCode = '', lastT = 0;
      const tick = async () => {
        if (stop || !v.isConnected) return;
        try {
          let code = '';
          if (det) { const r = await det.detect(v); if (r.length) code = r[0].rawValue; }
          else if (v.videoWidth && window.jsQR) { c.width = v.videoWidth; c.height = v.videoHeight; x.drawImage(v, 0, 0); const img = x.getImageData(0, 0, c.width, c.height), q = jsQR(img.data, c.width, c.height); if (q) code = q.data; }
          if (code && (code !== lastCode || Date.now() - lastT > 2500)) { lastCode = code; lastT = Date.now(); onCode(code); }
        } catch (e) { }
        setTimeout(tick, 250);
      };
      tick();
    } catch (e) { $('.mbody', ov).innerHTML = '<p class="err">تعذّر فتح الكاميرا: ' + esc(e.message) + '</p>'; }
  } });
  const mo = new MutationObserver(() => { if (!document.getElementById('camV')) { stop = true; if (stream) stream.getTracks().forEach(t => t.stop()); mo.disconnect(); } });
  mo.observe($('#modalRoot'), { childList: true, subtree: true });
  return close;
}
