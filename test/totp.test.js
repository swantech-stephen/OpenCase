const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/totp");

test("RFC 6238 test vector (SHA1, 6 digits)", () => {
  // Secret "12345678901234567890"; at 59 s the 8-digit code is 94287082, so the 6-digit code is 287082
  const secret = T.base32Encode(Buffer.from("12345678901234567890"));
  assert.strictEqual(T.codeAt(secret, 1), "287082");
  assert.strictEqual(T.codeAt(secret, Math.floor(1111111109 / 30)), "081804");
});

test("verify allows one step of drift and refuses reuse", () => {
  const secret = T.newSecret();
  const now = 1_800_000_000_000;
  const step = Math.floor(now / 30000);
  assert.strictEqual(T.verify(secret, T.codeAt(secret, step), { now }), step);
  assert.strictEqual(T.verify(secret, T.codeAt(secret, step - 1), { now }), step - 1);
  assert.strictEqual(T.verify(secret, T.codeAt(secret, step - 3), { now }), -1);
  assert.strictEqual(T.verify(secret, T.codeAt(secret, step), { now, lastStep: step }), -1);
  assert.strictEqual(T.verify(secret, "abc", { now }), -1);
  assert.match(T.otpauthUrl(secret, "a@b.test"), /^otpauth:\/\/totp\/SuperSuit:a%40b\.test\?secret=/);
});

test("recovery codes work once", () => {
  const codes = T.newRecoveryCodes();
  assert.strictEqual(codes.length, 10);
  const hashes = codes.map(T.hashCode);
  const left = T.useRecoveryCode(hashes, codes[3].toUpperCase());
  assert.strictEqual(left.length, 9);
  assert.strictEqual(T.useRecoveryCode(left, codes[3]), null);
});
