/**
 * THE 3-D FLOOR's LABEL CULL — the desks' one reading order and the cull that keeps, of labels whose boxes would overlap
 * on the stage, the first in that order, and a `held` one before any other. Pure, so `node` drives it
 * (`tests/Feature/Floor/label-cull-probe.mjs`); `floor3d/floor-labels.js` orders and culls its labels through it.
 */

/**
 * READING ORDER — the one order of a floor's desks, for the labels' document order and the cull alike: by the
 * nameplate anchor's scene `y`, then its `x`.
 */
export function readingOrder(labels) {
    return [...labels].sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * THE CULL: every `held` label is kept, whatever it meets; then the others are walked once in reading order, each kept
 * when its box meets no box already kept. So two kept boxes intersect only where both are held.
 *
 * @param {list<{key: string, at: {x: number, y: number}, held?: boolean}>} labels one floor's
 * @param {Map<string, {x: number, y: number, w: number, h: number}>} boxes each label's box on the stage, by key
 * @returns {{kept: Set<string>, culled: Set<string>}}
 */
export function cullOverlaps(labels, boxes) {
    const kept = labels.filter((label) => label.held).map((label) => label.key);
    const culled = new Set();

    for (const label of readingOrder(labels.filter((l) => !l.held))) {
        const box = boxes.get(label.key);

        if (kept.some((key) => overlaps(boxes.get(key), box))) {
            culled.add(label.key);
        } else {
            kept.push(label.key);
        }
    }

    return { kept: new Set(kept), culled };
}
