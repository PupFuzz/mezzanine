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

        <details class="stats-filter">
            <summary><span id="stats-filter-words">Agents</span></summary>
            <div class="stats-filter-list">
                <button type="button" id="stats-all">all</button>
                <button type="button" id="stats-none">none</button>
                <p id="stats-agents-trouble" role="status" hidden></p>
                <ul id="stats-agents"></ul>
            </div>
        </details>

        <p class="stats-meaning">These charts record what the floor showed at the time. A helper that runs past 60 minutes without reporting a stop reads as gone from the 60-minute mark, and an agent that was away counts as not working.</p>

        {{-- § 10.2, 2: the range in four figures. --}}
        <ul id="stats-tiles" class="stats-tiles" aria-label="This range in four figures" hidden></ul>

        <section id="stats-card" class="stats-card" aria-labelledby="stats-heading">
            <h2 id="stats-heading">Agents and helpers</h2>
            <p id="stats-trouble" class="stats-trouble" role="status" hidden></p>
            <p id="stats-offers" class="stats-offers" hidden></p>

            <div id="stats-drawn" hidden>
                <p id="stats-readout" class="stats-readout" aria-live="polite"></p>
                <ul class="stats-legend">
                    <li class="working">agents working, on average</li>
                    <li class="worked">agents that worked</li>
                    <li class="helpers">helpers running, on average</li>
                    <li class="sheet">not collected</li>
                </ul>
                <div id="stats-plot" class="stats-plot"><svg id="stats-chart" class="stats-chart" role="img"></svg></div>
                <details class="stats-table">
                    <summary>Show as a table</summary>
                    <div class="stats-table-box">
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
                <p id="stats-sign" class="stats-sign"></p>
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
