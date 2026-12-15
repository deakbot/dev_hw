// PNG mit Auflösungsangabe: Browser schreiben keine dpi in die Datei. Ohne
// pHYs-Chunk öffnen Bildprogramme die Karte mit 72 dpi, also viel zu groß.
// Reine Logik (Tests: web/tests/card.test.mjs).

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Setzt die Auflösung einer PNG-Datei (ersetzt einen vorhandenen pHYs-Chunk). */
export function withDpi(png: Uint8Array, dpi: number): Uint8Array {
  if (png.length < 33 || SIGNATURE.some((b, i) => png[i] !== b)) throw new Error("Keine PNG-Datei.");
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const type = (at: number) => String.fromCharCode(png[at + 4], png[at + 5], png[at + 6], png[at + 7]);

  // Vorhandenen pHYs-Chunk überspringen
  const parts: Uint8Array[] = [];
  let at = 8;
  let ihdrEnd = 0;
  while (at + 12 <= png.length) {
    const len = view.getUint32(at);
    const end = at + 12 + len;
    const t = type(at);
    if (t === "IHDR") ihdrEnd = end;
    if (t !== "pHYs") parts.push(png.subarray(at, end));
    at = end;
    if (t === "IEND") break;
  }
  if (!ihdrEnd) throw new Error("PNG ohne IHDR.");

  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const cv = new DataView(chunk.buffer);
  cv.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  cv.setUint32(8, ppm);
  cv.setUint32(12, ppm);
  chunk[16] = 1; // Einheit: Meter
  cv.setUint32(17, crc32(chunk.subarray(4, 17)));

  // pHYs direkt hinter IHDR (muss vor IDAT stehen)
  const out = new Uint8Array(8 + parts.reduce((n, p) => n + p.length, 0) + chunk.length);
  out.set(SIGNATURE, 0);
  let o = 8;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
    if (p[4] === 0x49 && p[5] === 0x48 && p[6] === 0x44 && p[7] === 0x52) {
      out.set(chunk, o);
      o += chunk.length;
    }
  }
  return out;
}
