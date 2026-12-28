/**
 * `floor/agent-picture.js` over the shipped character tree and the house theme's chair: what each case's picture is, one
 * line of text per case. `--js` names the tree of modules, the shipped one unless given.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SERVER = join(HERE, '..', '..', '..');
const flag = process.argv.indexOf('--js');
const JS = flag === -1 ? join(SERVER, 'public', 'js') : process.argv[flag + 1];
const load = (...path) => import(pathToFileURL(join(...path)).href);
const { agentPictures } = await load(JS, 'floor', 'agent-picture.js');
const { faceOf } = await load(JS, 'desk', 'desk-poses.js');
const { FURNITURE_BOX } = await load(SERVER, '..', 'resources', 'floor', 'furniture-box.js');
const characters = await load(SERVER, '..', 'resources', 'characters', 'index.js');

const calls = { character: 0, chair: 0 };
const counted = { ...characters, poseFrames: (...args) => { calls.character += 1; return characters.poseFrames(...args); } };
const chair = ({ seat_id: id }) => { calls.chair += 1; return `<svg xmlns="http://www.w3.org/2000/svg">${id}</svg>`; };
const seat = (members) => ({ seat_id: 'aimla-pm', render_state: 'working', open_turn: true, open_calls: 1, character: { species: 'fox' }, ...members });

/** What one picture is, and how many drawings it took. */
function told(pictureOf, seatBody, confirmed = true) {
    const before = { ...calls };
    const uri = pictureOf(faceOf(seatBody, confirmed));
    const doc = uri === null ? null : decodeURIComponent(uri.slice(uri.indexOf(',') + 1));
    const view = doc?.match(/viewBox="([^"]*)" width="([^"]*)" height="([^"]*)"/);

    return {
        uri,
        what: doc === null ? 'none' : doc.includes('aimla-pm</svg>') ? 'chair' : `character ${view?.[2]}x${view?.[3]}`,
        drawn: calls.character - before.character + calls.chair - before.chair,
    };
}

const page = agentPictures({ characters: counted, chair, box: FURNITURE_BOX });
const working = told(page, seat());
const again = told(page, seat({ task: { title: 'another' } }));
const asleep = told(page, seat({ render_state: 'idle', open_turn: false, open_calls: 0 }));
const other = told(page, seat({ seat_id: 'aimla-impl-1' }));
const bare = agentPictures({ characters: null, chair: null, box: FURNITURE_BOX });
const broken = agentPictures({ characters: { ...characters, poseFrames() { throw new Error('a frame the tree cannot draw'); } }, chair, box: FURNITURE_BOX });
const say = ({ what, drawn }) => `${what}, ${drawn} drawn`;

console.log(JSON.stringify({
    'at its desk': say(working),
    'the same again': `${again.uri === working.uri ? 'the same' : 'another'}, ${again.drawn} drawn`,
    'another pose': `${asleep.uri === working.uri ? 'the same' : 'another'}, ${asleep.drawn} drawn`,
    'another agent of its kind': `${other.uri === working.uri ? 'the same' : 'another'}, ${other.drawn} drawn`,
    'gone quiet': say(told(page, seat({ render_state: 'stale' }))),
    'not re-read': say(told(page, seat(), false)),
    'a state the page does not know': say(told(page, seat({ render_state: 'dancing' }))),
    'no art': say(told(bare, seat())),
    'no art, gone quiet': say(told(bare, seat({ render_state: 'stale' }))),
    'a character the tree cannot draw': say(told(broken, seat())),
}));
