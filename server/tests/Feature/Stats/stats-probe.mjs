// Calls the Stats page's pure modules (`stats/stats-scale.js`, `stats-model.js`, `stats-measures.js`, `stats-hours.js`, `stats-held.js`,
// `stats-drill.js`, `stats-strip.js`) and the shapes `stats-view.js` and `stats-panel-view.js` decide.
// argv[2]: the module directory, shipped or a mutated copy's. stdin: `{<name>: [<export>, ...<arguments>]}`, where an argument
// `{"$": <name>}` is an earlier call's answer, and `{"$": <name>, "at": <member>}` a member of it. stdout: every call's answer by name; a chart scale answers its functions'
// readings, since a function has no JSON.
import { readFileSync } from 'node:fs';

const load = (file) => import(`${process.argv[2]}/${file}.js`);
const modules = ['stats-scale', 'stats-model', 'stats-held', 'stats-drill', 'stats-strip', 'stats-view', 'stats-measures', 'stats-hours', 'stats-panel-view'];
const exported = Object.assign({}, ...await Promise.all(modules.map(load)));
const answers = {};

for (const [name, [called, ...given]] of Object.entries(JSON.parse(readFileSync(0, 'utf8')))) {
    const args = given.map((arg) => (arg !== null && typeof arg === 'object' && '$' in arg ? (arg.at === undefined ? answers[arg.$] : answers[arg.$][arg.at]) : arg));

    answers[name] = typeof exported[called] === 'function' ? exported[called](...args) : exported[called];
}

process.stdout.write(JSON.stringify(answers));
