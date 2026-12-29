// THE FINISH BURST READ OFF A REAL PAGE (`docs/design/FLOOR.md` § 6.2 A27) — shared by `floor-ride.browser.mjs`'s and
// `floor3d.browser.mjs`'s `burst` rows, one for each floor: the drawing and its stylesheet are the same on both, so one
// reading holds them. Not a verifier, and no work when imported.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const JS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'server', 'public', 'js');
const constant = (file, name) => Number(new RegExp(`^export const ${name} = (\\d+);$`, 'm').exec(readFileSync(join(JS, file), 'utf8'))[1]);
/** One loop frame, ms, and the burst's length in them, as the shipped modules state them. */
const FRAME_MS = 1000 / constant('wire/animation-set.js', 'LOOP_FPS');
const FRAMES = constant('floor/burst.js', 'FINISH_BURST_FRAMES');
export const BURST_MS = FRAMES * FRAME_MS;

/**
 * The page's script, installed before the page's own: every animation frame, each burst drawn under `root` — its element,
 * its opacity, its star's scale and how far its farthest piece has flown, in the drawing's own px — into `window.__burst`.
 */
export const BURST_SAMPLER = (root) => `(window.__burst = { samples: [] }, (() => {
  const ids = new WeakMap(); let next = 0;
  const id = (e) => { if (!ids.has(e)) ids.set(e, next++); return ids.get(e); };
  const tick = () => {
    for (const e of document.querySelectorAll(${JSON.stringify(`${root} .finish-burst`)})) {
      const m = (n) => new DOMMatrixReadOnly(getComputedStyle(n).transform);
      const star = e.querySelector('.burst-star');
      window.__burst.samples.push({ t: performance.now(), el: id(e), opacity: Number(getComputedStyle(e).opacity), scale: star === null ? null : m(star).a,
        flown: Math.max(0, ...[...e.querySelectorAll('.burst-piece')].map((n) => { const x = m(n); return Math.hypot(x.e, x.f); })) });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})())`;

/**
 * What a run's one burst did wrong, from its samples and `post`, the instant its turn's end was delivered: it flies out in
 * whole loop frames and never back, a repaint included, ends when § 12 says, and is gone. `[defects, facts]`.
 */
export function burstDefects(samples, post) {
  if (samples.length === 0) return [['no burst was drawn'], {}];
  const d = [];
  const distances = [...new Set(samples.map((x) => Math.round(x.flown * 10) / 10))];
  const back = samples.findIndex((x, i) => i > 0 && x.flown < samples[i - 1].flown - 0.5);
  const last = samples.at(-1);
  if (distances.length < 3) d.push(`the confetti stands at ${distances.length} distances (${distances.join(', ')} px) — it was not seen to fly out`);
  if (distances.length > FRAMES + 1) d.push(`the confetti stands at ${distances.length} distances, more than the burst's ${FRAMES} loop frames — it does not step`);
  if (back > 0) d.push(`the confetti steps back from ${samples[back - 1].flown.toFixed(1)} to ${samples[back].flown.toFixed(1)} px, ${Math.round(samples[back].t - post)} ms after the turn's end (element ${samples[back - 1].el} → ${samples[back].el})`);
  if (!samples.some((x) => x.opacity === 1 && Math.abs((x.scale ?? 0) - 1) < 0.01)) d.push('its star is never drawn whole');
  if (last.t - post > BURST_MS + FRAME_MS) d.push(`it is still drawn ${Math.round(last.t - post)} ms after the turn's end, and it is over at ${BURST_MS}`);
  return [d, { samples: samples.length, elements: new Set(samples.map((x) => x.el)).size, distances, firstAfterMs: Math.round(samples[0].t - post), lastAfterMs: Math.round(last.t - post) }];
}
