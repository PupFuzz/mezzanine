@extends('console.layout')
@section('title', 'Agents')
@section('console')
    <p>
        Seats on this install. A seat exists from the moment it is provisioned — its token issued on the
        <a href="{{ route('admin.tokens.index') }}">Agent tokens</a> page or by the CLI — and shows
        <em>no data yet</em> until it first reports (<code>docs/design/FLOOR.md § 3.4</code>). To add an
        agent, issue its seat a token there.
    </p>

    <p>
        Each seat's <strong>character</strong> is the creature it is drawn as on the floor. It is chosen once,
        when the seat is created — one no other live seat is, while there are enough to go round — and the seat
        keeps it for as long as it exists; retiring a seat frees its character for the next new one
        (<code>docs/design/FLEET-STATE.md § 6.13</code>). It is not editable here.
    </p>

    <p>
        <strong>Room</strong> is the room a seat is drawn in. A new seat is in none — <em>Unassigned</em> — until you
        place it; moving a seat redraws its desk in the new room on every connected floor, keeping its character
        (<code>docs/design/FLEET-STATE.md § 4.10</code>). Rooms are created on the
        <a href="{{ route('admin.rooms.index') }}">Rooms</a> page. A move is never refused for coordination, but it is
        warned about: into a room where another seat declares the same agent name, and out of a room a coordination
        binding is bound to.
    </p>

    <p>
        <strong>Retiring a seat also ends its access: its tokens stop working for good.</strong> There is no
        un-retire. A replacement needs a new seat id and a new token.
    </p>

    @foreach (session('warnings', []) as $warning)
        <p role="alert">Warning: {{ $warning }}</p>
    @endforeach

    <x-table-box label="Agents">
        <table>
            <thead>
                <tr>
                    <th>Room</th><th>Seat</th><th>Character</th><th>Render state</th><th>Link</th>
                    <th>Last activity</th><th></th>
                </tr>
            </thead>
            <tbody>
                @forelse ($seats as $seat)
                    <tr>
                        <td>
                            {{-- The room move (card#13117, `App\Fleet\SeatMove`): a live room, or none. --}}
                            <form method="POST" action="{{ route('admin.agents.room', $seat->seat_id) }}">
                                @csrf
                                @method('PATCH')
                                <label for="room-{{ $seat->seat_id }}">Room</label>
                                <select id="room-{{ $seat->seat_id }}" name="room">
                                    <option value="{{ $unassigned }}" @selected($seat->install_id === $unassigned)>Unassigned</option>
                                    @foreach ($rooms as $key => $name)
                                        <option value="{{ $key }}" @selected($seat->install_id === $key)>{{ \App\Building\Rooms::label($key, $name) }}</option>
                                    @endforeach
                                </select>
                                <button type="submit">Move</button>
                            </form>
                        </td>
                        <td>
                            {{ $seat->seat_id }}
                            {{-- The agents the console's landing page counts, in its words. --}}
                            @if (\App\Fold\Badges::asksForUpdate($seat))
                                <strong class="console-mark">needs a reporter update</strong>
                            @endif
                        </td>
                        <td>@include('console.seats.species', ['seat' => $seat])</td>
                        <td>{{ $seat->render_state }}</td>
                        <td>{{ $seat->link_state }}</td>
                        <td>
                            @if ($seat->last_activity_received_at === null)
                                —
                            @else
                                <x-utc-time :at="$seat->last_activity_received_at" />
                            @endif
                        </td>
                        <td>
                            <form method="POST"
                                  action="{{ route('admin.agents.retire', $seat->seat_id) }}">
                                @csrf
                                <label for="reason-{{ $seat->seat_id }}">Reason</label>
                                <input id="reason-{{ $seat->seat_id }}"
                                       name="reason" type="text" required maxlength="255">
                                <button type="submit">Retire</button>
                            </form>
                        </td>
                    </tr>
                @empty
                    <tr><td colspan="7">No seat has reported to this install yet.</td></tr>
                @endforelse
            </tbody>
        </table>
    </x-table-box>

    <p>
        Retiring a seat is not a deletion. The floor is
        told in the same transaction and <strong>the desk goes immediately</strong> — a removal is
        a deliberate act, and it is not the silence of a seat that stopped reporting, which keeps
        its desk and renders as degraded (<code>docs/design/FLOOR.md § 3.5</code>).
    </p>

    {{--
        THE RETIREMENT RECORD'S HOME (card#9078). The desk goes at `retired_at`; the record does
        not go with it. It is bounded by no window — `seats` is retained forever
        (`docs/design/FLEET-STATE.md § 6.7`) and the disappearance is a read filter and never a
        deletion — so every retirement this install has ever performed is listed below.
    --}}
    <h2>Retired seats</h2>

    <x-table-box label="Retired seats">
        <table>
            <thead>
                <tr>
                    <th>Room</th><th>Seat</th><th>Character</th><th>Retired</th><th>By</th><th>Reason</th>
                </tr>
            </thead>
            <tbody>
                @forelse ($retired as $seat)
                    <tr>
                        <td>{{ $seat->install_id }}</td>
                        <td>{{ $seat->seat_id }}</td>
                        <td>@include('console.seats.species', ['seat' => $seat])</td>
                        <td><x-utc-time :at="$seat->retired_at" /></td>
                        <td>{{ $seat->retired_by }}</td>
                        <td>{{ $seat->retired_reason }}</td>
                    </tr>
                @empty
                    <tr><td colspan="6">No seat has been retired on this install.</td></tr>
                @endforelse
            </tbody>
        </table>
    </x-table-box>

    <p>
        The row, its author and its reason are kept for good, and the seat's events stay queryable
        for as long as the retention window holds them
        (<code>docs/design/FLEET-STATE.md § 6.7</code>). There is no un-retire.
    </p>
@endsection
