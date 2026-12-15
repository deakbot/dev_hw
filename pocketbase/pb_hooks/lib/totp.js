// TOTP nach RFC 6238 (HMAC-SHA-1), ohne Abhängigkeiten.
//
// Warum selbst implementiert: Die PocketBase-JSVM bietet HMAC nur mit
// SHA-256/SHA-512, der integrierte Authenticator von Bitwarden erzeugt aber
// SHA-1-Codes. Die Funktionen arbeiten auf einfachen Byte-Arrays (0–255),
// damit sie in goja (PocketBase) und in Node (Tests) gleich laufen.
// Geprüft gegen die Testvektoren aus RFC 6238, Anhang B: tests/totp.test.mjs

var BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function rotl(x, n) {
  return ((x << n) | (x >>> (32 - n))) >>> 0;
}

function sha1(bytes) {
  var h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  var ml = bytes.length;
  var msg = bytes.slice();
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  // Nachrichtenlänge in Bit als 64-Bit-Big-Endian
  var bitLenHi = Math.floor((ml * 8) / 0x100000000);
  var bitLenLo = (ml * 8) >>> 0;
  msg.push((bitLenHi >>> 24) & 0xff, (bitLenHi >>> 16) & 0xff, (bitLenHi >>> 8) & 0xff, bitLenHi & 0xff);
  msg.push((bitLenLo >>> 24) & 0xff, (bitLenLo >>> 16) & 0xff, (bitLenLo >>> 8) & 0xff, bitLenLo & 0xff);

  var w = new Array(80);
  for (var off = 0; off < msg.length; off += 64) {
    for (var i = 0; i < 16; i++) {
      var j = off + i * 4;
      w[i] = ((msg[j] << 24) | (msg[j + 1] << 16) | (msg[j + 2] << 8) | msg[j + 3]) >>> 0;
    }
    for (i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);

    var a = h0, b = h1, c = h2, d = h3, e = h4, f, k, t;
    for (i = 0; i < 80; i++) {
      if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      t = (rotl(a, 5) + (f >>> 0) + e + k + w[i]) >>> 0;
      e = d; d = c; c = rotl(b, 30); b = a; a = t;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }

  var out = [];
  [h0, h1, h2, h3, h4].forEach(function (h) {
    out.push((h >>> 24) & 0xff, (h >>> 16) & 0xff, (h >>> 8) & 0xff, h & 0xff);
  });
  return out;
}

function hmacSha1(key, message) {
  var block = 64;
  if (key.length > block) key = sha1(key);
  var k = key.slice();
  while (k.length < block) k.push(0);
  var ipad = [], opad = [];
  for (var i = 0; i < block; i++) {
    ipad.push(k[i] ^ 0x36);
    opad.push(k[i] ^ 0x5c);
  }
  return sha1(opad.concat(sha1(ipad.concat(message))));
}

function base32Decode(input) {
  var s = String(input).toUpperCase().replace(/[\s=-]/g, "");
  var bits = 0, value = 0, out = [];
  for (var i = 0; i < s.length; i++) {
    var idx = BASE32.indexOf(s.charAt(i));
    if (idx < 0) throw new Error("Ungültiges Base32-Zeichen: " + s.charAt(i));
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return out;
}

function asciiBytes(str) {
  var out = [];
  for (var i = 0; i < str.length; i++) out.push(str.charCodeAt(i) & 0xff);
  return out;
}

function counterBytes(counter) {
  var hi = Math.floor(counter / 0x100000000);
  var lo = counter >>> 0;
  return [
    (hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff,
    (lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff,
  ];
}

// HOTP-Wert für einen Zähler (RFC 4226), als String mit führenden Nullen.
function hotp(keyBytes, counter, digits) {
  var h = hmacSha1(keyBytes, counterBytes(counter));
  var o = h[h.length - 1] & 0x0f;
  var bin = ((h[o] & 0x7f) * 0x1000000) + (h[o + 1] << 16) + (h[o + 2] << 8) + h[o + 3];
  var mod = Math.pow(10, digits);
  var code = String(bin % mod);
  while (code.length < digits) code = "0" + code;
  return code;
}

function step(unixSeconds, period) {
  return Math.floor(unixSeconds / period);
}

// Zeitkonstanter Vergleich gleich langer Strings.
function safeEqual(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Sucht den Zeitschritt, zu dem der Code passt (aktueller ±skew).
// Gibt den Schritt zurück oder -1.
function matchStep(keyBytes, code, unixSeconds, opts) {
  var period = opts.period || 30;
  var digits = opts.digits || 6;
  var skew = opts.skew === undefined ? 1 : opts.skew;
  code = String(code || "").replace(/\s/g, "");
  if (code.length !== digits || !/^[0-9]+$/.test(code)) return -1;
  var now = step(unixSeconds, period);
  var found = -1;
  // Alle Kandidaten prüfen, nicht früh abbrechen (gleichmäßige Laufzeit).
  for (var s = now - skew; s <= now + skew; s++) {
    if (safeEqual(hotp(keyBytes, s, digits), code) && found === -1) found = s;
  }
  return found;
}

function otpauthUri(opts) {
  var label = encodeURIComponent(opts.issuer) + ":" + encodeURIComponent(opts.account);
  return "otpauth://totp/" + label +
    "?secret=" + opts.secret +
    "&issuer=" + encodeURIComponent(opts.issuer) +
    "&algorithm=SHA1&digits=" + opts.digits +
    "&period=" + opts.period;
}

module.exports = {
  BASE32: BASE32,
  sha1: sha1,
  hmacSha1: hmacSha1,
  base32Decode: base32Decode,
  asciiBytes: asciiBytes,
  hotp: hotp,
  step: step,
  safeEqual: safeEqual,
  matchStep: matchStep,
  otpauthUri: otpauthUri,
};
