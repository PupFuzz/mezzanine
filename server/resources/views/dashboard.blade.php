@extends('layouts.app')
@section('title', 'Mezzanine')
@section('page-class', \App\Support\WallScreen::pageClass())
{{-- § 4.5's ride from a floor arrives here with the cab's snapshot held until the first drawn room (`layouts/app.blade.php`). --}}
@section('document-attributes', 'data-ride-reveals')

@section('header')
    @include('partials.attention')
    <x-health-line prefix="lobby">
        <div><dt>Building</dt><dd id="lobby-totals">waiting for the fleet snapshot</dd></div>
    </x-health-line>
@endsection

@section('content')
    {{--
        THE LOBBY — `docs/design/FLOOR.md § 4.1`, Appendix B rows 9 and 24 (card#7341 step 9; card#12113).

        ⛔ THE ELEMENTS ARE THE CONTRACT WITH `public/js/lobby/main.js`, AND THE IDS ARE CHECKED
        BOTH WAYS. A `getElementById` answering `null` is a silent no-op: the page still renders
        and one fact is simply never written. `Tests\Feature\Lobby\LobbyPageWiringTest`
        set-differences the ids this file declares against the ids that module addresses, so an
        id renamed on either side reds instead of going quiet.

        ⛔ EVERY PLACEHOLDER BELOW SAYS IT IS WAITING. A dash, an empty cell or a `0` here would
        be a fleet reading as calm for however long the fetch takes, which is § 9's whole subject:
        "a floor that fails quietly is indistinguishable from a fleet that has gone home."

        ⚠ WHAT IS NOT HERE, AND WHY — none of it is an oversight:
          · the tiled MAP and the desks — those are the floor page's (`/floor/{floor}`,
            `docs/design/FLOOR.md` Appendix B step 8, card#7341), which a plaque links to and a ride
            arrives at. The maps are served (`GET /api/building/rooms/{install_id}/map`, D2 § 8.7)
            and held by version in `public/js/wire/building.js`; nothing on this page draws one,
            because a plaque names its rooms and never draws a room interior (§ 4.1). The CAMERA is
            here, at room scale (Appendix B row 24, card#12113): `#lobby-building` below.
          · § 5.3's two FLEET ages — card#9209 published the duration FORMAT (D3 § 2.4, § 12's own
            row) and left their WORDING open (§ 14 item 17), so a string picked here would still be
            the one nobody ratified; neither is drawn. (The plaques' ages are § 4.1's own rows,
            worded by § 14 item 39(7).)
          · the desk, the drill-down and interns — the floor page's and Appendix B step 10's.

        ⭐ THIS PAGE RUNS THE CLIENT PROTOCOL (card#7341 step 9): `public/js/lobby/main.js` opens the
        stream through `public/js/wire/live-page.js`, the floor page's own construction, so the
        feed status, the resync count and the client's event record below are live, and § 4.1's
        discrepancy check is the protocol's — this page fetches no snapshot of its own.
    --}}
    <section id="lobby" class="lobby" aria-labelledby="lobby-heading" data-lobby-href="{{ route('dashboard') }}">
        <h2 id="lobby-heading" class="visually-hidden">Lobby</h2>

        {{-- § 9 F8: "a full-width banner", above everything else on the page. --}}
        <p id="lobby-banner" role="alert" hidden></p>

        {{-- The lobby's script could not start (card#12319): written in place of the WAITING placeholders, the reason with it. --}}
        <p id="lobby-start-failure" role="alert" hidden></p>

        {{-- § 5.5: the health line's problems that no other element here prints, each a whole sentence. --}}
        <ul id="lobby-problems" class="problems" role="alert" hidden></ul>

        {{-- § 9's statement region: F4's store-unavailable sentence and every other refusal. --}}
        <p id="lobby-statement" role="status" hidden></p>
        <p id="lobby-kept" hidden></p>

        {{--
            § 9 F6/F7: the blocking sign-in prompt, labelled *not live since HH:MM:SS* — the same
            render the floor page carries, because any read this page's protocol makes can be the
            `401` that ends the session.
        --}}
        <section id="lobby-signin" role="alertdialog" aria-labelledby="lobby-signin-prompt" hidden>
            <p id="lobby-signin-prompt"></p>
            <p id="lobby-not-live"></p>
            <p><a href="{{ route('login') }}">Sign in</a></p>
        </section>

        {{--
            § 9 F17's statement region: "the building layout could not be loaded — HTTP N", over
            the floors the client already holds labelled *last known layout*, or over the
            uncomposed list of rooms on a cold start. A region of its own because it can stand
            beside F4/F5's store statement above, which is the snapshot's.
        --}}
        <p id="lobby-layout-statement" role="status" hidden></p>
        <p id="lobby-layout-kept" hidden></p>

        {{--
            § 4.1's ROOM, ITS ELEVATOR, ITS BUILDING LINE AND ITS DIRECTORY — Appendix B row 24. Two columns in a wide window
            and one in a narrow one, in this order: the building line, the room, the notices, the plaques. The page scrolls and no part
            of it does.

            `#lobby-building` is the drawing surface and `#lobby-room` the camera's layer in it
            (`public/js/wire/camera.js`, held by `lobby-screen.js`): `public/js/lobby/main.js` stands the drawn room in it
            (`building-paint.js`, the elevator the one control on its wall). ⛔ Nothing here carries a size or a clip of its
            own: the surface is a clipping drawing only once a full snapshot has applied (`building-scene.js`'s
            `surfaceStyle()`), and before it everything flows in the page with its placeholders, each saying it is WAITING.
        --}}
        <div class="lobby-columns">
            <div class="lobby-room-column">
                {{--
                    The whole building in one line. It ships here, above the room; `directory.js`'s `dockingEntry()` — the
                    one writer of where it stands and of `data-home` — moves the box onto the room's board while the board
                    is large enough to be read (§ 4.1, decision 72).
                --}}
                <div id="lobby-line" data-home="flow">
                    <div class="lobby-line-face">
                        <div class="building-line" role="group" aria-label="the building">
                            <span id="lobby-counts">building: waiting for the fleet snapshot</span>
                            <span id="lobby-needing" hidden></span>
                            <span id="lobby-chips" hidden></span>
                            <span id="lobby-reporting" hidden></span>
                            <span id="lobby-stamp">membership: waiting for the fleet snapshot</span>
                        </div>
                    </div>
                </div>

                {{-- The page holds another number of agents than the building lists: an alarm, so it never waits on the board's size. --}}
                <p id="lobby-discrepancy" role="status" hidden></p>

                {{-- § 4.5's camera controls — the floor drawing's, in its words — shown only while the camera frames the room. --}}
                <nav aria-label="the camera">
                    <button type="button" id="lobby-zoom-in" hidden>Zoom in</button>
                    <button type="button" id="lobby-zoom-out" hidden>Zoom out</button>
                    <button type="button" id="lobby-fit" hidden>Fit the lobby</button>
                </nav>

                <div id="lobby-building" role="group" aria-label="the lobby drawing">
                    <div id="lobby-room"></div>
                </div>

                @include('partials.camera-hint', ['id' => 'lobby-hint'])

                {{--
                    § 4.1's notice board. It ships here, under the room, empty and so drawn nowhere; `dockingEntry()` moves it
                    onto the room's notice board while that is large enough to be read.
                --}}
                <div id="lobby-board" data-home="flow">
                    <div class="lobby-board-face">
                        <ul id="lobby-notices" aria-label="the notice board"></ul>
                    </div>
                </div>

                @include('partials.zone-note')

                {{-- § 2.3 names "the lobby's refresh control" as a path to a fresh membership picture. --}}
                <button type="button" id="lobby-refresh">Refresh</button>
            </div>

            {{--
                § 4.1's directory. ⛔ THE TITLE IS REQUIRED, NOT DECORATION (§ 2.1 row 5, AT-D3-15): the per-floor
                figures count the agents THIS PAGE HOLDS, stated once over the list.
            --}}
            <section class="lobby-directory" aria-labelledby="lobby-directory-heading">
                <h3 id="lobby-directory-heading"><span class="lobby-directory-title">FLOOR DIRECTORY</span> <span>— counts the agents on this page</span></h3>
                <ol id="lobby-floors" class="lobby-plaques" aria-labelledby="lobby-directory-heading">
                    <li>waiting for the fleet snapshot</li>
                </ol>
            </section>
        </div>

        {{--
            THE BUILDING LAYOUT — `docs/design/FLOOR.md § 4.6`, card#9267. ⛔ THIS PAGE CARRIES NONE: the client
            fetches it from `GET /api/building` (`docs/design/FLEET-STATE.md § 8.7`) after the snapshot (Appendix B
            row 13, card#9208); `Tests\Feature\Lobby\TheLobbyFetchesTheBuildingTest` reds if a layout comes back here.
        --}}

        {{-- § 5.5's record: this client's own narration, newest first, 200 lines. The readings link to it. --}}
        <details class="floor-section">
            <summary><h2 id="lobby-log-heading">This page's event log</h2></summary>
            <ol id="lobby-log" aria-labelledby="lobby-log-heading" hidden></ol>
        </details>

        {{-- § 4.5's ride from the room's elevator: the one cab both pages carry, under the lobby's prefix. --}}
        @include('partials.ride-cab', ['prefix' => 'lobby'])
    </section>

    {{--
        Native ES modules, no bundler (§ 1.2 leaves the choice to the implementer): the browser loads
        the committed files as they are, so a page depends on no build output.
    --}}
    <script type="module" src="{{ \App\Support\PublicAsset::url('js/lobby/main.js') }}"></script>
@endsection
