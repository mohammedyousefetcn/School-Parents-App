const CACHE = 'school-v11';
const FILES = ['./', 'index.html', 'styles.css', 'config.js', 'xlsx.js', 'core.js', 'perms.js', 'ui.js', 'data.js', 'barcode.js', 'scan.js', 'screens-admin.js', 'screens-structure.js', 'screens-attendance.js', 'screens-academic.js', 'screens-school.js', 'screens-reports.js', 'parent.js', 'screens-media.js', 'layout.js', 'app.js', 'vendor/qrcode.js', 'vendor/jsqr.js', 'manifest.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'icon-maskable-192.png', 'icon-maskable-512.png', 'logo.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // الشبكة أولاً ليصل التحديث فوراً، والنسخة المحفوظة عند انقطاع الإنترنت (تشغيل دون إنترنت)
  e.respondWith(fetch(req, { cache: 'no-cache' }).then(res => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('index.html'))));
});
/* ---------- الإشعارات الفورية (Web Push) ---------- */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (er) { d = { title: 'إشعار', body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'متابعة الطلبة', { body: d.body || '', icon: 'icon-192.png', badge: 'icon-192.png', dir: 'rtl', lang: 'ar', tag: d.tag || undefined, data: { url: d.url || './index.html#/p-inbox' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { for (const c of cs) { if ('focus' in c) { c.postMessage({ type: 'sync' }); return c.focus(); } } return self.clients.openWindow((e.notification.data || {}).url || './index.html'); }));
});
