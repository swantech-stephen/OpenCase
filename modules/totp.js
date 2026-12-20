// Two-factor sign-in codes (issue #178): authenticator-app codes (TOTP, RFC 6238: HMAC-SHA1, 30 seconds, 6 digits)
// and one-time recovery codes. Server-only: it needs Node's crypto, so the browser never loads it.
const crypto = require("crypto");

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(buf) {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(text) {
  const clean = String(text || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | ALPHABET.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

/** A new random secret, base32 (160 bits, as authenticator apps expect) */
const newSecret = () => base32Encode(crypto.randomBytes(20));

/** The code for one 30-second step */
function codeAt(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  const num = (mac.readUInt32BE(offset) & 0x7fffffff) % 1000000;
  return String(num).padStart(6, "0");
}

/**
 * Checks a 6-digit code, allowing one step of clock drift either way. Returns the step it matched (so the caller can
 * refuse the same code twice) or -1.
 */
function verify(secret, code, { now = Date.now(), lastStep = -1 } = {}) {
  const c = String(code || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return -1;
  const step = Math.floor(now / 30000);
  for (const s of [step - 1, step, step + 1]) {
    if (s <= lastStep) continue;
    const a = Buffer.from(codeAt(secret, s)), b = Buffer.from(c);
    if (crypto.timingSafeEqual(a, b)) return s;
  }
  return -1;
}

/** The otpauth:// link authenticator apps read (as a QR code, or pasted) */
const otpauthUrl = (secret, account, issuer = "SuperSuit") =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

// Recovery codes: shown once, stored only as hashes; each works once
const hashCode = code => crypto.createHash("sha256").update(String(code || "").toLowerCase().replace(/[^a-z0-9]/g, "")).digest("hex");
function newRecoveryCodes(n = 10) {
  return Array.from({ length: n }, () => {
    const raw = base32Encode(crypto.randomBytes(7)).slice(0, 10).toLowerCase();
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}
/** Uses a recovery code: returns the hashes left, or null when it doesn't match */
function useRecoveryCode(hashes, code) {
  const h = hashCode(code);
  const list = Array.isArray(hashes) ? hashes : [];
  return list.includes(h) ? list.filter(x => x !== h) : null;
}

module.exports = { base32Encode, base32Decode, newSecret, codeAt, verify, otpauthUrl, hashCode, newRecoveryCodes, useRecoveryCode };
