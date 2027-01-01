/**
 * THE OTHER CHARTS' WIRING — `docs/design/plan-16028-stats.md` § 10.2: the headline tiles, *Where the time went* and the *More*
 * panels. The page (`stats-page.js`) hands over each total it draws its main chart from; the breakdowns and the hours of the
 * day are asked for here once it has, so a view the server refuses or cannot answer is said once, over the main chart.
 */

import { busiest, hoursDrawing, hoursGrid, hoursReadout, hoursTable, hoursView } from './stats-hours.js';
import { BREAKDOWNS, TOTALS, breakdownChart, newest, panelReadout, panelTable, totalCharts } from './stats-measures.js';
import { seriesUrl } from './stats-model.js';
import { chartPanel, laneDrawing, paintTiles, stackDrawing } from './stats-panel-view.js';

/** What a chart of the main chart's buckets is read out and written down by. */
const OVER_TIME = { readout: panelReadout, table: panelTable, places: ({ buckets }) => buckets.map(({ start }) => start), usual: newest };

const HOURS = { draw: hoursDrawing, readout: hoursReadout, table: hoursTable, places: ({ cells }) => [...cells.keys()], usual: busiest };

/**
 * @param {Window} window
 * @param {function(string): Element} el the page's element of a name
 * @param {function(string): Promise<{body?: object}>} read one read of the server, `body` only where it answered
 * @param {string} zone the viewer's
 */
export function otherCharts(window, el, read, zone) {
    const [tiles, others, more] = [el('tiles'), el('others'), el('more')];
    const lanes = (title, i) => chartPanel(more, window, title, { ...OVER_TIME, draw: (chart, width) => laneDrawing(chart, width, `stats-dust-${i}`) });
    const states = chartPanel(el('states'), window, 'Where the time went', { ...OVER_TIME, draw: stackDrawing });
    const totals = TOTALS.map(({ title }, i) => lanes(title, i));
    const breakdowns = BREAKDOWNS.map(({ title }, i) => lanes(title, TOTALS.length + i));
    const hours = chartPanel(more, window, 'Hours of the day', HOURS);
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

    async function ask(panel, view, counts, mine) {
        const { body } = await read(panel.url(view));

        if (mine !== shown) {
            return;
        }

        if (body === undefined) {
            panel.card.trouble(() => ask(panel, view, counts, mine));
        } else {
            panel.card.paint(panel.chart(body, view, counts));
        }
    }

    return {
        /** The charts over the main chart's own buckets, and the one over the hours of the week: each a tab stop `stats-moves.js` moves. */
        timed: [states, ...totals, ...breakdowns],
        hours,
        /** The view's total, as the main chart is drawn from it. */
        paint(chart, answer, view) {
            const drawn = totalCharts(chart, answer, view.agents);
            const mine = shown += 1;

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
            tiles.classList.add('dimmed');
            [states, ...totals, ...asking.map(({ card }) => card)].forEach((card) => card.dim());
        },
        /** There is nothing to draw. */
        hide() {
            tiles.hidden = true;
            others.hidden = true;
        },
    };
}
