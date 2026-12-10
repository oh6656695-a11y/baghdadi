/* ============================================================
   الترخيص — التحقق من أكواد التفعيل (نسخة التطبيق)
   الكود بيتوقّع توقيع رقمي ECDSA P-256. النسخة فيها المفتاح العام
   للتحقق بس — مفيش أي مفتاح سري جواها. التوقيع نفسه بيتعمل في
   مولّد الأكواد بمفتاح خاص مقفول بكلمة سر.
   التحقق بيحصل على الجهاز من غير إنترنت.
   ============================================================ */

export const BUILD_MODE = 'shop';           /* 'demo' للعرض | 'shop' للمحل */

export const TRIAL_DAYS = 7;
export const LICENSE_DAYS = 365;
export const CONTACT_NAME = 'محمد';
export const CONTACT_PHONE = '0115 341 3619';

const DAY_MS = 86400000;
const EPOCH_DAY = Math.floor(Date.UTC(2026, 0, 1) / DAY_MS);

export const KINDS = {
  T: { key: 'T', label: 'كود تجربة ٧ أيام', days: TRIAL_DAYS },
  Y: { key: 'Y', label: 'كود سنة كاملة', days: LICENSE_DAYS }
};

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/* ---------- SHA-256 (لبصمة الجهاز بس) ---------- */
const K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

const rotr = (x, n) => (x >>> n) | (x << (32 - n));

function sha256(bytes) {
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const len = bytes.length;
  const total = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(bytes);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  const bits = len * 8;
  dv.setUint32(total - 4, bits >>> 0, false);
  dv.setUint32(total - 8, Math.floor(bits / 4294967296), false);

  const w = new Uint32Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const mj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + mj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  const out = new Uint8Array(32);
  const odv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) odv.setUint32(i * 4, H[i], false);
  return out;
}

const enc = new TextEncoder();

/* المفتاح العام للتحقق — بيتنشر مع النسخة، ومينفعش يوّقع بيه حاجة */
const PUBLIC_JWK = {
  "kty": "EC",
  "crv": "P-256",
  "x": "yd2sJpn80WTuP6XbNJZRl3h70-88HNnp0Til1FNTUo4",
  "y": "5SndowoIaO88jrfuJzkgjpdp8ArUJTC_M7VU_14tX2M"
};

const CODE_PREFIX = 'BGD1|';
const SIG_CHARS = 103;                     /* 64 بايت × 5 بت للحرف */
const BODY_LEN = 8 + SIG_CHARS;

let _pub = null;
async function pubKey() {
  if (!_pub) _pub = await crypto.subtle.importKey('jwk', PUBLIC_JWK, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  return _pub;
}

function chars(bytes, count) {
  let bits = '';
  for (let i = 0; i < bytes.length && bits.length < count * 5; i++) bits += bytes[i].toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i < count; i++) out += ALPHABET[parseInt(bits.slice(i * 5, i * 5 + 5), 2)];
  return out;
}

function dayOf(ms) { return Math.floor(ms / DAY_MS) - EPOCH_DAY; }

function encodeDay(day) {
  let out = '';
  for (let i = 0; i < 3; i++) out = ALPHABET[(day >> (i * 5)) & 31] + out;
  return out;
}

function decodeDay(s) {
  let v = 0;
  for (const ch of s) { const idx = ALPHABET.indexOf(ch); if (idx < 0) return null; v = v * 32 + idx; }
  return v;
}

/** بصمة الجهاز (٤ حروف) — دالة عامة، مش سر */
export function deviceTag(deviceId) {
  return chars(sha256(enc.encode('dev|' + String(deviceId).trim().toUpperCase())), 4);
}

function decodeSig(s) {
  if (s.length !== SIG_CHARS) return null;
  const out = new Uint8Array(64);
  let val = 0, bits = 0, oi = 0;
  for (const ch of s) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) return null;
    val = ((val << 5) | idx) & 0xffff;
    bits += 5;
    if (bits >= 8) { bits -= 8; out[oi++] = (val >> bits) & 0xff; }
  }
  return oi === 64 ? out : null;
}

function group(s) {
  return 'BGD-' + s.match(/.{4}/g).join('-') + (s.length % 4 ? '-' + s.slice(-(s.length % 4)) : '');
}

/** التحقق من الكود: بيرجّع {ok, kind, activateBy} أو {ok:false, reason} */
export async function verifyCode(deviceId, code, now = Date.now()) {
  if (!globalThis.crypto || !crypto.subtle) {
    return { ok: false, reason: 'المتصفح ده مش بيدعم التحقق الآمن — افتح النسخة من اللينك أو من التطبيق المثبّت.' };
  }
  const norm = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!norm.startsWith('BGD')) return { ok: false, reason: 'الكود مش من أكواد النظام.' };
  const body = norm.slice(3);
  if (body.length !== BODY_LEN) return { ok: false, reason: 'الكود ناقص أو فيه حروف زيادة.' };
  const payload = body.slice(0, 8);
  const sig = decodeSig(body.slice(8));
  if (!sig) return { ok: false, reason: 'الكود مش مقروء — اتأكد من الحروف.' };
  const kind = payload[4];
  if (!KINDS[kind]) return { ok: false, reason: 'الكود مش من أكواد النظام.' };
  const activateBy = decodeDay(payload.slice(5, 8));
  if (activateBy == null) return { ok: false, reason: 'الكود مش مقروء — اتأكد من الحروف.' };
  if (payload.slice(0, 4) !== deviceTag(deviceId)) return { ok: false, reason: 'الكود ده لجهاز تاني.' };
  let ok = false;
  try {
    ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await pubKey(), sig, enc.encode(CODE_PREFIX + payload));
  } catch (e) { ok = false; }
  if (!ok) return { ok: false, reason: 'الكود غلط أو متعدّل — اطلب كود جديد.' };
  const activateByMs = (activateBy + EPOCH_DAY) * DAY_MS + DAY_MS - 1;
  if (now > activateByMs) return { ok: false, reason: 'الكود ده انتهت صلاحيته — اطلب كود جديد.' };
  return { ok: true, kind, activateBy: activateByMs };
}


/* ---------- سيرفر التفعيل (Google Apps Script) ---------- */
const SERVER_FILE = 'license-server.json';
let _srv = null;

/** لينك السيرفر: من ملف license-server.json اللي جنب الصفحة */
export async function serverUrl() {
  if (_srv !== null) return _srv;
  try {
    const r = await fetch(SERVER_FILE, { cache: 'no-store' });
    if (!r.ok) { _srv = ''; return _srv; }
    const j = await r.json();
    _srv = String((j && j.url) || '').trim();
  } catch (e) { _srv = ''; }
  return _srv;
}

function jsonp(url, params, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const cb = 'bgdcb_' + Math.random().toString(36).slice(2);
    const s = document.createElement('script');
    let done = false;
    const finish = (fn, v) => { if (done) return; done = true; clearTimeout(t); try { delete window[cb]; } catch (e) {} s.remove(); fn(v); };
    const t = setTimeout(() => finish(reject, new Error('timeout')), timeoutMs);
    window[cb] = (data) => finish(resolve, data);
    s.onerror = () => finish(reject, new Error('net'));
    const q = new URLSearchParams(Object.assign({}, params, { callback: cb })).toString();
    s.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + q;
    document.head.appendChild(s);
  });
}

/** تفعيل على السيرفر — بيرجّع {ok, expiresAt, kind} أو {ok:false, reason} */
export function serverActivate(url, deviceId, code) {
  return jsonp(url, { action: 'activate', device: String(deviceId || '').trim().toUpperCase(), code: String(code || '').trim().toUpperCase() });
}

/** فحص حالة الترخيص على السيرفر (للإلغاء والتجديد) */
export function serverCheck(url, deviceId, code) {
  return jsonp(url, { action: 'check', device: String(deviceId || '').trim().toUpperCase(), code: String(code || '').trim().toUpperCase() });
}

/** تسجيل كود جديد في السجل (من المولّد بس، ومعاه التوكن) */
export function serverRegister(url, o) {
  return jsonp(url, { action: 'register', device: String(o.device || '').trim().toUpperCase(), code: String(o.code || '').trim().toUpperCase(), kind: o.kind || 'T', exp: String(o.exp || ''), token: String(o.token || '') });
}

/* ---------- حالة النسخة ---------- */
export function newDeviceId() {
  const rnd = () => Math.random().toString(36).slice(2, 6).toUpperCase();
  return 'BGD-' + rnd() + rnd() + '-' + rnd() + rnd();
}

export function computeLicense(p) {
  const now = p.now || Date.now();
  const mode = p.mode === 'shop' ? 'shop' : 'demo';
  const out = { mode, deviceId: p.deviceId, state: 'demo', locked: false, daysLeft: null, expiresAt: null, kind: null };

  if (mode === 'demo') return out;

  const act = p.activation;
  if (act && act.expiresAt && act.expiresAt > now) {
    out.state = 'active';
    out.kind = act.kind || 'Y';
    out.expiresAt = act.expiresAt;
    out.daysLeft = Math.ceil((act.expiresAt - now) / DAY_MS);
    return out;
  }
  if (act && act.expiresAt) {
    out.state = 'expired';
    out.kind = act.kind || 'Y';
    out.expiresAt = act.expiresAt;
    out.daysLeft = 0;
    out.locked = true;
    return out;
  }
  out.state = 'locked';
  out.locked = true;
  return out;
}

export function licenseLabel(l) {
  if (l.state === 'demo') return 'نسخة تجريبية للعرض';
  if (l.state === 'active') return (l.kind === 'T' ? 'تجربة مفعّلة — باقي ' : 'مفعّلة — باقي ') + l.daysLeft + ' يوم';
  if (l.state === 'expired') return 'انتهت فترة التجربة';
  return 'محتاجة كود تفعيل';
}
