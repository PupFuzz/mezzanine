@extends('layouts.app')
@section('title', 'Stats')

@section('content')
    {{--
        THE STATS PAGE — `docs/design/plan-16028-stats.md` § 10. The page holds no figure of its own: `public/js/stats/`
        asks `GET /api/stats/series` and `GET /api/stats/agents` and fills it. Every id here is one that wiring writes or a
        label points at, and `Tests\Feature\Stats\TheStatsPageTest` holds the two to each other.
    --}}
    <noscript><p class="stats-noscript">The charts need JavaScript.</p></noscript>

    <div id="stats-body" class="stats" data-furniture-box="{{ json_encode(app(\App\Floor\FurnitureBox::class)) }}" hidden>
        {{-- § 5.4: the collection has stopped, or is catching up. --}}
        <p id="stats-problem" class="stats-problem" role="alert" hidden></p>
        <p id="stats-notice" class="stats-notice" role="status" hidden></p>

        <div class="stats-controls">
            <div class="stats-choice">
                <span id="stats-steps-label">Step</span>
                <div id="stats-steps" role="group" aria-labelledby="stats-steps-label"></div>
            </div>
            <div class="stats-choice">
                <span id="stats-ranges-label">Show</span>
                <div id="stats-ranges" role="group" aria-labelledby="stats-ranges-label"></div>
            </div>
            <div class="stats-choice">
                <div role="group" aria-label="Move through time">
                    <button type="button" id="stats-earlier">earlier</button>
                    <button type="button" id="stats-later">later</button>
                </div>
            </div>
            <p id="stats-range" class="stats-range"></p>
        </div>

        <details id="stats-filter" class="stats-filter">
            <summary><span id="stats-filter-words">Agents</span></summary>
            <div class="stats-filter-list">
                <div class="stats-filter-presses">
                    <button type="button" id="stats-all">all</button>
                    <button type="button" id="stats-none">none</button>
                    <button type="button" id="stats-filter-shut" aria-label="close">×</button>
                </div>
                <p id="stats-agents-trouble" role="status" hidden></p>
                <ul id="stats-agents"></ul>
            </div>
        </details>

        {{-- § 10.2, 7: everything collected so far, with the range in view on it. The chart's own keys move the same window. --}}
        <p id="stats-strip-trouble" class="stats-strip-trouble" role="status" hidden></p>
        <div id="stats-strip" class="stats-strip" hidden><svg id="stats-overview" role="img" aria-label="Everything counted so far, and the range in view"></svg></div>

        <p class="stats-meaning">These charts record what the floor showed at the time. A helper that says nothing for an hour leaves the floor until its next command. While its agent waits for a person it stays, if it was launched or started a command after that agent's previous wait ended, or was still running a command it had started during that wait. A helper whose agent is cut off for 15 minutes leaves until its next command, or until its agent is back and still waiting for a person. Older figures count a helper for at most its first 60 minutes. An agent that was away counts as not working.</p>

        {{-- § 10.2, 2: the range in four figures. --}}
        <ul id="stats-tiles" class="stats-tiles" aria-label="This range in four figures" hidden></ul>

        <section id="stats-card" class="stats-card" aria-labelledby="stats-heading">
            <h2 id="stats-heading">Agents and helpers</h2>
            {{-- This line and the sign below take the keyboard from what they stand in place of, and are no stops of their own. --}}
            <p id="stats-trouble" class="stats-trouble" role="status" tabindex="-1" hidden></p>
            <p id="stats-offers" class="stats-offers" hidden></p>

            <div id="stats-drawn" hidden>
                {{-- Read aloud whole, with the name of its chart, which the eye has from the heading. --}}
                <p id="stats-readout" class="stats-readout" aria-live="polite" aria-atomic="true"><span class="visually-hidden">Agents and helpers: </span><span id="stats-reading"></span></p>
                <ul class="stats-legend">
                    <li class="working">agents working, on average</li>
                    <li class="worked">agents that worked</li>
                    <li class="helpers">helpers running, on average</li>
                    <li class="sheet">not collected</li>
                </ul>
                <div id="stats-plot" class="stats-plot">
                    <svg id="stats-chart" class="stats-chart" aria-describedby="stats-keys"></svg>
                    <div id="stats-drill" class="stats-drill" role="dialog" aria-labelledby="stats-drill-when" tabindex="-1" hidden>
                        <h3 id="stats-drill-when" class="stats-drill-when"></h3>
                        <button type="button" id="stats-drill-shut" aria-label="close">×</button>
                        <p id="stats-drill-words" class="stats-drill-words" role="status"></p>
                        <ul id="stats-drill-agents"></ul>
                        <button type="button" id="stats-drill-finer"></button>
                    </div>
                </div>
                <p id="stats-keys" class="stats-keys">
                    <span class="stats-by-mouse">Drag to slide, turn the wheel or pinch to zoom, press a bar for its agents. With the keyboard: the arrows, Shift and an arrow, + and −, Home, End and Enter.</span>
                    <span class="stats-by-finger">Slide a finger sideways to move through time, pinch to zoom, tap a bar for its agents.</span>
                </p>
                <details class="stats-table">
                    <summary>Show as a table</summary>
                    <div class="stats-table-box" tabindex="0" role="region" aria-label="Agents and helpers, as a table">
                        <table aria-labelledby="stats-heading">
                            <thead><tr><th scope="col">Time</th><th scope="col">Agents working, on average</th><th scope="col">Agents that worked</th><th scope="col">Helpers running, on average</th><th scope="col">Note</th></tr></thead>
                            <tbody id="stats-table"></tbody>
                        </table>
                    </div>
                </details>
            </div>

            {{-- The records room's keeper, holding up the words that stand where a chart would. --}}
            <div id="stats-figure" class="stats-figure">
                <img id="stats-keeper" alt="" hidden>
                <p id="stats-sign" class="stats-sign" tabindex="-1"></p>
            </div>
        </section>

        {{-- § 10.2, 4–6: `stats-panels.js` puts a card in each box for every chart it draws. --}}
        <div id="stats-others" hidden>
            <div id="stats-states"></div>
            <section class="stats-card stats-panel" aria-labelledby="stats-tokens-heading">
                <h2 id="stats-tokens-heading">Tokens</h2>
                <p class="stats-said">Not measured yet. Mezzanine does not collect token usage, so there is nothing to draw here.</p>
            </section>
            <div id="stats-more" class="stats-more"></div>
        </div>
    </div>

    <script type="module" src="{{ \App\Support\PublicAsset::url('js/stats/main.js') }}"></script>
@endsection
