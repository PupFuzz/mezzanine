// The creature generator — first-party, card#11046 (docs/design/FLOOR.md § 10.2, § 10.4).
//
// Every character is an original animal, vegetable or fruit creature, drawn as a STANDALONE SVG DOCUMENT per
// frame and selected from its key through seed.js's draw — the same key, the same document, on every
// engine and every reload. The one exception is the BODY of a seat on a floor: the species the server
// allocated it and delivers (`character.species`, card#12443), which the painter hands in as `force` /
// `species`; everything else is still the key's draw. The species of the operator-approved design sheet
// (2026-10-05) are ported and not redesigned, but for the pumpkin; the seat's two additions to them are the faint light
// rim (`RIM`) and the hedgehog's softer, curved spines; and the operator has since had the pumpkin redrawn as a squat,
// jack-o'-lantern orange Halloween pumpkin, and the pepper's orange made a yellow-green (2026-11-02, card#12795); and the
// bell pepper, cabbage, frog, rabbit, hedgehog, bear and owl redrawn apart by outline (2026-11-04, card#12842: the
// pepper's lobes and stem, the cabbage's ruff, the frog's back legs, the lop's wide ears, the hedgehog's crown spines,
// the bear's ears, the owl's tufts and wings). The species marked `added` (card#12212, card#12796) are the seat's own drawing to
// the same look, appended to the one list every key draws its species from (FLOOR.md § 10.4's growth bullet).
//
// ⛔ This module builds DOCUMENTS, never URIs: the painter makes the `data:` URI, so no text in the asset
// tree carries one (FLOOR.md § 10.1 clause 2). It makes no request of any kind, holds no cache and
// reads no clock or random source.
//
// Drawing space: SEAT_RECT (0 0 108 192 frame units over the floor's character rect, `floor/desk-layout.js`'s
// FRAME_UNITS_PER_PX units per floor pixel), drawn in SEAT_VIEWBOX; the foot line is y = 188, the centre line x = 54.

import { draw, pick, chance } from './seed.js';

// ---- colour ----
function hex2rgb(h) { h = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
function rgb2hex(r) { return '#' + r.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''); }
function mix(a, b, t) { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(A.map((v, i) => v + (B[i] - v) * t)); }
export const shade = (c, t) => mix(c, '#3d2b3c', t);   // shadows lean cool plum, painterly
export const tint = (c, t) => mix(c, '#fff6e6', t);    // highlights lean warm cream
const line = (c) => mix(c, '#3a2420', 0.58);    // a coloured line, never black
const EYE = '#2b1f24', MOUTH = '#4e2a2a', GLINT = '#fffaf0';
const f = (v) => +v.toFixed(2);

// ---- the pen: per-SVG defs with unique ids ----
class Pen {
  constructor(id) { this.id = id; this.n = 0; this.defs = []; this.cache = new Map(); }
  uid() { return `${this.id}_${this.n++}`; }
  paint(c) {            // body fill: light from the top-left, soft falloff to the bottom-right
    const k = 'p' + c; if (this.cache.has(k)) return this.cache.get(k);
    const id = this.uid();
    this.defs.push(`<radialGradient id="${id}" cx=".38" cy=".3" r=".82" fx=".3" fy=".2"><stop offset="0" stop-color="${tint(c, 0.42)}"/><stop offset=".45" stop-color="${c}"/><stop offset="1" stop-color="${shade(c, 0.3)}"/></radialGradient>`);
    const u = `url(#${id})`; this.cache.set(k, u); return u;
  }
  soft(c, op) {          // a soft round wash, opaque centre to clear edge (blush, shadow, fades)
    const k = 's' + c + op; if (this.cache.has(k)) return this.cache.get(k);
    const id = this.uid();
    this.defs.push(`<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity="${op}"/><stop offset=".6" stop-color="${c}" stop-opacity="${op * 0.55}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`);
    const u = `url(#${id})`; this.cache.set(k, u); return u;
  }
  vfade(c, a, b) {       // vertical fade: c opaque at offset a, gone by offset b (bbox units)
    const id = this.uid();
    this.defs.push(`<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="${a}" stop-color="${c}" stop-opacity=".97"/><stop offset="${b}" stop-color="${c}" stop-opacity="0"/></linearGradient>`);
    return `url(#${id})`;
  }
  clip(d) { const id = this.uid(); this.defs.push(`<clipPath id="${id}"><path d="${d}"/></clipPath>`); return `url(#${id})`; }
}

/**
 * A closed Catmull-Rom through points, as cubic segments — each [control 1, control 2, end], the first starting at
 * `pts[0]`: the curve every smooth 2-D outline is drawn through (`smooth()`) and `creatures-3d.js` samples.
 */
export function smoothSegments(pts) {
  const n = pts.length;
  return pts.map((p1, i) => {
    const p0 = pts[(i - 1 + n) % n], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    return [[p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6], p2];
  });
}

// closed Catmull-Rom through points -> smooth cubic path
function smooth(pts) {
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (const [c1, c2, p2] of smoothSegments(pts)) d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  return d + 'Z';
}

/**
 * A leaf pointing "up" (angle 0) from its base at the origin, as its two cubics — each [start, control 1, control 2,
 * end], in the frame's y-down units: what `leafD()` draws and `creatures-3d.js` samples.
 */
export function leafCurves(len, wid) {
  return [[[0, 0], [wid, -len * 0.22], [wid * 0.85, -len * 0.78], [0, -len]], [[0, -len], [-wid * 0.85, -len * 0.78], [-wid, -len * 0.22], [0, 0]]];
}

// a leaf pointing "up" (angle 0) from its base (x, y)
function leafD(len, wid) {
  const [[a0, a1, a2, a3], [, b1, b2, b3]] = leafCurves(len, wid), P = ([x, y]) => `${f(x)} ${f(y)}`;
  return `M${P(a0)}C${P(a1)} ${P(a2)} ${P(a3)}C${P(b1)} ${P(b2)} ${P(b3)}Z`;
}

// a scalloped closed outline: n soft bumps, each `bulge` deep, around the ellipse (cx, cy, rx, ry) — a fleece, a
// broccoli crown, a cabbage leaf (card#12212); one path, so one coloured line and one rim
function scallop(cx, cy, rx, ry, n, bulge, a0 = -Math.PI / 2) {
  const P = (i) => { const a = a0 + i * 2 * Math.PI / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; };
  let d = `M${f(P(0)[0])} ${f(P(0)[1])}`;
  for (let i = 0; i < n; i++) {
    const a = a0 + (i + 0.5) * 2 * Math.PI / n, [x1, y1] = P(i + 1);
    d += `Q${f(cx + Math.cos(a) * (rx + bulge * 2))} ${f(cy + Math.sin(a) * (ry + bulge * 2))} ${f(x1)} ${f(y1)}`;
  }
  return d + 'Z';
}

// an open Catmull-Rom curve through points (a snail's spiral)
function curve(pts) {
  const n = pts.length; let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}

// ---- THE SPECIES' SHAPE (card#13033 stage 2 slice 3, docs/design/plan-13033-stage2-3d-floor.md § 3.3's M7) ----
// Each species entry carries `shape`: the DATA its 2-D `build()` draws from and `creatures-3d.js`'s `bodyParts()` builds
// its 3-D body from — one statement of the creature's form, never a second recipe table. In frame units at girth 1,
// `dx` across from the centre line (x 54) and `y` down from the frame's top, the foot line at FOOT:
// - `profiles` — named half-outlines, each from the crown (dx 0) down one side to the foot (dx 0): what `c.sym()`
//   mirrors into the 2-D outline and the 3-D lathe turns. `solid: 'extrude'` marks a body that is no solid of revolution
//   (`outline`, its whole closed outline as [dx, y] points, the 3-D body extruded from it).
// - `features` — the parts the outline does not hold, each named (`ear`, `tail`, `leaf`, …): a `path` (a closed shape,
//   its commands as [op, [dx, y]…]), a `stroke` (a line of `width`), an `ell` (an ellipse at `at`, radii `r`), a `leaf`
//   fan (`at`, and [angle, length, width] per leaf) or a `scallop` (an ellipse with `n` bumps `bulge` deep); `side`
//   says where it is drawn — `pair` mirrored to both sides, `key` once on the key's side, `away` on the other,
//   `centre` on the centre line.
// - the anchors — `face`, `hat` (`dx`, or `x` where it stands at a fixed x; `sided` where it follows the key's side),
//   `neck`, `arms`, `feet`, `shadow` — what the species' `build()` returns, girth applied by `anchorsOf()` (a `fixed`
//   width or reach is not girth-scaled).
// What stays inline in a `build()` is paint: the inner ear, a stripe, a spot, a whisker — never a part's outline.

/** A path's commands drawn as SVG path data, each `dx` mapped to its x by `x` (the species' `X`, a side applied). */
function pathD(cmds, x) {
  return cmds.map(([op, ...pts]) => op + pts.map(([dx, y]) => `${x(dx)} ${y}`).join(' ')).join('');
}

/** The x a feature drawn on `side` (1 or −1) puts its `dx` at. */
const sideX = (c, side) => (dx) => c.X(side * dx);
/** The x a `fixed` feature puts its `dx` at: drawn at its own width, never girth-scaled. */
const fixedX = (dx) => f(54 + dx);

/**
 * A colour the shape data names — `tone`: a member of the key's colourway by index, a hex, `'green'` (the key's own green
 * draw), `'pale'` (the first member tinted), or `{ of, shade | tint }`, a tone shaded or tinted; absent, the first member.
 * One reading for both generators: the paws and feet the 2-D frame draws, and every part `creatures-3d.js` colours.
 */
export function toneOf(key, P, tone) {
  if (tone === undefined) return P[0];
  if (typeof tone === 'number') return P[tone];
  if (tone === 'green') return pick(key, 'green', GREENS);
  if (tone === 'pale') return tint(P[0], 0.4);
  if (typeof tone === 'string') return tone;
  const base = toneOf(key, P, tone.of);
  return tone.shade !== undefined ? shade(base, tone.shade) : tint(base, tone.tint);
}

/** A species' anchors from its `shape`, girth applied — what its `build()` returns beside its drawing. */
function anchorsOf(c) {
  const S = c.S, { arms, feet } = S, cols = { arms: arms && toneOf(c.key, c.P, arms.tone), feet: feet && toneOf(c.key, c.P, feet.tone) };
  const A = {
    face: S.face,
    hat: { x: S.hat.x ?? c.X(S.hat.sided ? c.side * S.hat.dx : S.hat.dx), y: S.hat.y, w: S.hat.w },
    neck: S.neck && { y: S.neck.y, w: S.neck.fixed ? S.neck.w : S.neck.w * c.st },
    arms: arms && { y: arms.y, dx: arms.fixed ? arms.dx : arms.dx * c.st, col: cols.arms, ...(arms.small && { small: true }), ...(arms.clasp && { clasp: true }) },
    feet: feet && { dx: feet.dx * c.st, col: cols.feet, ...(feet.rx !== undefined && { rx: feet.rx }), ...(feet.talon && { talon: true }) },
    shadow: S.shadow * c.st,
  };
  if (S.blushDx !== undefined) A.blushDx = S.blushDx;
  return A;
}

/** A species' feature by name — the first of that name drawn by the key's variant (a feature with no `variant` is every variant's). */
const featureOf = (c, name) => c.S.features.find((ft) => ft.name === name && (ft.variant === undefined || ft.variant === c.variant));

/** The side a key draws its one-sided parts on (a tail, a shell's away side): 1 or −1, its own `side` draw. */
export function sideOf(key) { return chance(key, 'side', 1, 2) ? 1 : -1; }

// ---- the drawing context handed to a species ----
function makeCtx(pen, key, P, st) {
  const c = {
    pen, key, P, st,
    side: sideOf(key),
    layers: { back: [], body: [], front: [] },
    X: (dx) => f(54 + dx * st),
    back(s) { c.layers.back.push(s); }, body(s) { c.layers.body.push(s); }, front(s) { c.layers.front.push(s); },
    sym(profile) {
      const R = profile.map(([dx, y]) => [54 + dx * st, y]);
      const L = profile.slice(1, -1).reverse().map(([dx, y]) => [54 - dx * st, y]);
      return smooth([...R, ...L]);
    },
    shape(d, col, extra = '') { return `<path d="${d}" fill="${pen.paint(col)}" stroke="${line(col)}" stroke-width="1.6" stroke-linejoin="round" ${extra}/>`; },
    flat(d, col, extra = '') { return `<path d="${d}" fill="${col}" ${extra}/>`; },
    ell(x, y, rx, ry, col, extra = '') { return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${pen.paint(col)}" stroke="${line(col)}" stroke-width="1.5" ${extra}/>`; },
    leaf(x, y, ang, len, wid, col) {
      return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)})"><path d="${leafD(len, wid)}" fill="${pen.paint(col)}" stroke="${line(col)}" stroke-width="1.4" stroke-linejoin="round"/><path d="M0 -2L0 ${f(-len * 0.8)}" stroke="${tint(col, 0.45)}" stroke-width="1.1" stroke-linecap="round" opacity=".7"/></g>`;
    },
  };
  return c;
}

export const GREENS = ['#79a85a', '#8db55e', '#6b9a52', '#9ab062'];
const PUMPKIN_STEM = shade(GREENS[2], 0.22);   // a green stem, a shade under the green of its curl (card#12795)

// ---- the species: each draws its BODY and returns where the shared features go ----
// face {y, es (eye half-spacing), s (eye scale), my (mouth y), ms (mouth scale), beak}
// hat {x, y (top of head), w (half-width at the hat band)}  neck {y, w}  arms {y, dx}
// feet {dx, col}  shadow (half-width)
const APPROVED = {
  fox: {
    kind: 'animal', label: 'fox-ish',
    pals: [['#d9733a', '#fbf1e2'], ['#e3a85c', '#fcf4e4'], ['#a5704f', '#f3e6d2'], ['#c4beb6', '#fdfaf4'], ['#b9563b', '#f7e8d7']],
    hats: ['beret', 'flower', 'sprig', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      profiles: {
        head: [[0, 62], [20, 64], [33, 75], [39, 94], [36, 108], [26, 121], [0, 127]],
        body: [[0, 112], [21, 117], [29, 138], [32, 162], [27, 182], [0, 185]],
      },
      features: [
        { name: 'tail', kind: 'path', side: 'key', d: [['M', [18, 178]], ['C', [46, 184], [52, 146], [45, 116]], ['C', [38, 136], [33, 152], [20, 154]], ['Z']] },
        { name: 'ear', kind: 'path', side: 'pair', d: [['M', [11, 74]], ['Q', [15, 36], [30, 26]], ['Q', [42, 48], [36, 86]], ['Z']] },
        { name: 'belly', kind: 'ell', side: 'centre', at: [0, 148], r: [15, 21], tone: 1 },
        { name: 'nose', kind: 'ell', side: 'centre', at: [0, 111], r: [3.6, 2.7], tone: EYE },
      ],
      face: { y: 98, es: 14, s: 1, my: 116.5, ms: 0.9 }, hat: { dx: 0, y: 64, w: 18 }, neck: { y: 121, w: 27 },
      arms: { y: 150, dx: 29, tone: 0 }, feet: { dx: 14, tone: { of: 0, shade: 0.55 } }, shadow: 34,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, t = c.side, S = c.S;
      const head = c.sym(S.profiles.head);
      const body = c.sym(S.profiles.body);
      const tail = pathD(featureOf(c, 'tail').d, sideX(c, t));
      c.back(c.shape(tail, b));
      c.back(`<ellipse cx="${X(t * 45)}" cy="120" rx="9" ry="11" fill="${c.pen.paint(m)}" clip-path="${c.pen.clip(tail)}"/>`);
      for (const s of [-1, 1]) {
        c.back(c.shape(pathD(featureOf(c, 'ear').d, sideX(c, s)), b));
        c.back(c.flat(`M${X(s * 17)} 72Q${X(s * 20)} 46 ${X(s * 29.5)} 37Q${X(s * 36)} 54 ${X(s * 32)} 78Z`, tint(m, 0.1), 'opacity=".85"'));
        c.back(c.flat(`M${X(s * 26)} 31Q${X(s * 30)} 26 ${X(s * 30)} 26Q${X(s * 35)} 33 ${X(s * 36.5)} 40Q${X(s * 31)} 38 ${X(s * 26)} 31Z`, shade(b, 0.5)));
      }
      c.body(c.shape(body, b));
      const belly = featureOf(c, 'belly'), nose = featureOf(c, 'nose');
      c.body(`<ellipse cx="${X(belly.at[0])}" cy="${belly.at[1]}" rx="${f(belly.r[0] * c.st)}" ry="${belly.r[1]}" fill="${m}" clip-path="${c.pen.clip(body)}"/>`);
      c.body(c.shape(head, b));
      c.body(`<path d="M${X(-41)} 97C${X(-34)} 122 ${X(-14)} 131 54 131C${X(14)} 131 ${X(34)} 122 ${X(41)} 97C${X(28)} 104 ${X(13)} 101 54 110C${X(-13)} 101 ${X(-28)} 104 ${X(-41)} 97Z" fill="${m}" clip-path="${c.pen.clip(head)}"/>`);
      c.body(`<ellipse cx="${X(nose.at[0])}" cy="${nose.at[1]}" rx="${nose.r[0]}" ry="${nose.r[1]}" fill="${EYE}"/><ellipse cx="53" cy="110.2" rx="1.2" ry=".7" fill="${GLINT}" opacity=".8"/>`);
      return anchorsOf(c);
    },
  },
  bear: {
    kind: 'animal', label: 'bear-ish',
    pals: [['#c98d4e', '#f1dcb8'], ['#7d5539', '#dcc09b'], ['#e6cfaa', '#fbf2e2'], ['#ad683b', '#efd6b4'], ['#5d4b43', '#e2cfb4']],
    hats: ['beret', 'beanie', 'straw', 'flower', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      profiles: {
        head: [[0, 58], [24, 60], [37, 74], [41, 95], [36, 115], [22, 128], [0, 131]],
        body: [[0, 116], [26, 122], [36, 146], [37, 168], [29, 183], [0, 186]],
      },
      features: [
        { name: 'ear', kind: 'ell', side: 'pair', at: [31, 61], r: [15, 14.5] },
        { name: 'muzzle', kind: 'ell', side: 'centre', at: [0, 113], r: [15, 11], tone: 1 },
      ],
      face: { y: 97, es: 15, s: 1, my: 116.5, ms: 0.9 }, hat: { dx: 0, y: 58, w: 31 }, neck: { y: 126, w: 31 },
      arms: { y: 150, dx: 34, tone: 0 }, feet: { dx: 16, tone: { of: 0, shade: 0.15 } }, shadow: 38,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, S = c.S;
      // card#12842: big round ears set high and wide on the crown — the bear's outline is a round head with two round
      // ears standing clear of it, never the owl's one tall egg with its pointed tufts
      const ear = featureOf(c, 'ear');
      for (const s of [-1, 1]) {
        c.back(c.ell(X(s * ear.at[0]), ear.at[1], ear.r[0], ear.r[1], b));
        c.back(`<ellipse cx="${X(s * ear.at[0])}" cy="62.5" rx="8" ry="7.5" fill="${c.pen.paint(m)}"/>`);
      }
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      if (chance(c.key, 'mark', 1, 3)) c.body(c.flat(`M${X(-16)} 134Q54 152 ${X(16)} 134Q54 145 ${X(-16)} 134Z`, m));
      c.body(c.shape(c.sym(S.profiles.head), b));
      const muzzle = featureOf(c, 'muzzle');
      c.body(`<ellipse cx="${X(muzzle.at[0])}" cy="${muzzle.at[1]}" rx="${muzzle.r[0]}" ry="${muzzle.r[1]}" fill="${c.pen.paint(m)}" stroke="${line(m)}" stroke-width=".9" opacity=".97"/>`);
      c.body(c.flat(`M48.5 105.5Q54 102.5 59.5 105.5Q57.5 111 54 111.5Q50.5 111 48.5 105.5Z`, EYE));
      c.body(`<ellipse cx="52.5" cy="105" rx="1.6" ry=".8" fill="${GLINT}" opacity=".7"/>`);
      return anchorsOf(c);
    },
  },
  rabbit: {
    kind: 'animal', label: 'rabbit-ish',
    pals: [['#d8b48a', '#fbf3e6'], ['#8f6a52', '#efe1cf'], ['#efe2cb', '#fffaf1'], ['#c7a79c', '#f8ece6'], ['#c98f62', '#fbf0e0']],
    hats: ['flower', 'sprig', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    variant(key) { return chance(key, 'lop', 1, 3) ? 'lop' : 'upright'; },
    shape: {
      profiles: {
        body: [[0, 118], [22, 123], [30, 146], [32, 168], [26, 183], [0, 186]],
        head: [[0, 64], [22, 66], [34, 80], [37, 98], [33, 115], [20, 126], [0, 129]],
      },
      features: [
        // an upright ear stands `tilt` degrees out about `pivot`; the key's `flop` draw may lay one ear over as `flop` says
        { name: 'ear', variant: 'upright', kind: 'ell', side: 'pair', at: [13, 40], r: [9.5, 28], pivot: [13, 70], tilt: 9, flop: { at: [13, 46], r: [9.5, 22], tilt: 34 } },
        { name: 'ear', variant: 'lop', kind: 'ell', side: 'pair', at: [31, 104], r: [10.5, 32], pivot: [28, 74], tilt: -21 },
        { name: 'muzzle', kind: 'ell', side: 'pair', at: [5.5, 112.5], r: [6.6, 5.4], tone: 1 },
      ],
      face: { y: 97, es: 13, s: 1, my: 118, ms: 0.8 }, hat: { dx: 0, y: 65, w: 29 }, neck: { y: 124, w: 27 },
      arms: { y: 150, dx: 28, tone: 0 }, feet: { dx: 13, rx: 10, tone: { of: 0, shade: 0.1 } }, shadow: 32,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, lop = c.variant === 'lop', S = c.S;
      const inner = '#efbcb6', ear = featureOf(c, 'ear');
      if (!lop) {
        const flop = chance(c.key, 'flop', 1, 3) ? c.side : 0;
        for (const s of [-1, 1]) {
          const e = s === flop ? ear.flop : ear;
          c.back(`<g transform="rotate(${s * e.tilt} ${X(s * ear.pivot[0])} ${ear.pivot[1]})">${c.ell(X(s * e.at[0]), e.at[1], e.r[0], e.r[1], b)}<ellipse cx="${X(s * e.at[0])}" cy="${e.at[1] + 2}" rx="4.6" ry="${s === flop ? 15 : 20}" fill="${inner}" opacity=".9"/></g>`);
        }
      }
      c.body(c.shape(c.sym(S.profiles.body), b));
            c.body(c.shape(c.sym(S.profiles.head), b));
      // card#12842: the lop's ears are long and swing out wide from the crown — a wide, long-eared outline where the
      // hedgehog's ring of spines narrows to its body (no wider than the pumpkin, the widest intern the stool frame holds)
      if (lop) for (const s of [-1, 1]) c.body(`<g transform="rotate(${s * ear.tilt} ${X(s * ear.pivot[0])} ${ear.pivot[1]})">${c.ell(X(s * ear.at[0]), ear.at[1], ear.r[0], ear.r[1], b)}<ellipse cx="${X(s * ear.at[0])}" cy="107" rx="5" ry="23" fill="${inner}" opacity=".75"/></g>`);
      const muzzle = featureOf(c, 'muzzle');
      for (const s of [-1, 1]) c.body(`<ellipse cx="${X(s * muzzle.at[0])}" cy="${muzzle.at[1]}" rx="${muzzle.r[0]}" ry="${muzzle.r[1]}" fill="${c.pen.paint(m)}"/>`);
      c.body(c.flat(`M50.8 106.6Q54 105.2 57.2 106.6Q55.6 110 54 110.4Q52.4 110 50.8 106.6Z`, '#e08c88'));
      const A = anchorsOf(c);
      A.hats = lop ? ['beret', 'beanie', 'straw', 'flower', 'ladybug'].filter(keepHat) : null;
      return A;
    },
  },
  owl: {
    kind: 'animal', label: 'owl-ish',
    pals: [['#b07a48', '#f0dfc4'], ['#d6a35a', '#fcf4e6'], ['#a65b3c', '#f0d8bf'], ['#8a8450', '#ece3c8'], ['#e9e2d4', '#fffaf2']],
    hats: ['beret', 'beanie', 'flower', 'ladybug', 'straw'], necks: ['scarf', 'neckerchief'], extras: ['glasses', 'satchel'],
    shape: {
      profiles: {
        body: [[0, 52], [26, 55], [40, 72], [44, 102], [44, 140], [38, 168], [24, 183], [0, 186]],
        // the pale facial disc, a patch on the body's front
        disc: [[0, 79], [13, 73], [28, 77], [33, 95], [27, 111], [13, 118], [0, 115]],
      },
      tones: { disc: 1 },
      features: [
        // card#12842: tall pointed ear tufts, a horned owl's, rising well over the crown
        { name: 'tuft', kind: 'path', side: 'pair', d: [['M', [16, 62]], ['Q', [27, 48], [32, 30]], ['Q', [36, 42], [35, 50]], ['Q', [40, 52], [40, 72]], ['Z']] },
        { name: 'wing', kind: 'path', side: 'pair', d: [['M', [36, 108]], ['C', [55, 122], [56, 162], [36, 178]], ['C', [33, 152], [30, 128], [36, 108]], ['Z']] },
        // the beak, where a mouth would be; drawn at its own width, never girth-scaled
        { name: 'beak', kind: 'path', side: 'centre', fixed: true, d: [['M', [-4.6, 103]], ['Q', [0, 100.4], [4.6, 103]], ['Q', [2, 111], [0, 113]], ['Q', [-2, 111], [-4.6, 103]], ['Z']], tone: '#e3a447' },
      ],
      face: { y: 94, es: 13.5, s: 1.22, my: null, ms: 1, beak: true }, hat: { dx: 0, y: 54, w: 28 }, neck: { y: 121, w: 40 },
      arms: null, feet: { dx: 13, talon: true, tone: '#d99a45' }, shadow: 40,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, S = c.S;
      for (const s of [-1, 1]) c.back(c.shape(pathD(featureOf(c, 'tuft').d, sideX(c, s)), b));
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      const dots = [[-14, 134, 1.6], [9, 140, 1.3], [-4, 152, 1.8], [16, 158, 1.4], [-17, 164, 1.3], [4, 170, 1.5]];
      for (const [dx, y, r] of dots) c.body(`<circle cx="${X(dx)}" cy="${y}" r="${r}" fill="${shade(b, 0.3)}" opacity=".45"/>`);
      c.body(`<path d="${c.sym(S.profiles.disc)}" fill="${c.pen.paint(m)}" stroke="${line(m)}" stroke-width=".9" opacity=".97"/>`);
      for (const s of [-1, 1]) {
        c.front(c.shape(pathD(featureOf(c, 'wing').d, sideX(c, s)), shade(b, 0.12)));
        c.front(`<path d="M${X(s * 43)} 130Q${X(s * 47)} 146 ${X(s * 43)} 162M${X(s * 38)} 134Q${X(s * 41)} 150 ${X(s * 38)} 166" stroke="${shade(b, 0.4)}" stroke-width="1" fill="none" opacity=".5" stroke-linecap="round"/>`);
      }
      c.front(`<g data-part="mouth"><path d="${pathD(featureOf(c, 'beak').d, fixedX)}" fill="${c.pen.paint('#e3a447')}" stroke="#8a5a2a" stroke-width="1" stroke-linejoin="round"/></g>`);
      return anchorsOf(c);
    },
  },
  frog: {
    kind: 'animal', label: 'frog-ish',
    pals: [['#83b46a', '#eef0c8'], ['#9aa35c', '#f1edc6'], ['#d46c48', '#f8e0c4'], ['#62a79c', '#e6f1dc'], ['#d6b24c', '#f8efcc']],
    hats: ['ladybug', 'flower', 'sprig'], necks: ['bow', 'neckerchief', 'scarf'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      profiles: {
        // card#12842: a frog SITTING — tall eye domes over a wide head, a waist, and the folded back legs bulging out low
        // on either side, so the frog's outline widens to its foot where the bell pepper's narrows to its lobes
        body: [[0, 80], [11, 76], [16, 63], [25, 57], [34, 62], [40, 78], [46, 100], [43, 124], [37, 146], [35, 168], [26, 184], [0, 186]],
      },
      features: [
        { name: 'belly', kind: 'ell', side: 'centre', at: [0, 160], r: [25, 25], tone: 1 },
        { name: 'haunch', kind: 'ell', side: 'pair', at: [37, 165], r: [16, 20] },
      ],
      // the eyes stand on the domes, so their spacing follows the girth (`build()` scales it)
      face: { y: 79, es: 24, s: 1.05, my: 101, ms: 1.6 }, hat: { dx: 0, y: 78, w: 10 }, neck: { y: 118, w: 44 },
      arms: { y: 157, dx: 40, tone: 0 }, feet: { dx: 24, rx: 13, tone: { of: 0, shade: 0.12 } }, shadow: 44, blushDx: 8,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, S = c.S;
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      const belly = featureOf(c, 'belly'), haunch = featureOf(c, 'haunch');
      c.body(`<ellipse cx="${X(belly.at[0])}" cy="${belly.at[1]}" rx="${f(belly.r[0] * c.st)}" ry="${belly.r[1]}" fill="${c.pen.paint(m)}" clip-path="${c.pen.clip(body)}" opacity=".95"/>`);
      for (const s of [-1, 1]) {
        c.body(c.ell(X(s * haunch.at[0]), haunch.at[1], haunch.r[0] * c.st, haunch.r[1], shade(b, 0.04)));
        c.body(`<path d="M${X(s * 30)} 152Q${X(s * 40)} 146 ${X(s * 47)} 156" stroke="${tint(b, 0.4)}" stroke-width="1.6" fill="none" opacity=".6" stroke-linecap="round"/>`);
      }
      if (chance(c.key, 'spots', 1, 2)) for (const [dx, y, r] of [[-37, 116, 4], [38, 122, 3.2], [-30, 136, 3], [33, 140, 3.6]]) c.body(`<circle cx="${X(dx)}" cy="${y}" r="${r}" fill="${shade(b, 0.18)}" opacity=".5"/>`);
      const A = anchorsOf(c);
      A.face = { ...S.face, es: S.face.es * c.st };
      return A;
    },
  },
  mole: {
    kind: 'animal', label: 'mole-ish',
    pals: [['#5f5452', '#8d807c'], ['#715646', '#a08672'], ['#8f7d6c', '#b8a896'], ['#b8976b', '#d8c19c'], ['#5f6272', '#8f92a0']],
    hats: ['beanie', 'beret', 'straw', 'flower', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel'],
    shape: {
      profiles: { body: [[0, 62], [20, 64], [32, 80], [38, 106], [42, 138], [40, 166], [28, 183], [0, 186]] },
      features: [
        { name: 'muzzle', kind: 'ell', side: 'centre', at: [0, 111], r: [16, 10.5], tone: 1 },
        // the pink nose, at its own size — face paint, drawn into the face (`faceDocument()`) as well as the frame
        { name: 'nose', kind: 'path', side: 'centre', fixed: true, face: true, tone: '#f0a69e', d: [['M', [-6.4, 106.4]], ['Q', [0, 103], [6.4, 106.4]], ['Q', [5, 112.6], [0, 114.4]], ['Q', [-5, 112.6], [-6.4, 106.4]], ['Z']] },
        // the digging claws, turned `tilt` degrees about their own centre
        { name: 'claw', kind: 'ell', side: 'pair', at: [37, 138], r: [10, 12], tilt: -18, tone: '#f0a69e' },
      ],
      face: { y: 98, es: 13, s: 0.82, my: 119.5, ms: 0.75 }, hat: { dx: 0, y: 63, w: 26 }, neck: { y: 125, w: 37 },
      arms: null, feet: { dx: 16, tone: '#f0a69e' }, shadow: 40,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, pink = '#f0a69e', S = c.S;
      c.body(c.shape(c.sym(S.profiles.body), b));
      const muzzle = featureOf(c, 'muzzle'), claw = featureOf(c, 'claw');
      c.body(`<ellipse cx="${X(muzzle.at[0])}" cy="${muzzle.at[1]}" rx="${muzzle.r[0]}" ry="${muzzle.r[1]}" fill="${c.pen.paint(m)}" opacity=".95"/>`);
      for (const s of [-1, 1]) c.body(`<path d="M${X(s * 11)} 110L${X(s * 25)} 106M${X(s * 11)} 113L${X(s * 25)} 115" stroke="${tint(b, 0.55)}" stroke-width=".9" stroke-linecap="round"/>`);
      c.body(`<path d="${pathD(featureOf(c, 'nose').d, fixedX)}" fill="${c.pen.paint(pink)}" stroke="${line(pink)}" stroke-width="1" stroke-linejoin="round"/><ellipse cx="52" cy="106.6" rx="2" ry="1" fill="#fff" opacity=".6"/>`);
      for (const s of [-1, 1]) {
        const cx = X(s * claw.at[0]), cy = claw.at[1];
        c.front(`<g transform="rotate(${s * claw.tilt} ${cx} ${cy})">${c.ell(cx, cy, claw.r[0], claw.r[1], pink)}<path d="M${cx - 5} 146L${cx - 5.5} 152M${cx} 148L${cx} 154.5M${cx + 5} 146L${cx + 5.5} 152" stroke="#f6ece2" stroke-width="2" stroke-linecap="round"/></g>`);
      }
      return anchorsOf(c);
    },
  },
  hedgehog: {
    kind: 'animal', label: 'hedgehog-ish',
    pals: [['#7c5a40', '#f1dcc0'], ['#b39572', '#f6e6cf'], ['#5b4636', '#eed8bb'], ['#cdb48c', '#fbf0de'], ['#6f6a66', '#efe2d0']],
    hats: ['flower', 'ladybug', 'beret', 'sprig'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      profiles: { body: [[0, 68], [24, 71], [34, 86], [36, 110], [33, 140], [31, 166], [24, 183], [0, 186]] },
      // the face and belly are the pale tone; the spines the dark one
      tones: { body: 1 },
      features: [
        // `n` spines round an arc of `arc` degrees about `at`, their roots `r` out, their tips `len` out at the sides
        // rising to `crest` over the crown (card#12842)
        { name: 'spines', kind: 'spines', side: 'centre', at: [0, 112], n: 15, arc: [-205, 25], r: 41, len: 50, crest: 68 },
        { name: 'ear', kind: 'ell', side: 'pair', at: [23, 73], r: [6.5, 6.5], tone: 1 },
        { name: 'muzzle', kind: 'ell', side: 'centre', at: [0, 111], r: [10, 7.5], tone: 1 },
        { name: 'nose', kind: 'ell', side: 'centre', at: [0, 108.5], r: [3.7, 3.7], tone: EYE },
      ],
      face: { y: 98, es: 13, s: 1, my: 118.5, ms: 0.85 }, hat: { dx: 0, y: 69, w: 22 }, neck: { y: 126, w: 31 },
      arms: { y: 150, dx: 31, tone: { of: 1, shade: 0.08 } }, feet: { dx: 14, tone: 0 }, shadow: 36,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, S = c.S, SP = featureOf(c, 'spines'), cy = SP.at[1];
      // Softer, curved spines (card#11046): each spine a rounded tip swept a little toward the back,
      // valleys and tips joined by curves — never the straight saw-tooth a zigzag polyline reads as at 4x.
      // card#12842: the crown's spines longer and pointier, a spiky crest over the face that the rabbit's soft round head
      // never has; toward the sides they shorten back to card#11046's length, so the body's width at the lap is unchanged
      const N = SP.n, a0 = SP.arc[0], a1 = SP.arc[1], at = (i) => (a0 + (a1 - a0) * i / (N * 2)) * Math.PI / 180;
      const pt = (a, r) => [54 + Math.cos(a) * r * c.st, cy + Math.sin(a) * r * 1.02];
      // how far a spine's tip stands out at angle a: SP.len at the sides, rising to CREST over the crown (a = −90°)
      const CREST = SP.crest, up = (a) => Math.max(0, Math.cos(a + Math.PI / 2) * 1.4 - 0.4);
      let spikes = `M${X(-30)} 168L${pt(at(0), SP.r).map(f).join(' ')}`;
      for (let i = 1; i < N * 2; i += 2) {
        const len = SP.len + (CREST - SP.len) * up(at(i)), tip = pt(at(i) + 0.05, len), v = pt(at(i + 1), 41.5);
        const c1 = pt(at(i - 0.55), 47.5 + (len - 50) * 0.5), c2 = pt(at(i + 0.45), 47.5 + (len - 50) * 0.5);
        spikes += `Q${c1.map(f).join(' ')} ${tip.map(f).join(' ')}Q${c2.map(f).join(' ')} ${v.map(f).join(' ')}`;
      }
      spikes += `L${X(30)} 168Z`;
      c.back(`<path d="${spikes}" fill="${c.pen.paint(b)}" stroke="${line(b)}" stroke-width="1.5" stroke-linejoin="round"/>`);
      for (let i = 1; i < N * 2; i += 2) {
        const len = SP.len + (CREST - SP.len) * up(at(i)), p0 = pt(at(i), 36), p1 = pt(at(i) + 0.03, 41 + (len - 50) * 0.4), p2 = pt(at(i) + 0.04, len - 4.5);
        c.back(`<path d="M${p0.map(f).join(' ')}Q${p1.map(f).join(' ')} ${p2.map(f).join(' ')}" stroke="${tint(b, 0.35)}" stroke-width="1.2" fill="none" stroke-linecap="round" opacity=".55"/>`);
      }
      const ear = featureOf(c, 'ear'), muzzle = featureOf(c, 'muzzle'), nose = featureOf(c, 'nose');
      for (const s of [-1, 1]) c.back(c.ell(X(s * ear.at[0]), ear.at[1], ear.r[0], ear.r[1], m));
      c.body(c.shape(c.sym(S.profiles.body), m));
      c.body(`<ellipse cx="${X(muzzle.at[0])}" cy="${muzzle.at[1]}" rx="${muzzle.r[0]}" ry="${muzzle.r[1]}" fill="${c.pen.paint(tint(m, 0.4))}"/>`);
      c.body(`<circle cx="${X(nose.at[0])}" cy="${nose.at[1]}" r="${nose.r[0]}" fill="${EYE}"/><circle cx="52.8" cy="107.4" r="1.1" fill="${GLINT}" opacity=".8"/>`);
      return anchorsOf(c);
    },
  },
  otter: {
    kind: 'animal', label: 'otter-ish',
    pals: [['#8a6448', '#ecd9bf'], ['#b08e6a', '#f4e6d2'], ['#5e4a3e', '#d9c4a6'], ['#7e7468', '#e6ddcf'], ['#9b5e3c', '#f0dcc2']],
    hats: ['beanie', 'beret', 'straw', 'flower', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      profiles: { body: [[0, 52], [20, 54], [30, 66], [33, 88], [30, 112], [30, 140], [33, 164], [27, 183], [0, 186]] },
      features: [
        { name: 'ear', kind: 'ell', side: 'pair', at: [26, 63], r: [6.5, 6.5] },
        { name: 'muzzle', kind: 'ell', side: 'centre', at: [0, 101], r: [26, 15.5], tone: 1 },
        { name: 'belly', kind: 'ell', side: 'centre', at: [0, 152], r: [19, 30], tone: 1 },
      ],
      // the otter's paws clasp at its chest, a fixed reach either side of the centre line
      face: { y: 84, es: 13, s: 1, my: 103, ms: 0.85 }, hat: { dx: 0, y: 53, w: 24 }, neck: { y: 113, w: 30 },
      arms: { y: 126, dx: 7, fixed: true, clasp: true, tone: { of: 0, shade: 0.05 } }, feet: { dx: 14, tone: { of: 0, shade: 0.25 } }, shadow: 34,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, S = c.S;
      const ear = featureOf(c, 'ear'), muzzle = featureOf(c, 'muzzle'), belly = featureOf(c, 'belly');
      for (const s of [-1, 1]) { c.back(c.ell(X(s * ear.at[0]), ear.at[1], ear.r[0], ear.r[1], b)); c.back(`<circle cx="${X(s * ear.at[0])}" cy="64" r="3" fill="${shade(b, 0.3)}"/>`); }
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      const clip = c.pen.clip(body);
      c.body(`<ellipse cx="${X(muzzle.at[0])}" cy="${muzzle.at[1]}" rx="${f(muzzle.r[0] * c.st)}" ry="${muzzle.r[1]}" fill="${c.pen.paint(m)}" clip-path="${clip}"/>`);
      c.body(`<ellipse cx="${X(belly.at[0])}" cy="${belly.at[1]}" rx="${f(belly.r[0] * c.st)}" ry="${belly.r[1]}" fill="${c.pen.paint(m)}" clip-path="${clip}" opacity=".92"/>`);
      for (const s of [-1, 1]) c.body(`<path d="M${X(s * 10)} 98L${X(s * 24)} 95M${X(s * 10)} 101L${X(s * 24)} 102" stroke="${shade(m, 0.35)}" stroke-width=".85" stroke-linecap="round" opacity=".7"/>`);
      c.body(c.flat(`M48.6 93.5Q54 91 59.4 93.5Q57.6 98.6 54 99Q50.4 98.6 48.6 93.5Z`, EYE));
      c.body(`<ellipse cx="52.4" cy="93.2" rx="1.6" ry=".7" fill="${GLINT}" opacity=".7"/>`);
      return anchorsOf(c);
    },
  },
  radish: {
    kind: 'vegetable', label: 'radish',
    pals: [['#d4485a'], ['#e57b97'], ['#8f4c8c'], ['#c8443c'], ['#e9d6d2']],
    hats: ['ladybug', 'flower'], necks: ['bow'], extras: ['glasses'],
    shape: {
      profiles: { body: [[0, 72], [24, 74], [40, 88], [44, 108], [40, 132], [28, 154], [12, 170], [0, 176]] },
      features: [
        // the leaves fan from `at`, each [angle, length, width]; the key's `leaf4` draw adds `more`
        { name: 'leaf', kind: 'leaf', side: 'centre', at: [0, 76], fan: [[-32, 46, 13], [3, 56, 14], [34, 46, 12]], more: [[-12, 40, 10]], tone: 'green' },
        { name: 'root', kind: 'stroke', side: 'centre', fixed: true, width: 2.2, d: [['M', [0, 174]], ['Q', [1, 186], [9, 187.5]], ['Q', [13, 188], [15, 185]]], tone: '#f4e8e2' },
      ],
      face: { y: 104, es: 15, s: 1.05, my: 119.5, ms: 0.95 }, hat: { dx: 0, y: 74, w: 22 }, neck: { y: 76, w: 9, fixed: true },
      arms: { y: 128, dx: 42, small: true, tone: 0 }, feet: { dx: 9, rx: 5, tone: '#f4e8e2' }, shadow: 30,
    },
    build(c) {
      const [b] = c.P, X = c.X, g = pick(c.key, 'green', GREENS), root = '#f4e8e2', S = c.S;
      const leaf = featureOf(c, 'leaf');
      const lf = [...leaf.fan];
      if (chance(c.key, 'leaf4', 1, 2)) lf.push(...leaf.more);
      for (const [a, l, w] of lf) c.back(c.leaf(X(leaf.at[0]), leaf.at[1], a, l, w, g));
      c.body(`<path d="${pathD(featureOf(c, 'root').d, fixedX)}" stroke="${root}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`);
      const bulb = c.sym(S.profiles.body);
      c.body(c.shape(bulb, b));
      c.body(`<ellipse cx="54" cy="176" rx="34" ry="36" fill="${c.pen.soft(root, 0.95)}" clip-path="${c.pen.clip(bulb)}"/>`);
      return anchorsOf(c);
    },
  },
  turnip: {
    kind: 'vegetable', label: 'turnip',
    pals: [['#9a5c9e', '#f4ede4'], ['#d7849a', '#f6efe6'], ['#d9b96a', '#f6efdd'], ['#c45a5a', '#f6ede6'], ['#7d6aa8', '#f3eef0']],
    hats: ['ladybug', 'flower'], necks: ['bow'], extras: ['glasses'],
    shape: {
      profiles: { body: [[0, 76], [30, 78], [46, 94], [48, 116], [42, 140], [28, 160], [12, 172], [0, 176]] },
      // the pale root, its shoulders washed in the colourway's colour
      tones: { body: 1 },
      features: [
        { name: 'leaf', kind: 'leaf', side: 'centre', at: [0, 80], fan: [[-44, 42, 15], [-14, 54, 16], [14, 52, 16], [44, 42, 14]], tone: 'green' },
        { name: 'root', kind: 'stroke', side: 'centre', fixed: true, width: 2.2, d: [['M', [0, 174]], ['Q', [-1, 185], [-9, 187.5]], ['Q', [-13, 188], [-15, 185]]], tone: 1 },
      ],
      face: { y: 108, es: 16, s: 1.05, my: 123, ms: 1 }, hat: { dx: 0, y: 78, w: 22 }, neck: { y: 80, w: 9, fixed: true },
      arms: { y: 132, dx: 45, small: true, tone: 1 }, feet: { dx: 9, rx: 5, tone: 1 }, shadow: 32,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, g = pick(c.key, 'green', GREENS), S = c.S;
      const leaf = featureOf(c, 'leaf');
      for (const [a, l, w] of leaf.fan) c.back(c.leaf(X(leaf.at[0]), leaf.at[1], a, l, w, shade(g, 0.08)));
      c.body(`<path d="${pathD(featureOf(c, 'root').d, fixedX)}" stroke="${m}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`);
      const bulb = c.sym(S.profiles.body);
      c.body(c.shape(bulb, m));
      c.body(`<rect x="0" y="70" width="108" height="56" fill="${c.pen.vfade(b, 0.35, 1)}" clip-path="${c.pen.clip(bulb)}"/>`);
      c.body(`<path d="${bulb}" fill="none" stroke="${line(b)}" stroke-width="1.6" opacity=".35"/>`);
      return anchorsOf(c);
    },
  },
  mushroom: {
    kind: 'vegetable', label: 'mushroom',
    pals: [['#9a5a36'], ['#c79a62'], ['#b5482f'], ['#6b4630'], ['#d9a441']],
    hats: ['ladybug', 'flower', 'sprig'], necks: ['scarf', 'bow', 'neckerchief'], extras: ['glasses', 'satchel', 'mug', 'book'],
    variant(key) { return pick(key, 'cap', ['dome', 'wide', 'bell']); },
    shape: {
      // the stem; the cap is the colourway's
      profiles: { body: [[0, 80], [22, 82], [27, 100], [29, 128], [33, 160], [30, 182], [0, 186]] },
      tones: { body: '#f1e2c8' },
      features: [
        // each variant's cap, its `top` the crown the hat sits on
        { name: 'cap', variant: 'dome', kind: 'path', side: 'centre', top: 31, d: [['M', [-48, 87]], ['C', [-52, 54], [-30, 30], [0, 30]], ['C', [30, 30], [52, 54], [48, 87]], ['C', [30, 95], [-30, 95], [-48, 87]], ['Z']] },
        { name: 'cap', variant: 'wide', kind: 'path', side: 'centre', top: 45, d: [['M', [-52, 84]], ['C', [-51, 60], [-28, 44], [0, 44]], ['C', [28, 44], [51, 60], [52, 84]], ['C', [32, 93], [-32, 93], [-52, 84]], ['Z']] },
        { name: 'cap', variant: 'bell', kind: 'path', side: 'centre', top: 21, d: [['M', [-41, 89]], ['C', [-43, 60], [-22, 22], [0, 20]], ['C', [22, 22], [43, 60], [41, 89]], ['C', [26, 96], [-26, 96], [-41, 89]], ['Z']] },
      ],
      face: { y: 110, es: 12.5, s: 0.98, my: 123.5, ms: 0.85 }, hat: { dx: 0, y: 31, w: 26 }, neck: { y: 98, w: 27 },
      arms: { y: 140, dx: 30, tone: '#f1e2c8' }, feet: { dx: 14, tone: { of: '#f1e2c8', shade: 0.2 } }, shadow: 34,
    },
    build(c) {
      const [b] = c.P, X = c.X, stem = '#f1e2c8', S = c.S;
      c.body(c.shape(c.sym(S.profiles.body), stem));
      c.body(`<ellipse cx="54" cy="92" rx="${f(36 * c.st)}" ry="7" fill="${shade(stem, 0.3)}"/>`);
      for (let i = -4; i <= 4; i++) c.body(`<path d="M${X(i * 3)} 88L${X(i * 8)} 97" stroke="${shade(stem, 0.45)}" stroke-width=".8" opacity=".6"/>`);
      const cap = featureOf(c, 'cap');
      c.body(c.shape(pathD(cap.d, X), b));
      if (b !== '#b5482f' && chance(c.key, 'speckle', 1, 2)) for (const [dx, y, r] of [[-26, 66, 3], [-6, 52, 2.4], [18, 60, 3.2], [32, 76, 2.2], [-38, 80, 2]]) c.body(`<circle cx="${X(dx)}" cy="${y + (cap.top - 30) * 0.6}" r="${r}" fill="${tint(b, 0.6)}" opacity=".75"/>`);
      const A = anchorsOf(c);
      A.hat.y = cap.top;
      return A;
    },
  },
  peapod: {
    kind: 'vegetable', label: 'pea-pod',
    pals: [['#8cbf5a', '#b8dc7a'], ['#5f9a48', '#9ccc6a'], ['#d9c45a', '#ece08a'], ['#8a5a96', '#9fc86c']],
    hats: ['ladybug', 'flower'], necks: ['scarf', 'bow', 'neckerchief'], extras: ['glasses', 'satchel'],
    shape: {
      profiles: { body: [[0, 36], [14, 40], [24, 58], [29, 84], [30, 112], [29, 140], [27, 162], [18, 180], [0, 186]] },
      features: [
        { name: 'tendril', kind: 'stroke', side: 'centre', fixed: true, width: 1.8, d: [['M', [0, 40]], ['L', [1, 28]], ['C', [3, 18], [13, 18], [11, 27]], ['C', [9.5, 33], [2, 31], [5, 23]]], tone: GREENS[0] },
        // the three peas showing in the open slit
        { name: 'pea', kind: 'ell', side: 'centre', at: [0, 141], r: [7, 7], tone: 1 },
        { name: 'pea', kind: 'ell', side: 'centre', at: [0, 156], r: [7, 7], tone: 1 },
        { name: 'pea', kind: 'ell', side: 'centre', at: [0, 170], r: [6, 6], tone: 1 },
        { name: 'leaf', kind: 'leaf', side: 'centre', at: [0, 40], fan: [[-75, 13, 5], [-38, 13, 5], [0, 13, 5], [38, 13, 5], [75, 13, 5]], tone: GREENS[2] },
      ],
      face: { y: 88, es: 12, s: 0.98, my: 102, ms: 0.85 }, hat: { dx: 0, y: 36, w: 14 }, neck: { y: 111, w: 30 },
      arms: { y: 118, dx: 30, small: true, tone: 0 }, feet: { dx: 11, rx: 6, tone: { of: 0, shade: 0.18 } }, shadow: 28,
    },
    build(c) {
      const [b, pea] = c.P, X = c.X, S = c.S;
      c.back(`<path d="${pathD(featureOf(c, 'tendril').d, fixedX)}" stroke="${shade(GREENS[0], 0.15)}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`);
      const pod = c.sym(S.profiles.body);
      c.body(c.shape(pod, b));
      const slit = `M54 128C${X(17)} 140 ${X(17)} 168 54 181C${X(-17)} 168 ${X(-17)} 140 54 128Z`;
      c.body(`<path d="${slit}" fill="${shade(b, 0.4)}"/>`);
      for (const p of S.features.filter((ft) => ft.name === 'pea')) c.body(`<circle cx="${X(p.at[0])}" cy="${p.at[1]}" r="${p.r[0]}" fill="${c.pen.paint(pea)}" stroke="${line(pea)}" stroke-width="1" clip-path="${c.pen.clip(slit)}"/>`);
      c.body(`<path d="M${X(-1.5)} 44Q${X(-7)} 90 ${X(-2)} 126" stroke="${shade(b, 0.3)}" stroke-width="1.1" fill="none" opacity=".5"/>`);
      const leaf = featureOf(c, 'leaf');
      for (const [a, l, w] of leaf.fan) c.body(c.leaf(X(leaf.at[0]), leaf.at[1], a, l, w, GREENS[2]));
      return anchorsOf(c);
    },
  },
  carrot: {
    kind: 'vegetable', label: 'carrot',
    pals: [['#e8873a'], ['#8a4a7a'], ['#e8bf4a'], ['#d0573a'], ['#f0a64a']],
    hats: ['ladybug', 'flower'], necks: ['scarf', 'bow', 'neckerchief'], extras: ['glasses', 'satchel'],
    shape: {
      profiles: { body: [[0, 56], [24, 58], [36, 70], [38, 92], [33, 122], [25, 150], [15, 170], [0, 186]] },
      features: [
        // the feathery fronds fan from `at`, each [angle, length]
        { name: 'frond', kind: 'frond', side: 'centre', at: [0, 60], fan: [[-34, 44], [-8, 52], [18, 50], [40, 40]], tone: 'green' },
      ],
      face: { y: 88, es: 14, s: 1, my: 103.5, ms: 0.9 }, hat: { dx: 0, y: 57, w: 24 }, neck: { y: 109, w: 34 },
      arms: { y: 116, dx: 35, small: true, tone: 0 }, feet: { dx: 11, rx: 6, tone: { of: 0, shade: 0.2 } }, shadow: 26,
    },
    build(c) {
      const [b] = c.P, X = c.X, g = pick(c.key, 'green', GREENS), S = c.S;
      const frond = featureOf(c, 'frond');
      for (const [a, len] of frond.fan) {
        let s = `<g transform="translate(${X(frond.at[0])} ${frond.at[1]}) rotate(${a})"><path d="M0 0Q2 ${-len * 0.5} 0 ${-len}" stroke="${shade(g, 0.15)}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
        for (let k = 1; k <= 4; k++) { const y = -len * (0.25 + k * 0.17); s += `<ellipse cx="-4.5" cy="${f(y)}" rx="2.6" ry="5.4" transform="rotate(-38 -4.5 ${f(y)})" fill="${c.pen.paint(g)}"/><ellipse cx="4.5" cy="${f(y)}" rx="2.6" ry="5.4" transform="rotate(38 4.5 ${f(y)})" fill="${c.pen.paint(g)}"/>`; }
        c.back(s + `<ellipse cx="0" cy="${-len}" rx="2.6" ry="5" fill="${c.pen.paint(g)}"/></g>`);
      }
      const prof = S.profiles.body;
      c.body(c.shape(c.sym(prof), b));
      const half = (y) => { for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) { const [d0, y0] = prof[i - 1], [d1, y1] = prof[i]; return d0 + (d1 - d0) * (y - y0) / (y1 - y0); } return 0; };
      for (const [y, s] of [[96, -1], [116, 1], [136, -1], [154, 1], [128, -1]]) { const w = half(y) * c.st; c.body(`<path d="M${f(54 + s * (w - 0.5))} ${y}Q${f(54 + s * (w - 6))} ${y + 2.2} ${f(54 + s * (w - 11))} ${y + 1}" stroke="${shade(b, 0.3)}" stroke-width="1.2" fill="none" stroke-linecap="round" opacity=".6"/>`); }
      return anchorsOf(c);
    },
  },
  eggplant: {
    kind: 'vegetable', label: 'eggplant',
    pals: [['#5e3b6e'], ['#7a4a8c'], ['#b593c4', 'stripe'], ['#efe8e0'], ['#86a85a']],
    hats: ['ladybug', 'flower'], necks: ['bow', 'scarf'], extras: ['glasses', 'satchel', 'book'],
    shape: {
      profiles: { body: [[0, 50], [14, 52], [22, 66], [28, 90], [38, 124], [43, 152], [37, 175], [21, 185], [0, 186]] },
      features: [
        { name: 'stem', kind: 'stroke', side: 'centre', fixed: true, width: 5, d: [['M', [0, 52]], ['L', [2, 35]]], tone: '#6f9a4e' },
        { name: 'leaf', kind: 'leaf', side: 'centre', at: [0, 50], fan: [[128, 17, 7.5], [156, 17, 7.5], [180, 20, 7.5], [204, 17, 7.5], [232, 17, 7.5]], tone: '#6f9a4e' },
        { name: 'calyx', kind: 'ell', side: 'centre', at: [0, 50], r: [13, 5.5], tone: '#6f9a4e' },
      ],
      face: { y: 104, es: 15, s: 1.02, my: 119, ms: 0.95 }, hat: { dx: 0, y: 45, w: 12 }, neck: { y: 76, w: 24 },
      arms: { y: 140, dx: 41, small: true, tone: 0 }, feet: { dx: 16, tone: { of: 0, shade: 0.2 } }, shadow: 38,
    },
    build(c) {
      const [b, stripe] = c.P, X = c.X, cal = '#6f9a4e', S = c.S;
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      if (stripe) for (const dx of [-26, -9, 9, 26]) c.body(`<path d="M${X(dx * 0.4)} 56Q${X(dx * 1.3)} 120 ${X(dx * 0.6)} 186" stroke="${tint(b, 0.7)}" stroke-width="4" fill="none" opacity=".65" clip-path="${c.pen.clip(body)}"/>`);
      c.body(`<path d="M${X(-26)} 108Q${X(-33)} 134 ${X(-27)} 160" stroke="#fff" stroke-width="3.6" fill="none" opacity=".3" stroke-linecap="round"/>`);
      c.body(`<path d="${pathD(featureOf(c, 'stem').d, fixedX)}" stroke="${shade(cal, 0.25)}" stroke-width="5" stroke-linecap="round"/>`);
      const leaf = featureOf(c, 'leaf'), calyx = featureOf(c, 'calyx');
      for (const [a, l, w] of leaf.fan) c.body(c.leaf(X(leaf.at[0]), leaf.at[1], a, l, w, cal));
      c.body(c.ell(X(calyx.at[0]), calyx.at[1], calyx.r[0], calyx.r[1], cal));
      return anchorsOf(c);
    },
  },
  pumpkin: {
    kind: 'vegetable', label: 'pumpkin',
    // A traditional Halloween pumpkin (the operator's rulings of 2026-11-02, card#12795): jack-o'-lantern orange, bright
    // through deep, in every colourway, darker than every orange, yellow and red carrot colourway by CIELAB L*, far more
    // saturated than any hedgehog colour and apart from every bell pepper colourway by CIEDE2000; and a wide, squat body of
    // deep ribbed lobes under a green, curly stem, apart from the pepper and the hedgehog by outline. The selftest's
    // section 2b holds the colours and its outline leg the shape.
    pals: [['#cc5800'], ['#c45200'], ['#ba4a00'], ['#c85600', 'stripe'], ['#b04400']],
    hats: ['ladybug', 'flower', 'sprig'], necks: [], extras: ['glasses', 'mug', 'book'],
    shape: {
      features: [
        // the lobes, back to front, each [dx, y, rx, ry, how much darker]: the outer pair turned away, the inner pair, the
        // front lobe; each lobe's own outline and its own light are the deep ribs between them
        { name: 'lobes', kind: 'lobes', side: 'centre', lobes: [[-33, 143, 21, 40, 0.16], [33, 143, 21, 40, 0.16], [-18, 141, 22, 44, 0.07], [18, 141, 22, 44, 0.07], [0, 142, 20, 44, 0]] },
        // the stem in the top's hollow, leaning aside, and its curling tendril, at their own size
        { name: 'stem', kind: 'path', side: 'centre', fixed: true, d: [['M', [-4, 102]], ['C', [-5, 91], [0, 83], [6, 79]], ['L', [9.5, 83.5]], ['C', [5, 86], [3, 93], [3.5, 102]], ['Z']], tone: PUMPKIN_STEM },
        { name: 'tendril', kind: 'stroke', side: 'centre', fixed: true, width: 1.7, d: [['M', [5.5, 89]], ['C', [14, 84], [22, 89], [18.5, 95]], ['C', [15.5, 99.5], [10.5, 95.5], [13.5, 92.5]]], tone: GREENS[2] },
        { name: 'leaf', kind: 'leaf', side: 'centre', fixed: true, at: [-5, 100], fan: [[-62, 18, 8]], tone: GREENS[1] },
      ],
      face: { y: 124, es: 18, s: 1.05, my: 139, ms: 1 }, hat: { x: 37, y: 99, w: 18 }, neck: null,
      arms: { y: 152, dx: 52, small: true, tone: 0 }, feet: { dx: 24, tone: { of: 0, shade: 0.25 } }, shadow: 54,
    },
    build(c) {
      const [b, stripe] = c.P, X = c.X;
      for (const [dx, cy, rx, ry, dark] of featureOf(c, 'lobes').lobes) {
        const col = shade(b, dark);
        c.body(c.ell(X(dx), cy, rx * c.st, ry, col));
        if (stripe) c.body(`<path d="M${X(dx)} ${cy - ry + 6}C${X(dx - rx * 0.18)} ${f(cy - ry * 0.3)} ${X(dx - rx * 0.18)} ${f(cy + ry * 0.3)} ${X(dx)} ${cy + ry - 6}" stroke="${tint(col, 0.55)}" stroke-width="3.4" fill="none" opacity=".65" stroke-linecap="round"/>`);
      }
      c.body(c.shape(pathD(featureOf(c, 'stem').d, fixedX), PUMPKIN_STEM));
      c.body(`<path d="${pathD(featureOf(c, 'tendril').d, fixedX)}" stroke="${GREENS[2]}" stroke-width="1.7" fill="none" stroke-linecap="round"/>`);
      const leaf = featureOf(c, 'leaf');
      if (chance(c.key, 'pleaf', 1, 2)) for (const [a, l, w] of leaf.fan) c.body(c.leaf(fixedX(leaf.at[0]), leaf.at[1], a, l, w, GREENS[1]));
      return anchorsOf(c);
    },
  },
  potato: {
    kind: 'vegetable', label: 'potato',
    pals: [['#b4875a'], ['#d6b072'], ['#b8644e'], ['#7a5468'], ['#cfa774']],
    hats: ['beret', 'beanie', 'straw', 'flower', 'ladybug'], necks: ['scarf', 'bow', 'neckerchief'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      features: [
        // one lumpy oval: `n` points round the ellipse at `at`, radii `r`, each pushed out or in by up to four `lump`s by
        // the key's own draw
        { name: 'body', kind: 'lumps', side: 'centre', at: [0, 124], r: [38, 59], n: 10, lump: 0.013 },
      ],
      face: { y: 106, es: 15, s: 1, my: 121, ms: 0.95 }, hat: { dx: 0, y: 66, w: 30 }, neck: { y: 128, w: 38 },
      arms: { y: 140, dx: 39, tone: 0 }, feet: { dx: 16, tone: { of: 0, shade: 0.2 } }, shadow: 38,
    },
    build(c) {
      const [b] = c.P, L = featureOf(c, 'body'), N = L.n, pts = [];
      for (let i = 0; i < N; i++) {
        const a = -Math.PI / 2 + i * 2 * Math.PI / N, k = 1 + ((draw(c.key, 'lump' + i) % 9) - 4) * L.lump;
        pts.push([54 + Math.cos(a) * L.r[0] * c.st * k, Math.min(185, L.at[1] + Math.sin(a) * L.r[1] * (i === 0 ? 1 : k))]);
      }
      c.body(c.shape(smooth(pts), b));
      const spots = [[-26, 148], [22, 158], [28, 84], [-30, 96], [8, 170], [-14, 166]];
      for (let i = 0; i < 6; i++) if (draw(c.key, 'dimple' + i) % 2) { const [dx, y] = spots[i]; c.body(`<path d="M${c.X(dx) - 2.4} ${y}Q${c.X(dx)} ${y + 2.4} ${c.X(dx) + 2.4} ${y}" stroke="${shade(b, 0.35)}" stroke-width="1.1" fill="none" stroke-linecap="round" opacity=".7"/>`); }
      if (chance(c.key, 'sprout', 1, 3)) { c.back(`<path d="M62 70Q63 62 66 58" stroke="#8a6a8a" stroke-width="1.6" fill="none" stroke-linecap="round"/>`); c.back(c.leaf(66, 59, 40, 9, 4, '#9ab062')); c.back(c.leaf(65.5, 60, -30, 7, 3.5, '#9ab062')); }
      return anchorsOf(c);
    },
  },
  // ---- card#12212: four more animals and four more vegetables, drawn to the approved look and appended to the list ----
  // `added` names the card that drew a species after the approved sheet. It is a provenance label the character sheet
  // reads for its NEW mark (`tools/characters/sheet.browser.mjs`); nothing in the draw reads it — every key draws its
  // species by the one `pick` over the whole list (the operator's ruling of 2026-10-22, FLOOR.md § 10.4's growth bullet).
  penguin: {
    kind: 'animal', label: 'penguin-ish', added: 'card#12212',
    pals: [['#3e4a5c', '#f6f1e6'], ['#2d3a4f', '#fbf5ea'], ['#55657a', '#f4f0e8'], ['#5a4a44', '#f5ecdf'], ['#3f6b72', '#eef4ee']],
    hats: ['beanie', 'beret', 'straw', 'flower', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      profiles: { body: [[0, 50], [22, 53], [35, 72], [42, 104], [44, 140], [39, 170], [25, 184], [0, 186]] },
      features: [
        // the pale front, one tall oval from the chest to the feet, and the two face patches meeting over the beak
        { name: 'belly', kind: 'ell', side: 'centre', at: [0, 144], r: [29, 42], tone: 1 },
        { name: 'mask', kind: 'ell', side: 'pair', at: [14, 93], r: [14, 16], tone: 1 },
        // a little tuft at the crown, and the beak pointing down between the eyes
        { name: 'tuft', kind: 'stroke', side: 'centre', width: 1.6, d: [['M', [-4, 52]], ['Q', [-1, 42], [3, 45]], ['Q', [5, 38], [8, 46]]] },
        { name: 'beak', kind: 'path', side: 'centre', d: [['M', [-5.5, 104]], ['Q', [0, 101.5], [5.5, 104]], ['Q', [3, 113], [0, 115]], ['Q', [-3, 113], [-5.5, 104]], ['Z']], tone: '#e8a04a' },
      ],
      face: { y: 94, es: 14, s: 1.05, my: null, ms: 1, beak: true }, hat: { dx: 0, y: 51, w: 24 }, neck: { y: 118, w: 42 },
      arms: { y: 136, dx: 41, tone: { of: 0, shade: 0.08 } }, feet: { dx: 15, rx: 10, tone: '#e3a24f' }, shadow: 40,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, beak = '#e8a04a', S = c.S;
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      const clip = c.pen.clip(body);
      const belly = featureOf(c, 'belly'), mask = featureOf(c, 'mask');
      c.body(`<ellipse cx="${X(belly.at[0])}" cy="${belly.at[1]}" rx="${f(belly.r[0] * c.st)}" ry="${belly.r[1]}" fill="${c.pen.paint(m)}" clip-path="${clip}"/>`);
      for (const s of [-1, 1]) c.body(`<ellipse cx="${X(s * mask.at[0])}" cy="${mask.at[1]}" rx="${f(mask.r[0] * c.st)}" ry="${mask.r[1]}" fill="${c.pen.paint(m)}" clip-path="${clip}"/>`);
      c.body(`<path d="${pathD(featureOf(c, 'tuft').d, X)}" stroke="${line(b)}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`);
      c.front(`<g data-part="mouth"><path d="${pathD(featureOf(c, 'beak').d, X)}" fill="${c.pen.paint(beak)}" stroke="${line(beak)}" stroke-width="1" stroke-linejoin="round"/><ellipse cx="52.4" cy="105.2" rx="1.6" ry=".7" fill="#fff" opacity=".55"/></g>`);
      return anchorsOf(c);
    },
  },
  snail: {
    kind: 'animal', label: 'snail-ish', added: 'card#12212',
    pals: [['#c98a5a', '#f3dfc4'], ['#9a6b8f', '#efe0e6'], ['#7f9f6a', '#e9efd6'], ['#d9a05a', '#f8ecd6'], ['#6f7fa6', '#e6e8f0']],
    hats: ['beret', 'flower', 'ladybug', 'straw'], necks: ['bow', 'neckerchief', 'scarf'], extras: ['glasses', 'book', 'mug'],
    shape: {
      // the soft body, head and foot in one, in the pale tone; the shell is the colourway's colour
      profiles: { body: [[0, 88], [18, 90], [24, 112], [26, 138], [32, 162], [40, 182], [0, 186]] },
      tones: { body: 1 },
      features: [
        // the shell, behind and over one shoulder — the shoulder AWAY from the key's side, which is the side the sleeper
        // rolls toward, so the shell swings in and not out of the frame
        { name: 'shell', kind: 'ell', side: 'away', at: [16, 112], r: [24, 24] },
        // the feelers, two soft stalks from the crown, each with a bulb
        { name: 'feeler', kind: 'stroke', side: 'pair', width: 2.6, d: [['M', [8, 92]], ['Q', [11, 78], [14, 68]]], tone: 1 },
        { name: 'bulb', kind: 'ell', side: 'pair', at: [14.5, 66], r: [4.2, 4.2], tone: 1 },
      ],
      // card#12502: the face (eyes and mouth together) sits 1.1 units above its approved 106 / 119 — the least lift that
      // takes the snail off the standard laptop's binding row, so the lid's top rises to where the next species binds it
      // (the seat's ruling of 2026-10-28, reversible; tools/characters/selftest.mjs § 6b prints the binding drawing)
      face: { y: 104.9, es: 12, s: 1, my: 117.9, ms: 0.85 }, hat: { dx: 0, y: 89, w: 18 }, neck: { y: 130, w: 27 },
      arms: { y: 150, dx: 28, small: true, tone: 1 }, feet: null, shadow: 44,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, t = -c.side, S = c.S;
      // a round shell with its spiral drawn in its own shadow
      const shell = featureOf(c, 'shell'), sx = X(t * shell.at[0]), sy = shell.at[1], R = shell.r[1];
      c.back(`<ellipse cx="${f(sx)}" cy="${sy}" rx="${f(shell.r[0] * c.st)}" ry="${R}" fill="${c.pen.paint(b)}" stroke="${line(b)}" stroke-width="1.6"/>`);
      const turns = 2.3, pts = [];
      for (let i = 0; i <= 48; i++) { const a = i / 48 * turns * 2 * Math.PI, r = (R - 4) * (1 - i / 48) ** 0.8; pts.push([sx + Math.cos(a + 0.6) * r * c.st * t, sy + 2 + Math.sin(a + 0.6) * r]); }
      c.back(`<path d="${curve(pts)}" stroke="${shade(b, 0.45)}" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".8"/>`);
      c.back(`<ellipse cx="${f(sx - 7 * c.st)}" cy="${sy - 9}" rx="${f(5.5 * c.st)}" ry="4" fill="${tint(b, 0.55)}" opacity=".6" transform="rotate(-30 ${f(sx - 7 * c.st)} ${sy - 9})"/>`);
      const feeler = featureOf(c, 'feeler'), bulb = featureOf(c, 'bulb');
      for (const s of [-1, 1]) c.back(`<path d="${pathD(feeler.d, sideX(c, s))}" stroke="${line(m)}" stroke-width="2.6" fill="none" stroke-linecap="round"/><circle cx="${X(s * bulb.at[0])}" cy="${bulb.at[1]}" r="${bulb.r[0]}" fill="${c.pen.paint(m)}" stroke="${line(m)}" stroke-width="1.2"/>`);
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, m));
      c.body(`<ellipse cx="54" cy="168" rx="${f(38 * c.st)}" ry="14" fill="${shade(m, 0.16)}" clip-path="${c.pen.clip(body)}" opacity=".6"/>`);
      return anchorsOf(c);
    },
  },
  sheep: {
    kind: 'animal', label: 'sheep-ish', added: 'card#12212',
    pals: [['#f4ecdc', '#7a5f55'], ['#fbf4e8', '#b07a4a'], ['#f2dfd6', '#8c6f78'], ['#e5dcea', '#6f7488'], ['#e9dfc8', '#5e4b45']],
    hats: ['beret', 'beanie', 'straw', 'flower', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      features: [
        // ears out to the sides, behind the face, turned `tilt` degrees about their own centre
        { name: 'ear', kind: 'ell', side: 'pair', at: [25, 96], r: [11, 6], tilt: 22, tone: 1 },
        // the fleece: one scalloped cloud, body and crown in one
        { name: 'body', kind: 'scallop', side: 'centre', at: [0, 134], r: [37, 47], n: 16, bulge: 6 },
        // the face, an oval set into the fleece, with the fleece's forelock over the brow
        { name: 'face', kind: 'ell', side: 'centre', at: [0, 104], r: [19, 23], tone: 1 },
        { name: 'forelock', kind: 'scallop', side: 'centre', at: [0, 80], r: [20, 9], n: 7, bulge: 4.5 },
      ],
      face: { y: 104, es: 11, s: 0.95, my: 123, ms: 0.75 }, hat: { dx: 0, y: 72, w: 20 }, neck: { y: 128, w: 32 },
      arms: { y: 152, dx: 34, small: true, tone: 1 }, feet: { dx: 14, tone: 1 }, shadow: 42,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, nose = '#d98c8c';
      const ear = featureOf(c, 'ear'), fleece = featureOf(c, 'body'), face = featureOf(c, 'face'), lock = featureOf(c, 'forelock');
      for (const s of [-1, 1]) c.back(`<g transform="rotate(${s * ear.tilt} ${X(s * ear.at[0])} ${ear.at[1]})">${c.ell(X(s * ear.at[0]), ear.at[1], ear.r[0], ear.r[1], m)}</g>`);
      c.body(c.shape(scallop(X(fleece.at[0]), fleece.at[1], fleece.r[0] * c.st, fleece.r[1], fleece.n, fleece.bulge), b));
      c.body(c.ell(X(face.at[0]), face.at[1], face.r[0] * c.st, face.r[1], m));
      c.body(c.shape(scallop(X(lock.at[0]), lock.at[1], lock.r[0] * c.st, lock.r[1], lock.n, lock.bulge), b));
      c.body(`<path d="M50.6 118Q54 116 57.4 118Q56 122.4 54 123Q52 122.4 50.6 118Z" fill="${c.pen.paint(nose)}" stroke="${line(nose)}" stroke-width=".9" stroke-linejoin="round"/>`);
      return anchorsOf(c);
    },
  },
  deer: {
    kind: 'animal', label: 'deer-ish', added: 'card#12212',
    pals: [['#c48a5a', '#f6e8d2'], ['#a86b48', '#f3e2cc'], ['#8f7a66', '#efe4d6'], ['#d9a86a', '#fbf1de'], ['#b89a86', '#f6ebe3']],
    hats: ['flower', 'ladybug', 'beret', 'straw'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      profiles: {
        body: [[0, 116], [20, 121], [28, 142], [31, 164], [26, 182], [0, 185]],
        head: [[0, 66], [18, 68], [29, 80], [33, 98], [30, 114], [20, 126], [0, 130]],
      },
      features: [
        // young antlers — a beam and one fork each — and the ears, out and up
        { name: 'antler', kind: 'stroke', side: 'pair', width: 3.2, d: [['M', [12, 72]], ['C', [15, 60], [17, 50], [22, 40]], ['M', [16, 56]], ['C', [21, 54], [26, 50], [30, 44]], ['M', [19, 46]], ['C', [16, 42], [15, 38], [16, 31]]], tone: '#b39a78' },
        { name: 'ear', kind: 'ell', side: 'pair', at: [30, 86], r: [8, 15], tilt: -40 },
        { name: 'belly', kind: 'ell', side: 'centre', at: [0, 152], r: [14, 22], tone: 1 },
        { name: 'muzzle', kind: 'ell', side: 'centre', at: [0, 117], r: [13, 10], tone: 1 },
      ],
      face: { y: 98, es: 13, s: 1, my: 121.5, ms: 0.8 }, hat: { dx: 0, y: 67, w: 18 }, neck: { y: 124, w: 26 },
      arms: { y: 150, dx: 27, tone: 0 }, feet: { dx: 13, rx: 7, tone: { of: 0, shade: 0.5 } }, shadow: 32,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, horn = '#b39a78', S = c.S;
      const antler = featureOf(c, 'antler'), ear = featureOf(c, 'ear');
      for (const s of [-1, 1]) {
        const d = pathD(antler.d, sideX(c, s));
        c.back(`<path d="${d}" stroke="${line(horn)}" stroke-width="5.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" stroke="${horn}" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
        c.back(`<g transform="rotate(${s * ear.tilt} ${X(s * ear.at[0])} ${ear.at[1]})">${c.ell(X(s * ear.at[0]), ear.at[1], ear.r[0], ear.r[1], b)}<ellipse cx="${X(s * ear.at[0])}" cy="88" rx="4" ry="10" fill="${m}" opacity=".85"/></g>`);
      }
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      const belly = featureOf(c, 'belly'), muzzle = featureOf(c, 'muzzle');
      c.body(`<ellipse cx="${X(belly.at[0])}" cy="${belly.at[1]}" rx="${f(belly.r[0] * c.st)}" ry="${belly.r[1]}" fill="${m}" clip-path="${c.pen.clip(body)}"/>`);
      if (chance(c.key, 'spots', 1, 2)) for (const [dx, y, r] of [[-22, 130, 2.2], [24, 136, 2], [-25, 150, 1.8], [26, 156, 2.1], [-20, 168, 1.9], [22, 172, 1.7]]) c.body(`<circle cx="${X(dx)}" cy="${y}" r="${r}" fill="${tint(m, 0.3)}" opacity=".8"/>`);
      c.body(c.shape(c.sym(S.profiles.head), b));
      c.body(`<ellipse cx="${X(muzzle.at[0])}" cy="${muzzle.at[1]}" rx="${f(muzzle.r[0] * c.st)}" ry="${muzzle.r[1]}" fill="${c.pen.paint(m)}" opacity=".95"/>`);
      c.body(`<path d="M50.2 112.4Q54 110.4 57.8 112.4Q56.4 117.4 54 118Q51.6 117.4 50.2 112.4Z" fill="${EYE}"/><ellipse cx="52.6" cy="112.4" rx="1.4" ry=".7" fill="${GLINT}" opacity=".7"/>`);
      return anchorsOf(c);
    },
  },
  corn: {
    kind: 'vegetable', label: 'corn', added: 'card#12212',
    pals: [['#f0c84a', '#7fa65a'], ['#f6e7b8', '#8db55e'], ['#b8503a', '#6b9a52'], ['#6f6aa8', '#8aa06a'], ['#e89a3c', '#79a85a']],
    hats: ['ladybug', 'flower', 'straw'], necks: ['bow', 'neckerchief', 'scarf'], extras: ['glasses', 'satchel'],
    shape: {
      profiles: { body: [[0, 54], [16, 58], [25, 80], [28, 110], [27, 140], [23, 166], [14, 182], [0, 186]] },
      features: [
        // the silk, a few pale wisps from the tip
        { name: 'silk', kind: 'stroke', side: 'centre', width: 1.7, d: [['M', [-4, 58]], ['Q', [-10, 46], [-6, 36]], ['M', [0, 56]], ['Q', [2, 44], [-2, 33]], ['M', [4, 58]], ['Q', [10, 48], [6, 38]]] },
        // the husk: two leaves wrapping the lower cob, their tips peeled out and up
        { name: 'husk', kind: 'path', side: 'pair', d: [['M', [2, 186]], ['C', [30, 184], [38, 150], [33, 118]], ['C', [31, 100], [38, 94], [42, 84]], ['C', [36, 88], [29, 98], [22, 110]], ['C', [14, 124], [10, 156], [2, 186]], ['Z']], tone: 1 },
      ],
      face: { y: 98, es: 13, s: 1, my: 113, ms: 0.9 }, hat: { dx: 0, y: 55, w: 16 }, neck: { y: 124, w: 26 },
      arms: { y: 142, dx: 34, small: true, tone: 1 }, feet: { dx: 10, rx: 6, tone: { of: 1, shade: 0.2 } }, shadow: 28,
    },
    build(c) {
      const [b, g] = c.P, X = c.X, S = c.S;
      c.back(`<path d="${pathD(featureOf(c, 'silk').d, X)}" stroke="${tint(b, 0.45)}" stroke-width="1.7" fill="none" stroke-linecap="round" opacity=".9"/>`);
      const cob = c.sym(S.profiles.body);
      c.body(c.shape(cob, b));
      // the kernels: one pattern of staggered rounded squares, clipped to the cob
      const pid = c.pen.uid(), cw = f(8 * c.st), cl = shade(b, 0.3), hl = tint(b, 0.55);
      const kernel = (x, y) => `<rect x="${f(x - 3 * c.st)}" y="${f(y - 3.4)}" width="${f(6 * c.st)}" height="6.8" rx="2.2" fill="none" stroke="${cl}" stroke-width=".9" opacity=".5"/><ellipse cx="${f(x - 1 * c.st)}" cy="${f(y - 1.4)}" rx="${f(1.1 * c.st)}" ry=".9" fill="${hl}" opacity=".8"/>`;
      c.pen.defs.push(`<pattern id="${pid}" patternUnits="userSpaceOnUse" x="${f(54 - 4 * c.st)}" y="0" width="${cw}" height="10">${kernel(4 * c.st, 2.5)}${kernel(0, 7.5)}${kernel(8 * c.st, 7.5)}</pattern>`);
      c.body(`<path d="${cob}" fill="url(#${pid})" clip-path="${c.pen.clip(cob)}"/>`);
      const husk = featureOf(c, 'husk');
      for (const s of [-1, 1]) {
        c.body(c.shape(pathD(husk.d, sideX(c, s)), g));
        c.body(`<path d="M${X(s * 8)} 180C${X(s * 20)} 150 ${X(s * 29)} 122 ${X(s * 38)} 92" stroke="${tint(g, 0.45)}" stroke-width="1.1" fill="none" stroke-linecap="round" opacity=".7"/>`);
      }
      return anchorsOf(c);
    },
  },
  broccoli: {
    kind: 'vegetable', label: 'broccoli', added: 'card#12212',
    pals: [['#4f8a4a', '#cfe0b0'], ['#6aa05a', '#d8e6b8'], ['#7a5f9a', '#e2d8ea'], ['#a9c04e', '#e8ecc0'], ['#3f7f70', '#cfe3d8']],
    hats: ['beret', 'beanie', 'ladybug', 'flower'], necks: ['bow', 'scarf', 'neckerchief'], extras: ['glasses', 'mug', 'book'],
    shape: {
      // the stalk, flaring at its foot (its neck sits low on it, so no satchel: one would hang below the foot line)
      profiles: { body: [[0, 98], [18, 100], [21, 124], [22, 150], [28, 172], [31, 184], [0, 186]] },
      tones: { body: 1 },
      features: [
        // the crown: a scalloped canopy
        { name: 'crown', kind: 'scallop', side: 'centre', at: [0, 75], r: [40, 34], n: 18, bulge: 6 },
      ],
      face: { y: 126, es: 11, s: 0.9, my: 139, ms: 0.8 }, hat: { dx: 0, y: 42, w: 26 }, neck: { y: 150, w: 22 },
      arms: { y: 148, dx: 25, small: true, tone: 1 }, feet: { dx: 14, tone: { of: 1, shade: 0.2 } }, shadow: 36,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, S = c.S, crown = featureOf(c, 'crown');
      c.body(c.shape(c.sym(S.profiles.body), m));
      c.body(c.shape(scallop(X(crown.at[0]), crown.at[1], crown.r[0] * c.st, crown.r[1], crown.n, crown.bulge), b));
      for (const [dx, y, r] of [[-20, 65, 9], [6, 55, 10], [24, 73, 8], [-6, 85, 9], [18, 95, 6.5], [-27, 89, 6.5]]) c.body(`<path d="${scallop(X(dx), y, r * c.st, r * 0.85, 7, 2)}" fill="${shade(b, 0.22)}" opacity=".5"/>`);
      return anchorsOf(c);
    },
  },
  pepper: {
    kind: 'vegetable', label: 'bell pepper', added: 'card#12212',
    // the third colourway, an orange until card#12795, is a yellow-green: the pumpkin owns the oranges (the operator's
    // ruling of 2026-11-02)
    pals: [['#d8453a'], ['#e9b63a'], ['#a8c040'], ['#6f9a3c'], ['#6a4a86']],
    hats: ['ladybug', 'flower', 'straw'], necks: [], extras: ['glasses', 'mug', 'book'],
    shape: {
      // card#12842: the blocky bell — broad square shoulders with a deep dip for the stem, tapering to three round lobes
      // with clear notches between them, so the pepper's outline is its own beside the cabbage's round head and the
      // frog's wide sitting haunches
      profiles: { body: [[0, 78], [10, 66], [24, 58], [38, 60], [47, 74], [49, 96], [46, 120], [40, 142], [33, 160], [29, 174], [22, 185], [14, 177], [6, 184], [0, 184]] },
      features: [
        // the stem: thick and hooked, rising from a star-shaped calyx in the shoulders' dip
        { name: 'stem', kind: 'stroke', side: 'centre', width: 6.4, d: [['M', [2, 74]], ['C', [1, 62], [4, 50], [12, 44]], ['C', [17, 41], [21, 44], [20, 48]]], tone: '#6f9a4e' },
        { name: 'leaf', kind: 'leaf', side: 'centre', at: [2, 75], fan: [[-75, 12, 5.5], [-38, 12, 5.5], [0, 12, 5.5], [38, 12, 5.5], [75, 12, 5.5]], tone: '#6f9a4e' },
      ],
      face: { y: 108, es: 15, s: 1.05, my: 124, ms: 1 }, hat: { dx: -8, y: 66, w: 18 }, neck: null,
      arms: { y: 146, dx: 42, small: true, tone: 0 }, feet: { dx: 18, tone: { of: 0, shade: 0.25 } }, shadow: 42,
    },
    build(c) {
      const [b] = c.P, X = c.X, stem = '#6f9a4e', S = c.S;
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      // the grooves between the lobes, deep and running into the notches
      for (const dx of [-15, 15]) c.body(`<path d="M${X(dx * 0.75)} 70C${X(dx * 1.7)} 106 ${X(dx * 1.5)} 150 ${X(dx * 1.07)} 176" stroke="${shade(b, 0.34)}" stroke-width="2" fill="none" opacity=".55" stroke-linecap="round"/>`);
      // the gloss: a long shine down the left shoulder and a short one on the right lobe
      c.body(`<path d="M${X(-33)} 82Q${X(-41)} 116 ${X(-32)} 154" stroke="#fff" stroke-width="5" fill="none" opacity=".4" stroke-linecap="round"/>`);
      c.body(`<path d="M${X(28)} 150Q${X(31)} 160 ${X(27)} 168" stroke="#fff" stroke-width="3" fill="none" opacity=".3" stroke-linecap="round"/>`);
      const sd = pathD(featureOf(c, 'stem').d, X);
      c.body(`<path d="${sd}" stroke="${line(stem)}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="${sd}" stroke="${stem}" stroke-width="6.4" fill="none" stroke-linecap="round"/><path d="M${X(0)} 70C${X(-0.5)} 60 ${X(2)} 52 ${X(7)} 48" stroke="${tint(stem, 0.4)}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>`);
      const leaf = featureOf(c, 'leaf');
      for (const [a, l, w] of leaf.fan) c.body(c.leaf(X(leaf.at[0]), leaf.at[1], a, l, w, shade(stem, 0.08)));
      return anchorsOf(c);
    },
  },
  cabbage: {
    kind: 'vegetable', label: 'cabbage', added: 'card#12212',
    pals: [['#bfd48a', '#6f9a52'], ['#9a6aa8', '#5e3b6e'], ['#d6dc8c', '#4f7f44'], ['#dfe8cf', '#8aa678'], ['#d9a6c8', '#8a5a96']],
    hats: ['ladybug', 'flower', 'beret'], necks: ['bow', 'neckerchief'], extras: ['glasses', 'mug', 'book'],
    shape: {
      profiles: { body: [[0, 74], [24, 76], [38, 92], [42, 118], [41, 148], [33, 173], [18, 184], [0, 186]] },
      features: [
        // card#12842: the head in a ruffled collar — two wide outer leaves flare out low on either side, their frilled
        // edges past the head, so the cabbage's outline widens at its foot where the bell pepper's narrows to its lobes
        { name: 'leaf', kind: 'scallop', side: 'pair', at: [26, 150], r: [20, 32], n: 11, bulge: 4.2, tilt: 38, tone: 1 },
      ],
      face: { y: 110, es: 15, s: 1.05, my: 126, ms: 1 }, hat: { dx: 0, y: 74, w: 24 }, neck: { y: 150, w: 35 },
      arms: { y: 148, dx: 40, small: true, tone: 0 }, feet: { dx: 18, tone: { of: 0, shade: 0.25 } }, shadow: 40,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, S = c.S, leaf = featureOf(c, 'leaf');
      for (const s of [-1, 1]) {
        const lx = X(s * leaf.at[0]), ly = leaf.at[1];
        c.back(`<g transform="rotate(${s * leaf.tilt} ${lx} ${ly})">${c.shape(scallop(lx, ly, leaf.r[0] * c.st, leaf.r[1], leaf.n, leaf.bulge), m)}<path d="M${lx} 176L${lx} 126" stroke="${tint(m, 0.45)}" stroke-width="1.5" stroke-linecap="round" opacity=".75"/>${[-1, 1].map((v) => `<path d="M${lx} ${150 + v * 8}L${X(s * 26 + v * 9)} ${144 + v * 8}" stroke="${tint(m, 0.45)}" stroke-width="1" stroke-linecap="round" opacity=".6"/>`).join('')}</g>`);
      }
      const head = c.sym(S.profiles.body);
      c.body(c.shape(head, b));
      // the inner leaves folded over the head: a curl at the crown and the veins running up from the heart
      c.body(`<path d="M${X(-22)} 92Q54 74 ${X(24)} 94" stroke="${shade(b, 0.22)}" stroke-width="1.6" fill="none" opacity=".55" stroke-linecap="round"/>`);
      for (const a of [-40, -14, 14, 40]) c.body(`<path d="M54 185Q${X(a * 0.9)} 160 ${X(a * 1.1)} 138" stroke="${tint(b, 0.4)}" stroke-width="1.6" fill="none" opacity=".6" stroke-linecap="round"/>`);
      return anchorsOf(c);
    },
  },
  // ---- card#12796: twelve more animals and twelve fruits, drawn to the approved look and appended to the list ----
  // Each is held apart from every other species by `tools/characters/distinct.browser.mjs` (silhouette and colour, FLOOR.md
  // § 10.4's distinctness bullet) — the operator's *"Try to make each character unique from others."*
  cat: {
    kind: 'animal', label: 'cat-ish', added: 'card#12796',
    pals: [['#8f93a6', '#f1eee9'], ['#3b3842', '#f5f1ea'], ['#b7a9b8', '#f6eff2'], ['#6e7f9a', '#e9edf2'], ['#d9cfc4', '#7a5e52']],
    hats: ['beret', 'beanie', 'flower', 'ladybug'], necks: ['bow', 'neckerchief', 'scarf'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      profiles: {
        body: [[0, 114], [20, 119], [27, 140], [30, 164], [26, 182], [0, 185]],
        // a wide round head, cheeks fuller than the crown
        head: [[0, 64], [22, 66], [36, 78], [42, 98], [39, 113], [28, 124], [0, 128]],
      },
      features: [
        // the tail, a long soft S up the side, its tip curling in over the shoulder
        { name: 'tail', kind: 'stroke', side: 'key', width: 8.2, d: [['M', [16, 178]], ['C', [38, 180], [41, 150], [35, 130]], ['C', [30, 114], [33, 96], [40, 92]], ['C', [45, 90], [45, 99], [40, 100]]] },
        // the ears: tall soft triangles, pink inside
        { name: 'ear', kind: 'path', side: 'pair', d: [['M', [12, 74]], ['L', [22, 42]], ['Q', [25, 38], [29, 42]], ['L', [38, 82]], ['Z']] },
        { name: 'belly', kind: 'ell', side: 'centre', at: [0, 146], r: [13, 20], tone: 1 },
        { name: 'muzzle', kind: 'ell', side: 'pair', at: [5.6, 114], r: [6.4, 5], tone: 1 },
      ],
      face: { y: 98, es: 14, s: 1, my: 117, ms: 0.85 }, hat: { dx: 0, y: 65, w: 22 }, neck: { y: 122, w: 26 },
      arms: { y: 150, dx: 27, tone: 0 }, feet: { dx: 13, tone: 1 }, shadow: 32,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, t = c.side, pink = '#eea2ab', S = c.S;
      const tail = pathD(featureOf(c, 'tail').d, sideX(c, t));
      c.back(`<path d="${tail}" stroke="${line(b)}" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="${tail}" stroke="${b}" stroke-width="8.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
      for (const s of [-1, 1]) {
        c.back(c.shape(pathD(featureOf(c, 'ear').d, sideX(c, s)), b));
        c.back(c.flat(`M${X(s * 18)} 72L${X(s * 24)} 50Q${X(s * 25.5)} 48 ${X(s * 27.5)} 51L${X(s * 33)} 76Z`, pink, 'opacity=".85"'));
      }
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      const belly = featureOf(c, 'belly'), muzzle = featureOf(c, 'muzzle');
      c.body(`<ellipse cx="${X(belly.at[0])}" cy="${belly.at[1]}" rx="${f(belly.r[0] * c.st)}" ry="${belly.r[1]}" fill="${m}" clip-path="${c.pen.clip(body)}"/>`);
      const head = c.sym(S.profiles.head);
      c.body(c.shape(head, b));
      // card#12796's named draw `tabby`: three soft stripes on the brow
      if (chance(c.key, 'tabby', 1, 2)) for (const [dx, a] of [[-7, -10], [0, 0], [7, 10]]) c.body(`<path d="M${X(dx)} 67Q${X(dx * 1.2)} 73 ${X(dx * 1.1)} 79" stroke="${shade(b, 0.4)}" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".7" transform="rotate(${a} ${X(dx)} 67)"/>`);
      for (const s of [-1, 1]) c.body(`<ellipse cx="${X(s * muzzle.at[0])}" cy="${muzzle.at[1]}" rx="${muzzle.r[0]}" ry="${muzzle.r[1]}" fill="${c.pen.paint(m)}"/>`);
      c.body(c.flat('M51 108.6Q54 107.4 57 108.6Q55.4 111.6 54 112Q52.6 111.6 51 108.6Z', pink));
      for (const s of [-1, 1]) c.body(`<path d="M${X(s * 12)} 112L${X(s * 28)} 108M${X(s * 12)} 115L${X(s * 28)} 116" stroke="${line(b)}" stroke-width=".9" stroke-linecap="round" opacity=".6"/>`);
      return anchorsOf(c);
    },
  },
  panda: {
    kind: 'animal', label: 'panda-ish', added: 'card#12796',
    pals: [['#f7f4ef', '#2e2a31'], ['#f4ebdc', '#6b4a3b'], ['#f3f2f6', '#3b405c'], ['#fbf0f1', '#5c3a4c'], ['#eef3ec', '#2f4a3c']],
    hats: ['beret', 'beanie', 'straw', 'flower', 'ladybug'], necks: ['scarf', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      profiles: {
        // a round, chubby body with the dark band over the shoulders and the dark legs
        body: [[0, 112], [28, 118], [40, 142], [41, 166], [32, 183], [0, 186]],
        head: [[0, 56], [26, 58], [39, 72], [43, 94], [39, 112], [26, 125], [0, 129]],
      },
      features: [
        { name: 'ear', kind: 'ell', side: 'pair', at: [29, 63], r: [12.5, 12], tone: 1 },
        // the eye patches, tilted, a little lighter than the ears so the eyes read on them
        { name: 'patch', kind: 'ell', side: 'pair', at: [14, 99], r: [9.5, 12], tilt: -28, tone: 1 },
        { name: 'muzzle', kind: 'ell', side: 'centre', at: [0, 114], r: [11, 8], tone: 'pale' },
      ],
      face: { y: 98, es: 14, s: 1, my: 118, ms: 0.85 }, hat: { dx: 0, y: 57, w: 30 }, neck: { y: 127, w: 34 },
      arms: { y: 150, dx: 37, tone: 1 }, feet: { dx: 17, tone: 1 }, shadow: 40,
    },
    build(c) {
      const [b, d] = c.P, X = c.X, S = c.S;
      const ear = featureOf(c, 'ear'), patch = featureOf(c, 'patch'), muzzle = featureOf(c, 'muzzle');
      for (const s of [-1, 1]) c.back(c.ell(X(s * ear.at[0]), ear.at[1], ear.r[0], ear.r[1], d));
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      const clip = c.pen.clip(body);
      c.body(`<path d="M${X(-46)} 116Q54 136 ${X(46)} 116L${X(46)} 142Q54 152 ${X(-46)} 142Z" fill="${c.pen.paint(d)}" clip-path="${clip}"/>`);
      for (const s of [-1, 1]) c.body(`<ellipse cx="${X(s * 22)}" cy="182" rx="${f(15 * c.st)}" ry="14" fill="${c.pen.paint(d)}" clip-path="${clip}"/>`);
      c.body(c.shape(c.sym(S.profiles.head), b));
      for (const s of [-1, 1]) c.body(`<ellipse cx="${X(s * patch.at[0])}" cy="${patch.at[1]}" rx="${patch.r[0]}" ry="${patch.r[1]}" transform="rotate(${s * patch.tilt} ${X(s * patch.at[0])} ${patch.at[1]})" fill="${tint(d, 0.18)}"/>`);
      c.body(`<ellipse cx="${X(muzzle.at[0])}" cy="${muzzle.at[1]}" rx="${muzzle.r[0]}" ry="${muzzle.r[1]}" fill="${tint(b, 0.3)}" opacity=".9"/>`);
      c.body(c.flat('M49.5 108.5Q54 106 58.5 108.5Q57 113 54 113.5Q51 113 49.5 108.5Z', d));
      return anchorsOf(c);
    },
  },
  koala: {
    kind: 'animal', label: 'koala-ish', added: 'card#12796',
    pals: [['#9b9ca6', '#eceaea'], ['#8b8f99', '#e8e8ea'], ['#7e8794', '#e3e6ea'], ['#a7aab4', '#f1f0ee'], ['#9a948f', '#efebe6']],
    hats: ['beret', 'beanie', 'flower', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      profiles: {
        body: [[0, 116], [22, 121], [31, 144], [33, 166], [28, 183], [0, 186]],
        head: [[0, 64], [24, 66], [36, 79], [39, 98], [35, 115], [23, 126], [0, 129]],
      },
      features: [
        // the ears: big round fluffy discs out to the sides, pale tufts inside
        { name: 'ear', kind: 'scallop', side: 'pair', at: [33, 76], r: [16, 15], n: 11, bulge: 1.6 },
        { name: 'belly', kind: 'ell', side: 'centre', at: [0, 152], r: [17, 24], tone: 1 },
        // the big dark nose, longer than wide, at its own size
        { name: 'nose', kind: 'path', side: 'centre', fixed: true, d: [['M', [-6.4, 102]], ['C', [-6.4, 97], [6.4, 97], [6.4, 102]], ['C', [6.4, 110], [4, 116], [0, 116]], ['C', [-4, 116], [-6.4, 110], [-6.4, 102]], ['Z']], tone: '#3d3438' },
      ],
      face: { y: 95, es: 16, s: 0.95, my: 121, ms: 0.75 }, hat: { dx: 0, y: 65, w: 22 }, neck: { y: 125, w: 30 },
      arms: { y: 150, dx: 31, tone: 0 }, feet: { dx: 14, tone: { of: 0, shade: 0.2 } }, shadow: 34,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, S = c.S, ear = featureOf(c, 'ear');
      for (const s of [-1, 1]) {
        c.back(c.shape(scallop(X(s * ear.at[0]), ear.at[1], ear.r[0] * c.st, ear.r[1], ear.n, ear.bulge), b));
        c.back(`<path d="${scallop(X(s * 34), 78, 9.5 * c.st, 9, 9, 1.2)}" fill="${m}" opacity=".95"/>`);
      }
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      const belly = featureOf(c, 'belly');
      c.body(`<ellipse cx="${X(belly.at[0])}" cy="${belly.at[1]}" rx="${f(belly.r[0] * c.st)}" ry="${belly.r[1]}" fill="${m}" clip-path="${c.pen.clip(body)}" opacity=".9"/>`);
      c.body(c.shape(c.sym(S.profiles.head), b));
      c.body(`<path d="${pathD(featureOf(c, 'nose').d, fixedX)}" fill="${c.pen.paint('#3d3438')}" stroke="#241c20" stroke-width="1"/><ellipse cx="51.8" cy="101.4" rx="2" ry="1.2" fill="#fff" opacity=".45"/>`);
      return anchorsOf(c);
    },
  },
  raccoon: {
    kind: 'animal', label: 'raccoon-ish', added: 'card#12796',
    pals: [['#8a7f78', '#efe9e2', '#3a3236'], ['#9a8a7a', '#f2ebe0', '#45362e'], ['#7a7470', '#e9e6e2', '#2e2a2c'], ['#a89a86', '#f6efe2', '#4f4034'], ['#7d6878', '#efe8ee', '#3a3040']],
    hats: ['beanie', 'beret', 'straw', 'flower', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      profiles: {
        body: [[0, 114], [21, 119], [29, 140], [31, 164], [27, 182], [0, 185]],
        head: [[0, 64], [20, 66], [34, 80], [42, 100], [34, 114], [18, 124], [0, 127]],
      },
      features: [
        // the ringed tail, fat and bushy, out to one side
        { name: 'tail', kind: 'path', side: 'key', d: [['M', [16, 176]], ['C', [30, 186], [52, 170], [54, 146]], ['C', [56, 124], [48, 108], [40, 108]], ['C', [30, 110], [30, 140], [20, 156]], ['Z']] },
        { name: 'ear', kind: 'path', side: 'pair', d: [['M', [14, 74]], ['Q', [20, 52], [28, 50]], ['Q', [35, 56], [34, 80]], ['Z']] },
        { name: 'belly', kind: 'ell', side: 'centre', at: [0, 150], r: [14, 22], tone: 1 },
        { name: 'muzzle', kind: 'ell', side: 'centre', at: [0, 114], r: [12, 8.5], tone: 1 },
        // the dark mask band across the eyes — face paint, drawn into the face (`faceDocument()`) as well as the frame
        { name: 'mask', kind: 'path', side: 'centre', face: true, tone: 2, d: [['M', [-42, 104]], ['Q', [-30, 88], [-12, 92]], ['Q', [0, 98], [12, 92]], ['Q', [30, 88], [42, 104]], ['Q', [30, 110], [16, 106]], ['Q', [0, 102], [-16, 106]], ['Q', [-30, 110], [-42, 104]], ['Z']] },
      ],
      face: { y: 98, es: 14, s: 1, my: 118.5, ms: 0.8 }, hat: { dx: 0, y: 65, w: 22 }, neck: { y: 122, w: 27 },
      arms: { y: 150, dx: 28, tone: 2 }, feet: { dx: 13, tone: 2 }, shadow: 33,
    },
    build(c) {
      const [b, m, d] = c.P, X = c.X, t = c.side, S = c.S;
      const tc = X(t * 38), tail = pathD(featureOf(c, 'tail').d, sideX(c, t));
      c.back(c.shape(tail, b));
      const tclip = c.pen.clip(tail);
      for (const y of [118, 138, 160]) c.back(`<path d="M${f(tc - 30)} ${y}L${f(tc + 30)} ${y - 6 * t}" stroke="${d}" stroke-width="7" clip-path="${tclip}" opacity=".9"/>`);
      for (const s of [-1, 1]) {
        c.back(c.shape(pathD(featureOf(c, 'ear').d, sideX(c, s)), b));
        c.back(c.flat(`M${X(s * 19)} 72Q${X(s * 22)} 58 ${X(s * 27.5)} 57Q${X(s * 31)} 62 ${X(s * 30)} 76Z`, m, 'opacity=".9"'));
      }
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      const belly = featureOf(c, 'belly'), muzzle = featureOf(c, 'muzzle');
      c.body(`<ellipse cx="${X(belly.at[0])}" cy="${belly.at[1]}" rx="${f(belly.r[0] * c.st)}" ry="${belly.r[1]}" fill="${m}" clip-path="${c.pen.clip(body)}" opacity=".85"/>`);
      const head = c.sym(S.profiles.head);
      c.body(c.shape(head, b));
      const hclip = c.pen.clip(head);
      // the white brows and muzzle, and the dark mask band across the eyes
      c.body(`<path d="M${X(-40)} 92Q54 76 ${X(40)} 92L${X(40)} 86Q54 70 ${X(-40)} 86Z" fill="${m}" clip-path="${hclip}" opacity=".95"/>`);
      c.body(`<path d="${pathD(featureOf(c, 'mask').d, X)}" fill="${c.pen.paint(d)}" clip-path="${hclip}"/>`);
      c.body(`<ellipse cx="${X(muzzle.at[0])}" cy="${muzzle.at[1]}" rx="${muzzle.r[0]}" ry="${muzzle.r[1]}" fill="${c.pen.paint(m)}"/>`);
      c.body(c.flat('M50 109Q54 107 58 109Q56.6 113 54 113.4Q51.4 113 50 109Z', d));
      return anchorsOf(c);
    },
  },
  duck: {
    kind: 'animal', label: 'duck-ish', added: 'card#12796',
    pals: [['#f4d04a', '#f29a38'], ['#b9d7f0', '#f0a23c'], ['#7aa0d8', '#efa04a'], ['#8fcfe0', '#ec9436'], ['#f7c8d8', '#e88f3a']],
    hats: ['beret', 'beanie', 'straw', 'flower', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel'],
    shape: {
      profiles: {
        // a round body, wider than the head, and the head a ball on it
        body: [[0, 118], [26, 122], [40, 138], [44, 158], [38, 176], [24, 185], [0, 186]],
        head: [[0, 66], [18, 68], [29, 80], [31, 98], [27, 114], [16, 124], [0, 127]],
      },
      features: [
        // a tail tuft flicked up behind, and a curl of down on the crown
        { name: 'tail', kind: 'path', side: 'key', d: [['M', [28, 150]], ['Q', [50, 140], [50, 124]], ['Q', [44, 136], [32, 136]], ['Z']] },
        { name: 'belly', kind: 'ell', side: 'centre', at: [0, 160], r: [26, 20], tone: 'pale' },
        { name: 'tuft', kind: 'stroke', side: 'centre', width: 2.2, d: [['M', [-2, 68]], ['Q', [-4, 56], [4, 54]], ['Q', [10, 54], [8, 60]]] },
        // the flat bill, wider than deep, over where a mouth would be
        { name: 'beak', kind: 'path', side: 'centre', d: [['M', [-11, 107]], ['Q', [0, 102], [11, 107]], ['Q', [12, 114], [0, 116]], ['Q', [-12, 114], [-11, 107]], ['Z']], tone: 1 },
      ],
      face: { y: 94, es: 12.5, s: 1, my: null, ms: 1, beak: true }, hat: { dx: 0, y: 67, w: 18 }, neck: { y: 122, w: 26 },
      arms: { y: 148, dx: 40, tone: { of: 0, shade: 0.08 } }, feet: { dx: 15, rx: 11, tone: 1 }, shadow: 42,
    },
    build(c) {
      const [b, bill] = c.P, X = c.X, t = c.side, S = c.S;
      c.back(c.shape(pathD(featureOf(c, 'tail').d, sideX(c, t)), shade(b, 0.06)));
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      const belly = featureOf(c, 'belly');
      c.body(`<ellipse cx="${X(belly.at[0])}" cy="${belly.at[1]}" rx="${f(belly.r[0] * c.st)}" ry="${belly.r[1]}" fill="${tint(b, 0.35)}" clip-path="${c.pen.clip(body)}" opacity=".7"/>`);
      c.body(c.shape(c.sym(S.profiles.head), b));
      c.body(`<path d="${pathD(featureOf(c, 'tuft').d, X)}" stroke="${line(b)}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`);
      c.front(`<g data-part="mouth"><path d="${pathD(featureOf(c, 'beak').d, X)}" fill="${c.pen.paint(bill)}" stroke="${line(bill)}" stroke-width="1.1" stroke-linejoin="round"/><path d="M${X(-8)} 110.5Q54 112.5 ${X(8)} 110.5" stroke="${line(bill)}" stroke-width=".9" fill="none" opacity=".6"/><ellipse cx="51" cy="106" rx="2.4" ry=".9" fill="#fff" opacity=".5"/></g>`);
      return anchorsOf(c);
    },
  },
  axolotl: {
    kind: 'animal', label: 'axolotl-ish', added: 'card#12796',
    pals: [['#f5aabb', '#e05f7e'], ['#f4eaee', '#e889a6'], ['#c6b2e6', '#8f62c4'], ['#f3d07c', '#e3895a'], ['#7f8f76', '#b9c47a']],
    hats: ['flower', 'ladybug', 'beret'], necks: ['bow', 'neckerchief'], extras: ['glasses', 'mug', 'book'],
    shape: {
      profiles: {
        body: [[0, 116], [18, 120], [24, 142], [26, 166], [22, 183], [0, 186]],
        // the wide, flat-topped head
        head: [[0, 72], [24, 73], [37, 82], [41, 98], [37, 113], [24, 122], [0, 124]],
      },
      features: [
        // the tail fin, curling out behind
        { name: 'tail', kind: 'path', side: 'key', d: [['M', [18, 176]], ['C', [40, 184], [50, 168], [46, 150]], ['C', [44, 162], [34, 168], [20, 160]], ['Z']], tone: 'pale' },
        // the gill fronds, three a side, fanning out from behind the head
        { name: 'gill', kind: 'leaf', side: 'pair', at: [36, 84], fan: [[52, 17, 4.6]], tone: 1 },
        { name: 'gill', kind: 'leaf', side: 'pair', at: [36, 94], fan: [[78, 18, 4.6]], tone: 1 },
        { name: 'gill', kind: 'leaf', side: 'pair', at: [36, 104], fan: [[102, 15, 4.6]], tone: 1 },
        { name: 'belly', kind: 'ell', side: 'centre', at: [0, 156], r: [13, 22], tone: 'pale' },
      ],
      face: { y: 98, es: 19, s: 0.95, my: 110, ms: 1.25 }, hat: { dx: 0, y: 72, w: 22 }, neck: { y: 120, w: 22 },
      arms: { y: 148, dx: 25, small: true, tone: 0 }, feet: { dx: 12, rx: 7, tone: { of: 0, shade: 0.1 } }, shadow: 32, blushDx: 2,
    },
    build(c) {
      const [b, g] = c.P, X = c.X, t = c.side, S = c.S;
      c.back(c.shape(pathD(featureOf(c, 'tail').d, sideX(c, t)), tint(b, 0.12)));
      const gills = S.features.filter((ft) => ft.name === 'gill');
      for (const s of [-1, 1]) for (const { at: [dx, y], fan: [[a, l, w]] } of gills) {
        c.back(`<g transform="translate(${X(s * dx)} ${y}) rotate(${s * a})"><path d="${leafD(l, w)}" fill="${c.pen.paint(g)}" stroke="${line(g)}" stroke-width="1.3" stroke-linejoin="round"/>${[0.35, 0.55, 0.75].map((k) => `<path d="M0 ${f(-l * k)}l${f(3.6)} ${f(-2)}M0 ${f(-l * k)}l${f(-3.6)} ${f(-2)}" stroke="${tint(g, 0.4)}" stroke-width="1" stroke-linecap="round" opacity=".8"/>`).join('')}</g>`);
      }
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      const belly = featureOf(c, 'belly');
      c.body(`<ellipse cx="${X(belly.at[0])}" cy="${belly.at[1]}" rx="${f(belly.r[0] * c.st)}" ry="${belly.r[1]}" fill="${tint(b, 0.4)}" clip-path="${c.pen.clip(body)}" opacity=".8"/>`);
      c.body(c.shape(c.sym(S.profiles.head), b));
      return anchorsOf(c);
    },
  },
  capybara: {
    kind: 'animal', label: 'capybara-ish', added: 'card#12796',
    pals: [['#b07f50', '#d9ad7c'], ['#9a7356', '#c9a07a'], ['#a07a5a', '#cfa886'], ['#8c7462', '#b8a08a'], ['#a8885c', '#d4b886']],
    hats: ['straw', 'beret', 'flower', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      // one blocky loaf of a body, flat on top, with little round ears at the corners
      profiles: { body: [[0, 84], [28, 84], [41, 90], [46, 106], [47, 140], [47, 168], [39, 184], [0, 186]] },
      features: [
        { name: 'ear', kind: 'ell', side: 'pair', at: [30, 84], r: [6, 5.4] },
        // the big square snout (a rounded rect from its top-left corner `at`, `size` across and down) and the chest
        { name: 'muzzle', kind: 'rect', side: 'centre', at: [-23, 108], size: [46, 25], round: 11, tone: 1 },
        { name: 'belly', kind: 'ell', side: 'centre', at: [0, 164], r: [24, 20], tone: 1 },
        // the yuzu it carries on its head, with a leaf
        { name: 'yuzu', kind: 'ell', side: 'centre', at: [4, 74], r: [10, 10], tone: '#f2b23a' },
        { name: 'leaf', kind: 'leaf', side: 'centre', at: [6, 65], fan: [[40, 10, 4.4]], tone: GREENS[1] },
      ],
      face: { y: 98, es: 18, s: 0.92, my: 127, ms: 0.8 }, hat: { dx: -14, y: 84, w: 18 }, neck: { y: 138, w: 40 },
      arms: { y: 156, dx: 44, tone: { of: 0, shade: 0.06 } }, feet: { dx: 20, tone: { of: 0, shade: 0.3 } }, shadow: 46,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, yuzu = '#f2b23a', S = c.S;
      const ear = featureOf(c, 'ear'), muzzle = featureOf(c, 'muzzle'), belly = featureOf(c, 'belly'), fruit = featureOf(c, 'yuzu'), leaf = featureOf(c, 'leaf');
      for (const s of [-1, 1]) c.back(c.ell(X(s * ear.at[0]), ear.at[1], ear.r[0], ear.r[1], shade(b, 0.12)));
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      const clip = c.pen.clip(body);
      c.body(`<rect x="${X(muzzle.at[0])}" y="${muzzle.at[1]}" width="${f(muzzle.size[0] * c.st)}" height="${muzzle.size[1]}" rx="${muzzle.round}" fill="${c.pen.paint(m)}" opacity=".95"/>`);
      c.body(`<ellipse cx="${X(belly.at[0])}" cy="${belly.at[1]}" rx="${f(belly.r[0] * c.st)}" ry="${belly.r[1]}" fill="${m}" clip-path="${clip}" opacity=".55"/>`);
      for (const s of [-1, 1]) c.body(`<ellipse cx="${X(s * 6)}" cy="115" rx="2.2" ry="2.8" fill="${shade(b, 0.6)}"/>`);
      c.body(`<circle cx="${X(fruit.at[0])}" cy="${fruit.at[1]}" r="${fruit.r[0]}" fill="${c.pen.paint(yuzu)}" stroke="${line(yuzu)}" stroke-width="1.3"/>`);
      for (const [a, l, w] of leaf.fan) c.body(c.leaf(X(leaf.at[0]), leaf.at[1], a, l, w, GREENS[1]));
      return anchorsOf(c);
    },
  },
  pig: {
    kind: 'animal', label: 'pig-ish', added: 'card#12796',
    pals: [['#f5b7be', '#e68f9c'], ['#f9cdd6', '#e9a2b0'], ['#f4a6b0', '#e2849a'], ['#c9837a', '#e8a8a0'], ['#6a5068', '#c0909e']],
    hats: ['beret', 'beanie', 'straw', 'flower', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      profiles: {
        body: [[0, 118], [23, 122], [31, 146], [32, 168], [27, 183], [0, 186]],
        head: [[0, 66], [24, 68], [37, 82], [41, 100], [37, 116], [25, 127], [0, 130]],
      },
      features: [
        // the curly tail
        { name: 'tail', kind: 'stroke', side: 'key', width: 2, d: [['M', [30, 160]], ['Q', [44, 154], [44, 146]], ['Q', [44, 138], [38, 140]], ['Q', [33, 143], [38, 148]], ['Q', [44, 152], [48, 146]]] },
        // the ears, folded forward over the brow
        { name: 'ear', kind: 'path', side: 'pair', d: [['M', [18, 72]], ['Q', [30, 60], [42, 66]], ['Q', [40, 82], [32, 86]], ['Q', [26, 78], [18, 72]], ['Z']] },
        // the snout, a disc with two nostrils
        { name: 'muzzle', kind: 'ell', side: 'centre', at: [0, 112], r: [12, 8.6], tone: 1 },
      ],
      face: { y: 97, es: 16, s: 1, my: 124, ms: 0.75 }, hat: { dx: 0, y: 67, w: 20 }, neck: { y: 128, w: 32 },
      arms: { y: 150, dx: 29, tone: 0 }, feet: { dx: 14, rx: 7, tone: { of: 1, shade: 0.2 } }, shadow: 34,
    },
    build(c) {
      const [b, m] = c.P, X = c.X, t = c.side, S = c.S;
      const tail = pathD(featureOf(c, 'tail').d, sideX(c, t));
      c.back(`<path d="${tail}" stroke="${line(b)}" stroke-width="3.6" fill="none" stroke-linecap="round"/><path d="${tail}" stroke="${b}" stroke-width="2" fill="none" stroke-linecap="round"/>`);
      c.body(c.shape(c.sym(S.profiles.body), b));
      c.body(c.shape(c.sym(S.profiles.head), b));
      for (const s of [-1, 1]) c.body(c.shape(pathD(featureOf(c, 'ear').d, sideX(c, s)), shade(b, 0.05)));
      const muzzle = featureOf(c, 'muzzle');
      c.body(`<ellipse cx="${X(muzzle.at[0])}" cy="${muzzle.at[1]}" rx="${muzzle.r[0]}" ry="${muzzle.r[1]}" fill="${c.pen.paint(m)}" stroke="${line(m)}" stroke-width="1.2"/>`);
      for (const s of [-1, 1]) c.body(`<ellipse cx="${X(s * 4.4)}" cy="112.4" rx="2" ry="3" fill="${shade(m, 0.55)}"/>`);
      return anchorsOf(c);
    },
  },
  elephant: {
    kind: 'animal', label: 'elephant-ish', added: 'card#12796',
    pals: [['#8fa3c9', '#e2b8c8'], ['#a99bc9', '#e8c2d6'], ['#9ab0d8', '#e2bcd0'], ['#c0a6c8', '#ecc8dc'], ['#a9b8ea', '#e9cad8']],
    hats: ['beanie', 'beret', 'straw', 'flower', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      profiles: {
        body: [[0, 116], [26, 121], [35, 146], [36, 168], [30, 183], [0, 186]],
        head: [[0, 62], [22, 64], [32, 76], [35, 96], [30, 112], [18, 122], [0, 124]],
      },
      features: [
        // the great ears, flapped out to the sides, pink inside
        { name: 'ear', kind: 'path', side: 'pair', d: [['M', [22, 72]], ['C', [40, 58], [54, 72], [52, 96]], ['C', [50, 116], [40, 124], [26, 116]], ['Z']] },
        // the trunk, curling to the key's side, drawn where a mouth would be (the owl's beak's place): each point's dx is
        // [across, toward the key's side]
        { name: 'trunk', kind: 'path', side: 'key', d: [['M', [[-6, 0], 104]], ['C', [[-6, 0], 122], [[-4, 2], 134], [[0, 10], 140]], ['C', [[0, 16], 143], [[0, 20], 138], [[0, 17], 134]], ['C', [[0, 12], 134], [[6, 0], 126], [[6, 0], 104]], ['Z']] },
      ],
      face: { y: 94, es: 15, s: 1, my: null, ms: 1, beak: true }, hat: { dx: 0, y: 63, w: 22 }, neck: { y: 122, w: 30 },
      arms: { y: 152, dx: 33, tone: 0 }, feet: { dx: 16, rx: 10, tone: { of: 0, tint: 0.25 } }, shadow: 38,
    },
    build(c) {
      const [b, inner] = c.P, X = c.X, t = c.side, S = c.S;
      for (const s of [-1, 1]) {
        c.back(c.shape(pathD(featureOf(c, 'ear').d, sideX(c, s)), b));
        c.back(`<path d="M${X(s * 26)} 80C${X(s * 38)} 70 ${X(s * 48)} 80 ${X(s * 46)} 96C${X(s * 45)} 110 ${X(s * 38)} 115 ${X(s * 28)} 110Z" fill="${inner}" opacity=".75"/>`);
      }
      c.body(c.shape(c.sym(S.profiles.body), b));
      c.body(c.shape(c.sym(S.profiles.head), b));
      const tr = pathD(featureOf(c, 'trunk').d, ([across, toward]) => X(across + t * toward));
      c.front(`<g data-part="mouth"><path d="${tr}" fill="${c.pen.paint(b)}" stroke="${line(b)}" stroke-width="1.5" stroke-linejoin="round"/>${[112, 120, 128].map((y) => `<path d="M${X(-5)} ${y}Q54 ${y + 2} ${X(5)} ${y}" stroke="${shade(b, 0.3)}" stroke-width=".9" fill="none" opacity=".6"/>`).join('')}</g>`);
      return anchorsOf(c);
    },
  },
  turtle: {
    kind: 'animal', label: 'turtle-ish', added: 'card#12796',
    pals: [['#8fc07c', '#8a6038', '#f0dc9a'], ['#9ccaa2', '#4f7a5c', '#e9e2a8'], ['#c4d48c', '#a06a3c', '#f4e4b0'], ['#80b8b2', '#3f6a7a', '#e6e8c0'], ['#b2c98a', '#7a5a7c', '#efe0b4']],
    hats: ['beanie', 'beret', 'straw', 'flower', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'mug', 'book'],
    shape: {
      profiles: {
        // the plastron, the pale belly plate, and the head, round and a little small, on a short neck
        body: [[0, 118], [22, 121], [29, 140], [30, 164], [24, 182], [0, 185]],
        head: [[0, 70], [20, 72], [30, 84], [32, 100], [28, 113], [16, 121], [0, 123]],
      },
      tones: { body: 2 },
      features: [
        // the shell, a wide dome behind the body
        { name: 'shell', kind: 'path', side: 'centre', d: [['M', [-44, 176]], ['C', [-50, 128], [-34, 104], [0, 102]], ['C', [34, 104], [50, 128], [44, 176]], ['Z']], tone: 1 },
      ],
      face: { y: 96, es: 12.5, s: 0.95, my: 111, ms: 0.8 }, hat: { dx: 0, y: 71, w: 19 }, neck: { y: 120, w: 22 },
      arms: { y: 146, dx: 33, tone: 0 }, feet: { dx: 18, tone: 0 }, shadow: 46,
    },
    build(c) {
      const [skin, shell, belly] = c.P, X = c.X, S = c.S;
      // its scutes a shade lighter than the shell
      const dome = pathD(featureOf(c, 'shell').d, X);
      c.back(c.shape(dome, shell));
      c.back(`<path d="${dome}" fill="none" stroke="${tint(shell, 0.35)}" stroke-width="3" opacity=".6" transform="translate(0 2)"/>`);
      for (const [dx, y] of [[-34, 132], [34, 132], [-38, 160], [38, 160]]) c.back(`<ellipse cx="${X(dx)}" cy="${y}" rx="${f(6 * c.st)}" ry="9" fill="${tint(shell, 0.28)}" opacity=".7"/>`);
      // the plastron's seams
      const plate = c.sym(S.profiles.body);
      c.body(c.shape(plate, belly));
      for (const y of [140, 160]) c.body(`<path d="M${X(-28)} ${y}Q54 ${y + 3} ${X(28)} ${y}" stroke="${shade(belly, 0.3)}" stroke-width="1.2" fill="none" opacity=".6" clip-path="${c.pen.clip(plate)}"/>`);
      c.body(`<path d="M54 120V184" stroke="${shade(belly, 0.3)}" stroke-width="1.2" opacity=".5"/>`);
      c.body(c.shape(c.sym(S.profiles.head), skin));
      return anchorsOf(c);
    },
  },
  sloth: {
    kind: 'animal', label: 'sloth-ish', added: 'card#12796',
    pals: [['#9aa08a', '#ebe6d2', '#4f4a3a'], ['#8a8e7c', '#e4e2d2', '#463f34'], ['#8f9a84', '#e6e8d6', '#3f4636'], ['#a3a58c', '#efecd8', '#57503e'], ['#949a90', '#e6e6de', '#44443e']],
    hats: ['beanie', 'beret', 'straw', 'flower', 'ladybug'], necks: ['scarf', 'bow'], extras: ['glasses', 'satchel'],
    shape: {
      features: [
        // a shaggy body and a shaggy round head, each a softly scalloped outline
        { name: 'body', kind: 'scallop', side: 'centre', at: [0, 152], r: [32, 33], n: 16, bulge: 1.8 },
        { name: 'head', kind: 'scallop', side: 'centre', at: [0, 97], r: [35, 32], n: 18, bulge: 1.6 },
        // the pale face mask and the dark nose
        { name: 'mask', kind: 'ell', side: 'centre', at: [0, 101], r: [26, 20], tone: 1 },
        { name: 'nose', kind: 'ell', side: 'centre', at: [0, 108], r: [4.6, 3.4], tone: 2 },
        // the long arms, wrapped round the belly in a hug
        { name: 'arm', kind: 'stroke', side: 'pair', width: 9.4, d: [['M', [30, 128]], ['C', [40, 148], [30, 168], [6, 162]]] },
      ],
      face: { y: 97, es: 15, s: 0.95, my: 115, ms: 0.85 }, hat: { dx: 0, y: 66, w: 22 }, neck: { y: 126, w: 28 },
      arms: null, feet: { dx: 14, tone: { of: 0, shade: 0.2 } }, shadow: 34,
    },
    build(c) {
      const [b, m, d] = c.P, X = c.X;
      const body = featureOf(c, 'body'), head = featureOf(c, 'head'), mask = featureOf(c, 'mask'), nose = featureOf(c, 'nose'), arm = featureOf(c, 'arm');
      c.body(c.shape(scallop(X(body.at[0]), body.at[1], body.r[0] * c.st, body.r[1], body.n, body.bulge), b));
      c.body(c.shape(scallop(X(head.at[0]), head.at[1], head.r[0] * c.st, head.r[1], head.n, head.bulge), b));
      // the dark streaks from the eyes
      c.body(`<ellipse cx="${X(mask.at[0])}" cy="${mask.at[1]}" rx="${f(mask.r[0] * c.st)}" ry="${mask.r[1]}" fill="${c.pen.paint(m)}"/>`);
      for (const s of [-1, 1]) c.body(`<path d="M${X(s * 6)} 94Q${X(s * 14)} 90 ${X(s * 22)} 96Q${X(s * 28)} 104 ${X(s * 24)} 110Q${X(s * 16)} 106 ${X(s * 10)} 100Z" fill="${d}" opacity=".85"/>`);
      c.body(`<ellipse cx="${X(nose.at[0])}" cy="${nose.at[1]}" rx="${nose.r[0]}" ry="${nose.r[1]}" fill="${shade(d, 0.2)}"/>`);
      // three claws a paw
      for (const s of [-1, 1]) {
        const hug = pathD(arm.d, sideX(c, s));
        c.front(`<path d="${hug}" stroke="${line(b)}" stroke-width="12" fill="none" stroke-linecap="round"/><path d="${hug}" stroke="${shade(b, 0.08)}" stroke-width="9.4" fill="none" stroke-linecap="round"/>`);
        c.front(`<path d="M${X(s * 4)} 158l${f(-s * 5)} -2M${X(s * 3)} 162l${f(-s * 6)} 0M${X(s * 4)} 166l${f(-s * 5)} 2" stroke="${tint(m, 0.2)}" stroke-width="1.8" stroke-linecap="round"/>`);
      }
      return anchorsOf(c);
    },
  },
  lion: {
    kind: 'animal', label: 'lion cub-ish', added: 'card#12796',
    pals: [['#e8b450', '#b8692f', '#f7e4c0'], ['#efc14e', '#c45a2a', '#fbe8c0'], ['#f6d77c', '#c47a3a', '#fbecd0'], ['#cba36b', '#7a5236', '#f0dcbc'], ['#e9b96b', '#a8562e', '#f8e6c4']],
    hats: ['beret', 'beanie', 'straw', 'flower', 'ladybug'], necks: ['scarf', 'neckerchief', 'bow'], extras: ['glasses', 'satchel', 'mug', 'book'],
    shape: {
      profiles: {
        body: [[0, 118], [18, 122], [24, 142], [26, 164], [23, 182], [0, 185]],
        head: [[0, 66], [22, 68], [32, 80], [35, 98], [31, 113], [20, 123], [0, 126]],
      },
      features: [
        // the tail, thin, with its dark tuft
        { name: 'tail', kind: 'stroke', side: 'key', width: 3.2, d: [['M', [20, 176]], ['C', [40, 178], [44, 158], [40, 146]]] },
        { name: 'tuft', kind: 'ell', side: 'key', at: [40, 142], r: [5.4, 7], tone: 1 },
        // the mane, a scalloped ring framing the face
        { name: 'mane', kind: 'scallop', side: 'centre', at: [0, 96], r: [47, 43], n: 15, bulge: 3.8, tone: 1 },
        { name: 'ear', kind: 'ell', side: 'pair', at: [26, 66], r: [7.5, 7.5] },
        { name: 'belly', kind: 'ell', side: 'centre', at: [0, 152], r: [12, 20], tone: 2 },
        { name: 'muzzle', kind: 'ell', side: 'pair', at: [5.6, 113], r: [6.6, 5.2], tone: 2 },
      ],
      face: { y: 97, es: 13.5, s: 1, my: 117, ms: 0.85 }, hat: { dx: 0, y: 67, w: 20 }, neck: { y: 122, w: 26 },
      arms: { y: 150, dx: 24, tone: 0 }, feet: { dx: 12, tone: { of: 0, shade: 0.12 } }, shadow: 30,
    },
    build(c) {
      const [b, mane, m] = c.P, X = c.X, t = c.side, S = c.S;
      const tail = pathD(featureOf(c, 'tail').d, sideX(c, t)), tuft = featureOf(c, 'tuft'), ring = featureOf(c, 'mane'), ear = featureOf(c, 'ear');
      c.back(`<path d="${tail}" stroke="${line(b)}" stroke-width="5.4" fill="none" stroke-linecap="round"/><path d="${tail}" stroke="${b}" stroke-width="3.2" fill="none" stroke-linecap="round"/>`);
      c.back(`<ellipse cx="${X(t * tuft.at[0])}" cy="${tuft.at[1]}" rx="${tuft.r[0]}" ry="${tuft.r[1]}" fill="${c.pen.paint(mane)}" stroke="${line(mane)}" stroke-width="1.2"/>`);
      c.back(c.shape(scallop(X(ring.at[0]), ring.at[1], ring.r[0] * c.st, ring.r[1], ring.n, ring.bulge), mane));
      for (const s of [-1, 1]) c.back(c.ell(X(s * ear.at[0]), ear.at[1], ear.r[0], ear.r[1], b));
      const body = c.sym(S.profiles.body);
      c.body(c.shape(body, b));
      const belly = featureOf(c, 'belly'), muzzle = featureOf(c, 'muzzle');
      c.body(`<ellipse cx="${X(belly.at[0])}" cy="${belly.at[1]}" rx="${f(belly.r[0] * c.st)}" ry="${belly.r[1]}" fill="${m}" clip-path="${c.pen.clip(body)}" opacity=".8"/>`);
      c.body(c.shape(c.sym(S.profiles.head), b));
      for (const s of [-1, 1]) c.body(`<ellipse cx="${X(s * muzzle.at[0])}" cy="${muzzle.at[1]}" rx="${muzzle.r[0]}" ry="${muzzle.r[1]}" fill="${c.pen.paint(m)}"/>`);
      c.body(c.flat('M50.2 107.6Q54 105.6 57.8 107.6Q56.4 111.4 54 112Q51.6 111.4 50.2 107.6Z', shade(mane, 0.35)));
      return anchorsOf(c);
    },
  },
  strawberry: {
    kind: 'fruit', label: 'strawberry', added: 'card#12796',
    pals: [['#e2384c', '#5f9a48'], ['#f27fa0', '#6aa05a'], ['#b8243e', '#4f8a44'], ['#ec5a78', '#5f9a48'], ['#c83c5a', '#6aa05a']],
    hats: ['ladybug', 'flower', 'beret'], necks: ['bow'], extras: ['glasses', 'book'],
    shape: {
      // a broad heart of a berry, full at the shoulders and round at its foot
      profiles: { body: [[0, 78], [18, 74], [35, 80], [44, 98], [41, 120], [32, 144], [21, 164], [10, 178], [0, 183]] },
      features: [
        // the calyx, a flat star of leaves over the shoulders, and its stalk
        { name: 'stalk', kind: 'stroke', side: 'centre', width: 2, d: [['M', [0, 76]], ['L', [3, 62]]], tone: 1 },
        { name: 'leaf', kind: 'leaf', side: 'centre', at: [0, 78], fan: [[-118, 15, 6], [-80, 15, 6], [-40, 15, 6], [0, 10, 6], [40, 15, 6], [80, 15, 6], [118, 15, 6]], tone: 1 },
      ],
      face: { y: 110, es: 15, s: 1.02, my: 125, ms: 0.95 }, hat: { dx: 0, y: 66, w: 22 }, neck: { y: 152, w: 24 },
      arms: { y: 138, dx: 39, small: true, tone: 0 }, feet: { dx: 11, rx: 6, tone: { of: 0, shade: 0.25 } }, shadow: 30,
    },
    build(c) {
      const [b, g] = c.P, X = c.X, seed = '#f6dd84', S = c.S;
      const berry = c.sym(S.profiles.body);
      c.body(c.shape(berry, b));
      const clip = c.pen.clip(berry);
      for (const [dx, y] of [[-30, 96], [30, 96], [-33, 118], [33, 118], [-23, 140], [23, 140], [-12, 160], [12, 160], [0, 172], [-18, 128], [18, 128], [-7, 150], [7, 150]]) {
        c.body(`<ellipse cx="${X(dx)}" cy="${y}" rx="1.5" ry="2.3" fill="${seed}" clip-path="${clip}"/>`);
      }
      const stalk = pathD(featureOf(c, 'stalk').d, X), leaf = featureOf(c, 'leaf');
      c.body(`<path d="${stalk}" stroke="${line(g)}" stroke-width="3.6" stroke-linecap="round"/><path d="${stalk}" stroke="${g}" stroke-width="2" stroke-linecap="round"/>`);
      for (const [a, l, w] of leaf.fan) c.body(c.leaf(X(leaf.at[0]), leaf.at[1], a, l, w, g));
      return anchorsOf(c);
    },
  },
  apple: {
    kind: 'fruit', label: 'apple', added: 'card#12796',
    pals: [['#d8343c'], ['#9fcb4c'], ['#f0d04c'], ['#c63a5a'], ['#7fbf6a', 'blush']],
    hats: ['ladybug', 'flower', 'straw'], necks: [], extras: ['glasses', 'mug', 'book'],
    shape: {
      // round and full above, tapering a little to its foot, with the dip where the stalk sits
      profiles: { body: [[0, 98], [10, 92], [26, 90], [40, 100], [46, 120], [44, 146], [36, 168], [22, 182], [10, 182], [0, 186]] },
      features: [
        // a tall stalk and its one big leaf — the apple's crest
        { name: 'stalk', kind: 'stroke', side: 'centre', width: 2.8, d: [['M', [0, 98]], ['C', [0, 84], [2, 72], [6, 62]]], tone: '#8a5a34' },
        { name: 'leaf', kind: 'leaf', side: 'centre', at: [4, 76], fan: [[58, 26, 10]], tone: GREENS[0] },
      ],
      face: { y: 124, es: 15, s: 1.02, my: 139, ms: 0.95 }, hat: { dx: -14, y: 92, w: 18 }, neck: null,
      arms: { y: 148, dx: 44, small: true, tone: 0 }, feet: { dx: 14, rx: 7, tone: { of: 0, shade: 0.28 } }, shadow: 38,
    },
    build(c) {
      const [b, blush] = c.P, X = c.X, S = c.S;
      const apple = c.sym(S.profiles.body);
      c.body(c.shape(apple, b));
      if (blush) c.body(`<ellipse cx="${X(c.side * 16)}" cy="124" rx="28" ry="26" fill="${c.pen.soft('#e04a4a', 0.75)}" clip-path="${c.pen.clip(apple)}"/>`);
      c.body(`<path d="M${X(-30)} 112Q${X(-36)} 132 ${X(-30)} 150" stroke="#fff" stroke-width="4" fill="none" opacity=".35" stroke-linecap="round"/>`);
      const stalk = pathD(featureOf(c, 'stalk').d, X), leaf = featureOf(c, 'leaf');
      c.body(`<path d="${stalk}" stroke="#5a3a24" stroke-width="5" fill="none" stroke-linecap="round"/><path d="${stalk}" stroke="#8a5a34" stroke-width="2.8" fill="none" stroke-linecap="round"/>`);
      for (const [a, l, w] of leaf.fan) c.body(c.leaf(X(leaf.at[0]), leaf.at[1], a, l, w, GREENS[0]));
      return anchorsOf(c);
    },
  },
  banana: {
    kind: 'fruit', label: 'banana', added: 'card#12796',
    pals: [['#f4d44a'], ['#dfe06e'], ['#f2c43a', 'spots'], ['#c4574a'], ['#b8c8dc']],
    hats: ['ladybug', 'flower', 'beret'], necks: ['bow', 'scarf'], extras: ['glasses', 'satchel'],
    shape: {
      solid: 'extrude',
      features: [
        // one long crescent standing on its end, curving away to the key's side, its stalk at the top: its whole outline
        { name: 'body', kind: 'outline', side: 'key', pts: [[2, 44], [12, 60], [22, 86], [26, 116], [24, 146], [16, 170], [4, 184], [-6, 184], [-14, 170], [-20, 146], [-22, 116], [-18, 88], [-10, 62], [-4, 46]] },
        { name: 'stalk', kind: 'stroke', side: 'away', width: 4, d: [['M', [1, 48]], ['L', [3, 34]]], tone: '#8a7a4a' },
        { name: 'tip', kind: 'ell', side: 'away', at: [1, 183], r: [4, 2.4], tone: '#5a4232' },
      ],
      face: { y: 100, es: 11.5, s: 0.95, my: 113, ms: 0.85 }, hat: { dx: -3, sided: true, y: 48, w: 12 }, neck: { y: 126, w: 22 },
      arms: { y: 132, dx: 25, small: true, tone: 0 }, feet: { dx: 9, rx: 5, tone: { of: 0, shade: 0.3 } }, shadow: 24,
    },
    build(c) {
      const [b, spots] = c.P, X = c.X, t = c.side, tip = '#5a4232';
      const pts = featureOf(c, 'body').pts.map(([dx, y]) => [54 + t * dx * c.st, y]);
      const body = smooth(pts);
      c.body(c.shape(body, b));
      c.body(`<path d="M${X(t * 12)} 66C${X(t * 20)} 96 ${X(t * 20)} 140 ${X(t * 8)} 176" stroke="${shade(b, 0.2)}" stroke-width="1.6" fill="none" opacity=".55" stroke-linecap="round"/>`);
      c.body(`<path d="M${X(-t * 15)} 98Q${X(-t * 18)} 124 ${X(-t * 15)} 150" stroke="#fff" stroke-width="3.4" fill="none" opacity=".35" stroke-linecap="round"/>`);
      if (spots) for (const [dx, y, r] of [[-12, 96, 1.6], [14, 120, 1.9], [-10, 150, 1.5], [10, 164, 1.7], [16, 90, 1.3]]) c.body(`<circle cx="${X(t * dx)}" cy="${y}" r="${r}" fill="#6a4a2a" opacity=".55"/>`);
      const stalk = pathD(featureOf(c, 'stalk').d, sideX(c, -t)), end = featureOf(c, 'tip');
      c.body(`<path d="${stalk}" stroke="${tip}" stroke-width="6.4" stroke-linecap="round"/><path d="${stalk}" stroke="#8a7a4a" stroke-width="4" stroke-linecap="round"/>`);
      c.body(`<ellipse cx="${X(-t * end.at[0])}" cy="${end.at[1]}" rx="${end.r[0]}" ry="${end.r[1]}" fill="${tip}"/>`);
      return anchorsOf(c);
    },
  },
  lemon: {
    kind: 'fruit', label: 'lemon', added: 'card#12796',
    pals: [['#f6dc3c'], ['#c9dc4c'], ['#f6c94a'], ['#f2e88a'], ['#ead23c', 'leaf']],
    hats: ['ladybug', 'flower', 'beret', 'straw'], necks: [], extras: ['glasses', 'mug', 'book'],
    shape: {
      solid: 'extrude',
      features: [
        // lying on its side: a wide oval with a nub at each end, low and broad — its whole outline
        { name: 'body', kind: 'outline', side: 'centre', pts: [[0, 98], [22, 100], [38, 112], [45, 132], [50, 146], [43, 160], [32, 178], [0, 184], [-32, 178], [-43, 160], [-50, 146], [-45, 132], [-38, 112], [-22, 100]] },
        // a little stalk and two leaves on top
        { name: 'stalk', kind: 'stroke', side: 'centre', width: 3, d: [['M', [0, 100]], ['L', [2, 92]]], tone: '#6a5a3a' },
        { name: 'leaf', kind: 'leaf', side: 'centre', at: [2, 94], fan: [[62, 18, 7]], tone: GREENS[1] },
        { name: 'leaf', kind: 'leaf', side: 'centre', at: [1, 94], fan: [[-48, 14, 6]], tone: GREENS[2] },
      ],
      face: { y: 124, es: 15, s: 1, my: 138, ms: 0.95 }, hat: { dx: -14, y: 100, w: 18 }, neck: null,
      arms: { y: 156, dx: 42, small: true, tone: 0 }, feet: { dx: 15, rx: 6, tone: { of: 0, shade: 0.3 } }, shadow: 40,
    },
    build(c) {
      const [b] = c.P, X = c.X, S = c.S;
      const lemon = smooth(featureOf(c, 'body').pts.map(([dx, y]) => [X(dx), y]));
      c.body(c.shape(lemon, b));
      const clip = c.pen.clip(lemon);
      for (const [dx, y] of [[-24, 120], [-14, 112], [20, 116], [30, 132], [-32, 146], [14, 170], [-20, 168], [32, 158]]) c.body(`<circle cx="${X(dx)}" cy="${y}" r="1" fill="${shade(b, 0.25)}" opacity=".55" clip-path="${clip}"/>`);
      c.body(`<path d="M${X(-30)} 126Q${X(-36)} 140 ${X(-32)} 156" stroke="#fff" stroke-width="3.8" fill="none" opacity=".4" stroke-linecap="round"/>`);
      c.body(`<path d="${pathD(featureOf(c, 'stalk').d, X)}" stroke="#6a5a3a" stroke-width="3" stroke-linecap="round"/>`);
      for (const leaf of S.features.filter((ft) => ft.name === 'leaf')) for (const [a, l, w] of leaf.fan) c.body(c.leaf(X(leaf.at[0]), leaf.at[1], a, l, w, leaf.tone));
      return anchorsOf(c);
    },
  },
  dragonfruit: {
    kind: 'fruit', label: 'dragon fruit', added: 'card#12796',
    pals: [['#e2408a', '#8fc24a'], ['#d84aa0', '#9ac04a'], ['#c3306c', '#6fa04a'], ['#f27ab0', '#a8c84a'], ['#f0607e', '#7fb04a']],
    hats: ['ladybug', 'flower', 'beret'], necks: ['bow', 'neckerchief'], extras: ['glasses', 'satchel', 'book'],
    shape: {
      profiles: { body: [[0, 64], [22, 68], [36, 84], [42, 110], [42, 140], [36, 166], [22, 182], [0, 186]] },
      features: [
        // the scale-flames standing out of the outline, and the crown at the top, green at their tips
        { name: 'flame', kind: 'leaf', side: 'pair', at: [28, 88], fan: [[50, 14, 6.5]] },
        { name: 'flame', kind: 'leaf', side: 'pair', at: [36, 116], fan: [[75, 14, 6.5]] },
        { name: 'flame', kind: 'leaf', side: 'pair', at: [36, 146], fan: [[100, 14, 6.5]] },
        { name: 'flame', kind: 'leaf', side: 'pair', at: [26, 170], fan: [[125, 14, 6.5]] },
        { name: 'crown', kind: 'leaf', side: 'centre', at: [-8, 70], fan: [[-24, 22, 7.5]] },
        { name: 'crown', kind: 'leaf', side: 'centre', at: [0, 70], fan: [[0, 26, 7.5]] },
        { name: 'crown', kind: 'leaf', side: 'centre', at: [8, 70], fan: [[24, 22, 7.5]] },
      ],
      face: { y: 108, es: 15, s: 1.02, my: 122, ms: 0.95 }, hat: { dx: 0, y: 62, w: 20 }, neck: { y: 136, w: 30 },
      arms: { y: 146, dx: 40, small: true, tone: 0 }, feet: { dx: 15, tone: { of: 0, shade: 0.25 } }, shadow: 38,
    },
    build(c) {
      const [b, g] = c.P, X = c.X, S = c.S;
      const flame = (x, y, ang, len, wid) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)})"><path d="${leafD(len, wid)}" fill="${c.pen.paint(b)}" stroke="${line(b)}" stroke-width="1.3" stroke-linejoin="round"/><path d="M0 ${f(-len * 0.55)}C${f(wid * 0.6)} ${f(-len * 0.7)} ${f(wid * 0.3)} ${f(-len * 0.92)} 0 ${f(-len)}C${f(-wid * 0.3)} ${f(-len * 0.92)} ${f(-wid * 0.6)} ${f(-len * 0.7)} 0 ${f(-len * 0.55)}Z" fill="${g}"/></g>`;
      for (const { at: [dx, y], fan: [[a, l, w]] } of S.features.filter((ft) => ft.name === 'flame')) for (const s of [-1, 1]) c.back(flame(X(s * dx), y, s * a, l, w));
      for (const { at: [dx, y], fan: [[a, l, w]] } of S.features.filter((ft) => ft.name === 'crown')) c.back(flame(X(dx), y, a, l, w));
      const fruit = c.sym(S.profiles.body);
      c.body(c.shape(fruit, b));
      // the flat scales on the skin, in rows, each a soft green-tipped arc
      for (const [dx, y] of [[-18, 86], [18, 86], [0, 150], [-24, 132], [24, 132], [-14, 172], [14, 172]]) c.body(`<path d="M${X(dx - 8)} ${y + 6}Q${X(dx)} ${y - 6} ${X(dx + 8)} ${y + 6}" stroke="${g}" stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".85"/>`);
      return anchorsOf(c);
    },
  },
  peach: {
    kind: 'fruit', label: 'peach', added: 'card#12796',
    pals: [['#f7b48c', '#ef6f62'], ['#f7d2c8', '#f08f9c'], ['#f5a07a', '#e8584a'], ['#f2c0a8', '#e27a86'], ['#eea69a', '#d9586e']],
    hats: ['ladybug', 'flower', 'beret', 'straw'], necks: [], extras: ['glasses', 'mug', 'book'],
    shape: {
      // a squat, heart-topped peach with its pointed tip, broad and low
      profiles: { body: [[0, 96], [8, 88], [22, 86], [38, 96], [48, 118], [48, 144], [42, 164], [30, 180], [12, 186], [0, 186]] },
      features: [
        { name: 'stalk', kind: 'stroke', side: 'centre', width: 3.4, d: [['M', [0, 92]], ['L', [-2, 82]]], tone: '#6a4a2a' },
        { name: 'leaf', kind: 'leaf', side: 'centre', at: [-2, 84], fan: [[-58, 18, 7.5], [52, 18, 7.5]], tone: GREENS[2] },
      ],
      face: { y: 122, es: 16, s: 1.02, my: 137, ms: 0.95 }, hat: { dx: 18, sided: true, y: 90, w: 18 }, neck: null,
      arms: { y: 150, dx: 47, small: true, tone: 0 }, feet: { dx: 18, tone: { of: 0, shade: 0.25 } }, shadow: 44,
    },
    build(c) {
      const [b, blush] = c.P, X = c.X, t = c.side, S = c.S;
      const peach = c.sym(S.profiles.body);
      c.body(c.shape(peach, b));
      const clip = c.pen.clip(peach);
      c.body(`<ellipse cx="${X(t * 22)}" cy="132" rx="34" ry="40" fill="${c.pen.soft(blush, 0.8)}" clip-path="${clip}"/>`);
      // the cleft, a soft line from the top down one side, and the fuzz's sheen
      c.body(`<path d="M54 96C${X(-t * 6)} 120 ${X(-t * 8)} 150 ${X(-t * 2)} 184" stroke="${shade(b, 0.28)}" stroke-width="1.8" fill="none" opacity=".6" stroke-linecap="round"/>`);
      c.body(`<path d="M${X(-34)} 116Q${X(-40)} 134 ${X(-34)} 152" stroke="#fff" stroke-width="5" fill="none" opacity=".3" stroke-linecap="round"/>`);
      c.body(`<path d="${pathD(featureOf(c, 'stalk').d, X)}" stroke="#6a4a2a" stroke-width="3.4" stroke-linecap="round"/>`);
      const leaf = featureOf(c, 'leaf');
      for (const [a, l, w] of leaf.fan) c.body(c.leaf(X(leaf.at[0]), leaf.at[1], a, l, w, GREENS[2]));
      return anchorsOf(c);
    },
  },
  pineapple: {
    kind: 'fruit', label: 'pineapple', added: 'card#12796',
    pals: [['#e8b33a', '#5f9a48'], ['#f2cc5c', '#4f8a44'], ['#d89a3c', '#6aa05a'], ['#c97a3a', '#3f7f50'], ['#f0d48a', '#79a85a']],
    hats: ['ladybug', 'flower'], necks: ['bow', 'scarf'], extras: ['glasses', 'mug', 'book'],
    shape: {
      profiles: { body: [[0, 94], [19, 96], [29, 110], [33, 134], [32, 158], [26, 176], [13, 185], [0, 186]] },
      features: [
        // the crown (its neck sits low on the fruit, so no satchel: one would hang below the foot line): tall spiky leaves
        // fanned up from the top
        { name: 'leaf', kind: 'leaf', side: 'centre', at: [0, 98], fan: [[-52, 30, 6], [52, 30, 6], [-30, 40, 6.5], [30, 40, 6.5], [-12, 50, 6.5], [12, 50, 6.5], [0, 58, 6]], tone: 1 },
      ],
      face: { y: 122, es: 12, s: 0.95, my: 136, ms: 0.9 }, hat: { dx: 0, y: 46, w: 12 }, neck: { y: 150, w: 26 },
      arms: { y: 148, dx: 31, small: true, tone: 0 }, feet: { dx: 12, tone: { of: 0, shade: 0.3 } }, shadow: 30,
    },
    build(c) {
      const [b, g] = c.P, X = c.X, S = c.S, leaf = featureOf(c, 'leaf');
      for (const [a, l, w] of leaf.fan) c.back(c.leaf(X(leaf.at[0]), leaf.at[1], a, l, w, a === 0 ? tint(g, 0.1) : g));
      const fruit = c.sym(S.profiles.body);
      c.body(c.shape(fruit, b));
      // the diamond weave, clipped to the fruit, a dot at each crossing
      const clip = c.pen.clip(fruit), lc = shade(b, 0.3);
      let weave = '';
      for (let k = -6; k <= 6; k++) weave += `M${X(k * 12 - 40)} 90L${X(k * 12 + 60)} 190M${X(k * 12 + 40)} 90L${X(k * 12 - 60)} 190`;
      c.body(`<path d="${weave}" stroke="${lc}" stroke-width="1.2" fill="none" opacity=".55" clip-path="${clip}"/>`);
      for (let r = 0; r < 8; r++) for (let k = -4; k <= 4; k++) { const y = 102 + r * 12, dx = k * 12 + (r % 2 ? 6 : 0); c.body(`<circle cx="${X(dx)}" cy="${y}" r="1.2" fill="${shade(b, 0.45)}" opacity=".5" clip-path="${clip}"/>`); }
      return anchorsOf(c);
    },
  },
  watermelon: {
    kind: 'fruit', label: 'watermelon slice', added: 'card#12796',
    pals: [['#ef4a5c', '#3f8a4a'], ['#f4d24a', '#3f8a4a'], ['#f58a9a', '#4f9a5a'], ['#e13248', '#2f6f3c'], ['#f6a0b8', '#6aa05a']],
    hats: ['ladybug', 'flower', 'straw'], necks: [], extras: ['glasses', 'book'],
    shape: {
      solid: 'extrude',
      features: [
        // a wedge standing on its rind: a soft point at the top, the rind's arc for its foot (the cut face the flesh's
        // colour, its pale band and rind paint)
        { name: 'body', kind: 'path', side: 'centre', d: [['M', [-4, 66]], ['Q', [0, 60], [4, 66]], ['L', [46, 160]], ['Q', [52, 170], [44, 176]], ['Q', [0, 192], [-44, 176]], ['Q', [-52, 170], [-46, 160]], ['Z']] },
      ],
      face: { y: 120, es: 13, s: 0.98, my: 134, ms: 0.9 }, hat: { dx: 0, y: 64, w: 12 }, neck: null,
      arms: { y: 148, dx: 38, small: true, tone: { of: 0, shade: 0.05 } }, feet: { dx: 16, rx: 7, tone: 1 }, shadow: 44,
    },
    build(c) {
      const [b, rind] = c.P, X = c.X, pale = '#f4f6e2';
      c.body(c.shape(pathD(featureOf(c, 'body').d, X), rind));
      const flesh = `M${X(-3.4)} 72Q54 67 ${X(3.4)} 72L${X(40)} 158Q${X(44)} 165 ${X(38)} 168Q54 180 ${X(-38)} 168Q${X(-44)} 165 ${X(-40)} 158Z`;
      c.body(`<path d="${flesh}" fill="${pale}" stroke="${tint(rind, 0.5)}" stroke-width="1"/>`);
      const inner = `M${X(-3)} 76Q54 72 ${X(3)} 76L${X(36)} 154Q${X(39)} 160 ${X(34)} 162Q54 172 ${X(-34)} 162Q${X(-39)} 160 ${X(-36)} 154Z`;
      c.body(`<path d="${inner}" fill="${c.pen.paint(b)}"/>`);
      for (const [dx, y, a] of [[-8, 100, -20], [10, 108, 20], [-22, 142, -30], [22, 144, 30], [-4, 152, 0], [-14, 124, -10], [16, 128, 15]]) c.body(`<ellipse cx="${X(dx)}" cy="${y}" rx="1.7" ry="3" transform="rotate(${a} ${X(dx)} ${y})" fill="#2e2428"/>`);
      return anchorsOf(c);
    },
  },
  avocado: {
    kind: 'fruit', label: 'avocado half', added: 'card#12796',
    pals: [['#4f7a30', '#dfe48e', '#8a5a3a'], ['#3a4a2c', '#e6e89c', '#7a4a2c'], ['#6f9a3c', '#ecebaa', '#9a6a3a'], ['#59683c', '#d6dc8a', '#6a4030'], ['#4a6a4c', '#e2e6ac', '#a0703c']],
    hats: ['ladybug', 'flower', 'beret'], necks: ['bow'], extras: ['glasses', 'book'],
    shape: {
      profiles: {
        // the half, cut face to the viewer: a pear of dark skin, the pale flesh inside it greening toward the skin
        body: [[0, 66], [14, 68], [23, 80], [29, 102], [39, 130], [42, 154], [36, 175], [20, 185], [0, 186]],
        flesh: [[0, 71], [11, 73], [19, 84], [25, 104], [34, 131], [37, 154], [31, 172], [17, 180], [0, 181]],
      },
      tones: { flesh: 1 },
      features: [
        // the pit, round and glossy, low in the belly
        { name: 'pit', kind: 'ell', side: 'centre', at: [0, 152], r: [16, 16], tone: 2 },
      ],
      face: { y: 104, es: 12, s: 0.95, my: 117, ms: 0.85 }, hat: { dx: 0, y: 67, w: 16 }, neck: { y: 132, w: 30 },
      arms: { y: 140, dx: 37, small: true, tone: 0 }, feet: { dx: 15, tone: 0 }, shadow: 38,
    },
    build(c) {
      const [skin, flesh, pit] = c.P, X = c.X, S = c.S;
      const outer = c.sym(S.profiles.body);
      c.body(c.shape(outer, skin));
      const inner = c.sym(S.profiles.flesh);
      const id = c.pen.uid();
      c.pen.defs.push(`<radialGradient id="${id}" cx=".5" cy=".62" r=".62"><stop offset="0" stop-color="${tint(flesh, 0.3)}"/><stop offset=".62" stop-color="${flesh}"/><stop offset="1" stop-color="${mix(flesh, skin, 0.45)}"/></radialGradient>`);
      c.body(`<path d="${inner}" fill="url(#${id})"/>`);
      const P = featureOf(c, 'pit');
      c.body(`<circle cx="${X(P.at[0])}" cy="${P.at[1]}" r="${f(P.r[0] * c.st)}" fill="${c.pen.paint(pit)}" stroke="${line(pit)}" stroke-width="1.4"/><ellipse cx="${X(-6)}" cy="145" rx="4.6" ry="3" fill="#fff" opacity=".35"/>`);
      return anchorsOf(c);
    },
  },
  mango: {
    kind: 'fruit', label: 'mango', added: 'card#12796',
    pals: [['#8fc04c', '#f2c84a', '#ec5e4a'], ['#f2c84a', '#f4a03a', '#e6484a'], ['#f4d85c', '#f6b23a', '#f08a4a'], ['#a8c85a', '#e8d05a', '#d6485c'], ['#e8a43a', '#ec6a3a', '#c8304a']],
    hats: ['ladybug', 'flower', 'beret'], necks: ['bow', 'neckerchief'], extras: ['glasses', 'satchel', 'book'],
    shape: {
      solid: 'extrude',
      features: [
        // a kidney: one long oval leaning to the key's side, the inner curve dented, green below ripening to a red cheek —
        // its whole outline
        { name: 'body', kind: 'outline', side: 'key', pts: [[6, 60], [22, 66], [36, 84], [42, 112], [40, 142], [32, 166], [18, 182], [0, 186], [-16, 180], [-28, 160], [-30, 136], [-26, 114], [-26, 96], [-22, 76], [-10, 62]], tone: 1 },
        { name: 'stalk', kind: 'stroke', side: 'key', width: 3.4, d: [['M', [4, 62]], ['L', [6, 50]]], tone: '#5a4028' },
        { name: 'leaf', kind: 'leaf', side: 'key', at: [6, 52], fan: [[70, 16, 6.5]], tone: GREENS[2] },
      ],
      face: { y: 110, es: 14, s: 1, my: 124, ms: 0.9 }, hat: { dx: -6, sided: true, y: 62, w: 16 }, neck: { y: 138, w: 28 },
      arms: { y: 146, dx: 36, small: true, tone: 1 }, feet: { dx: 13, rx: 6, tone: { of: 0, shade: 0.3 } }, shadow: 34,
    },
    build(c) {
      const [g, y, r] = c.P, X = c.X, t = c.side;
      const pts = featureOf(c, 'body').pts.map(([dx, yy]) => [54 + t * dx * c.st, yy]);
      const body = smooth(pts);
      const id = c.pen.uid();
      c.pen.defs.push(`<linearGradient id="${id}" x1="${t < 0 ? 1 : 0}" y1="1" x2="${t < 0 ? 0 : 1}" y2="0"><stop offset=".08" stop-color="${g}"/><stop offset=".5" stop-color="${y}"/><stop offset=".92" stop-color="${r}"/></linearGradient>`);
      c.body(`<path d="${body}" fill="url(#${id})" stroke="${line(y)}" stroke-width="1.6" stroke-linejoin="round"/>`);
      c.body(`<ellipse cx="${X(t * 14)}" cy="96" rx="20" ry="22" fill="${c.pen.soft(tint(y, 0.6), 0.55)}" clip-path="${c.pen.clip(body)}"/>`);
      const leaf = featureOf(c, 'leaf');
      c.body(`<path d="${pathD(featureOf(c, 'stalk').d, sideX(c, t))}" stroke="#5a4028" stroke-width="3.4" stroke-linecap="round"/>`);
      for (const [a, l, w] of leaf.fan) c.body(c.leaf(X(t * leaf.at[0]), leaf.at[1], t * a, l, w, GREENS[2]));
      return anchorsOf(c);
    },
  },
  kiwi: {
    kind: 'fruit', label: 'kiwi half', added: 'card#12796',
    pals: [['#86c43c', '#7a5a3a'], ['#e6d84a', '#8a6a40'], ['#a2d24e', '#6a4a30'], ['#c4d84a', '#7a5a3a'], ['#70b040', '#5a4030']],
    hats: ['ladybug', 'flower', 'beret', 'straw'], necks: [], extras: ['glasses', 'mug', 'book'],
    shape: {
      solid: 'extrude',
      features: [
        // the half, cut face to the viewer: the fuzzy brown skin's rim, the bright flesh, its pale heart and its ring of seeds
        { name: 'body', kind: 'scallop', side: 'centre', at: [0, 132], r: [48, 48], n: 34, bulge: 0.9, tone: 1 },
        { name: 'flesh', kind: 'ell', side: 'centre', at: [0, 132], r: [43, 43] },
      ],
      face: { y: 104, es: 15, s: 0.98, my: 118, ms: 0.85 }, hat: { dx: 0, y: 86, w: 20 }, neck: null,
      arms: { y: 140, dx: 47, small: true, tone: 1 }, feet: { dx: 16, tone: 1 }, shadow: 42,
    },
    build(c) {
      const [flesh, skin] = c.P, X = c.X, rim = featureOf(c, 'body'), cut = featureOf(c, 'flesh'), cy = rim.at[1], R = rim.r[1];
      c.body(c.shape(scallop(X(rim.at[0]), cy, rim.r[0] * c.st, R, rim.n, rim.bulge), skin));
      const id = c.pen.uid();
      c.pen.defs.push(`<radialGradient id="${id}" cx=".5" cy=".55" r=".55"><stop offset="0" stop-color="${tint(flesh, 0.55)}"/><stop offset=".45" stop-color="${flesh}"/><stop offset="1" stop-color="${shade(flesh, 0.12)}"/></radialGradient>`);
      c.body(`<ellipse cx="${X(cut.at[0])}" cy="${cut.at[1]}" rx="${f(cut.r[0] * c.st)}" ry="${cut.r[1]}" fill="url(#${id})"/>`);
      const hy = cy + 12;
      for (let i = 0; i < 16; i++) { const a = (i / 16) * 2 * Math.PI, rr = 15 + (i % 2) * 3; c.body(`<ellipse cx="${f(54 + Math.cos(a) * rr * c.st)}" cy="${f(hy + Math.sin(a) * rr * 0.9)}" rx="1.3" ry="2.3" transform="rotate(${f(a * 180 / Math.PI + 90)} ${f(54 + Math.cos(a) * rr * c.st)} ${f(hy + Math.sin(a) * rr * 0.9)})" fill="#2a2024"/>`); }
      c.body(`<ellipse cx="54" cy="${hy}" rx="${f(8 * c.st)}" ry="7" fill="${c.pen.soft('#fbf8e2', 0.95)}"/>`);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * Math.PI; c.body(`<path d="M${f(54 + Math.cos(a) * 9 * c.st)} ${f(hy + Math.sin(a) * 8)}L${f(54 + Math.cos(a) * 34 * c.st)} ${f(hy + Math.sin(a) * 30)}" stroke="${tint(flesh, 0.5)}" stroke-width=".8" opacity=".5"/>`); }
      return anchorsOf(c);
    },
  },
  starfruit: {
    kind: 'fruit', label: 'starfruit', added: 'card#12796',
    pals: [['#f2cf4a'], ['#e3dc72'], ['#f6b84c'], ['#cfe074'], ['#f7e3a0']],
    hats: ['ladybug', 'flower', 'beret'], necks: [], extras: ['glasses'],
    shape: {
      solid: 'extrude',
      features: [
        // a five-pointed star with rounded points, centred at `at`, its points `r[0]` out and its notches `r[1]`: the
        // top point its crown, two its arms and two its feet
        { name: 'body', kind: 'star', side: 'centre', at: [0, 142], r: [54, 30], n: 5 },
      ],
      face: { y: 124, es: 12, s: 0.95, my: 137, ms: 0.85 }, hat: { dx: 0, y: 88, w: 12 }, neck: null,
      arms: null, feet: null, shadow: 36,
    },
    build(c) {
      const [b] = c.P, star = featureOf(c, 'body'), cy = star.at[1], Ro = star.r[0], Ri = star.r[1];
      const pts = [];
      for (let i = 0; i < star.n * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / star.n, r = i % 2 ? Ri : Ro; pts.push([54 + Math.cos(a) * r * c.st, cy + Math.sin(a) * r * (i === 4 || i === 6 ? 0.96 : 1)]); }
      c.body(c.shape(smooth(pts), b));
      // the ridges, a pale line from the heart out to each point
      for (let i = 0; i < star.n * 2; i += 2) { const a = -Math.PI / 2 + i * Math.PI / star.n; c.body(`<path d="M54 ${cy}L${f(54 + Math.cos(a) * (Ro - 10) * c.st)} ${f(cy + Math.sin(a) * (Ro - 10))}" stroke="${tint(b, 0.5)}" stroke-width="2" stroke-linecap="round" opacity=".7"/>`); }
      c.body(`<path d="M${f(54 - 6)} ${cy - 46}L54 ${cy - 56}" stroke="#6a5a3a" stroke-width="2.6" stroke-linecap="round"/>`);
      return anchorsOf(c);
    },
  },
};
/**
 * WITHHELD — the one closed list a ruling on FLOOR.md § 14 item 33(1) edits. Each entry removes one
 * member from every list it appears in: `hat:<name>` from every species' hat list, `<species>:<hex>` one
 * colourway. The operator's ruling of 2026-10-06 ("flagged items: Use your recommendations", applied by
 * the seat as withholding all three) withholds the three members § 10.5 named for review: the `sprig`
 * hat, the radish's near-white colourway and the turnip's lavender one. Withdrawing a member moves every
 * key whose draw landed past it — that ruling's stated cost.
 */
export const WITHHELD = Object.freeze(['hat:sprig', 'radish:#e9d6d2', 'turnip:#7d6aa8']);

const withheld = new Set(WITHHELD);
const keepHat = (h) => !withheld.has(`hat:${h}`);

/** The species, each with its closed lists after WITHHELD — the generator's one home for them. */
export const SPECIES = Object.freeze(Object.fromEntries(Object.entries(APPROVED).map(([k, sp]) => [k, Object.freeze({
  ...sp,
  pals: sp.pals.filter((p) => !withheld.has(`${k}:${p[0]}`)),
  hats: sp.hats.filter(keepHat),
})])));

/**
 * The species list, in its one fixed order: the approved sheet's species in the order the salt was searched over,
 * then the species each later card added, appended in the order they were drawn.
 *
 * ⛔ ONE LITERAL LINE, AND THE SERVER READS IT (card#12443). `App\Characters\SpeciesList` parses exactly this line —
 * `export const SPECIES_KEYS = Object.freeze([ … ]);`, single-quoted ASCII keys of at most 16 bytes (the width of
 * `seats.species`) — to allocate each seat's body (docs/design/FLEET-STATE.md § 6.13), so the list has one source and
 * two readers, and `TheSpeciesListHasOneSourceTest` holds the PHP reading equal to what `node` imports. Keep it on one
 * line and written out, equal, in order, to `Object.keys(SPECIES)`.
 *
 * The list GROWS BY APPENDING and never shrinks under a seat: a seat's species is stored at its creation, so an
 * appended species moves no seat (FLOOR.md § 10.4's growth bullet); removing one is D2 § 6.13's process rule.
 */
export const SPECIES_KEYS = Object.freeze(['fox', 'bear', 'rabbit', 'owl', 'frog', 'mole', 'hedgehog', 'otter', 'radish', 'turnip', 'mushroom', 'peapod', 'carrot', 'eggplant', 'pumpkin', 'potato', 'penguin', 'snail', 'sheep', 'deer', 'corn', 'broccoli', 'pepper', 'cabbage', 'cat', 'panda', 'koala', 'raccoon', 'duck', 'axolotl', 'capybara', 'pig', 'elephant', 'turtle', 'sloth', 'lion', 'strawberry', 'apple', 'banana', 'lemon', 'dragonfruit', 'peach', 'pineapple', 'watermelon', 'avocado', 'mango', 'kiwi', 'starfruit']);

// ---- the shared dimensions (closed populations) ----
export const EYES = ['round', 'sparkle', 'happy', 'sleepy', 'bead'];
export const MOUTHS = ['smile', 'open', 'cat', 'tiny', 'grin'];
export const BLUSH = [0, 0.5, 0.8];
export const BROWS = ['none', 'none', 'soft', 'worried'];
// card#12444: a 6 % spread (it was 16 %, from 0.84), so the taller rect is filled and no seat reads as a child of its
// neighbour; the largest is unchanged, so the frame-bounds leg's worst case is the same drawing, and `size` is its own
// draw field, so nothing else a key draws re-rolls.
export const SIZES = [0.94, 0.97, 1.0];
export const STOUT = [0.93, 1, 1.07];
export const TILTS = [-3, 0, 3];
export const ACCENTS = ['#c8553d', '#e0a43a', '#7f9f6a', '#6f8fb0', '#94627e', '#f2e6cf', '#4f8a87', '#d97f8f'];

/**
 * The draw field the species is selected under — the salt (FLOOR.md § 10.4's salt bullet): searched once per list and
 * fixed until the list next grows. `species:s1` was the first field keeping every room of the committed roster distinct
 * over the approved sixteen (card#11046); `species:s3` is the first doing so, for the roster and the control, over the
 * twenty-four the list grew to (card#12212, the operator's ruling of 2026-10-23). A re-pick is surfaced, never silent.
 */
export const SPECIES_FIELD = 'species:s3';

/**
 * The species a key draws — since card#12443 the server's PREFERENCE for a seat (D2 § 6.13 allocates the body it
 * delivers, starting from this draw) and the harness's own sheet; the painter never draws a seat or an intern from it.
 * An intern key (`seat~<call_id>`, § 10.4) is a key like any other here: its body on a floor is its own delivered
 * `subagents[].species` (card#13258), and this is what a sheet with nothing delivered shows.
 * @param {string} key @returns {string}
 */
export function speciesOf(key) {
  return pick(key, SPECIES_FIELD, SPECIES_KEYS);
}

/**
 * A key's recipe: one independent draw per named field (seed.js's `draw`). `force` is the species to draw the body as —
 * a seat's or an intern's DELIVERED species (`character.species`, card#12443; `subagents[].species`, card#13258) — and
 * every other field is still the key's own draw.
 * A forced species this tree does not hold is a throw naming it, which the painter draws as FLOOR.md § 9 F14's
 * placeholder; it never falls back to the key's own body.
 */
export function recipe(key, force) {
  if (force !== undefined && force !== null && !Object.hasOwn(SPECIES, force)) {
    throw new RangeError(`no species "${force}" in this character tree (SPECIES_KEYS); the seat object names a body this tree cannot draw`);
  }
  const species = force || speciesOf(key);
  const sp = SPECIES[species];
  const variant = sp.variant ? sp.variant(key) : null;
  return {
    key, species, variant, pal: draw(key, 'pal') % sp.pals.length,
    stout: pick(key, 'stout', STOUT), size: pick(key, 'size', SIZES), tilt: pick(key, 'tilt', TILTS),
    eyes: pick(key, 'eyes', EYES), mouth: pick(key, 'mouth', MOUTHS), blush: pick(key, 'blush', BLUSH), brows: pick(key, 'brows', BROWS),
    hatDraw: draw(key, 'hat'), neckDraw: draw(key, 'neck'), extra: pick(key, 'extra', ['none', 'none', ...sp.extras]),
    acc1: pick(key, 'acc1', ACCENTS), acc2: pick(key, 'acc2', ACCENTS),
  };
}

// ---- shared feature painters ----
// THE FACE (card#12444), re-scaled for the floor's fit zoom (the sampler measured 0.81 CSS px per scene px at the
// 1,280 × 800 reference viewport, where the approved sheet's eye was 1.5 CSS px in radius). EYE_K scales every
// eye, lid and glint; BROW_K the brows' stroke and reach; MOUTH_K the mouth; all about the species' own face anchors, so
// no species' face moves. `X` is the EXPRESSION the pose asks for (`EXPRESSIONS`): the lids' closure, where the eyes
// look, how wide they are, whether a `happy` key's shut eyes open to look, and which brows and mouth override the key's own.
export const EYE_K = 1.5;
export const BROW_K = 1.6;
export const MOUTH_K = 1.3;
/** The eye's outline — a thin lash line over the top of every open eye, so the eye reads as a shape and not a dot. */
const LASH = '#1d1418';
function eyesSvg(pen, F, style, X = {}) {
  const wide = X.wide ?? 1, s = F.s * EYE_K * wide, out = [];
  const lx = (X.look?.dx ?? 0) * s, ly = (X.look?.dy ?? 0) * s;
  const lid = X.lid ?? 0;                     // 0 open … 1 shut: the upper lid comes down over the eye by this share
  for (const side of [-1, 1]) {
    const x = 54 + side * F.es, y = F.y;
    if (style === 'happy' && lid < 0.3 && !X.open) { out.push(`<path d="M${f(x - 4.2 * s)} ${f(y + 1.2 * s)}Q${f(x)} ${f(y - 4.8 * s)} ${f(x + 4.2 * s)} ${f(y + 1.2 * s)}" stroke="${EYE}" stroke-width="${f(2.2 * s)}" fill="none" stroke-linecap="round"/>`); continue; }
    // the eye's body — round, sparkle, bead or sleepy — then the pupil's highlight, the lid cut and the lash line
    const rx = style === 'bead' ? 3.1 * s : style === 'sparkle' ? 4.3 * s : 3.9 * s;
    const ry = style === 'bead' ? 3.1 * s : style === 'sparkle' ? 5.4 * s : 4.5 * s;
    const top = y - ry + lid * 2 * ry;         // the lid's edge
    const cut = pen.clip(`M${f(x - rx - 2)} ${f(top)}H${f(x + rx + 2)}V${f(y + ry + 2)}H${f(x - rx - 2)}Z`);
    let body = `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${EYE}"/>`;
    if (style === 'sparkle') body += `<ellipse cx="${f(x + lx)}" cy="${f(y + 2.4 * s + ly)}" rx="${f(2.9 * s)}" ry="${f(2.3 * s)}" fill="#6b4a3e" opacity=".75"/>`;
    const glintR = style === 'bead' ? 1.1 * s : 1.7 * s;
    body += `<circle cx="${f(x - 1.3 * s + lx)}" cy="${f(y - 1.7 * s + ly)}" r="${f(glintR)}" fill="${GLINT}"/><circle cx="${f(x + 1.4 * s + lx)}" cy="${f(y + 1.7 * s + ly)}" r="${f(0.75 * s)}" fill="${GLINT}" opacity=".9"/>`;
    const sleepy = style === 'sleepy' ? Math.max(lid, 0.35) : lid;
    const sTop = y - ry + sleepy * 2 * ry;
    const sCut = sleepy === lid ? cut : pen.clip(`M${f(x - rx - 2)} ${f(sTop)}H${f(x + rx + 2)}V${f(y + ry + 2)}H${f(x - rx - 2)}Z`);
    out.push(`<g clip-path="${sCut}">${body}</g>`);
    // the lash line: along the lid's edge where it has come down, else a soft arc over the eye's top
    if (sleepy > 0.05) out.push(`<path d="M${f(x - rx - 0.4 * s)} ${f(sTop + 0.2 * s)}Q${f(x)} ${f(sTop - 0.9 * s)} ${f(x + rx + 0.4 * s)} ${f(sTop + 0.2 * s)}" stroke="${LASH}" stroke-width="${f(1.4 * s)}" fill="none" stroke-linecap="round"/>`);
    else out.push(`<path d="M${f(x - rx - 0.3 * s)} ${f(y - 0.3 * ry)}Q${f(x)} ${f(y - ry - 1.1 * s)} ${f(x + rx + 0.3 * s)} ${f(y - 0.3 * ry)}" stroke="${LASH}" stroke-width="${f(1.1 * s)}" fill="none" stroke-linecap="round" opacity=".85"/>`);
  }
  return `<g data-part="eyes">${out.join('')}</g>`;
}
function browsSvg(F, style) {
  if (style === 'none') return '';
  const s = F.s * BROW_K, out = [];
  for (const side of [-1, 1]) {
    // `ask` raises ONE brow (the viewer's right) high and arched and leaves the other soft; `raised` lifts both;
    // `knit` pulls both inner ends down and in (strain).
    const one = style === 'ask' && side === 1;
    const kind = one ? 'raised' : style === 'ask' ? 'soft' : style;
    const lift = kind === 'raised' ? 3.2 : 0;
    const x = 54 + side * F.es, y = F.y - (6.6 + lift) * s;
    const inner = kind === 'worried' ? -1.4 : kind === 'knit' ? 1.6 : kind === 'raised' ? 0.6 : 0.4;
    const outer = kind === 'worried' ? 0.9 : kind === 'knit' ? -0.6 : kind === 'raised' ? 1.2 : 0.4;
    const arch = kind === 'raised' ? -2.6 : -1.5;
    out.push(`<path d="M${f(x - side * 3.4 * s)} ${f(y + inner * s)}Q${f(x)} ${f(y + arch * s)} ${f(x + side * 3.4 * s)} ${f(y + outer * s)}" stroke="${EYE}" stroke-width="${f(1.35 * s)}" fill="none" stroke-linecap="round" opacity=".92"/>`);
  }
  return `<g data-part="brows">${out.join('')}</g>`;
}
function mouthSvg(F, style) {
  if (F.my == null) return '';
  const x = 54, y = F.my + 1.2, k = F.ms * MOUTH_K;
  const P = (dx, dy) => `${f(x + dx * k)} ${f(y + dy * k)}`;
  const w = f(1.8 * Math.max(k, 0.85));
  switch (style) {
    case 'open': return `<path d="M${P(-3.6, 0)}Q${P(0, 0.8)} ${P(3.6, 0)}Q${P(2.8, 6.2)} ${P(0, 6.2)}Q${P(-2.8, 6.2)} ${P(-3.6, 0)}Z" fill="#7a3a3a"/><ellipse cx="${x}" cy="${f(y + 4.4 * k)}" rx="${f(2 * k)}" ry="${f(1.5 * k)}" fill="#e48c8c"/>`;
    case 'cat': return `<path d="M${P(-5, 0)}Q${P(-2.5, 3.2)} ${P(0, 0)}Q${P(2.5, 3.2)} ${P(5, 0)}" stroke="${MOUTH}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'tiny': return `<ellipse cx="${x}" cy="${f(y + 1.4 * k)}" rx="${f(1.7 * k)}" ry="${f(2 * k)}" fill="#6e3434"/>`;
    case 'grin': return `<path d="M${P(-5.6, 0)}Q${P(0, 1)} ${P(5.6, 0)}Q${P(0, 9)} ${P(-5.6, 0)}Z" fill="#7a3a3a"/><path d="M${P(-2.8, 4.8)}Q${P(0, 2.8)} ${P(2.8, 4.8)}Q${P(0, 6.4)} ${P(-2.8, 4.8)}Z" fill="#e48c8c"/>`;
    // the expressions' own mouths (card#12444 sample)
    case 'o': return `<ellipse cx="${x}" cy="${f(y + 1.6 * k)}" rx="${f(2.6 * k)}" ry="${f(3.1 * k)}" fill="#6e3434"/><ellipse cx="${f(x - 0.8 * k)}" cy="${f(y + 0.6 * k)}" rx="${f(0.9 * k)}" ry="${f(0.7 * k)}" fill="#fff" opacity=".35"/>`;
    case 'call': return `<path d="M${P(-4.6, -0.6)}Q${P(0, 0.4)} ${P(4.6, -0.6)}Q${P(4.2, 8)} ${P(0, 8.6)}Q${P(-4.2, 8)} ${P(-4.6, -0.6)}Z" fill="#7a3a3a"/><path d="M${P(-3.2, 0.3)}Q${P(0, 1.2)} ${P(3.2, 0.3)}Q${P(0, 2.6)} ${P(-3.2, 0.3)}Z" fill="#fff6ee"/><ellipse cx="${x}" cy="${f(y + 6.2 * k)}" rx="${f(2.4 * k)}" ry="${f(1.6 * k)}" fill="#e48c8c"/>`;
    case 'frown': return `<path d="M${P(-4.4, 2.6)}Q${P(0, -1.6)} ${P(4.4, 2.6)}" stroke="${MOUTH}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
    case 'focus': return `<path d="M${P(-3.2, 0.6)}Q${P(0, 1.6)} ${P(3.2, 0.6)}" stroke="${MOUTH}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
    default: return `<path d="M${P(-4.2, 0)}Q${P(0, 4.2)} ${P(4.2, 0)}" stroke="${MOUTH}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
  }
}
function blushSvg(pen, F, op, dxExtra = 0) {
  if (!op) return '';
  const s = F.s * 1.15;
  return [-1, 1].map((side) => `<ellipse cx="${f(54 + side * (F.es + (6.4 + dxExtra) * s))}" cy="${f(F.y + 7.6 * s)}" rx="${f(5.8 * s)}" ry="${f(3.6 * s)}" fill="${pen.soft('#f07c6c', op)}"/>`).join('');
}

/**
 * THE EXPRESSIONS (card#12444; FLOOR.md § 10.4's frame contract item 1) — what a POSE does to the key's own face. The key
 * keeps its eye style, its mouth and its brows for `neutral`; a pose overrides what the state must show: where the eyes
 * look (`look`, in eye units), how far the lids are down (`lid`), how wide the eyes are (`wide`), whether a `happy` key's
 * shut eyes open to look (`open`), and the brows and mouth it needs. `marker` is § 7.1's marker, the glyph `markerStand()` places and the z's glow lights (item 5), and `hands`
 * the pose's paws: `raised` (one paw up, the blocked seat's raised hand) or `cheeks` (both paws at the cheeks, head in
 * hands).
 */
export const EXPRESSIONS = Object.freeze({
  neutral: {},
  working: { look: { dx: 1.1, dy: 0.7 }, lid: 0.2, mouth: 'focus' },
  thinking: { look: { dx: -0.6, dy: -1.3 }, lid: 0.12, mouth: 'tiny', brows: 'soft' },
  reading: { look: { dx: 0, dy: 1.4 }, lid: 0.38, mouth: 'tiny' },
  watching: { look: { dx: 1.8, dy: 0.2 }, open: true, wide: 1.06 },
  question: { wide: 1.12, brows: 'ask', mouth: 'o', marker: '?' },
  attention: { wide: 1.18, brows: 'raised', mouth: 'call', marker: '!', hands: 'raised' },
  stalled: { lid: 0.45, brows: 'worried', mouth: 'frown', hands: 'cheeks' },
});
/** The ways a standing character's eyes can be turned: eighths of a turn from the viewer's right, clockwise on the screen. */
export const GAZES = 8;
/** How far a turned gaze moves the eyes' light, in eye units. */
const GAZE_REACH = 1.2;
/** What a character at its keyboard looks at when it is not the keyboard, by glyph (FLOOR.md § 6.9). */
const AT_WORK = Object.freeze({ reading: 'reading', watching: 'watching', asking: 'neutral' });
/** A pose → its expression. `present` reads the glyph for the question's face, and `at-keyboard` for the face of what is done there. */
export function expressionOf(pose, glyph) {
  switch (pose) {
    case 'at-keyboard': return AT_WORK[glyph] ?? 'working';
    case 'leaning-back': return 'thinking';
    case 'raised-hand': return 'attention';
    case 'head-in-hands': return 'stalled';
    case 'present': return glyph === 'question' ? 'question' : 'neutral';
    default: return 'neutral';
  }
}
/** The pose's paws: one raised beside the head, or both at the cheeks. Only where the species has arms. */
function handsSvg(pen, A, F, kind) {
  if (!A.arms) return '';
  const col = A.arms.col, s = F.s;
  if (kind === 'raised') {
    const side = -1, ax = 54 + side * (A.arms.dx + 2), ay = A.arms.y;
    const rx = A.arms.small ? 4.8 : 6.4, ry = A.arms.small ? 12 : 15;
    const top = ay - ry * 1.55;
    return `<g data-part="hands"><ellipse cx="${f(ax)}" cy="${f(ay - ry * 0.75)}" rx="${f(rx)}" ry="${f(ry)}" transform="rotate(${side * 14} ${f(ax)} ${f(ay)})" fill="${pen.paint(col)}" stroke="${line(col)}" stroke-width="1.3"/>` +
      `<circle cx="${f(ax + side * 3)}" cy="${f(top)}" r="${f(6.2)}" fill="${pen.paint(tint(col, 0.08))}" stroke="${line(col)}" stroke-width="1.2"/></g>`;
  }
  return `<g data-part="hands">${[-1, 1].map((side) => `<ellipse cx="${f(54 + side * (F.es + 7.5 * s))}" cy="${f(F.y + 11 * s)}" rx="${f(7 * s)}" ry="${f(6.2 * s)}" fill="${pen.paint(col)}" stroke="${line(col)}" stroke-width="1.3"/>`).join('')}</g>`;
}

function hatSvg(pen, H, kind, acc, acc2) {
  const { x, y, w } = H;
  switch (kind) {
    case 'beret': return `<g transform="rotate(-9 ${x} ${y + 4})"><ellipse cx="${f(x + w * 0.12)}" cy="${f(y + 3)}" rx="${f(w * 0.98)}" ry="${f(w * 0.36)}" fill="${pen.paint(acc)}" stroke="${line(acc)}" stroke-width="1.4"/><path d="M${f(x + w * 0.1)} ${f(y - w * 0.3)}l1.5 -5" stroke="${line(acc)}" stroke-width="2.4" stroke-linecap="round"/></g>`;
    case 'beanie': {
      const by = y + w * 0.62;
      return `<path d="M${f(x - w * 1.02)} ${f(by)}C${f(x - w * 1.05)} ${f(y - w * 0.4)} ${f(x + w * 1.05)} ${f(y - w * 0.4)} ${f(x + w * 1.02)} ${f(by)}Z" fill="${pen.paint(acc)}" stroke="${line(acc)}" stroke-width="1.4"/>` +
        `<rect x="${f(x - w * 1.08)}" y="${f(by - 4)}" width="${f(w * 2.16)}" height="8" rx="4" fill="${pen.paint(shade(acc, 0.12))}" stroke="${line(acc)}" stroke-width="1.3"/>` +
        [-0.6, -0.2, 0.2, 0.6].map((k) => `<path d="M${f(x + w * k * 1.05)} ${f(by - 2.6)}v5.2" stroke="${line(acc)}" stroke-width=".8" opacity=".5"/>`).join('') +
        `<circle cx="${x}" cy="${f(y - w * 0.12)}" r="5.5" fill="${pen.paint(acc2)}" stroke="${line(acc2)}" stroke-width="1.2"/>`;
    }
    case 'straw': {
      const straw = '#e8c57e', by = y + w * 0.38;
      return `<path d="M${f(x - w * 0.62)} ${f(by)}C${f(x - w * 0.66)} ${f(y - w * 0.5)} ${f(x + w * 0.66)} ${f(y - w * 0.5)} ${f(x + w * 0.62)} ${f(by)}Z" fill="${pen.paint(straw)}" stroke="${line(straw)}" stroke-width="1.3"/>` +
        `<path d="M${f(x - w * 0.63)} ${f(by - 4)}Q${x} ${f(by - 1)} ${f(x + w * 0.63)} ${f(by - 4)}L${f(x + w * 0.62)} ${f(by)}Q${x} ${f(by + 3)} ${f(x - w * 0.62)} ${f(by)}Z" fill="${acc}"/>` +
        `<ellipse cx="${x}" cy="${f(by + 1)}" rx="${f(w * 1.32)}" ry="${f(w * 0.24)}" fill="${pen.paint(straw)}" stroke="${line(straw)}" stroke-width="1.3"/>`;
    }
    case 'flower': {
      const cx = x + w * 0.78, cy = y + w * 0.22, col = [acc, '#fbf3ea', '#f2a7b6', '#a9c4e8'][Math.floor(acc.charCodeAt(2)) % 4];
      let s = '';
      for (let i = 0; i < 5; i++) s += `<ellipse cx="${f(cx)}" cy="${f(cy - 4.2)}" rx="3.1" ry="4.4" transform="rotate(${i * 72 + 10} ${f(cx)} ${f(cy)})" fill="${pen.paint(col)}" stroke="${line(col)}" stroke-width=".9"/>`;
      return s + `<circle cx="${f(cx)}" cy="${f(cy)}" r="2.6" fill="#f2c44a" stroke="#b98a2a" stroke-width=".8"/>`;
    }
    // Unreachable while `hat:sprig` is in WITHHELD (FLOOR.md § 14 item 33(1)) — kept, not dead code to delete:
    // a reversal of that ruling is one line out of WITHHELD and redraws the hat the operator approved.
    case 'sprig': {
      const cx = x + w * 0.8, cy = y + w * 0.25, g = '#7fa65a';
      return `<g transform="translate(${f(cx)} ${f(cy)})"><path d="M0 0L5 -9" stroke="${line(g)}" stroke-width="1.3" stroke-linecap="round"/><path d="${leafD(11, 4.2)}" transform="rotate(18)" fill="${pen.paint(g)}" stroke="${line(g)}" stroke-width="1"/><path d="${leafD(10, 4)}" transform="rotate(58)" fill="${pen.paint(tint(g, 0.15))}" stroke="${line(g)}" stroke-width="1"/><circle cx="5" cy="-10" r="2" fill="#d65a4a"/></g>`;
    }
    case 'ladybug': {
      const cx = x - w * 0.32, cy = y + 1.4, r = '#d8493a';
      return `<g transform="rotate(-14 ${f(cx)} ${f(cy)})"><ellipse cx="${f(cx - 5.4)}" cy="${f(cy + 0.6)}" rx="2.6" ry="2.3" fill="#2e2428"/><path d="M${f(cx - 5)} ${f(cy + 1.4)}A5.8 4.8 0 0 1 ${f(cx + 6)} ${f(cy + 1.4)}Z" fill="${pen.paint(r)}" stroke="#6a2420" stroke-width="1"/><path d="M${f(cx + 0.5)} ${f(cy - 3.3)}V${f(cy + 1.4)}" stroke="#2e2428" stroke-width=".8"/><circle cx="${f(cx - 2)}" cy="${f(cy - 0.8)}" r="1.1" fill="#2e2428"/><circle cx="${f(cx + 3)}" cy="${f(cy - 0.6)}" r="1.1" fill="#2e2428"/><circle cx="${f(cx - 1.2)}" cy="${f(cy - 2.6)}" r=".7" fill="#fff" opacity=".7"/></g>`;
    }
  }
  return '';
}
function neckSvg(pen, N, kind, acc, acc2, side) {
  const { y, w } = N, x = 54;
  switch (kind) {
    case 'scarf': {
      const tx = x + side * w * 0.45;
      let s = `<path d="M${f(tx - 5)} ${f(y + 4)}L${f(tx + side * 2 - 5.5)} ${f(y + 26)}L${f(tx + side * 2 + 5.5)} ${f(y + 26)}L${f(tx + 5)} ${f(y + 4)}Z" fill="${pen.paint(shade(acc, 0.06))}" stroke="${line(acc)}" stroke-width="1.3" stroke-linejoin="round"/>`;
      s += `<path d="M${f(tx + side * 2 - 5)} ${f(y + 20)}H${f(tx + side * 2 + 5)}" stroke="${acc2}" stroke-width="2.4"/>`;
      for (let i = -2; i <= 2; i++) s += `<path d="M${f(tx + side * 2 + i * 2.2)} ${f(y + 26)}v3" stroke="${line(acc)}" stroke-width="1.1" stroke-linecap="round"/>`;
      s += `<path d="M${f(x - w * 1.02)} ${f(y - 4)}Q${x} ${f(y + 6)} ${f(x + w * 1.02)} ${f(y - 4)}L${f(x + w * 0.98)} ${f(y + 4)}Q${x} ${f(y + 14)} ${f(x - w * 0.98)} ${f(y + 4)}Z" fill="${pen.paint(acc)}" stroke="${line(acc)}" stroke-width="1.3" stroke-linejoin="round"/>`;
      s += `<path d="M${f(x - w * 0.95)} ${f(y)}Q${x} ${f(y + 10)} ${f(x + w * 0.95)} ${f(y)}" stroke="${acc2}" stroke-width="2.2" fill="none" opacity=".85"/>`;
      return s;
    }
    case 'neckerchief':
      return `<path d="M${f(x - w * 0.82)} ${f(y - 1)}Q${x} ${f(y + 5)} ${f(x + w * 0.82)} ${f(y - 1)}L${x} ${f(y + 18)}Z" fill="${pen.paint(acc)}" stroke="${line(acc)}" stroke-width="1.3" stroke-linejoin="round"/>` +
        [[-6, 6], [5, 8], [0, 12], [-1, 3]].map(([dx, dy]) => `<circle cx="${x + dx}" cy="${f(y + dy)}" r="1.1" fill="${tint(acc, 0.75)}"/>`).join('');
    case 'bow': {
      const by = y + 3;
      return `<path d="M${x} ${f(by)}C${x - 4} ${f(by - 7)} ${x - 11} ${f(by - 6)} ${x - 10} ${f(by)}C${x - 11} ${f(by + 6)} ${x - 4} ${f(by + 7)} ${x} ${f(by)}ZM${x} ${f(by)}C${x + 4} ${f(by - 7)} ${x + 11} ${f(by - 6)} ${x + 10} ${f(by)}C${x + 11} ${f(by + 6)} ${x + 4} ${f(by + 7)} ${x} ${f(by)}Z" fill="${pen.paint(acc)}" stroke="${line(acc)}" stroke-width="1.2" stroke-linejoin="round"/>` +
        `<path d="M${x - 1.5} ${f(by + 2)}L${x - 5} ${f(by + 10)}M${x + 1.5} ${f(by + 2)}L${x + 5} ${f(by + 10)}" stroke="${line(acc)}" stroke-width="2.4" stroke-linecap="round"/><path d="M${x - 1.5} ${f(by + 2)}L${x - 5} ${f(by + 10)}M${x + 1.5} ${f(by + 2)}L${x + 5} ${f(by + 10)}" stroke="${acc}" stroke-width="1.2" stroke-linecap="round"/>` +
        `<ellipse cx="${x}" cy="${f(by)}" rx="2.8" ry="3.2" fill="${pen.paint(shade(acc, 0.1))}" stroke="${line(acc)}" stroke-width="1"/>`;
    }
  }
  return '';
}
function glassesSvg(F) {
  const s = F.s, r = 6.8 * s * (EYE_K * 0.84), col = '#5a3a2a';   // the rings grow with the eyes they hold
  return [-1, 1].map((side) => `<circle cx="${f(54 + side * F.es)}" cy="${f(F.y)}" r="${f(r)}" fill="#fff" fill-opacity=".14" stroke="${col}" stroke-width="1.5"/>`).join('') +
    `<path d="M${f(54 - F.es + r)} ${f(F.y - 0.8)}Q54 ${f(F.y - 3)} ${f(54 + F.es - r)} ${f(F.y - 0.8)}" stroke="${col}" stroke-width="1.4" fill="none"/>`;
}
function satchelSvg(pen, N, acc, side) {
  const leather = '#9a6a42', bx = 54 + side * (N.w * 0.72), by = N.y + 34;
  return `<path d="M${f(54 - side * N.w * 0.78)} ${f(N.y + 1)}L${f(bx)} ${f(by)}" stroke="${line(leather)}" stroke-width="4" stroke-linecap="round"/><path d="M${f(54 - side * N.w * 0.78)} ${f(N.y + 1)}L${f(bx)} ${f(by)}" stroke="${leather}" stroke-width="2.4" stroke-linecap="round"/>` +
    `<rect x="${f(bx - 11)}" y="${f(by - 4)}" width="22" height="17" rx="4" fill="${pen.paint(leather)}" stroke="${line(leather)}" stroke-width="1.3"/><path d="M${f(bx - 11)} ${f(by + 1)}Q${f(bx)} ${f(by + 8)} ${f(bx + 11)} ${f(by + 1)}V${f(by - 1)}Q${f(bx + 11)} ${f(by - 4)} ${f(bx + 7)} ${f(by - 4)}H${f(bx - 7)}Q${f(bx - 11)} ${f(by - 4)} ${f(bx - 11)} ${f(by - 1)}Z" fill="${pen.paint(shade(leather, 0.1))}" stroke="${line(leather)}" stroke-width="1.1"/><circle cx="${f(bx)}" cy="${f(by + 4.5)}" r="1.6" fill="${acc}"/>`;
}
function heldSvg(pen, kind, y, acc, paw) {
  const x = 54;
  let item = '';
  if (kind === 'mug') {
    const mug = '#f3ead8';
    item = `<path d="M${x + 7} ${y - 3}C${x + 13} ${y - 3} ${x + 13} ${y + 6} ${x + 7} ${y + 6}" stroke="${line(mug)}" stroke-width="2.6" fill="none"/><rect x="${x - 8}" y="${y - 7}" width="16" height="16" rx="3.5" fill="${pen.paint(mug)}" stroke="${line(mug)}" stroke-width="1.3"/><path d="M${x - 8} ${y - 1}H${x + 8}" stroke="${acc}" stroke-width="3"/><path d="M${x - 2} ${y - 10}q-2 -3 0 -6M${x + 3} ${y - 10}q-2 -3 0 -6" stroke="#fff" stroke-width="1.2" fill="none" stroke-linecap="round" opacity=".55"/>`;
  } else {
    item = `<rect x="${x - 11}" y="${y - 7}" width="22" height="16" rx="2" fill="${pen.paint(acc)}" stroke="${line(acc)}" stroke-width="1.3"/><path d="M${x - 11} ${y + 6}H${x + 11}" stroke="#f6eedc" stroke-width="2"/><path d="M${x - 7} ${y - 3}H${x + 5}" stroke="${tint(acc, 0.6)}" stroke-width="1.2"/>`;
  }
  const paws = [-1, 1].map((s) => `<ellipse cx="${x + s * 10}" cy="${y + 3}" rx="5.2" ry="4.8" fill="${pen.paint(paw)}" stroke="${line(paw)}" stroke-width="1.2"/>`).join('');
  return item + paws;
}

// ---- the rim (card#11046) ----
// A faint light rim just outside every silhouette, so a dark colourway does not sink into a dark floor.
// It is the character's own drawing re-stroked in cream and widened, behind the drawing, at low opacity:
// every outlined shape gains RIM_W units of cream outside its coloured line. Eye-judged (FLOOR.md § 10.4).
export const RIM = '#fff6e6';
export const RIM_W = 2.4;
const RIM_OPACITY = 0.45;

function rimOf(markup) {
  return markup
    .replace(/ (fill|stroke)="(?!none")[^"]*"/g, ` $1="${RIM}"`)
    .replace(/ stroke-width="([\d.]+)"/g, (m, w) => ` stroke-width="${f(+w + RIM_W)}"`)
    .replace(/ (?:opacity|fill-opacity|stroke-opacity)="[^"]*"/g, '');
}

// ---- the intern's laptop (card#12448; FLOOR.md § 8, § 10.4's frame contract item 3, § 12) ----
// The operator's ask (2026-10-26): "each subagent to have a laptop placed in front of their lap, and they should move
// left and right to look like they are typing … a variety of laptop colors and stickers so that each subagent's
// laptop has unique design." Since card#12502 the laptop is ONE standard drawing in the chibi frame's units (`LAPTOP_W`,
// `LAPTOP_TOP`, `LAPTOP_BOTTOM`, below), the same for every intern, and moves only with the intern's sway; no figure of
// it is in scene pixels. Seen in the floor's 3/4 oblique the lid's BACK faces the viewer, with the stickers (the
// operator's C1, 2026-10-27), raised on the lap with the paws and the keys behind it and the eyes always over it.

/**
 * The laptop shells — ten pale metallic tints, variations of silver (the operator's ruling of 2026-10-28, card#12502:
 * *"I want the laptop colors to be variations of metallic silver, similar to how Apple colors their macbooks."*):
 * silver, graphite, sky, ice, lavender, rose, peach, gold, mint and starlight. They are light and close by design, so a
 * shell tells interns apart less than its stickers do; `laptopSvg()` draws each with a metallic sheen.
 */
export const LAPTOP_SHELLS = Object.freeze(['#dcdee2', '#b9bdc5', '#c5d9ee', '#c9e3e6', '#d8d0ea', '#efd0d8', '#f1d7c3', '#ecdfb7', '#cde6d3', '#e9e3d6']);
/** The sticker shapes, each drawn by `stickerSvg()`. */
export const STICKER_SHAPES = Object.freeze(['star', 'heart', 'leaf', 'bolt', 'smiley', 'planet', 'paw', 'mug']);
/**
 * The sticker inks — a sticker is drawn in an ink that stands off its shell (`laptopOf()`'s contrast filter): dark and
 * saturated, chosen against the pale metallic shells (card#12502), where card#12448's light inks would vanish.
 */
export const STICKER_INKS = Object.freeze(['#2b2430', '#d23f3b', '#2b67b8', '#2a8048', '#7442ad', '#c9651a']);
/** The least RGB distance a sticker's ink keeps from its shell, so no sticker vanishes into its lid. */
export const STICKER_CONTRAST = 110;
/** The sway loop: this many LOOP FRAMES (4 fps), centre → left → centre → right, so one cycle is a second. */
export const INTERN_LOOP = 4;
/**
 * THE SWAY — FIXED by the operator's ruling of 2026-10-27, *"x0.6"*: ×0.6 of the sampled sway of ±3° and 0.022 of the
 * drawn height, so each extreme rotates the intern this many degrees about its foot and shifts it this share of its
 * drawn height sideways. The intern's FRAME and the floor's PITCH grow to hold it: `tools/characters/selftest.mjs` § 8b
 * measures every intern at both extremes and reds when `desk-layout.js`'s `STOOL_FRAME` or `STOOL_PITCH` is not the
 * least that holds them (FLOOR.md § 12's *Intern sway*, § 13 row 87).
 */
export const INTERN_SWAY_DEG = 1.8;
export const INTERN_SWAY_DX = 0.0132;

function rgbDist(a, b) { const A = hex2rgb(a), B = hex2rgb(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); }

/**
 * A key's laptop — a pure function of the intern key, one named draw per field (seed.js's `draw`), so the laptop is
 * the intern's for as long as it exists and depends on no sibling: shell, two stickers at fixed slots, each a shape
 * and an ink that contrasts with the shell, the second sticker's shape drawn away from the first's.
 * @param {string} key @returns {{shell: string, stickers: {shape: string, ink: string}[]}}
 */
export function laptopOf(key) {
  const shell = pick(key, 'laptop:shell', LAPTOP_SHELLS);
  const inks = STICKER_INKS.filter((c) => rgbDist(c, shell) >= STICKER_CONTRAST);
  const a = pick(key, 'laptop:sticker-a', STICKER_SHAPES);
  const b = pick(key, 'laptop:sticker-b', STICKER_SHAPES.filter((s) => s !== a));
  return { shell, stickers: [{ shape: a, ink: pick(key, 'laptop:ink-a', inks) }, { shape: b, ink: pick(key, 'laptop:ink-b', inks) }] };
}

/** One sticker, `r` units across its half-extent, centred at the origin, in its ink. */
function stickerSvg(shape, ink, r) {
  const edge = `stroke="${tint(ink, 0.55)}" stroke-width="${f(r * 0.16)}" stroke-linejoin="round"`;
  const P = (pts) => pts.map(([x, y]) => `${f(x * r)} ${f(y * r)}`).join('L');
  switch (shape) {
    case 'star': {
      const pts = [];
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? 0.46 : 1; pts.push([Math.cos(a) * d, Math.sin(a) * d]); }
      return `<path d="M${P(pts)}Z" fill="${ink}" ${edge}/>`;
    }
    case 'heart':
      return `<path d="M0 ${f(r * 0.95)}C${f(-r * 1.5)} ${f(r * 0.1)} ${f(-r * 0.9)} ${f(-r * 1.05)} 0 ${f(-r * 0.35)}C${f(r * 0.9)} ${f(-r * 1.05)} ${f(r * 1.5)} ${f(r * 0.1)} 0 ${f(r * 0.95)}Z" fill="${ink}" ${edge}/>`;
    case 'leaf':
      return `<g transform="rotate(-35)"><path d="${leafD(r * 2.1, r * 0.95)}" transform="translate(0 ${f(r)})" fill="${ink}" ${edge}/></g>`;
    case 'bolt':
      return `<path d="M${P([[0.15, -1], [-0.6, 0.15], [-0.05, 0.15], [-0.25, 1], [0.6, -0.2], [0.05, -0.2]])}Z" fill="${ink}" ${edge}/>`;
    case 'smiley':
      return `<circle r="${f(r)}" fill="${ink}" ${edge}/><circle cx="${f(-r * 0.34)}" cy="${f(-r * 0.22)}" r="${f(r * 0.13)}" fill="${EYE}"/><circle cx="${f(r * 0.34)}" cy="${f(-r * 0.22)}" r="${f(r * 0.13)}" fill="${EYE}"/><path d="M${f(-r * 0.45)} ${f(r * 0.25)}Q0 ${f(r * 0.75)} ${f(r * 0.45)} ${f(r * 0.25)}" stroke="${EYE}" stroke-width="${f(r * 0.14)}" fill="none" stroke-linecap="round"/>`;
    case 'planet':
      return `<circle r="${f(r * 0.72)}" fill="${ink}" ${edge}/><ellipse rx="${f(r * 1.15)}" ry="${f(r * 0.3)}" transform="rotate(-22)" fill="none" stroke="${tint(ink, 0.6)}" stroke-width="${f(r * 0.2)}"/>`;
    case 'paw':
      return `<ellipse cy="${f(r * 0.3)}" rx="${f(r * 0.62)}" ry="${f(r * 0.5)}" fill="${ink}" ${edge}/>` + [[-0.72, -0.25], [-0.28, -0.7], [0.28, -0.7], [0.72, -0.25]].map(([x, y]) => `<circle cx="${f(x * r)}" cy="${f(y * r)}" r="${f(r * 0.26)}" fill="${ink}" ${edge}/>`).join('');
    case 'mug':
      return `<rect x="${f(-r * 0.7)}" y="${f(-r * 0.6)}" width="${f(r * 1.2)}" height="${f(r * 1.3)}" rx="${f(r * 0.2)}" fill="${ink}" ${edge}/><path d="M${f(r * 0.5)} ${f(-r * 0.3)}q${f(r * 0.75)} 0 0 ${f(r * 0.75)}" fill="none" stroke="${ink}" stroke-width="${f(r * 0.28)}"/><path d="M${f(-r * 0.3)} ${f(-r * 0.85)}q-${f(r * 0.2)} -${f(r * 0.3)} 0 -${f(r * 0.55)}M${f(r * 0.15)} ${f(-r * 0.85)}q-${f(r * 0.2)} -${f(r * 0.3)} 0 -${f(r * 0.55)}" fill="none" stroke="${tint(ink, 0.5)}" stroke-width="${f(r * 0.12)}" stroke-linecap="round"/>`;
  }
  return '';
}

/**
 * THE STANDARD LAPTOP (card#12502; FLOOR.md § 13's row for it), from the operator's rulings of 2026-10-28 — one standard
 * size (*"Each laptop should be a standard height. it should not vary with the character height."*), metal tints
 * (*"variations of metallic silver"*), and *"I want baseline B where the laptop is raised. … The laptop needs to be
 * wider and also taller. Again, it is OK for the laptop to cover a smaller subagent's mouse [mouth] and nose. From the
 * from viewpoint, the viewer should not be able to see most of the keyboard. If the laptop is turned slightly, we might
 * see a small corner of it. We should mostly see the laptop cover opened at around 110 degrees"*. So every intern's
 * laptop is ONE drawing in the chibi frame's units, the same for every species, key and loop frame, drawn OUTSIDE the
 * intern's size scale and moved only by the intern's sway, which it shares: the lid's back, raised on the lap.
 *
 * All three figures are DERIVED by `tools/characters/selftest.mjs` § 6b, which reds unless each is the figure its rule
 * gives over the measured population (every species and variant at every size, face style and girth, still and at
 * both sway extremes, read in the laptop's own frame); the selftest prints what binds each:
 * - `LAPTOP_TOP`, the lid's top edge: the highest whole unit at which no eye comes within `LAPTOP_EYE_MARGIN` of the
 *   lid. A mouth and a nose may be covered.
 * - `LAPTOP_W`, the lid's width: the widest whole unit at which the MEDIAN species' body still shows one CSS pixel (at
 *   the floor's fit zoom) past the laptop on both sides — so a slimmer species may be covered edge to edge (the seat's
 *   ruling of 2026-10-28, reversible).
 * - `LAPTOP_BOTTOM`, the laptop's lowest ink: under a 16:10 lid if the feet allow it, and never down to the feet — so
 *   the lid stands as tall as its width asks for, raised on the lap above them.
 */
export const LAPTOP_W = 59;
export const LAPTOP_TOP = 150;
export const LAPTOP_BOTTOM = 180;
/** How far over the lid's top edge every eye's lowest ink stays, in frame units (card#12502). */
export const LAPTOP_EYE_MARGIN = 2;
/** What shows under the lid's hinge: the sliver of the deck's front edge, in frame units. */
const LAPTOP_SLIVER = 1.6;

/** The laptop's one geometry, in frame units — a pure function of the constants above. */
function laptopGeometry() {
  const w = LAPTOP_W, y0 = LAPTOP_TOP, y1 = LAPTOP_BOTTOM;
  const yH = y1 - LAPTOP_SLIVER;   // the hinge: the lid's foot, over the deck's front sliver
  return { w, y0, y1, yH, x0: 54 - w / 2, x1: 54 + w / 2 };
}

/**
 * The laptop on an intern's lap, seen from the front and a little above with its lid opened about 110°: almost all the
 * viewer sees is the lid's BACK — a rounded rectangle in the key's metallic tint, a sheen lighter at the top with a soft
 * highlight band, a thin bright rim and the key's two stickers — with a thin dark hinge band at its foot and a sliver
 * of the deck's front edge under that. The laptop is turned a few degrees, so one rear corner of the deck peeks out
 * past the lid's lower right corner as a small lighter wedge; no keys show. No glow on the face and no logo of any kind.
 * The `lid` part is the lid's outline, which the top-edge and width legs read.
 */
function laptopSvg(pen, lap) {
  const { w, y0, y1, yH, x0, x1 } = laptopGeometry();
  const S = lap.shell;
  const h = yH - y0;
  const out = [];
  const white = (t) => mix(S, '#ffffff', t);
  const edge = shade(S, 0.42);
  // the deck's rear corner, behind the lid: only the part past the lid's right edge shows, rising away from the viewer
  out.push(`<path data-part="deck-corner" d="M${f(x1 - 4)} ${f(yH - 1)}L${f(x1 + 2.6)} ${f(yH - 3.4)}L${f(x1 + 3.4)} ${f(yH - 1.9)}L${f(x1 - 1)} ${f(yH + 1)}Z" fill="${white(0.5)}" stroke="${edge}" stroke-width=".9" stroke-linejoin="round"/>`);
  // the metal: lighter at the top, a soft highlight band a third of the way down, the shell's own tint, a little
  // darker at the foot
  const sheen = pen.uid();
  pen.defs.push(`<linearGradient id="${sheen}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${white(0.55)}"/><stop offset=".24" stop-color="${white(0.2)}"/><stop offset=".33" stop-color="${white(0.6)}"/><stop offset=".42" stop-color="${white(0.18)}"/><stop offset=".78" stop-color="${S}"/><stop offset="1" stop-color="${shade(S, 0.12)}"/></linearGradient>`);
  out.push(`<rect data-part="lid" x="${f(x0)}" y="${f(y0)}" width="${f(w)}" height="${f(h)}" rx="3" fill="url(#${sheen})" stroke="${edge}" stroke-width="1.4"/>`);
  // the bright rim, just inside the outline
  out.push(`<rect x="${f(x0 + 1.1)}" y="${f(y0 + 1.1)}" width="${f(w - 2.2)}" height="${f(h - 2.2)}" rx="2.2" fill="none" stroke="#ffffff" stroke-width=".8" opacity=".75"/>`);
  // the stickers, at fixed shares of the lid, sized to fit inside it
  const r = Math.min(h * 0.17, w * 0.12) * 0.9;
  const slots = [[54 - w * 0.22, y0 + h * 0.40, -12], [54 + w * 0.24, y0 + h * 0.64, 9]];
  lap.stickers.forEach((st, i) => {
    const [sx, sy, rot] = slots[i];
    out.push(`<g data-part="sticker" transform="translate(${f(sx)} ${f(sy)}) rotate(${rot})">${stickerSvg(st.shape, st.ink, r)}</g>`);
  });
  // the hinge band at the lid's foot, then the deck's front sliver under it
  out.push(`<rect data-part="hinge" x="${f(x0 + 1)}" y="${f(yH - 1)}" width="${f(w - 2)}" height="1.3" rx=".6" fill="${shade(S, 0.5)}"/>`);
  out.push(`<rect data-part="deck" x="${f(x0 + 1.5)}" y="${f(yH + 0.3)}" width="${f(w - 3)}" height="${f(y1 - yH - 0.85)}" rx=".6" fill="${white(0.3)}" stroke="${edge}" stroke-width=".9"/>`);
  return out.join('');
}

// ---- the frames ----
/**
 * THE CHARACTER's RECT, in frame units: a seat's 108 × 192 over the floor's character rect —
 * `floor/desk-layout.js`'s `FRAME_UNITS_PER_PX` units per floor pixel — the space every body is drawn into, x 54 its centre and the
 * foot line at its bottom. Since card#12259 it is NO document's viewBox: every seat document is drawn in
 * `SEAT_VIEWBOX` (below, beside the sleeper's z's), which is this rect with a margin on three sides, because the
 * frame's own composition — the key's tilt, the walk's lean, and the widest girth at the largest size — carries
 * approved bodies past this rect's side by up to a dozen units, and the painter clips at the frame's edge
 * (FLOOR.md § 10.4's frame contract; § 14 item 33(6)). What is held to this rect is the floor's element rect,
 * which every overlap rule reads, and the foot line.
 */
export const SEAT_RECT = Object.freeze({ x: 0, y: 0, w: 108, h: 192 });
/**
 * THE INTERN's RECT AND FRAME ON THE FLOOR, in floor pixels — `floor/desk-layout.js`'s `STOOL_W` × `STOOL_H` and its
 * `STOOL_FRAME` (card#12444, the operator's rulings of 2026-10-27: 1.75 times card#11058's 20 × 32, and a frame the least
 * that holds every intern's ink — at its laptop and at both extremes of its sway since card#12448). The tree cannot
 * import the floor, so the figures are stated here and held equal to the floor's by `tools/characters/selftest.mjs` § 7b;
 * the chibi frame below is derived from them.
 */
export const CHIBI_STOOL = Object.freeze({ w: 35, h: 56, frame: 41 });
/**
 * THE INTERN's CHIBI FRAME: the intern rect in units — 108 units over its width, so its height is `108 × h / w` units, the
 * last that many above the foot (the rect's aspect) — widened to `CHIBI_STOOL.frame` px, centred, which holds the widest
 * chibi's ink past the rect's sides (`frameDocument()`; `tools/characters/selftest.mjs` § 8b measures the margin left, and
 * derives the frame). A neighbour's frame may overlap it: the floor lays interns at the ink's pitch, not the frame's.
 * The floor draws it into the intern's overdraw rect (`internOverdraw()`); the two are held equal by
 * `tools/characters/selftest.mjs` § 7b.
 */
const CHIBI_UPP = 108 / CHIBI_STOOL.w;
// to a billionth of a unit, so the document's viewBox reads as the figure and not its float's last bits
const nano = (v) => Math.round(v * 1e9) / 1e9;
export const CHIBI_VIEWBOX = Object.freeze({
  x: nano(-CHIBI_UPP * (CHIBI_STOOL.frame - CHIBI_STOOL.w) / 2), y: nano(192 - CHIBI_UPP * CHIBI_STOOL.h),
  w: nano(CHIBI_UPP * CHIBI_STOOL.frame), h: nano(CHIBI_UPP * CHIBI_STOOL.h),
});
/** The foot line every body stands on, in frame units — the floor reads it for where an intern's feet are (card#12444). */
export const FOOT = 188;

/** The chibi frame's least head share — FLOOR.md § 12's *Intern head share* row. */
export const CHIBI_HEAD_SHARE = 0.5;
/** The share the chibi frame is drawn to, above the least so a rounding never lands it under. */
const CHIBI_TARGET = 0.6;

/**
 * Where a species' head is, in its own drawing: its top (the hat anchor) and its chin — the neck line
 * for a creature with a head of its own, and just below the mouth (or the owl's beak) for a creature
 * whose face sits on its one body.
 */
function headOf(A) {
  const F = A.face;
  const below = F.my == null ? F.y + 22 : F.my + 12;
  const chin = A.neck && A.neck.y > F.y ? Math.min(A.neck.y, below + 10) : below;
  return { top: A.hat.y, chin };
}

/** The chibi geometry for a built species: how far the body below the chin is squashed, and the head's share after it. */
function chibiOf(A) {
  const { top, chin } = headOf(A);
  const head = chin - top, body = FOOT - chin;
  const k = Math.min(0.75, (head / body) * (1 / CHIBI_TARGET - 1));
  return { top, chin, k, share: head / (head + body * k) };
}

function build(key, force) {
  const r = recipe(key, force);
  const sp = SPECIES[r.species];
  const pen = new Pen('c');
  const P = sp.pals[r.pal];
  const c = makeCtx(pen, key, P, r.stout);
  c.variant = r.variant;
  c.S = sp.shape;
  const A = sp.build(c);
  return { r, sp, pen, c, A };
}

/**
 * What a built key wears — its hat, its neckwear and its extra — from its recipe's draws over the species'
 * lists. The one home of the selection, which every frame and `describe()` read.
 */
function worn(r, sp, A) {
  const hats = A.hats || sp.hats;
  const necks = A.neck ? sp.necks : [];
  const extra = r.extra === 'satchel' && !A.neck ? 'none' : r.extra;
  return {
    hat: ['none', 'none', 'none', ...hats][r.hatDraw % (hats.length + 3)],
    neck: ['none', 'none', ...necks][r.neckDraw % (necks.length + 2)],
    extra,
  };
}

/**
 * One frame of one key, as a standalone SVG document.
 * @param {string} key the seat key, or an intern key `seat~<call_id>`
 * @param {{ phase?: 0|1|2, chibi?: boolean, species?: string, expression?: string, level?: 0|1|2|3, clear?: object[], laptop?: boolean, sway?: number, gaze?: number }} [opt]
 *        phase 0 is the standing frame; `expression` a key of `EXPRESSIONS`, `neutral` when absent; for an expression
 *        with a marker, `level` its brightness (3, full, when absent) and `clear` the floor's clear rects
 *        (`floor/desk-layout.js`'s `characterOverdraw()`), without which a marker is refused — never drawn against guessed
 *        furniture (card#12444); `laptop` (the intern's laptop on its lap) and `sway` (a loop frame 0 .. INTERN_LOOP − 1
 *        of the typing sway) are the chibi frame's (card#12448); `gaze` (0 .. GAZES − 1) turns the eyes that way, over
 *        whatever the expression's do
 * @returns {string}
 */
export function frameDocument(key, opt = {}) {
  const phase = opt.phase ?? 0;
  if (![0, 1, 2].includes(phase)) throw new RangeError(`phase must be 0, 1 or 2, got ${phase}`);
  const face = EXPRESSIONS[opt.expression ?? 'neutral'];
  if (face === undefined) throw new RangeError(`no expression ${opt.expression}`);
  if (opt.gaze !== undefined && !(Number.isInteger(opt.gaze) && opt.gaze >= 0 && opt.gaze < GAZES)) throw new RangeError(`gaze is 0..${GAZES - 1}, got ${opt.gaze}`);
  const way = (opt.gaze * 2 * Math.PI) / GAZES;
  const X = opt.gaze === undefined ? face : { ...face, open: true, look: { dx: GAZE_REACH * Math.cos(way), dy: GAZE_REACH * Math.sin(way) } };
  const level = opt.level ?? 3;
  if (![0, 1, 2, 3].includes(level)) throw new RangeError(`level must be 0, 1, 2 or 3, got ${level}`);
  if (opt.laptop && !opt.chibi) throw new RangeError('the laptop is the chibi frame\'s: a seat frame has no lap to put it on');
  const { r, sp, pen, c, A } = build(key, opt.species);
  const { hat, neck, extra } = worn(r, sp, A);
  const F = A.face;
  // The walk: phase 1 lifts the left foot, phase 2 the right; arms swing against the stepping foot.
  const lifted = (s) => (phase === 1 && s === -1) || (phase === 2 && s === 1);
  const swing = phase === 0 ? 0 : (phase === 1 ? 9 : -9);

  const parts = [];
  parts.push(...c.layers.back);
  if (A.feet) {
    for (const s of [-1, 1]) {
      const up = lifted(s) ? 5 : 0, fx = 54 + s * A.feet.dx + (lifted(s) ? s * 1.5 : 0);
      // the feet, in a `feet` part the selftest reads for the laptop's lowest line (card#12502)
      if (A.feet.talon) parts.push(`<g data-part="feet">${[-3, 0, 3].map((k) => `<ellipse cx="${f(fx + k)}" cy="${185 - up}" rx="1.9" ry="3.2" fill="${pen.paint(A.feet.col)}" stroke="${line(A.feet.col)}" stroke-width=".8"/>`).join('')}</g>`);
      else parts.push(`<g data-part="feet"><ellipse cx="${f(fx)}" cy="${184 - up}" rx="${A.feet.rx || 8.5}" ry="4.6" fill="${pen.paint(A.feet.col)}" stroke="${line(A.feet.col)}" stroke-width="1.3"/></g>`);
    }
  }
  parts.push(...c.layers.body);
  const holding = (extra === 'mug' || extra === 'book') && A.arms;
  if (A.arms && !holding) {
    const ar = A.arms;
    if (ar.clasp) for (const s of [-1, 1]) parts.push(`<ellipse cx="${54 + s * ar.dx}" cy="${ar.y}" rx="6.4" ry="5.4" fill="${pen.paint(ar.col)}" stroke="${line(ar.col)}" stroke-width="1.3"/>`);
    else for (const s of [-1, 1]) {
      const ax = 54 + s * ar.dx, rx = ar.small ? 4.6 : 6.2, ry = ar.small ? 6.6 : 9;
      parts.push(`<ellipse cx="${f(ax)}" cy="${ar.y}" rx="${rx}" ry="${ry}" transform="rotate(${s * -22 + swing} ${f(ax)} ${ar.y})" fill="${pen.paint(ar.col)}" stroke="${line(ar.col)}" stroke-width="1.3"/>`);
    }
  }
  if (neck !== 'none' && extra === 'satchel') parts.push(satchelSvg(pen, A.neck, r.acc2, -c.side));
  parts.push(...c.layers.front);
  parts.push(blushSvg(pen, F, r.blush, A.blushDx || 0));
  // the face — eyes, brows and mouth — in one group; the selftest reads its eyes and its mouth (a beak is its species'
  // own `mouth` part) against the laptop's lid (card#12502)
  parts.push(`<g data-part="face">${eyesSvg(pen, F, r.eyes, X)}${browsSvg(F, X.brows ?? r.brows)}<g data-part="mouth">${mouthSvg(F, F.beak ? null : (X.mouth ?? r.mouth))}</g></g>`);
  if (neck !== 'none') parts.push(neckSvg(pen, A.neck, neck, r.acc1, r.acc2, c.side));
  if (neck === 'none' && extra === 'satchel') parts.push(satchelSvg(pen, A.neck, r.acc2, -c.side));
  if (extra === 'glasses') parts.push(glassesSvg(F));
  if (holding) parts.push(heldSvg(pen, extra, A.arms.y - 4, r.acc2, A.arms.col));
  if (X.hands) parts.push(handsSvg(pen, A, F, X.hands));
  if (hat !== 'none') parts.push(hatSvg(pen, A.hat, hat, r.acc1, r.acc2));

  const markup = parts.join('');
  const drawing = `<g opacity="${RIM_OPACITY}">${rimOf(markup)}</g>${markup}`;
  const s = r.size;   // girth lives in the profile (st), so the scale stays uniform
  const lean = phase === 0 ? 0 : (phase === 1 ? -2 : 2);
  // THE INTERN STANDS UPRIGHT (card#12444): the chibi frame is drawn untilted — the key's tilt reached a wide cap past
  // the intern's pitch-wide frame, and an intern a stool's width across reads a 3° lean as a fall, not a character.
  // card#12448: the intern's typing sway, a loop frame 0 .. INTERN_LOOP − 1 — centre, left, centre, right — a rotation
  // about the foot and a lateral shift proportional to the drawn height, laptop and all; no `sway` is the still.
  if (opt.sway !== undefined && !(opt.chibi && Number.isInteger(opt.sway) && opt.sway >= 0 && opt.sway < INTERN_LOOP)) {
    throw new RangeError(`sway is a chibi frame's loop frame 0..${INTERN_LOOP - 1}, got ${opt.sway}`);
  }
  const sway = opt.sway === undefined ? 0 : [0, -1, 0, 1][opt.sway];
  let swayTf = '', laptopTf = '';
  if (sway !== 0) {
    const g = chibiOf(A);
    const height = FOOT - (g.top + (FOOT - g.chin) * (1 - g.k));
    swayTf = ` translate(${f(sway * INTERN_SWAY_DX * height)} 0) rotate(${f(sway * INTERN_SWAY_DEG)} 54 ${FOOT})`;
    // the laptop's share of it (card#12502): the same rotation about the foot and the same shift as the intern scaled
    // by its size, which is where `tf` below carries the intern — so the lap and the laptop move as one
    laptopTf = `translate(${f(s * sway * INTERN_SWAY_DX * height)} 0) rotate(${f(sway * INTERN_SWAY_DEG)} 54 ${FOOT})`;
  }
  const tf = `translate(54 ${FOOT}) scale(${s} ${s}) rotate(${opt.chibi ? 0 : r.tilt + lean}) translate(-54 -${FOOT})${swayTf}`;
  // The shadow ends ON the foot line (187.5 + 4.5 = 192, the rect's bottom): at ry 4.6 it reached a tenth of a unit
  // under it in every frame, the one bottom-edge overshoot the frame-bounds leg found (card#12259).
  const shadow = `<ellipse cx="54" cy="187.5" rx="${f(A.shadow * s)}" ry="4.5" fill="${pen.soft('#1c1424', 0.42)}"/>`;
  let inner = drawing, vb = SEAT_VIEWBOX;

  if (opt.chibi) {
    // Re-proportioned, not shrunk: the head is drawn as it is, the body below the chin is squashed
    // toward the foot, and the head comes down to sit on it. The two bands meet at the chin line, so
    // the outline is continuous there.
    const g = chibiOf(A);
    const shift = (FOOT - g.chin) * (1 - g.k);
    // The drawing is held once in <defs> and placed twice by a same-document <use>, so the frame
    // carries one copy of it.
    pen.defs.push(`<g id="c_drawing">${drawing}</g>`);
    pen.defs.push(`<clipPath id="c_head"><rect x="-200" y="-200" width="508" height="${f(g.chin + 200)}"/></clipPath>`);
    pen.defs.push(`<clipPath id="c_body"><rect x="-200" y="${f(g.chin)}" width="508" height="400"/></clipPath>`);
    inner = `<g transform="translate(0 ${f(shift)})" clip-path="url(#c_head)"><use href="#c_drawing"/></g>` +
      `<g transform="translate(0 ${f(shift + g.chin)}) scale(1 ${f(g.k)}) translate(0 -${f(g.chin)})" clip-path="url(#c_body)"><use href="#c_drawing"/></g>`;
    vb = CHIBI_VIEWBOX;
  }
  // card#12448, card#12502: the laptop on the lap — the standard drawing, over both bands, unsquashed and unrimmed (it is
  // a prop, not the creature), OUTSIDE the intern's size scale and moved only by its sway. A held mug or book is behind it.
  const laptop = opt.laptop ? `<g data-part="laptop"${laptopTf ? ` transform="${laptopTf}"` : ''}>${laptopSvg(pen, laptopOf(key))}</g>` : '';

  // The marker stands in the FRAME, never in the body's transform: it neither tilts with the key nor scales with its size.
  const marker = X.marker && !opt.chibi ? markerSvg(markerStand(key, r, A, c.side, opt.clear), X.marker, level) : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" width="${vb.w}" height="${vb.h}" preserveAspectRatio="xMidYMax meet"><defs>${pen.defs.join('')}</defs>${shadow}<g transform="${tf}">${inner}</g>${laptop}${marker}</svg>`;
}

// ---- the face alone, for the 3-D floor (card#13033 stage 2 slice 3; docs/design/plan-13033-stage2-3d-floor.md § 3.3) ----
/**
 * Where a face is drawn, in frame units at size 1: the box its eyes, brows, mouth and blush can reach — every eye style
 * at its widest expression, the raised brow, the tallest mouth, the blush past the eyes — over a species' face anchors
 * `F` and its blush offset. `faceDocument()` draws in it and `creatures-3d.js` puts the face patch over it, so the
 * texture and the patch it is mapped onto are one rectangle.
 * @param {{y: number, es: number, s: number, my: number|null, ms: number}} F @param {number} [blushDx]
 * @returns {{x: number, y: number, w: number, h: number}}
 */
export function faceBox(F, blushDx = 0) {
  const half = F.es + Math.max((6.4 + blushDx + 5.8) * F.s * 1.15, 4.3 * F.s * EYE_K * EXPRESSIONS.attention.wide) + 1;
  const top = F.y - Math.max((6.6 + 3.2 + 2.6) * F.s * BROW_K, 5.4 * F.s * EYE_K * EXPRESSIONS.attention.wide + 1.1 * F.s * EYE_K) - 1;
  const bottom = Math.max(F.y + (7.6 + 3.6) * F.s * 1.15, F.my == null ? -Infinity : F.my + 1.2 + 9 * F.ms * MOUTH_K) + 1;
  return { x: f(54 - half), y: f(top), w: f(2 * half), h: f(bottom - top) };
}

/** A built key's face paint — its species' features marked `face` (a mask, a nose), each with its path drawn. */
function facePaint(c) {
  return c.S.features.filter((ft) => ft.face && (ft.variant === undefined || ft.variant === c.variant)).map((ft) => ({ ft, d: pathD(ft.d, ft.fixed ? fixedX : c.X) }));
}

/**
 * The rectangle a key's face document is drawn in — `faceBox()` over its built face (its girth applied), widened to hold
 * its face paint — the one box `faceDocument()` draws in and `creatures-3d.js` lays the face patch over.
 * @param {string} key @param {string} [species] @returns {{x: number, y: number, w: number, h: number}}
 */
export function faceBoxOf(key, species) {
  const { c, A } = build(key, species);
  const B = faceBox(A.face, A.blushDx || 0);
  const xs = [B.x, B.x + B.w], ys = [B.y, B.y + B.h];
  for (const { ft } of facePaint(c)) for (const [, ...pts] of ft.d) for (const [dx, y] of pts) { xs.push(ft.fixed ? fixedX(dx) : c.X(dx)); ys.push(y); }
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  // symmetric about the centre line, as the patch is
  const half = Math.max(54 - x0, x1 - 54);
  return { x: f(54 - half), y: f(y0), w: f(2 * half), h: f(y1 - y0) };
}

/**
 * THE FACE ALONE — `frameDocument()`'s eyes, brows, mouth and blush for a key in a pose, and nothing else, on a
 * transparent ground in `faceBox()`'s rectangle: the 3-D floor's face texture (plan § 3.3's *the face is the 2-D
 * generator's face*). `blink` draws the eyes shut — the face texture's second frame. A beaked species draws no mouth: its
 * beak is a part of its body (`shape`), as in the frame.
 * @param {string} key the seat key, or an intern key
 * @param {{pose?: string, glyph?: string|null, species?: string, blink?: boolean}} [opt]
 * @returns {string} an SVG document
 */
export function faceDocument(key, { pose = 'present', glyph = null, species, blink = false } = {}) {
  const { r, pen, c, A } = build(key, species);
  const F = A.face, X = EXPRESSIONS[expressionOf(pose, glyph)];
  const eyes = blink ? sleepingEyesSvg(F) : eyesSvg(pen, F, r.eyes, X);
  const paint = facePaint(c).map(({ ft, d }) => `<path d="${d}" fill="${pen.paint(toneOf(key, c.P, ft.tone))}"/>`).join('');
  const face = `${paint}${blushSvg(pen, F, r.blush, A.blushDx || 0)}<g data-part="face">${eyes}${browsSvg(F, X.brows ?? r.brows)}<g data-part="mouth">${mouthSvg(F, F.beak ? null : (X.mouth ?? r.mouth))}</g></g>`;
  const B = faceBoxOf(key, species);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${B.x} ${B.y} ${B.w} ${B.h}" width="${B.w}" height="${B.h}"><defs>${pen.defs.join('')}</defs>${face}</svg>`;
}

/**
 * THE BODY's PAINT ALONE — `frameDocument()`'s back, body and front layers for a key at rest (phase 0, size 1, upright),
 * with no rim, no shadow, no face, no paws or feet and nothing worn, on a transparent ground in the frame-unit rectangle
 * `box`: the 3-D body's paint (the operator's Q6 answer A, 2026-11-12 — the panda's shoulder band, the fox's mask, the
 * stripes and the spots), which `floor3d/creature-paint.js` projects onto the body's parts from the front.
 * @param {string} key the seat key, or an intern key
 * @param {{species?: string, box: {x: number, y: number, w: number, h: number}}} opt `box` the frame-unit rectangle the
 *        part list covers (`bodyParts()`'s `paint.box`)
 * @returns {string} an SVG document
 */
export function paintDocument(key, { species, box }) {
  const { pen, c } = build(key, species);
  const layers = [...c.layers.back, ...c.layers.body, ...c.layers.front].join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(box.x)} ${f(box.y)} ${f(box.w)} ${f(box.h)}" width="${f(box.w)}" height="${f(box.h)}" preserveAspectRatio="none"><defs>${pen.defs.join('')}</defs>${layers}</svg>`;
}

/**
 * THE LAPTOP LID's BACK ALONE — the intern's laptop lid as `frameDocument()` draws it on the lap (its key's metallic
 * shell, sheen, rim and two stickers), cut to the lid's own rectangle: the 3-D laptop's lid texture.
 * @param {string} key an intern key @returns {string} an SVG document
 */
export function lidDocument(key) {
  const pen = new Pen('l');
  const { w, y0, yH, x0 } = laptopGeometry();
  const lid = laptopSvg(pen, laptopOf(key));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(x0)} ${f(y0)} ${f(w)} ${f(yH - y0)}" width="${f(w)}" height="${f(yH - y0)}"><defs>${pen.defs.join('')}</defs>${lid}</svg>`;
}

// ---- the sleeper (FLOOR.md § 6.2 A6, § 10.4's frame contract item 4; card#12159, card#12187) ----
/**
 * THE SLEEPER's PULSE — A6's 4 fps loop is this many LOOP FRAMES (FLOOR.md § 12's *Sleeper z pulse*). The tree draws a
 * sleeper as `SLEEP_LOOP + 1` DOCUMENTS: document 0 is the STILL — every z at full brightness, the reduced-motion form,
 * the same for every seat — and document n is loop frame n − 1. Only the z's brightness changes between documents: the
 * sleeper and its z's stand still in every one (§ 10.4 item 4's *The documents are a still and then the loop*).
 */
export const SLEEP_LOOP = 8;
/** The z's a sleeper draws: three, fixed above its head (the operator's ruling of 2026-10-22, card#12187). */
export const SLEEP_ZS = 3;
/** The largest a seat's `L` may be, in frame units; each seat's own is `zLargeFor()`'s. */
export const Z_LARGE = 36;
/** The least `L` the search goes down to; a seat whose room holds no `L` this large is refused, never drawn clamped. */
const Z_LEAST = 10;
/** The path's two ends, in frame units off the head's centre AWAY from the side it rolled to (§ 10.4 item 4). */
export const Z_A0 = 10;
export const Z_A1 = 108;
/** The path's last z is `Z_RATIO` of its first's size: it shrinks from `L` to `Z_RATIO · L` along the path. */
export const Z_RATIO = 0.5;
/** Where z1 stands along the path; z3 stands at `1 − Z_T0` and z2 halfway. */
export const Z_T0 = 0.17;
/** The gap between the path's start — its imaginary z's box and glow — and the crest line (or the props' line), in frame units. */
export const Z_GAP = 2;
/**
 * The raised frame's top, in frame units: the path's end stands its imaginary z's box and glow a unit under it. It is the
 * thought trail's height over the character's rect (`floor/desk-layout.js`'s `characterOverdraw()`) in frame units, held
 * equal to the overdraw by `tools/characters/selftest.mjs` § 7b (card#12444 re-derived it for the taller rect).
 */
export const Z_TOP = -33.6;
/**
 * THE SEAT's FRAME (FLOOR.md § 12's *Character frame*; § 10.4's frame contract) — the viewBox of EVERY seat document:
 * the character's 108 × 192 rect (`SEAT_RECT`) widened by half its width each side and raised to `Z_TOP`.
 * card#12187 widened and raised it for the sleeper, so the z's have room above and beside the
 * crest; card#12259 draws the standing and walking frames in the same frame, so the composition's tilt and lean,
 * and the widest girth at the largest size, never carry an approved body past the edge the painter clips at (the
 * margin they need is measured by `tools/characters/selftest.mjs` § 8b, never written down; the frame's is 54 a
 * side). The floor draws every seat document into the character's overdraw rect (`floor/desk-layout.js`'s
 * `characterOverdraw()`), whose aspect is this frame's; the sleeper's z-stand still reads the character's own
 * 0–108 units as the body's column (`zStandKeeps()`).
 */
export const SEAT_VIEWBOX = Object.freeze({ x: -54, y: Z_TOP, w: 216, h: 192 - Z_TOP });
/**
 * THE BRIGHTNESS LEVELS 0 (dim) to 3 (full), FLOOR.md § 12's *Sleeper z brightness*: the core is the pale fill mixed
 * toward the ink by `Z_GLOW[level]`, and behind the z stands a halo of the palette's `--lamp` (`Z_LAMP`), `Z_HALO[level]`
 * units wider than the outline each side at `Z_HALO_OPACITY[level]`. The outline is the ink at every level.
 */
export const Z_GLOW = Object.freeze([0.5, 0.3, 0.12, 0]);
export const Z_HALO = Object.freeze([0, 1.5, 3, 5]);
export const Z_HALO_OPACITY = Object.freeze([0, 0.5, 0.8, 1]);
const Z_LAMP = '#ffcf7d';
/** How far the sleeper's head rolls onto its arms, in degrees, toward the key's own side. */
const SLEEP_ROLL = 14;
const Z_INK = '#4f4380', Z_FILL = '#ece8ff';

/**
 * THE CREST TABLE (FLOOR.md § 10.4 item 4): the topmost ink of a sleeper, in frame units from the character frame's
 * top, per species and per variant where it has them — `<species>` or `<species>/<variant>`. The recipe keeps no
 * bounding box of an ear, a leaf, a cap or a hat, so the table states "above the head" for the law below, and
 * `tools/design/sleeper-zs.browser.mjs` holds every scanned seat's drawing at or below it.
 */
export const CREST_TOP = Object.freeze({
  bear: 53, carrot: 31, eggplant: 39, fox: 34, frog: 73, hedgehog: 61, mole: 60,
  'mushroom/bell': 15, 'mushroom/dome': 25, 'mushroom/wide': 38, otter: 63, owl: 47, peapod: 44, potato: 56,
  pumpkin: 63, 'rabbit/lop': 62, 'rabbit/upright': 20, radish: 25, turnip: 27,
  // card#12212's species: each the floor of the topmost ink `tools/design/svg-document.mjs`'s inkBounds reads over the
  // sleeper's own documents (without their z's) across the selftest's keys — tools/characters/selftest.mjs § 8b holds
  // every entry at or above that ink on every run, beside the tool's raster scan
  penguin: 56, snail: 64, sheep: 68, deer: 37, corn: 45, broccoli: 15, pepper: 42, cabbage: 47,
  // card#12796's species, the same floor over the raster scan's 100 keys, whose hats the selftest's fewer keys do not all wear
  cat: 58, panda: 61, koala: 71, raccoon: 67, duck: 76, axolotl: 85, capybara: 63, pig: 72, elephant: 74, turtle: 85, sloth: 73, lion: 72, strawberry: 53, apple: 51, banana: 51, lemon: 77, dragonfruit: 55, peach: 67, pineapple: 35, watermelon: 56, avocado: 70, mango: 57, kiwi: 90, starfruit: 76,
});

/**
 * Which row of `STAND_TOP` a key reads: its species, and variant where it has one, the hat it wears (`'none'` for none),
 * and its size.
 * @param {string} key @param {string} [force] the delivered species @returns {{name: string, hat: string, size: number}}
 */
export function standEntry(key, force) {
  const { r, sp, A } = build(key, force);
  return { name: r.variant === null ? r.species : `${r.species}/${r.variant}`, hat: worn(r, sp, A).hat, size: r.size };
}

/**
 * THE STANDING CREST TABLE (the seat's ruling of 2026-10-27 on card#12444: the floor's thought trail reaches each
 * character's DRAWN head): the topmost ink of a standing or walking key, in frame units from the character rect's top, at
 * size 1, per species (and variant where it has them) and per hat it wears (`standEntry()`) — every expression and walk
 * phase, its marker aside, scaled back to size 1 about the foot line, the body's scale's own origin. The recipe keeps no
 * bounding box of an ear, a leaf, a cap or a hat, so the table states it; `tools/characters/selftest.mjs` § 8b holds every
 * key of its population's ink at or under its row on every run, and each row within a unit of the highest such ink.
 */
export const STAND_TOP = Object.freeze({
  apple: Object.freeze({ flower: 57, ladybug: 57, none: 57, straw: 57 }),
  avocado: Object.freeze({ beret: 54, flower: 59, ladybug: 63, none: 63 }),
  axolotl: Object.freeze({ beret: 57, flower: 65, ladybug: 66, none: 66 }),
  banana: Object.freeze({ beret: 29, flower: 29, ladybug: 29, none: 29 }),
  bear: Object.freeze({ beanie: 42, beret: 40, flower: 42, ladybug: 42, none: 42, straw: 42 }),
  broccoli: Object.freeze({ beanie: 31, beret: 26, flower: 33, ladybug: 33, none: 33 }),
  cabbage: Object.freeze({ beret: 58, flower: 67, ladybug: 70, none: 71 }),
  capybara: Object.freeze({ beret: 54, flower: 55, ladybug: 54, none: 54, straw: 55 }),
  carrot: Object.freeze({ flower: 3, ladybug: 3, none: 3 }),
  cat: Object.freeze({ beanie: 36, beret: 36, flower: 36, ladybug: 36, none: 36 }),
  corn: Object.freeze({ flower: 30, ladybug: 30, none: 30, straw: 30 }),
  deer: Object.freeze({ beret: 26, flower: 26, ladybug: 26, none: 26, straw: 26 }),
  dragonfruit: Object.freeze({ beret: 42, flower: 42, ladybug: 42, none: 42 }),
  duck: Object.freeze({ beanie: 51, beret: 51, flower: 51, ladybug: 51, none: 51, straw: 51 }),
  eggplant: Object.freeze({ flower: 31, ladybug: 31, none: 31 }),
  elephant: Object.freeze({ beanie: 53, beret: 48, flower: 56, ladybug: 59, none: 59, straw: 54 }),
  fox: Object.freeze({ beret: 21, flower: 21, ladybug: 21, none: 21 }),
  frog: Object.freeze({ flower: 53, ladybug: 53, none: 53 }),
  hedgehog: Object.freeze({ beret: 40, flower: 40, ladybug: 40, none: 40 }),
  kiwi: Object.freeze({ beret: 72, flower: 79, ladybug: 81, none: 81, straw: 78 }),
  koala: Object.freeze({ beanie: 55, beret: 50, flower: 55, ladybug: 55, none: 55 }),
  lemon: Object.freeze({ beret: 82, flower: 82, ladybug: 82, none: 81, straw: 81 }),
  lion: Object.freeze({ beanie: 48, beret: 48, flower: 48, ladybug: 48, none: 48, straw: 48 }),
  mango: Object.freeze({ beret: 42, flower: 41, ladybug: 42, none: 41 }),
  mole: Object.freeze({ beanie: 52, beret: 47, flower: 57, ladybug: 59, none: 59, straw: 53 }),
  'mushroom/bell': Object.freeze({ flower: 15, ladybug: 17, none: 17 }),
  'mushroom/dome': Object.freeze({ flower: 25, ladybug: 27, none: 27 }),
  'mushroom/wide': Object.freeze({ flower: 39, ladybug: 41, none: 41 }),
  otter: Object.freeze({ beanie: 42, beret: 37, flower: 46, ladybug: 49, none: 49, straw: 44 }),
  owl: Object.freeze({ beanie: 25, beret: 25, flower: 25, ladybug: 25, none: 25, straw: 25 }),
  panda: Object.freeze({ beanie: 46, beret: 40, flower: 46, ladybug: 46, none: 46, straw: 46 }),
  peach: Object.freeze({ beret: 70, flower: 70, ladybug: 70, none: 70, straw: 70 }),
  peapod: Object.freeze({ flower: 18, ladybug: 18, none: 18 }),
  penguin: Object.freeze({ beanie: 39, beret: 35, flower: 39, ladybug: 39, none: 39, straw: 39 }),
  pepper: Object.freeze({ flower: 36, ladybug: 36, none: 36, straw: 36 }),
  pig: Object.freeze({ beanie: 57, beret: 53, flower: 59, ladybug: 59, none: 59, straw: 59 }),
  pineapple: Object.freeze({ flower: 38, ladybug: 38, none: 38 }),
  potato: Object.freeze({ beanie: 49, beret: 49, flower: 49, ladybug: 49, none: 49, straw: 49 }),
  pumpkin: Object.freeze({ flower: 76, ladybug: 76, none: 76 }),
  'rabbit/lop': Object.freeze({ beanie: 54, beret: 48, flower: 59, ladybug: 61, none: 61, straw: 55 }),
  'rabbit/upright': Object.freeze({ flower: 9, ladybug: 9, none: 9 }),
  raccoon: Object.freeze({ beanie: 45, beret: 45, flower: 45, ladybug: 45, none: 45, straw: 45 }),
  radish: Object.freeze({ flower: 18, ladybug: 18, none: 18 }),
  sheep: Object.freeze({ beanie: 62, beret: 58, flower: 65, ladybug: 65, none: 65, straw: 64 }),
  sloth: Object.freeze({ beanie: 56, beret: 51, flower: 59, ladybug: 61, none: 61, straw: 58 }),
  snail: Object.freeze({ beret: 59, flower: 59, ladybug: 59, none: 59, straw: 59 }),
  starfruit: Object.freeze({ beret: 76, flower: 80, ladybug: 83, none: 83 }),
  strawberry: Object.freeze({ beret: 51, flower: 58, ladybug: 58, none: 58 }),
  turnip: Object.freeze({ flower: 25, ladybug: 25, none: 25 }),
  turtle: Object.freeze({ beanie: 61, beret: 57, flower: 64, ladybug: 67, none: 67, straw: 63 }),
  watermelon: Object.freeze({ flower: 56, ladybug: 60, none: 61, straw: 58 }),
});

/**
 * WHERE A KEY's DRAWN HEAD IS, in frame units from the character rect's top (card#12444): asleep, the sleeper's crest
 * (`CREST_TOP`, the head rolled onto its arms); in every other pose its standing crest (`STAND_TOP`) at its size, scaled
 * about the foot line. A species, variant or hat the tables do not hold is refused, never guessed.
 * @param {string} key @param {{pose?: string, species?: string}} [at] the pose drawn and the delivered species
 * @returns {number}
 */
export function crestOfKey(key, { pose, species } = {}) {
  const e = standEntry(key, species);
  const t = pose === 'asleep' ? CREST_TOP[e.name] : STAND_TOP[e.name]?.[e.hat];
  if (t === undefined) throw new RangeError(`no crest for ${e.name} wearing ${e.hat}${pose === 'asleep' ? ' asleep' : ''}`);
  return pose === 'asleep' ? t : FOOT - (FOOT - t) * e.size;
}

/**
 * THE FACE TABLE (card#12446, the operator's ruling of 2026-10-28, *"The bubble can also be lowered"*, never over the eyes
 * or the mouth): the topmost ink of a standing or walking key's FACE — its eyes, brows and mouth, the `face` group — in
 * frame units from the character rect's top, at size 1, per species (and variant where it has them), over every
 * expression and walk phase, scaled back to size 1 about the foot line. A hat or an ear never reaches the face, so the
 * table keys no hat. `tools/characters/selftest.mjs` § 8b holds every key of its population's face at or under its row on
 * every run, and each row within two units of the highest such ink.
 */
export const FACE_TOP = Object.freeze({
  apple: 103, avocado: 84, axolotl: 78, banana: 80, bear: 76, broccoli: 107, cabbage: 88, capybara: 78, carrot: 67,
  cat: 77, corn: 77, deer: 77, dragonfruit: 87, duck: 74, eggplant: 83, elephant: 73, fox: 77, frog: 57, hedgehog: 77,
  kiwi: 84, koala: 75, lemon: 103, lion: 76, mango: 89, mole: 81, 'mushroom/bell': 90, 'mushroom/dome': 90,
  'mushroom/wide': 90, otter: 64, owl: 69, panda: 77, peach: 101, peapod: 68, penguin: 72, pepper: 86, pig: 76,
  pineapple: 102, potato: 85, pumpkin: 102, 'rabbit/lop': 76, 'rabbit/upright': 76, raccoon: 77, radish: 82, sheep: 85,
  sloth: 77, snail: 84, starfruit: 104, strawberry: 89, turnip: 86, turtle: 76, watermelon: 100,
});

/**
 * WHAT A THOUGHT BUBBLE MUST LEAVE UNCOVERED ON A KEY (card#12446): `face`, the topmost ink of its face standing
 * (`FACE_TOP` at its size, scaled about the foot line), or `null` asleep, where the head rolls onto the arms under its
 * z's; and `mark`, the top of what its pose draws over the head — the sleeper's z's, which the frame holds (the frame's
 * top, `SEAT_VIEWBOX.y`), the `?` or the `!` with its glow at its stand and the unit it keeps clear (`markerStand()`), or `null` for a pose that
 * draws none — in frame units from the character rect's top. The floor sets the bubble above both (`bubbleSeat()`).
 * @param {string} key @param {{pose?: string, glyph?: string|null, species?: string, clear?: object[]}} [at] the pose
 *        and § 7.1 glyph drawn, the delivered species, and the floor's clear rects (a marked pose needs them)
 * @returns {{face: number|null, mark: number|null}}
 */
export function headClearOfKey(key, { pose, glyph = null, species, clear } = {}) {
  if (pose === 'asleep') return { face: null, mark: SEAT_VIEWBOX.y };
  const e = standEntry(key, species), t = FACE_TOP[e.name];
  if (t === undefined) throw new RangeError(`no face top for ${e.name}`);
  const face = FOOT - (FOOT - t) * e.size, X = EXPRESSIONS[expressionOf(pose, glyph)];
  if (!X.marker) return { face, mark: null };
  const { r, c, A } = build(key, species), at = markerStand(key, r, A, c.side, clear);
  // the glyph's half height and its glow, and the unit `markerStand()` keeps between the glow and anything else
  return { face, mark: at.y - markerHalf(at.h).h - MARKER_SPREAD * Z_HALO[3] - 1 };
}

/** Closed eyes: a soft downward arc per eye, with a lash at its outer end. */
function sleepingEyesSvg(F) {
  const s = F.s * EYE_K, out = [];
  for (const side of [-1, 1]) {
    const x = 54 + side * F.es, y = F.y + 0.6 * s;
    out.push(`<path d="M${f(x - 4.4 * s)} ${f(y)}Q${f(x)} ${f(y + 4.2 * s)} ${f(x + 4.4 * s)} ${f(y)}" stroke="${EYE}" stroke-width="${f(2 * s)}" fill="none" stroke-linecap="round"/>`);
    out.push(`<path d="M${f(x + side * 4.2 * s)} ${f(y + 0.2 * s)}l${f(side * 1.8 * s)} ${f(-1.2 * s)}" stroke="${EYE}" stroke-width="${f(1.3 * s)}" fill="none" stroke-linecap="round"/>`);
  }
  return `<g data-part="eyes-closed">${out.join('')}</g>`;
}

/** A z `h` tall's two stroke widths, its pale core's and its dark outline's — both `weight` times as wide for a heavier glyph. */
function zStrokes(h, weight = 1) {
  const core = Math.max(1.4, h * 0.16);
  return { core: core * weight, outline: (core + 2.6) * weight };
}

/** A z `h` tall's half extent across and down, its outline's half-width included — its body box about its centre. */
function zHalf(h) {
  const o = zStrokes(h).outline / 2;
  return { w: h * 0.4 + o, h: h / 2 + o };
}

/** A z's Z stroke, centred at (x, y), `h` tall. */
function zPath(x, y, h) {
  const w = h * 0.8;
  return `M${f(x - w / 2)} ${f(y - h / 2)}H${f(x + w / 2)}L${f(x - w / 2)} ${f(y + h / 2)}H${f(x + w / 2)}`;
}

/**
 * THE GLOW — one primitive for every glyph on the floor that pulses (card#12187's z's; card#12444's state markers): the
 * glyph's path `d`, `h` units tall, at brightness `level` (FLOOR.md § 12's *Sleeper z brightness*), as two layers. `body`
 * is the `part` group: the dark outline in `ink`, and the core stroked over it in `fill` mixed toward the ink by
 * `Z_GLOW[level]`, both `zStrokes(h, weight)` wide. `halo` is the glow behind it: none at level 0, else a stroke of the
 * lamp colour `spread · Z_HALO[level]` wider than the outline each side at `Z_HALO_OPACITY[level]`. A z is drawn at weight
 * and spread 1; a state marker heavier and wider (`MARKER_WEIGHT`, `MARKER_SPREAD`). `body`'s attributes are `data` then
 * `bodyData`; the halo's are `data`. A caller draws every halo before every body, so no halo crosses a glyph.
 * @returns {{body: string, halo: string}}
 */
function glowSvg(d, h, level, { ink, fill, part, data, bodyData = '', weight = 1, spread = 1 }) {
  const sw = zStrokes(h, weight);
  const stroke = (col, width) => `<path d="${d}" stroke="${col}" stroke-width="${f(width)}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  return {
    body: `<g data-part="${part}"${data}${bodyData}>${stroke(ink, sw.outline)}${stroke(mix(fill, ink, Z_GLOW[level]), sw.core)}</g>`,
    halo: level === 0 ? '' : `<path data-part="halo"${data} d="${d}" stroke="${Z_LAMP}" stroke-width="${f(sw.outline + 2 * spread * Z_HALO[level])}" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="${f(Z_HALO_OPACITY[level])}"/>`,
  };
}

/** One fixed z at brightness `level`, through the glow: its body and its halo. */
function zGlow(z, level) {
  return glowSvg(zPath(z.x, z.y, z.h), z.h, level, {
    ink: Z_INK, fill: Z_FILL, part: 'z', data: ` data-k="${z.k}" data-level="${level}"`, bodyData: ` data-x="${f(z.x)}" data-y="${f(z.y)}" data-h="${f(z.h)}"`,
  });
}

/**
 * THE PULSE (FLOOR.md § 10.4 item 4, § 12's *Sleeper z pulse*): the level of the `k`-th glyph along the pulse's path at
 * loop frame `f` — a bubble of brightness reaches glyph `k` at loop frame `2k`, peaks there at 3 and glows 2 and 1 in the
 * loop frames behind it, and the first glyph is 1 in the loop frame before the bubble arrives.
 */
function pulseLevel(f, k) {
  const d = (((f - 2 * k) % SLEEP_LOOP) + SLEEP_LOOP) % SLEEP_LOOP;
  return d === 0 ? 3 : d === 1 ? 2 : d === 2 ? 1 : d === SLEEP_LOOP - 1 && k === 0 ? 1 : 0;
}

/**
 * The levels of z1, z2, z3 at loop frame `f` — the pulse over the sleeper's three z's: `300 200 130 020 013 002 001 100`.
 * @param {number} f a loop frame, 0..SLEEP_LOOP-1 @returns {number[]} a level 0–3 per z, z1 first
 */
export function zLevels(f) {
  return Array.from({ length: SLEEP_ZS }, (_, k) => pulseLevel(f, k));
}

/**
 * A STATE MARKER's level at loop frame `f` (card#12444): the same pulse, the marker lit as z1 is — the bubble reaching it at
 * frame 0 and leaving it dark after frame 2, `3 2 1 0 0 0 0 1` — so the `?` and the `!` glow on and off at the z's pace.
 * @param {number} f a loop frame, 0..SLEEP_LOOP-1 @returns {number} a level 0–3
 */
export function markerLevel(f) {
  return pulseLevel(f, 0);
}

/**
 * THE MARKER's WEIGHT AND GLOW (the operator's ruling of 2026-10-27 on card#12444, *"even thicker "?" and "!" markers so
 * they are more obvious"*): a marker's strokes are `MARKER_WEIGHT` times a z's of its height, and its halo `MARKER_SPREAD`
 * times a z's wider each side. The glyph's path is drawn shorter by what the heavier outline adds (`markerGlyph()`), so a
 * marker's ink is still exactly as tall as the z it matches.
 */
export const MARKER_WEIGHT = 1.5;
export const MARKER_SPREAD = 1.8;
/** A marker `h` tall's glyph path height and strokes: the path shortened by the outline's extra width, the strokes heavier. */
function markerGlyph(h) {
  const z = zStrokes(h), sw = zStrokes(h, MARKER_WEIGHT);
  return { p: h + z.outline - sw.outline, sw };
}
/**
 * THE STATE MARKERS (card#12444; FLOOR.md § 10.4's frame contract item 5, § 12's *State marker*): the question's `?` and
 * the blocked seat's `!`, each a stroked path centred at (0, 0) and `h` units tall — the glyph's ends, its outline's
 * width aside, half its height above and below the centre, as a z's are — drawn through the z's glow (`glowSvg()`) in the
 * marker's own ink, so a marker reads as the state's colour and glows as the z's do. A dot is a zero-length stroke, which
 * the round cap draws as a disc of the stroke's width.
 */
const MARKERS = Object.freeze({
  '?': Object.freeze({ ink: '#2f4f8f', fill: '#e6eeff', w: 0.32,
    d: (h) => `M${f(-0.3 * h)} ${f(-0.22 * h)}C${f(-0.3 * h)} ${f(-0.592 * h)} ${f(0.32 * h)} ${f(-0.592 * h)} ${f(0.32 * h)} ${f(-0.25 * h)}C${f(0.32 * h)} ${f(-0.04 * h)} 0 ${f(-0.06 * h)} 0 ${f(0.14 * h)}M0 ${f(0.5 * h)}l0 0` }),
  // the bar is two strokes a little apart, wider at the top, which the round caps and the core merge into one tapering bar
  '!': Object.freeze({ ink: '#a33a26', fill: '#ffeee6', w: 0.07,
    d: (h) => `M${f(-0.07 * h)} ${f(-0.5 * h)}L${f(-0.025 * h)} ${f(0.16 * h)}M${f(0.07 * h)} ${f(-0.5 * h)}L${f(0.025 * h)} ${f(0.16 * h)}M0 ${f(0.5 * h)}l0 0` }),
});
/** A marker's half extent across and down about its centre, its outline included — `zHalf()`'s down, for the widest glyph across. */
function markerHalf(h) {
  const { p, sw } = markerGlyph(h), o = sw.outline / 2;
  return { w: Math.max(...Object.values(MARKERS).map((m) => m.w)) * p + o, h: p / 2 + o };
}

/**
 * WHERE A SEAT's MARKER STANDS, and how tall (§ 10.4 item 5's law): as tall as the seat's own first z asleep — z1 of the
 * stand `zLargeFor()` finds for the key's crest, roll side and the floor's clear rects — so the marker is the z's size
 * wherever the z's are. It stands at the frame's side away from the raised paw (`handsSvg()` raises the −x one), its
 * glow a unit inside the frame's edge, and its glyph's foot at the key's crown line (the hat anchor at the key's size),
 * but never higher than a unit under the frame's top with its glow, nor so low that its glow comes within a unit of a
 * clear rect under it. A seat whose frame leaves the marker no such place is refused (§ 9 F14), never drawn clamped into
 * the furniture.
 * @returns {{x: number, y: number, h: number}} the centre and height, in frame units
 */
function markerStand(key, r, A, dir, clear) {
  if (!Array.isArray(clear) || !clear.some((c) => c.name === 'props')) throw new RangeError("a marker needs the floor's clear rects, the desk's props among them");
  const crown = CREST_TOP[r.variant === null ? r.species : `${r.species}/${r.variant}`];
  if (crown === undefined) throw new RangeError(`CREST_TOP declares no crest for ${r.species}${r.variant === null ? '' : `/${r.variant}`}`);
  const h = zStand(crown, dir, zLargeFor(crown, dir, clear), clear)[0].h;
  const hb = markerHalf(h), G = MARKER_SPREAD * Z_HALO[3], V = SEAT_VIEWBOX;
  // `e`: the document writes coordinates to the hundredth (`f()`), so the stand keeps that much further in, and a rounding
  // never carries the glow onto the unit it keeps from an edge
  const e = 0.01;
  const x = V.x + V.w - 1 - G - hb.w - e;
  const under = clear.filter((c) => c.x < x + hb.w + G + 1 && c.x + c.w > x - hb.w - G - 1).map((c) => c.y);
  const lo = V.y + 1 + G + hb.h + e, hi = Math.min(V.y + V.h, ...under) - 1 - G - hb.h - e;
  if (hi < lo) throw new RangeError(`no room for a marker ${f(h)} units tall beside ${key}`);
  const foot = FOOT + (A.hat.y - FOOT) * r.size;
  return { x, y: Math.min(hi, Math.max(lo, foot - hb.h)), h };
}

/** A marker at its stand, lit at `level`: its halo, then its glyph, in one `marker` group that names its glyph and level. */
function markerSvg(at, glyph, level) {
  const M = MARKERS[glyph];
  const { body, halo } = glowSvg(M.d(markerGlyph(at.h).p), at.h, level, { ink: M.ink, fill: M.fill, part: 'glyph', data: '', weight: MARKER_WEIGHT, spread: MARKER_SPREAD });
  return `<g data-part="marker" data-glyph="${glyph === '?' ? 'question' : 'attention'}" data-level="${level}" data-x="${f(at.x)}" data-y="${f(at.y)}" data-h="${f(at.h)}" transform="translate(${f(at.x)} ${f(at.y)})"><g data-part="glow">${halo}</g>${body}</g>`;
}

/**
 * WHERE THE THREE z's STAND for a crest top `crown`, a roll `dir` (+1 when the head rolled toward +x) and a size `L` —
 * FLOOR.md § 10.4 item 4's law, exactly as `tools/design/sleeper-zs.browser.mjs`'s `above3Fixed()` computes it. The path
 * runs from an imaginary z of size `L` whose box and brightest glow stand `Z_GAP` above the crest line (or the props'
 * line, where that is higher) to one of size `Z_RATIO · L` whose box and glow end a unit under the raised frame's top;
 * z `k` stands at `t_k` along it, `x_k = 54 − dir·(Z_A0 + (Z_A1 − Z_A0)·t_k)`, never clamped.
 * @param {number} crown @param {number} dir @param {number} L @param {{name: string, y: number}[]} clear the floor's clear rects
 * @returns {{k: number, x: number, y: number, h: number}[]} z1 first, the lowest
 */
export function zStand(crown, dir, L, clear) {
  const props = clear.find((c) => c.name === 'props');
  const S = L * Z_RATIO, G = Z_HALO[3];
  const y0 = Math.min(crown - Z_GAP, props.y - Z_GAP) - zHalf(L).h - G;
  const y1 = Math.max(Z_TOP, SEAT_VIEWBOX.y) + zHalf(S).h + G + 1;
  return Array.from({ length: SLEEP_ZS }, (_, k) => {
    const t = Z_T0 + (1 - 2 * Z_T0) * k / (SLEEP_ZS - 1);
    return { k, x: 54 - dir * (Z_A0 + (Z_A1 - Z_A0) * t), y: y0 + (y1 - y0) * t, h: L + (S - L) * t };
  });
}

/**
 * Whether a stand of size `L` keeps § 10.4 item 4's four rules — `above3Why()`'s, rule by rule: (1) the brightest glow
 * inside the frame on all four sides; (2) no two bodies' boxes meeting, a unit apart; (3) no body's box meeting a clear
 * rect, a unit apart; (4) no z, its glow included, below the crest line within the character's own 108 units.
 */
function zStandKeeps(crown, dir, L, clear) {
  const zs = zStand(crown, dir, L, clear).map((z) => ({ ...z, hb: zHalf(z.h) }));
  const G = Z_HALO[3], V = SEAT_VIEWBOX;
  for (const z of zs) if (z.y - z.hb.h - G < V.y - 0.01 || z.y + z.hb.h + G > V.y + V.h) return false;
  for (const z of zs) if (z.x - z.hb.w - G < V.x - 0.01 || z.x + z.hb.w + G > V.x + V.w + 0.01) return false;
  for (let a = 0; a < zs.length; a += 1) for (let b = a + 1; b < zs.length; b += 1) {
    const A = zs[a], B = zs[b];
    if (Math.abs(A.x - B.x) < A.hb.w + B.hb.w + 1 && Math.abs(A.y - B.y) < A.hb.h + B.hb.h + 1) return false;
  }
  for (const z of zs) {
    for (const c of clear) if (z.x + z.hb.w > c.x - 1 && z.x - z.hb.w < c.x + c.w + 1 && z.y + z.hb.h > c.y - 1 && z.y - z.hb.h < c.y + c.h + 1) return false;
    if (z.x + z.hb.w + G > 0 && z.x - z.hb.w - G < 108 && z.y + z.hb.h + G > crown - Z_GAP + 0.01) return false;
  }
  return true;
}

/**
 * THE SEAT's OWN SIZE `L` (FLOOR.md § 10.4 item 4, § 12's *Sleeper's z's*): the largest, in half-unit steps from `Z_LARGE`
 * down to 10, whose stand keeps all four rules — `above3Plan()`'s `L`. A seat with no room for even the least is refused
 * (a RangeError the painter reports as § 9 F14), never drawn with z's clamped into the furniture.
 * @param {number} crown @param {number} dir @param {object[]} clear @returns {number}
 */
export function zLargeFor(crown, dir, clear) {
  for (let L = Z_LARGE; L >= Z_LEAST; L -= 0.5) if (zStandKeeps(crown, dir, L, clear)) return L;
  throw new RangeError(`no three z's of size ${Z_LEAST} or more fit above crest ${crown}`);
}

/**
 * The SLEEPER — one document of a key slumped asleep at its desk, as a standalone SVG document (A6).
 *
 * The creature is its own recipe — body, colourway, hat, neckwear, glasses — with its eyes closed and its
 * brows and held thing put away, its head rolled onto its forearms, which lie along the desk's top edge. The
 * edge is the CALLER's (`deskTop`, a share of the character frame's height, which the floor derives from its desk
 * rects): the frame has no desk of its own, and everything below the edge is drawn behind the desk the floor
 * lays over it. Above the head stand three z's (`zStand()`), each lit at its level for the document — every z at 3 in
 * document 0, the still, and `zLevels(n − 1)` in document n — all halos first, behind every z, and the z's in front of
 * the sleeper. `clear` is the floor's furniture in frame units (`floor/desk-layout.js`'s `characterOverdraw()`), which
 * no z's body enters.
 *
 * @param {string} key the seat key
 * @param {{ frame?: number, deskTop: number, clear: object[], species?: string }} opt `frame` the document, 0..SLEEP_LOOP
 * @returns {string}
 */
export function sleepDocument(key, opt) {
  const frame = opt.frame ?? 0;
  if (!Number.isInteger(frame) || frame < 0 || frame > SLEEP_LOOP) throw new RangeError(`frame must be 0..${SLEEP_LOOP}, got ${frame}`);
  if (!(opt.deskTop > 0 && opt.deskTop < 1)) throw new RangeError(`deskTop must be a share of the frame's height in (0, 1), got ${opt.deskTop}`);
  if (!Array.isArray(opt.clear) || !opt.clear.some((c) => c.name === 'props')) throw new RangeError("clear must be the floor's clear rects, the desk's props among them");
  const { r, sp, pen, c, A } = build(key, opt.species);
  const { hat, neck, extra } = worn(r, sp, A);
  const F = A.face;
  const s = r.size;
  const edge = opt.deskTop * SEAT_RECT.h;
  const dir = c.side;
  const crown = CREST_TOP[r.variant === null ? r.species : `${r.species}/${r.variant}`];
  if (crown === undefined) throw new RangeError(`CREST_TOP declares no crest for ${r.species}${r.variant === null ? '' : `/${r.variant}`}`);

  // The head and the body under it, rolled about the chin, the chin resting just above the edge.
  const parts = [...c.layers.back, ...c.layers.body];
  if (neck !== 'none' && extra === 'satchel') parts.push(satchelSvg(pen, A.neck, r.acc2, -c.side));
  parts.push(...c.layers.front);
  parts.push(blushSvg(pen, F, r.blush, A.blushDx || 0));
  parts.push(sleepingEyesSvg(F));
  parts.push(mouthSvg(F, F.beak ? null : 'tiny'));
  if (neck !== 'none') parts.push(neckSvg(pen, A.neck, neck, r.acc1, r.acc2, c.side));
  if (neck === 'none' && extra === 'satchel') parts.push(satchelSvg(pen, A.neck, r.acc2, -c.side));
  if (extra === 'glasses') parts.push(glassesSvg(F));
  if (hat !== 'none') parts.push(hatSvg(pen, A.hat, hat, r.acc1, r.acc2));
  // The roll swings the head's crown toward the key's side; the head slides back by half that swing, so its
  // middle stays on the frame's centre line and a wide head (a mushroom's cap) is not cut by the frame's side.
  const { top, chin } = headOf(A);
  const rest = edge - 4 * s;
  const roll = dir * SLEEP_ROLL;
  const rad = roll * Math.PI / 180;
  const lift = (chin - top) * s;
  const slide = -Math.sin(rad) * lift / 2;
  const head = parts.join('');
  const headTf = `translate(${f(54 + slide)} ${f(rest)}) rotate(${roll}) scale(${s} ${s}) translate(-54 -${f(chin)})`;

  // The forearms, folded along the edge in front of the chin, a paw at each outer end.
  const col = A.arms ? A.arms.col : c.P[0];
  const reach = 22 * s, fy = edge - 5 * s;
  const arms = [-1, 1].map((side) => {
    const ax = 54 + side * reach;
    return `<ellipse cx="${f(ax)}" cy="${f(fy)}" rx="${f(19 * s)}" ry="${f(6.6 * s)}" fill="${pen.paint(col)}" stroke="${line(col)}" stroke-width="1.4"/>` +
      `<ellipse cx="${f(54 + side * (reach + 15 * s))}" cy="${f(fy - 0.6 * s)}" rx="${f(6 * s)}" ry="${f(5.4 * s)}" fill="${pen.paint(tint(col, 0.08))}" stroke="${line(col)}" stroke-width="1.2"/>`;
  }).join('');

  const markup = `<g data-part="head" transform="${headTf}">${head}</g><g data-part="arms">${arms}</g>`;
  const drawing = `<g opacity="${RIM_OPACITY}">${rimOf(markup)}</g>${markup}`;
  // Nothing is drawn below the edge: the desk stands there, and a frame drawn without one stays a sleeper.
  pen.defs.push(`<clipPath id="c_edge"><rect x="-200" y="-200" width="508" height="${f(edge + 200)}"/></clipPath>`);

  // The closed eyes' line, rolled with the head — stated on the document for the measuring tool's seat picks.
  const eyes = rest - Math.cos(rad) * (chin - F.y) * s - (Math.abs(Math.sin(rad)) * F.es + 5 * F.s) * s;
  // The three z's, fixed above the head on the side AWAY from its roll, lit at the document's levels.
  const zs = zStand(crown, dir, zLargeFor(crown, dir, opt.clear), opt.clear);
  const levels = frame === 0 ? zs.map(() => 3) : zLevels(frame - 1);
  const glows = zs.map((z) => zGlow(z, levels[z.k]));
  const halos = glows.map((g) => g.halo).join('');
  const bodies = glows.map((g) => g.body).join('');
  const V = SEAT_VIEWBOX;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${V.x} ${V.y} ${V.w} ${V.h}" width="${V.w}" height="${V.h}" preserveAspectRatio="xMidYMax meet"><defs>${pen.defs.join('')}</defs><g data-pose="asleep" data-eyes-y="${f(eyes)}" data-edge="${f(edge)}" data-crown="${crown}" clip-path="url(#c_edge)">${drawing}</g><g data-part="zs"><g data-part="glow">${halos}</g>${bodies}</g></svg>`;
}

/**
 * The chibi geometry the generator draws a key's intern frame to — its head's top and chin, the squash
 * applied below the chin and the head's resulting share of the drawn height (FLOOR.md § 10.4).
 */
export function chibiGeometry(key, force) {
  return chibiOf(build(key, force).A);
}

/** What a key resolves to: the recipe plus the worn things, for the sheet and the selftest. */
export function describe(key, force) {
  const { r, sp, A } = build(key, force);
  return { ...r, label: sp.label, kind: sp.kind, ...worn(r, sp, A) };
}
