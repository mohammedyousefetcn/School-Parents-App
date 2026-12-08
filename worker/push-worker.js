/* Cloudflare Worker: مرسل إشعارات Web Push (VAPID + aes128gcm، RFC 8030/8291/8292)
   المتغيرات (Settings → Variables):
     SECRET           : نص سري يطابق WORKER_SECRET في Code.gs
     VAPID_PUBLIC     : المفتاح العام (base64url، 65 بايت)
     VAPID_PRIVATE    : المفتاح الخاص (base64url، 32 بايت)
     VAPID_SUBJECT    : mailto:you@example.com
   الطلب: POST { secret, messages:[{ sub:{endpoint,keys:{p256dh,auth}}, payload:{...} }] }
   الرد : { ok:true, results:[{status}] } */
const enc = new TextEncoder();
const b64u = {
  enc(buf) { let s = ''; new Uint8Array(buf).forEach(b => s += String.fromCharCode(b)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec(str) { str = str.replace(/-/g, '+').replace(/_/g, '/'); while (str.length % 4) str += '='; const s = atob(str), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
};
const cat = (...arrs) => { const n = arrs.reduce((a, b) => a + b.length, 0), o = new Uint8Array(n); let p = 0; arrs.forEach(a => { o.set(a, p); p += a.length; }); return o; };

async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
async function vapidJwt(endpoint, env) {
  const aud = new URL(endpoint).origin, exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const head = b64u.enc(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))), body = b64u.enc(enc.encode(JSON.stringify({ aud, exp, sub: env.VAPID_SUBJECT || 'mailto:admin@example.com' })));
  const pub = b64u.dec(env.VAPID_PUBLIC);
  const jwk = { kty: 'EC', crv: 'P-256', d: env.VAPID_PRIVATE, x: b64u.enc(pub.slice(1, 33)), y: b64u.enc(pub.slice(33, 65)), ext: true };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body));
  return head + '.' + body + '.' + b64u.enc(sig);
}
/* تشفير الحمولة aes128gcm حسب RFC 8291 */
export async function encryptPayload(sub, text) {
  const uaPub = b64u.dec(sub.keys.p256dh), auth = b64u.dec(sub.keys.auth), salt = crypto.getRandomValues(new Uint8Array(16));
  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
  const ikm = await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const plain = cat(enc.encode(text), new Uint8Array([2])); // محدِّد السجل الأخير
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, plain));
  const rs = new Uint8Array([0, 0, 0x10, 0]); // 4096
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}
async function sendOne(m, env) {
  try {
    const sub = m.sub; if (!sub || !sub.endpoint || !sub.keys) return { status: 400 };
    const body = await encryptPayload(sub, JSON.stringify(m.payload || {}));
    const jwt = await vapidJwt(sub.endpoint, env);
    const r = await fetch(sub.endpoint, { method: 'POST', headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high', Authorization: 'vapid t=' + jwt + ', k=' + env.VAPID_PUBLIC }, body });
    return { status: r.status };
  } catch (e) { return { status: 0, error: String(e && e.message || e) }; }
}
export default {
  async fetch(req, env) {
    if (req.method !== 'POST') return new Response('ok');
    let j; try { j = await req.json(); } catch (e) { return Response.json({ ok: false, error: 'bad json' }, { status: 400 }); }
    if (!env.SECRET || j.secret !== env.SECRET) return Response.json({ ok: false, error: 'forbidden' }, { status: 403 });
    const msgs = Array.isArray(j.messages) ? j.messages.slice(0, 200) : [];
    const results = await Promise.all(msgs.map(m => sendOne(m, env)));
    return Response.json({ ok: true, results });
  }
};
