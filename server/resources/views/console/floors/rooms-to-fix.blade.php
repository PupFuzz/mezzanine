{{-- The rooms of `$rooms` (rows of `App\Floor\FloorInventory`), each with what its map gets wrong: the row's `$faults` member. --}}
<ul>
    @foreach ($rooms as $room)
        <li>
            <strong>{{ $room['install_id'] }}</strong>, revision {{ $room['map_version'] }}
            — <a href="{{ route('admin.floors.edit', $room['install_id']) }}">Edit map</a>
            <ul>
                @foreach ($room[$faults] as $fault)
                    <li>{{ $fault }}</li>
                @endforeach
            </ul>
        </li>
    @endforeach
</ul>
