{{--
    The floor pages' header's right-hand side, both routes' (`floor.blade.php`, `floor3d.blade.php`): the health line, with
    the readings only a floor has.
--}}
<x-health-line prefix="floor">
    <x-slot:message><dd id="floor-last-message" hidden></dd></x-slot:message>
    <x-slot:live>
        <div><dt>Connection</dt><dd id="floor-connection">stream: waiting for the stream</dd></div>
        <div><dt>Last full read</dt><dd id="floor-last-read">not read yet</dd></div>
    </x-slot:live>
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
</x-health-line>
