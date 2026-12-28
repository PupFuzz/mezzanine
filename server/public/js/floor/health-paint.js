/**
 * THE HEALTH LINE ON THE PAGE — `docs/design/FLOOR.md` § 5.5: what `status-strip.js`'s `healthLine()` decided, written
 * into the header's pill, the tones of the readings behind it and the list of problems under the header.
 */

import { arrange } from '../wire/arrange.js';
import { pageElement, sayChanged } from '../wire/page-element.js';
import { pillWord } from './status-strip.js';

/**
 * Finds the elements — `#<prefix>-health` and what it holds, `#<prefix>-problems`, and the readings that carry a tone —
 * and answers the function that writes a line into them. A page calls it on every paint and on every 1 s tick, so what has
 * not changed is not written again: the problems are an alert, read out on every write.
 *
 * @param {Document} doc
 * @param {string} page what an error calls the page: `the lobby page`
 * @param {string} prefix the page's id prefix: `lobby`
 * @returns {function(object): void} takes `healthLine()`'s answer
 */
export function healthPaint(doc, page, prefix) {
    const el = (id) => pageElement(doc, page, `${prefix}-${id}`);
    const [box, pill, text, word, notice, list] = ['health', 'health-pill', 'health-text', 'health-word', 'health-notice', 'problems'].map(el);
    const readings = ['feed', 'store', 'derivation', 'sweep'].map((key) => [key, el(key)]);
    /** The problem lines by id, each kept while its problem stands. */
    let lines = new Map();

    function tone(node, value) {
        if (node.dataset.tone !== value) {
            node.dataset.tone = value;
        }
    }

    function writeProblems(problems) {
        lines = new Map(problems.map((problem) => {
            const line = lines.get(problem.id) ?? doc.createElement('li');

            sayChanged(line, problem.text);

            return [problem.id, line];
        }));
        arrange(list, [...lines.values()]);
        list.hidden = problems.length === 0;
    }

    return function write(line) {
        box.hidden = false;
        tone(pill, line.tone);
        sayChanged(text, line.pill);
        sayChanged(word, pillWord(line));
        // A narrow window's pill holds one word, so the panel opens with the notice it stands for.
        sayChanged(notice, line.tone === 'notice' ? line.pill : null);

        for (const [key, node] of readings) {
            tone(node, line.rows[key]);
        }

        writeProblems(line.problems.filter(({ stated }) => stated === null));
    };
}
