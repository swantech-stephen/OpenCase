// Web push, sent by SuperSuit itself (issue #1169). Server-only CommonJS, used by companion-server.js.
//
// No account with any service: SuperSuit makes its own key pair (VAPID, RFC 8292) once and keeps it in app_settings.
// A phone that turns reminders on gives a subscription (an address at its maker's push service and two keys); a
// reminder is encrypted for that phone alone (RFC 8291, aes128gcm per RFC 8188) and posted there, and the push
// service hands it to the phone. The push service sees only that a message went to that phone, not what it says.
// Node's own crypto only; nothing to install.
const crypto = require('crypto');

const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Buffer.from(String(s || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

/** A new VAPID key pair as JWKs plus the public key the browser needs (65 bytes, base64url) */
function makeKeys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pub = publicKey.export({ format: 'jwk' });
  return { publicJwk: pub, privateJwk: privateKey.export({ format: 'jwk' }), publicKey: rawPublic(pub) };
}
const rawPublic = jwk => b64u(Buffer.concat([Buffer.from([4]), unb64u(jwk.x), unb64u(jwk.y)]));

/** Checks a subscription from a phone: { endpoint, keys: { p256dh, auth } } -> a clean copy, or null */
function cleanSubscription(sub, { allowHttpLocal = false } = {}) {
  if (!sub || typeof sub !== 'object') return null;
  let url;
  try { url = new URL(String(sub.endpoint || '')); } catch { return null; }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  // Only https push services; a plain-http address on this computer only for the tests' stand-in service
  if (!(url.protocol === 'https:' || (allowHttpLocal && local && url.protocol === 'http:'))) return null;
  if (url.protocol === 'https:' && (local || /^(10|127|192\.168|169\.254)\.|^172\.(1[6-9]|2\d|3[01])\./.test(url.hostname))) return null;
  const p256dh = unb64u(sub.keys && sub.keys.p256dh), auth = unb64u(sub.keys && sub.keys.auth);
  if (p256dh.length !== 65 || p256dh[0] !== 4 || auth.length !== 16) return null;
  return { endpoint: url.href, keys: { p256dh: b64u(p256dh), auth: b64u(auth) } };
}

/** The message body for one phone (RFC 8291): header (salt, record size, our one-time public key) + ciphertext */
function encrypt(sub, payload, { salt = crypto.randomBytes(16), ecdh = null } = {}) {
  const uaPublic = unb64u(sub.keys.p256dh), authSecret = unb64u(sub.keys.auth);
  const me = ecdh || crypto.createECDH('prime256v1');
  if (!ecdh) me.generateKeys();
  const asPublic = me.getPublicKey();
  const shared = me.computeSecret(uaPublic);
  const prkKey = hmac(authSecret, shared);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(String(payload)), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const head = Buffer.alloc(21);
  salt.copy(head, 0); head.writeUInt32BE(4096, 16); head[20] = asPublic.length;
  return Buffer.concat([head, asPublic, body]);
}

/** The Authorization header for a push service (RFC 8292): a short-lived ES256 token signed with our key */
function vapidHeader(endpoint, keys, { subject = 'mailto:reminders@opencase.invalid', now = Date.now() } = {}) {
  const aud = new URL(endpoint).origin;
  const part = o => b64u(Buffer.from(JSON.stringify(o)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
  const key = crypto.createPrivateKey({ key: keys.privateJwk, format: 'jwk' });
  const sig = crypto.sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${unsigned}.${b64u(sig)}, k=${keys.publicKey}`;
}

/** Sends one message. Returns { ok, status, gone } (gone: the phone turned it off or uninstalled; forget it) */
async function send(sub, payload, keys, { subject, ttl = 24 * 3600, fetchImpl = globalThis.fetch } = {}) {
  const body = encrypt(sub, JSON.stringify(payload));
  const res = await fetchImpl(sub.endpoint, {
    method: 'POST',
    headers: { TTL: String(ttl), Urgency: 'normal', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: vapidHeader(sub.endpoint, keys, { subject }) },
    body
  });
  return { ok: res.status >= 200 && res.status < 300, status: res.status, gone: res.status === 404 || res.status === 410 };
}

module.exports = { makeKeys, rawPublic, cleanSubscription, encrypt, vapidHeader, send, b64u, unb64u };
