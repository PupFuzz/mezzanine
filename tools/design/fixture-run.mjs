// THE FIXTURE RUN AND THE REFERENCE VIEWPORT the real-browser tools in this directory read — `served-pages.mjs`,
// `floor-fixture.browser.mjs`, `floor-ride.browser.mjs`, `floor3d.browser.mjs` and `floor-chrome.browser.mjs`. It does no
// work when imported: `served-pages.mjs` renders every view then, which a tool that serves one page of its own has no use for.

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURES = join(REPO, 'server', 'tests', 'Feature', 'Floor', 'fixtures');

/** The rig's references (`fleet-client-probe.mjs`): `@json:<path>` parsed, `@text:<path>` as text. */
function resolveRefs(node) {
  if (typeof node === 'string') {
    if (node.startsWith('@json:')) return JSON.parse(readFileSync(join(REPO, node.slice(6)), 'utf8'));
    if (node.startsWith('@text:')) return readFileSync(join(REPO, node.slice(6)), 'utf8');
    if (node.startsWith('@')) throw new Error(`a fixture reference this tool does not resolve: ${node.slice(0, 40)}`);
    return node;
  }
  if (Array.isArray(node)) return node.map(resolveRefs);
  if (node !== null && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, resolveRefs(v)]));
  return node;
}

/** The run, from whichever fixture file holds it — refused when none does, or more than one — with its references resolved. */
export function fixtureRun(name) {
  const holders = readdirSync(FIXTURES).filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(FIXTURES, f), 'utf8'))).filter((body) => Object.hasOwn(body.runs ?? {}, name));
  if (holders.length !== 1) throw new Error(`the run ${name} is held by ${holders.length} fixture files, not one`);
  return resolveRefs(holders[0].runs[name]);
}

/** `docs/design/FLOOR.md` § 12's *Floor reference viewport* row, as written. */
export function viewportRow() {
  return readFileSync(join(REPO, 'docs', 'design', 'FLOOR.md'), 'utf8').split('\n').find((l) => l.startsWith('| Floor reference viewport |')) ?? '';
}

/** A figure as § 12 writes it (`1,280`), as a number. */
export const figure = (text) => Number(text.replace(/,/g, ''));

/** § 12's reference viewport. */
export function referenceViewport() {
  const m = /^\| Floor reference viewport \| \*\*([\d,]+) × ([\d,]+) CSS px\*\*/.exec(viewportRow());
  if (m === null) throw new Error("§ 12's viewport row states no reference viewport in the form this tool reads");
  return { w: figure(m[1]), h: figure(m[2]) };
}
