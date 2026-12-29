// Calls the Stats page's pure modules (`stats/stats-scale.js`, `stats/stats-model.js`, `stats-held.js`, `stats-drill.js`, `stats-strip.js`, `stats/stats-view.js`'s `chartShapes()`).
// argv[2]: the module directory, shipped or a mutated copy's. stdin: `{<name>: [<export>, ...<arguments>]}`, where an argument
// `{"$": <name>}` is an earlier call's answer. stdout: every call's answer by name; a chart scale answers its functions'
// readings, since a function has no JSON.
import { readFileSync } from 'node:fs';

const load = (file) => import(`${process.argv[2]}/${file}.js`);
const exported = { ...await load('stats-scale'), ...await load('stats-model'), ...await load('stats-held'), ...await load('stats-drill'), ...await load('stats-strip'), ...await load('stats-view') };
const answers = {};

for (const [name, [called, ...given]] of Object.entries(JSON.parse(readFileSync(0, 'utf8')))) {
    const args = given.map((arg) => (arg !== null && typeof arg === 'object' && '$' in arg ? answers[arg.$] : arg));

    answers[name] = typeof exported[called] === 'function' ? exported[called](...args) : exported[called];
}

process.stdout.write(JSON.stringify(answers));
