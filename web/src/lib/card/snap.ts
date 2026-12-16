// Card Designer: Fangen (Snapping) beim Ziehen und Größe-Ändern.
//
// Reine Rechnung in mm, ohne Konva und ohne Importe, damit Node die Datei in
// den Tests direkt laden kann.
//
// Gefangen wird mit der umschließenden, achsenparallelen Box eines Elements.
// Bei 0/90/180/270° ist das genau die Elementkante, bei schrägen Winkeln
// liegen die äußersten Ecken auf der Linie.

/** Achsenparalleles Rechteck in mm */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Lage und Größe eines Elements; gedreht wird um die linke obere Ecke */
export interface Geometry {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

/** Fanglinien: senkrechte Linien bei x, waagerechte bei y (mm) */
export interface Lines {
  xs: number[];
  ys: number[];
}

/** Ergebnis für eine Achse: um delta verschieben, dann liegt der Anker auf line */
export interface Snap {
  delta: number;
  line: number;
}

/** Umschließende Box eines (gedrehten) Elements */
export function elementBox(g: Geometry): Box {
  const r = (g.rotation * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  // Ecken (0,0), (w,0), (0,h), (w,h) um die linke obere Ecke gedreht (y nach unten)
  const dx = [0, g.width * c, -g.height * s, g.width * c - g.height * s];
  const dy = [0, g.width * s, g.height * c, g.width * s + g.height * c];
  return {
    left: g.x + Math.min(...dx),
    top: g.y + Math.min(...dy),
    right: g.x + Math.max(...dx),
    bottom: g.y + Math.max(...dy),
  };
}

/** Linke Kante, Mitte, rechte Kante */
export const anchorsX = (b: Box) => [b.left, (b.left + b.right) / 2, b.right];
/** Oberkante, Mitte, Unterkante */
export const anchorsY = (b: Box) => [b.top, (b.top + b.bottom) / 2, b.bottom];

/**
 * Nächste Fanglinie für einen der Anker, sofern näher als tol.
 * Bei gleichem Abstand gewinnt der erste Anker bzw. die erste Linie.
 */
export function snapAxis(anchors: number[], lines: number[], tol: number): Snap | null {
  let best: Snap | null = null;
  for (const line of lines) {
    for (const a of anchors) {
      const d = line - a;
      if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.delta))) best = { delta: d, line };
    }
  }
  return best;
}

const dedupe = (v: number[]) => {
  const seen = new Set<number>();
  return v.filter((n) => {
    const k = Math.round(n * 100);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/**
 * Alle Fanglinien: Kartenrand und Mitte, Kanten und Mitten der anderen
 * Elemente, gerade Kanten der Kontur.
 */
export function snapLines(width: number, height: number, others: Box[], outline: Lines | null): Lines {
  const xs = [0, width / 2, width];
  const ys = [0, height / 2, height];
  for (const b of others) {
    xs.push(...anchorsX(b));
    ys.push(...anchorsY(b));
  }
  if (outline) {
    xs.push(...outline.xs);
    ys.push(...outline.ys);
  }
  return { xs: dedupe(xs), ys: dedupe(ys) };
}

// ---------------------------------------------------------------------------
// Kontur: waagerechte und senkrechte Strecken aus dem SVG-Pfad
// ---------------------------------------------------------------------------

/** Was outlineEdges von einer CardOutline braucht */
export interface OutlinePath {
  path: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Anzahl Zahlen je Pfadbefehl */
const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/**
 * Gerade waagerechte und senkrechte Kanten der Kontur, auf die Karte
 * umgerechnet (mm). Kurven zählen nicht. Fast gerade Strecken (Abweichung
 * unter 2 %) gelten als gerade. Kürzer als minLen mm: ignoriert.
 */
export function outlineEdges(o: OutlinePath, width: number, height: number, minLen = 1): Lines {
  const sx = width / o.width;
  const sy = height / o.height;
  const xs: number[] = [];
  const ys: number[] = [];
  const edge = (x1: number, y1: number, x2: number, y2: number) => {
    const dx = Math.abs(x2 - x1) * sx;
    const dy = Math.abs(y2 - y1) * sy;
    if (dy <= dx * 0.02 && dx >= minLen) ys.push((((y1 + y2) / 2) - o.y) * sy);
    else if (dx <= dy * 0.02 && dy >= minLen) xs.push((((x1 + x2) / 2) - o.x) * sx);
  };

  const d = o.path;
  let i = 0;
  const skip = () => {
    while (i < d.length && /[\s,]/.test(d[i])) i++;
  };
  const number = (): number | null => {
    skip();
    const m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(d.slice(i, i + 40));
    if (!m) return null;
    i += m[0].length;
    return parseFloat(m[0]);
  };
  // Bogen-Flags dürfen ohne Trenner stehen („a5 5 0 01 10 10“)
  const flag = (): number | null => {
    skip();
    if (d[i] !== "0" && d[i] !== "1") return null;
    return Number(d[i++]);
  };

  let cx = 0;
  let cy = 0;
  let startX = 0;
  let startY = 0;
  let cmd = "";
  while (true) {
    skip();
    if (i >= d.length) break;
    if (/[A-Za-z]/.test(d[i])) cmd = d[i++];
    else if (!cmd) break;
    const up = cmd.toUpperCase();
    if (!(up in ARGS)) break;
    const rel = cmd !== up;
    if (up === "Z") {
      edge(cx, cy, startX, startY);
      cx = startX;
      cy = startY;
      // Nach Z braucht es einen neuen Befehl
      cmd = "";
      continue;
    }
    const args: number[] = [];
    for (let k = 0; k < ARGS[up]; k++) {
      const v = up === "A" && (k === 3 || k === 4) ? flag() : number();
      if (v === null) return { xs: dedupe(xs), ys: dedupe(ys) };
      args.push(v);
    }
    let nx = cx;
    let ny = cy;
    if (up === "H") nx = rel ? cx + args[0] : args[0];
    else if (up === "V") ny = rel ? cy + args[0] : args[0];
    else {
      const ex = args[args.length - 2];
      const ey = args[args.length - 1];
      nx = rel ? cx + ex : ex;
      ny = rel ? cy + ey : ey;
    }
    if (up === "M") {
      startX = nx;
      startY = ny;
      // Weitere Koordinatenpaare nach M sind Linien
      cmd = rel ? "l" : "L";
    } else if (up === "L" || up === "H" || up === "V") {
      edge(cx, cy, nx, ny);
    }
    cx = nx;
    cy = ny;
  }
  return { xs: dedupe(xs), ys: dedupe(ys) };
}

// ---------------------------------------------------------------------------
// Größe ändern
// ---------------------------------------------------------------------------

/**
 * In welchen Kartenachsen ein Griff des Transformers fangen darf.
 * Eckgriffe bewegen sich frei und fangen immer. Seitengriffe bewegen sich
 * entlang einer Elementachse; das passt nur bei 0/90/180/270° zu den
 * Fanglinien, sonst fangen sie nicht.
 */
export function anchorAxes(anchor: string, rotation: number): { x: boolean; y: boolean } {
  if (/^(top|bottom)-(left|right)$/.test(anchor)) return { x: true, y: true };
  const r = ((rotation % 180) + 180) % 180;
  const straight = r < 0.01 || r > 179.99;
  const quarter = Math.abs(r - 90) < 0.01;
  if (anchor === "middle-left" || anchor === "middle-right") return { x: straight, y: quarter };
  if (anchor === "top-center" || anchor === "bottom-center") return { x: quarter, y: straight };
  return { x: false, y: false };
}
