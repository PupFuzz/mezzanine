/**
 * THE STATS PAGE's MAIN CARD — `docs/design/plan-16028-stats.md` §§ 10.2, 10.4: the main chart with its readout and its table,
 * and what stands in their place while there is nothing to draw. Which of its states shows is `stats-page.js`'s to say.
 */

import { keepKeyboard, sayIn } from '../wire/page-element.js';
import { readoutWords } from './stats-model.js';
import { NARROW } from './stats-sheet.js';
import { chartPainter, paintTable } from './stats-view.js';

/** The chart's height in CSS pixels, and in a window under 700 px. */
const HEIGHT = 280;
const NARROW_HEIGHT = 220;

const LOADING = 'Fetching the ledgers…';
const UNREAD = 'Not fetched yet.';
const EMPTY = 'Nothing counted yet. Counting starts when this server\'s stats job first runs.';

/**
 * The card the chart stands in: the drawing, its readout and its table, and what stands there instead while there is
 * nothing to draw. Given an answer it paints it; given trouble it dims what it last drew and says what is wrong.
 * `card` is the drill-down: `open(bucket, x, band, back)` is told of a bar pressed, how far across the plot its middle
 * stands, how wide it is and what gives the keyboard back once the card shuts, and while it `isOpen()` its bar stays the one
 * ringed and read out, whatever a pointer crosses.
 */
export function chartCard(doc, window, el, card) {
    const svg = el('chart');
    const painter = chartPainter(svg);
    const narrow = window.matchMedia(NARROW);
    let chart = null;
    /**
     * When the bucket under the pointer, last tapped or moved to by the keyboard begins, or `null`. It is a time, so that it
     * stays the same bucket while the chart moves under it.
     */
    let pointed = null;

    const place = () => chart.buckets.findIndex(({ start }) => start === pointed);

    /**
     * The bucket every chart of the page tells for one that begins then: that one, or else the newest with figures. `undefined`
     * while none has come, and with no chart.
     */
    const bar = (time) => chart?.buckets.find(({ start }) => start === time) ?? chart?.buckets.findLast(({ absent }) => absent === null) ?? chart?.buckets.at(-1);

    /** The bucket the readout tells. */
    const told = () => bar(pointed);

    function readOut() {
        const [at, bucket] = [place(), told()];
        // A window past every bucket held is one bare sheet, which has words while a read is out for it.
        const without = () => (chart.sheets[0].words === '' ? UNREAD : LOADING);

        painter.mark(at === -1 ? null : at);
        sayIn(el('reading'), bucket === undefined ? without() : readoutWords(bucket));
    }

    function draw() {
        if (chart === null) {
            return;
        }

        painter.paint(chart, { width: el('plot').clientWidth, height: narrow.matches ? NARROW_HEIGHT : HEIGHT });
        readOut();
    }

    function point(time) {
        if (chart !== null && time !== pointed) {
            pointed = time;
            readOut();
        }
    }

    const under = painter.follow((x) => chart?.buckets[painter.at(x)], (bucket) => point(bucket?.start ?? null), card.isOpen);

    const focus = () => svg.focus({ preventScroll: true });

    /** Whether the readout is read aloud as it changes: another chart's is in its place while that one has the keyboard. */
    function speak(on) {
        if (on) {
            el('readout').setAttribute('aria-live', 'polite');
        } else {
            el('readout').removeAttribute('aria-live');
        }
    }

    function open(bucket, back = focus) {
        if (bucket !== undefined) {
            if (card.isOpen()) {
                // The press on this bar was kept from the readout, which was the open one's.
                point(bucket.start);
            }

            card.open(bucket, painter.middle(chart.buckets.indexOf(bucket)), painter.middle(1) - painter.middle(0), back);
        }
    }

    svg.addEventListener('click', (event) => open(under(event)));
    svg.addEventListener('focus', () => {
        // A chart hidden with the keyboard on it may not have said that it has lost it.
        speak(true);
        point(told()?.start ?? null);
    });
    new window.ResizeObserver(draw).observe(el('plot'));

    /** The sign its keeper holds up, or the chart in its place. */
    function show(sign) {
        el('figure').hidden = sign === null;
        el('drawn').hidden = sign !== null || chart === null;
        sayIn(el('sign'), sign);
    }

    /** What the keyboard can be on: the line that says what is wrong, the sign in the chart's place, or the chart. */
    const standing = () => [el('trouble'), el('sign')].find((node) => !node.hidden) ?? svg;

    function offer(offers) {
        el('offers').replaceChildren(...offers.map(([name, press]) => {
            const button = Object.assign(doc.createElement('button'), { type: 'button', textContent: name });

            button.addEventListener('click', press);

            return button;
        }));
        el('offers').hidden = offers.length === 0;
    }

    return {
        painter,
        point,
        told,
        bar,
        speak,
        /** When the bar its card is open on begins, or `undefined`. */
        opened: () => (card.isOpen() ? pointed : undefined),
        /** Opens the bar that begins then, asked for from the keyboard of any chart of the page: this one is brought into sight. */
        open(start, back) {
            point(start);
            el('plot').scrollIntoView({ block: 'nearest' });
            open(told(), back);
        },
        focus,
        standing,
        /** The chart while it is being moved: the drawing and its readout alone. */
        slide(next) {
            chart = next;
            el('card').setAttribute('aria-busy', 'false');
            draw();
        },
        wait() {
            if (chart === null) {
                keepKeyboard(doc, () => {
                    sayIn(el('trouble'), null);
                    offer([]);
                    show(LOADING);
                }, standing);
            }

            el('card').setAttribute('aria-busy', 'true');
        },
        paint(next, offers) {
            chart = next.begun ? next : null;
            el('card').setAttribute('aria-busy', 'false');
            el('drawn').classList.remove('dimmed');
            keepKeyboard(doc, () => {
                sayIn(el('trouble'), null);
                offer(offers);
                show(chart === null ? EMPTY : null);
                draw();
            }, standing);

            if (chart !== null) {
                paintTable(el('table'), chart);
            }
        },
        /** `blank` where what was drawn answers another question than the one now asked. */
        trouble({ text, offers, blank = false }) {
            chart = blank ? null : chart;
            el('card').setAttribute('aria-busy', 'false');
            el('drawn').classList.add('dimmed');
            keepKeyboard(doc, () => {
                sayIn(el('trouble'), text);
                offer(offers);
                show(null);
            }, standing);
        },
    };
}
