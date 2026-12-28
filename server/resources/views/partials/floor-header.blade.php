{{--
    The floor pages' header's right-hand side, both routes' (`floor.blade.php`, `floor3d.blade.php`): THE HEALTH LINE
    (`docs/design/FLOOR.md` § 5.5). The pill says in one line whether the page's picture can be trusted and opens, with no
    script, the readings it is drawn from: each reading's plain name beside the words `public/js/floor/floor-page.js`
    writes. It is empty and hidden until that page has a line to put in it.

    ⛔ EVERY READING SAYS IT IS WAITING UNTIL IT HAS BEEN WRITTEN. A row whose values are all hidden is not shown.
--}}
<details id="floor-health" class="health" hidden>
    <summary id="floor-health-pill"><span id="floor-health-text" class="health-text"></span><span id="floor-health-word" class="health-word"></span></summary>
    <section class="health-panel" aria-labelledby="floor-strip-heading">
        <h2 id="floor-strip-heading">System readings</h2>
        <p id="floor-health-notice" class="health-notice" hidden></p>
        <dl class="health-readings">
            <div>
                <dt>Live updates</dt>
                <dd id="floor-feed">feed: waiting for the stream</dd>
                <dd id="floor-last-message" hidden></dd>
            </div>
            <div><dt>Connection</dt><dd id="floor-connection">stream: waiting for the stream</dd></div>
            <div><dt>Last full read</dt><dd id="floor-last-read">not read yet</dd></div>
            <div><dt>Catch-ups this visit</dt><dd id="floor-resyncs">resyncs: waiting for the stream</dd></div>
            <div><dt>Database</dt><dd id="floor-store">store: waiting for the fleet snapshot</dd></div>
            <div><dt>State calculation</dt><dd id="floor-derivation">derivation: waiting for the fleet snapshot</dd></div>
            <div><dt>Idle-agent check</dt><dd id="floor-sweep">sweep: waiting for the fleet snapshot</dd></div>
            <div><dt>Last report from any agent</dt><dd id="floor-ingest">ingest: waiting for the fleet snapshot</dd></div>
            {{-- § 4.1 row 3: the BUILDING's counts, the lobby's own words, read from the wire and never recounted. --}}
            <div><dt>Building</dt><dd id="floor-fleet-counts">building: waiting for the fleet snapshot</dd></div>
            <div><dt>Agents on this page</dt><dd id="floor-discrepancy" hidden></dd></div>
            {{-- § 9 F14: *some art failed to load*, only while it is true. --}}
            <div><dt>Pictures</dt><dd id="floor-art" hidden></dd></div>
            {{-- § 4.2's one room render: the wall clock and the windows' sky, the viewer's own time. --}}
            <div>
                <dt>Wall clock and sky</dt>
                <dd id="floor-clock" aria-label="clock not set">clock not set — waiting for a live feed</dd>
                <dd id="floor-sky">sky not set — waiting for a live feed</dd>
            </div>
            <div><dt>Times shown in</dt><dd>@include('partials.zone-note')</dd></div>
        </dl>
        <p id="floor-log-link" hidden><a href="#floor-log">This page's event log</a></p>
    </section>
</details>
