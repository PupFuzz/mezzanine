{{--
    THE HEALTH LINE (`docs/design/FLOOR.md` § 5.5) in the header of the lobby and of both floor routes, included with the
    page's id prefix (`lobby`, `floor`). The pill says in one line whether the page's picture can be trusted and opens, with
    no script, the readings it is drawn from — the SEPARATE INDICATORS among them, never one aggregate (D2 § 8.2.4).
    `public/js/floor/health-paint.js` writes it; it is empty and hidden until the page has a line to put in it, so a page
    that could not start shows no pill.

    A page's own readings go in three slots: `message` in the live updates' own row, `live` in rows after it, and the default
    one in rows under the shared ones.

    ⛔ EVERY READING SAYS IT IS WAITING UNTIL IT HAS BEEN WRITTEN. A row whose values are all hidden is not shown.
--}}
@props(['prefix'])
<details id="{{ $prefix }}-health" class="health" hidden>
    <summary id="{{ $prefix }}-health-pill"><span id="{{ $prefix }}-health-text" class="health-text"></span><span id="{{ $prefix }}-health-word" class="health-word"></span></summary>
    <section class="health-panel" aria-labelledby="{{ $prefix }}-health-heading">
        <h2 id="{{ $prefix }}-health-heading">System readings</h2>
        <p id="{{ $prefix }}-health-notice" class="health-notice" hidden></p>
        <dl class="health-readings">
            <div>
                <dt>Live updates</dt>
                <dd id="{{ $prefix }}-feed">feed: waiting for the stream</dd>
                {{ $message ?? '' }}
            </div>
            {{ $live ?? '' }}
            <div><dt>Catch-ups this visit</dt><dd id="{{ $prefix }}-resyncs">resyncs: waiting for the stream</dd></div>
            <div><dt>Database</dt><dd id="{{ $prefix }}-store">store: waiting for the fleet snapshot</dd></div>
            <div><dt>State calculation</dt><dd id="{{ $prefix }}-derivation">derivation: waiting for the fleet snapshot</dd></div>
            <div><dt>Idle-agent check</dt><dd id="{{ $prefix }}-sweep">sweep: waiting for the fleet snapshot</dd></div>
            <div><dt>Stats collection</dt><dd id="{{ $prefix }}-stats">stats: waiting for the fleet snapshot</dd></div>
            <div><dt>Last report from any agent</dt><dd id="{{ $prefix }}-ingest">ingest: waiting for the fleet snapshot</dd></div>
            {{ $slot }}
        </dl>
        <p id="{{ $prefix }}-log-link" hidden><a href="#{{ $prefix }}-log">This page's event log</a></p>
    </section>
</details>
