// Prüft lib/totp.js gegen RFC 3174 (SHA-1), RFC 2202 (HMAC-SHA-1),
// RFC 4226 (HOTP) und RFC 6238 Anhang B (TOTP, SHA-1).
// Aufruf: node --test pocketbase/tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createHmac, createHash } from "node:crypto";

const require = createRequire(import.meta.url);
const t = require("../pb_hooks/lib/totp.js");

const hex = (bytes) => Buffer.from(bytes).toString("hex");

test("SHA-1 Testvektoren", () => {
  assert.equal(hex(t.sha1(t.asciiBytes("abc"))), "a9993e364706816aba3e25717850c26c9cd0d89d");
  assert.equal(hex(t.sha1(t.asciiBytes(""))), "da39a3ee5e6b4b0d3255bfef95601890afd80709");
  assert.equal(
    hex(t.sha1(t.asciiBytes("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"))),
    "84983e441c3bd26ebaae4aa1f95129e5e54670f1",
  );
});

test("SHA-1 stimmt mit node:crypto über viele Längen überein", () => {
  for (let len = 0; len < 300; len++) {
    const buf = Buffer.alloc(len, len % 251);
    assert.equal(hex(t.sha1([...buf])), createHash("sha1").update(buf).digest("hex"), `Länge ${len}`);
  }
});

test("HMAC-SHA-1 (RFC 2202)", () => {
  assert.equal(
    hex(t.hmacSha1(Array(20).fill(0x0b), t.asciiBytes("Hi There"))),
    "b617318655057264e28bc0b6fb378c8ef146be00",
  );
  assert.equal(
    hex(t.hmacSha1(t.asciiBytes("Jefe"), t.asciiBytes("what do ya want for nothing?"))),
    "effcdf6ae5eb2fa2d27416d5f184df9c259a7c79",
  );
  const longKey = Array(80).fill(0xaa);
  const msg = t.asciiBytes("Test Using Larger Than Block-Size Key - Hash Key First");
  assert.equal(hex(t.hmacSha1(longKey, msg)), createHmac("sha1", Buffer.from(longKey)).update(Buffer.from(msg)).digest("hex"));
});

test("HOTP (RFC 4226 Anhang D)", () => {
  const key = t.asciiBytes("12345678901234567890");
  const expected = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
  expected.forEach((code, i) => assert.equal(t.hotp(key, i, 6), code));
});

test("TOTP SHA-1, 8 Stellen (RFC 6238 Anhang B)", () => {
  const key = t.asciiBytes("12345678901234567890");
  const vectors = [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ];
  for (const [time, code] of vectors) {
    assert.equal(t.hotp(key, t.step(time, 30), 8), code, `T=${time}`);
  }
});

test("Base32 dekodiert RFC-4648-Beispiele", () => {
  assert.equal(Buffer.from(t.base32Decode("MZXW6YTBOI======")).toString(), "foobar");
  assert.equal(Buffer.from(t.base32Decode("mzxw 6ytb oi")).toString(), "foobar");
  assert.throws(() => t.base32Decode("MZ1W"));
});

test("matchStep erlaubt ±1 Schritt und verweigert falsche Formate", () => {
  const key = t.asciiBytes("12345678901234567890");
  const now = 1234567890;
  const s = t.step(now, 30);
  const opts = { digits: 8, period: 30, skew: 1 };
  assert.equal(t.matchStep(key, t.hotp(key, s, 8), now, opts), s);
  assert.equal(t.matchStep(key, t.hotp(key, s - 1, 8), now, opts), s - 1);
  assert.equal(t.matchStep(key, t.hotp(key, s + 1, 8), now, opts), s + 1);
  assert.equal(t.matchStep(key, t.hotp(key, s - 2, 8), now, opts), -1);
  assert.equal(t.matchStep(key, "1234567", now, opts), -1);
  assert.equal(t.matchStep(key, "abcdefgh", now, opts), -1);
  assert.equal(t.matchStep(key, "", now, opts), -1);
});
