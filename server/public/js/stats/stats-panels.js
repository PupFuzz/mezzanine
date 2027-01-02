/**
 * THE OTHER CHARTS' WIRING — `docs/design/plan-16028-stats.md` § 10.2: the headline tiles, *Where the time went* and the *More*
 * panels. The page (`stats-page.js`) hands over each total it draws its main chart from; the breakdowns and the hours of the
 * day are asked for here once it has, so a view the server refuses or cannot answer is said once, over the main chart.
 */

import { keepKeyboard } from '../wire/page-element.js';
import { busiest, hoursDrawing, hoursGrid, hoursReadout, hoursTable, hoursView } from './stats-hours.js';
import { BREAKDOWNS, TOTALS, breakdownChart, panelReadout, panelTable, totalCharts } from './stats-measures.js';
import { seriesUrl } from './stats-model.js';
import { chartPanel, laneDrawing, paintTiles, stackDrawing } from './stats-panel-view.js';

const HOURS = {
    draw: hoursDrawing,
    table: hoursTable,
    places: ({ cells }) => [...cells.keys()],
    told(grid, pointed) {
        const at = pointed ?? busiest(grid);

        return { name: at, words: hoursReadout(grid, pointed), at };
    },
};

/**
 * @param {Window} window
 * @param {function(string): Element} el the page's element of a name
 * @param {function(string): Promise<{body?: object}>} read one read of the server, `body` only where it answered
 * @param {string} zone the viewer's
 * @param {object} card `stats-card.js`'s, whose bars these charts tell
 */
export function otherCharts(window, el, read, zone, card) {
    /** What a chart of the main chart's buckets is read out and written down by. */
    const OVER_TIME = {
        table: panelTable,
        places: ({ buckets }) => buckets.map(({ start }) => start),
        told(chart, pointed) {
            const bar = card.bar(pointed);
            // A day and its first hour begin together, and a drawing may still be of the step before.
            const at = chart.buckets.findIndex(({ start, end }) => start === bar?.start && end === bar.end);

            return { name: bar?.start, words: at === -1 ? bar?.when : panelReadout(chart, at), at };
        },
        kept: card.opened,
    };
    const [tiles, others, more] = [el('tiles'), el('others'), el('more')];
    const lanes = (title, i) => chartPanel(more, window, title, { ...OVER_TIME, draw: (chart, width) => laneDrawing(chart, width, `stats-dust-${i}`) });
    const states = chartPanel(el('states'), window, 'Where the time went', { ...OVER_TIME, draw: stackDrawing });
    const totals = TOTALS.map(({ title }, i) => lanes(title, i));
    const breakdowns = BREAKDOWNS.map(({ title }, i) => lanes(title, TOTALS.length + i));
    const hours = chartPanel(more, window, 'Hours of the day', HOURS);
    const timed = [states, ...totals, ...breakdowns];

    // One chart at a time is read aloud: the one the keyboard is on.
    [...timed, hours].forEach(({ svg }) => {
        svg.addEventListener('focus', () => card.speak(false));
        svg.addEventListener('blur', () => card.speak(true));
    });

    /** The panels with a read of their own: the address of a view's, and what its answer is drawn as. */
    const asking = [
        ...BREAKDOWNS.map((breakdown, i) => ({
            card: breakdowns[i],
            url: (view) => seriesUrl(view, zone, breakdown.measures, breakdown.by),
            chart: (body, view, counts) => breakdownChart(counts, body, breakdown),
        })),
        {
            card: hours,
            url: (view) => seriesUrl(hoursView(view), zone, ['working_ms']),
            chart: (body, view) => hoursGrid(body, view),
        },
    ];
    /** Counts the views drawn, so that an answer to one already left is dropped. */
    let shown = 0;
    /** Whether the view asked for after the one last drawn did not come. */
    let gone = false;

    async function ask(panel, view, counts, mine) {
        const { body } = await read(panel.url(view));

        if (mine !== shown) {
            return;
        }

        if (body === undefined) {
            panel.card.trouble(() => ask(panel, view, counts, mine));
        } else {
            panel.card.paint(panel.chart(body, view, counts), gone);
        }
    }

    return {
        /** The charts over the main chart's own buckets, and the one over the hours of the week: each a tab stop `stats-moves.js` moves. */
        timed,
        hours,
        /** The charts over time tell their bars again, by the main chart as it now stands. */
        readOut: () => timed.forEach((panel) => panel.readOut()),
        /** The view's total, as the main chart is drawn from it. */
        paint(chart, answer, view) {
            const drawn = totalCharts(chart, answer, view.agents);
            const mine = shown += 1;

            gone = false;
            tiles.hidden = false;
            others.hidden = false;
            tiles.classList.remove('dimmed');
            paintTiles(tiles, drawn.tiles);
            states.paint(drawn.states);
            totals.forEach((card, i) => card.paint(drawn.panels[i]));
            asking.forEach((panel) => {
                panel.card.dim();
                ask(panel, view, drawn.counts, mine);
            });
        },
        /** What stands is of the view before, whose next answer did not come. */
        dim() {
            gone = true;
            tiles.classList.add('dimmed');
            [...timed, hours].forEach((panel) => panel.dim(true));
        },
        /** There is nothing to draw: the main chart's card, which says why, takes the keyboard from a chart here. */
        hide() {
            keepKeyboard(others.ownerDocument, () => {
                tiles.hidden = true;
                others.hidden = true;
            }, card.standing);
        },
    };
}
