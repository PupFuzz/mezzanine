{{--
    The console SHELL. Every console page extends this, and this extends `layouts.app`, so the
    status/error rendering and the page chrome are stated once for the whole application.

    The nav is the landing page, *Overview*, then the modules, generated from `App\Admin\ConsoleModules` rather than written out below: the next
    module (`card#9085`'s floors) is then an entry in that list rather than an edit here, in the
    landing page, and in whatever else happened to carry a link.
--}}
@extends('layouts.app')

@section('content')
    <nav class="console-nav" aria-label="Admin console">
        <ul>
            <li>
                <a href="{{ route('admin.index') }}" @if (($active ?? null) === 'overview') aria-current="page" @endif>Overview</a>
            </li>
            @foreach (\App\Admin\ConsoleModules::all() as $module)
                <li>
                    <a href="{{ route($module['route']) }}"
                       @if (($active ?? null) === $module['key']) aria-current="page" @endif>
                        {{ $module['label'] }}
                    </a>
                </li>
            @endforeach
        </ul>
    </nav>

    @yield('console')
@endsection
