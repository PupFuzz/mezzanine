@extends('console.layout')
@section('title', 'Room maps')
@section('console')
    <p>
        A <strong>room</strong> is an install and a <strong>floor</strong> is an
        operator-composed set of rooms (<code>docs/design/FLOOR.md § 3.1</code>, § 4.6 — operator
        ruling, card#9267). Each row below is a ROOM, and its map declares how many desks it has
        and where they sit. <strong>Which seat sits at which desk is not stored anywhere</strong>
        — it is derived from the seats the room renders (§ 3.2), so two browsers and two restarts
        agree without anyone placing anybody.
    </p>

    <p>
        <strong>Which rooms share a floor is not authored here.</strong> It is the
        <a href="{{ route('admin.layout.edit') }}">building layout</a> — its own module, with its
        own revisions, since card#9208's reversal moved it out of a deploy-time file (§ 4.6). Rooms
        sharing a <em>Floor</em> value below are drawn on one screen; a room the layout does not
        place is drawn on the <em>unassigned</em> floor until it is placed.
    </p>

    @if ($unreadable !== null)
        <p role="alert">
            The stored building layout cannot be read, so no room's floor is shown and no map can be saved or removed
            until it is repaired in the <a href="{{ route('admin.layout.edit') }}">building layout</a> editor or a
            revision of it is restored: {{ $unreadable }}
        </p>
    @endif

    {{-- ⭐ docs/design/FLOOR.md § 14 item 28(1)(iii): every room whose current map fails the
         furniture box it was not validated against — LISTED, never refused. The box is FLOOR.md
         § 12's (Appendix B row 14); the on-screen text carries no design-doc citation (operator
         ruling 2026-09-25, card#7341 comment 6585). --}}
    @php($failing = array_values(array_filter($rows, fn (array $row) => $row['fails_the_box'] !== [])))
    @if ($failing !== [])
        <section id="rooms-failing-the-box">
            <h2>Rooms whose map fails the furniture box</h2>
            <p>
                Each map below was stored before the furniture box it is now held to — the box every
                desk is drawn inside — and does not fit it. <strong>Nothing was refused:</strong>
                each room stays on the floor as it is, drawn with the floor's notice naming the desk
                slots, until its author saves a map that passes.
            </p>
            <ul>
                @foreach ($failing as $row)
                    <li>
                        <strong>{{ $row['install_id'] }}</strong>, revision {{ $row['map_version'] }}
                        — <a href="{{ route('admin.floors.edit', $row['install_id']) }}">Edit map</a>
                        <ul>
                            @foreach ($row['fails_the_box'] as $refusal)
                                <li>{{ $refusal }}</li>
                            @endforeach
                        </ul>
                    </li>
                @endforeach
            </ul>
        </section>
    @endif

    {{-- ⭐ docs/design/FLOOR.md § 14 item 36(5), item 28(1)(iii)'s extension (card#11046): every room whose current
         map names a tileset or a tile the repository no longer ships — LISTED, never refused. --}}
    @php($retired = array_values(array_filter($rows, fn (array $row) => $row['retired_art'] !== [])))
    @if ($retired !== [])
        <section id="rooms-naming-retired-art">
            <h2>Rooms whose map names art no longer shipped</h2>
            <p>
                Each map below was stored before the floor's art changed, and names a tileset or a tile the
                floor no longer has — those cells are drawn as nothing. <strong>Nothing was refused:</strong>
                each room stays on the floor as it is until its author saves a map that names only what ships.
            </p>
            <ul>
                @foreach ($retired as $row)
                    <li>
                        <strong>{{ $row['install_id'] }}</strong>, revision {{ $row['map_version'] }}
                        — <a href="{{ route('admin.floors.edit', $row['install_id']) }}">Edit map</a>
                        <ul>
                            @foreach ($row['retired_art'] as $line)
                                <li>{{ $line }}</li>
                            @endforeach
                        </ul>
                    </li>
                @endforeach
            </ul>
        </section>
    @endif

    <x-table-box label="Room maps">
        <table>
            <thead>
                <tr>
                    <th>Room</th><th>Floor</th><th>Seats rendered</th><th>Map</th>
                    <th>Last authored</th><th></th>
                </tr>
            </thead>
            <tbody>
                @forelse ($rows as $row)
                    <tr>
                        <td>
                            {{ $row['install_id'] }}
                            @unless ($row['renders'])
                                <br><em>no seat in this room renders</em>
                            @endunless
                        </td>
                        <td>
                            @if ($unreadable !== null)
                                —
                            @elseif ($row['floor'] === null)
                                {{-- A retired room keeps its map as a record and is drawn nowhere (card#13117). --}}
                                <strong>on no floor</strong> — the room is retired, and its map is kept as a record
                            @else
                                {{ $row['floor'] }}
                                <br>{{ $row['form'] }}
                                @unless ($row['renders'])
                                    <br><strong>no seats reported for this room</strong> — the floor
                                    draws it and says so, never omits it
                                @endunless
                            @endif
                        </td>
                        <td>{{ $row['seats'] }} {{ $row['seats'] === 1 ? 'seat' : 'seats' }}</td>
                        <td>
                            @if (! $row['authored'])
                                no map authored
                            @elseif ($row['unreadable'] !== null)
                                <strong>this map can no longer be read:</strong> {{ $row['unreadable'] }}
                            @else
                                {{ $row['slots'] }} desk slots
                                <br>revision {{ $row['map_version'] }}
                                @if ($row['fails_the_box'] !== [])
                                    <br><strong>fails the furniture box</strong> — listed above; the
                                    room stays on the floor until a passing map is saved.
                                @endif
                                @if ($row['short_by'] > 0)
                                    <br><strong>floor map is short {{ $row['short_by'] }} desks</strong>
                                    — every seat past the {{ $row['slots'] }}th is drawn in § 3.2's
                                    overflow row until this map declares more.
                                @endif
                            @endif
                        </td>
                        <td>
                            @if ($row['authored'])
                                <x-utc-time :at="$row['updated_at']" /> by {{ $row['updated_by'] }}
                            @else
                                —
                            @endif
                        </td>
                        <td>
                            @if ($row['authored'])
                                <a href="{{ route('admin.floors.edit', $row['install_id']) }}">Edit map</a>
                                <form method="POST"
                                      action="{{ route('admin.floors.remove', $row['install_id']) }}">
                                    @csrf
                                    <button type="submit">Remove map</button>
                                </form>
                            @elseif ($row['renders'])
                                <a href="{{ route('admin.floors.create') }}">Author a map</a>
                            @endif

                            {{-- The history is offered for every room, authored or not: a room whose
                                 map was REMOVED has no current row and every one of its revisions is
                                 still there to restore (§ 6.11). --}}
                            <br><a href="{{ route('admin.floors.revisions', $row['install_id']) }}">Revisions</a>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="6">
                        No install has been provisioned yet, so there is no room to give a map to.
                        An install exists once a seat is provisioned for it — by issuing the seat's token on the
                        <a href="{{ route('admin.tokens.index') }}">Agent tokens</a> page or with
                        <code>php artisan mezzanine:ingest-token:issue</code>.
                    </td></tr>
                @endforelse
            </tbody>
        </table>
    </x-table-box>

    <p><a href="{{ route('admin.floors.create') }}">Author a room's map</a></p>

    <p>
        Removing a map puts the room back on the shipped default and nothing else: the install, its
        seats and their state are the fleet's, and this console does not write them. The removal is
        itself a revision (<code>docs/design/FLEET-STATE.md § 6.11</code>), so the map it removed is
        still there to restore.
    </p>
@endsection
