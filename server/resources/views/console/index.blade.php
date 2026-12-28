@extends('console.layout')
@section('title', 'Admin console')

{{-- One card per module, each one link. `App\Http\Controllers\Admin\ConsoleController` owns what a card counts. --}}
@section('console')
    <ul class="console-cards">
        @foreach ($modules as $module)
            @php($fact = $facts[$module['key']] ?? [])
            <li>
                <a href="{{ route($module['route']) }}">
                    <h2>{{ $module['label'] }}@isset($fact['count'])<span class="visually-hidden">, </span><b>{{ $fact['count'] }}</b>@endisset</h2>
                    <p>{{ $module['blurb'] }}</p>
                    @isset($fact['action'])
                        <p class="console-card-action">{{ $fact['action'] }}</p>
                    @endisset
                    @isset($fact['saved_at'])
                        <p>Last saved <x-utc-time :at="$fact['saved_at']" /></p>
                    @endisset
                </a>
            </li>
        @endforeach
    </ul>
@endsection
