{{--
    Card#9077 step 1. The gate on this page is `auth` + `mfa` + `password.confirm`
    (`routes/web.php`), and `App\Http\Controllers\Auth\TwoFactorRecoveryCodeController` owns the
    argument for why the codes are displayed here at all rather than shown once and hidden.

    Card#9471 added the move to a new authenticator, below the codes, and card#12186 the remembered
    browsers below that.
--}}
@extends('layouts.app')
@section('title', 'Recovery codes')

@section('content')
    <p>
        <strong>Store these somewhere you can reach without this device.</strong> Each code signs you in
        once at the two-factor challenge if you lose your authenticator, and each one works exactly
        once.
    </p>

    <ul>
        @foreach ($codes as $code)
            <li><code>{{ $code }}</code></li>
        @endforeach
    </ul>

    <p>
        These are stored encrypted rather than hashed, so this page can show them again — which also
        means anyone who has your password and a session can read them. If you think a set has been
        seen, generate a new one: that invalidates every code above, immediately.
    </p>

    <form method="POST" action="{{ route('two-factor.regenerate-recovery-codes') }}">
        @csrf
        <button type="submit">Generate a new set</button>
    </form>

    {{--
        ⛔ CARD#9471 · MOVE TO A NEW AUTHENTICATOR. This is the only in-app way for a signed-in account
        with a confirmed second factor to enrol a replacement device: card#9445 removed "Start over"
        from the enrolment page for confirmed accounts, and the emailed reset needs outbound mail.

        The button STARTS a move and changes nothing on the account. The current authenticator and
        these codes keep working until a code from the new authenticator is confirmed on the next
        page, and only that confirmation replaces them.
        `App\Http\Controllers\Auth\TwoFactorMoveController` owns why the move never passes through
        Fortify's disable route. The paragraphs below state both halves before the button.
    --}}
    <h2>Move to a new authenticator</h2>

    <p>
        Use this if you have replaced or reset the device your authenticator app is on, or want to use
        a different app. You scan a new entry and enter a code from it. <strong>Your current
        authenticator keeps working until the new one is confirmed.</strong>
    </p>

    <p>
        <strong>Once the move is confirmed, the entry in your current authenticator app stops working,
        and every recovery code on this page stops working.</strong> You get a new set of recovery
        codes in their place.
    </p>

    <form method="POST" action="{{ route('two-factor.move.start') }}">
        @csrf
        <button type="submit">Move to a new authenticator</button>
    </form>

    {{--
        ⛔ CARD#12186 · REMEMBERED BROWSERS. Each row is one of THIS account's unexpired remembered
        browsers (`App\Auth\RememberedBrowser::listFor()`, which never selects the token's hash), under
        the name that class gives it. Forgetting is `App\Http\Controllers\Auth\RememberedBrowserController`'s,
        which owns what happens to this browser and to this session. Card#12964 added "Sign out everywhere
        else" below the list, shown whether or not any browser is remembered;
        `App\Http\Controllers\Auth\OtherSessionsController` owns what it ends.
    --}}
    <h2>Remembered browsers</h2>

    <p>
        Each browser below signs you in with your password and no code until it expires. Forget one you
        have lost or no longer use, and its next sign-in asks for a code. Forgetting a browser does not
        sign it out. If a lost browser may still be signed in, use <strong>Sign out everywhere
        else</strong> below.
    </p>

    @if ($browsers === [])
        <p>No browser is remembered for your account.</p>
    @else
        <x-table-box label="Remembered browsers">
            <table>
                <thead>
                    <tr><th scope="col">Browser</th><th scope="col">Remembered</th><th scope="col">Expires</th><th scope="col"></th></tr>
                </thead>
                <tbody>
                    @foreach ($browsers as $browser)
                        <tr>
                            <td>{{ $browser->name }}@if ($browser->current) <strong>(this browser)</strong>@endif</td>
                            <td><x-utc-time :at="\Illuminate\Support\Carbon::parse($browser->created_at, 'UTC')" /></td>
                            <td><x-utc-time :at="\Illuminate\Support\Carbon::parse($browser->expires_at, 'UTC')" /></td>
                            <td>
                                <form method="POST" action="{{ route('two-factor.browsers.forget', $browser->id) }}">
                                    @csrf
                                    @method('DELETE')
                                    <button type="submit">Forget</button>
                                </form>
                            </td>
                        </tr>
                    @endforeach
                </tbody>
            </table>
        </x-table-box>

        <form method="POST" action="{{ route('two-factor.browsers.forget-all') }}">
            @csrf
            @method('DELETE')
            <button type="submit">Forget all</button>
        </form>
        <p>Forget all forgets this browser too, if it is remembered. You stay signed in here.</p>
    @endif

    <p>
        <strong>Sign out everywhere else</strong> signs out every other browser and device signed in to
        your account, including any that ticked <em>Remember me</em> when signing in. This browser stays
        signed in.
    </p>

    <form method="POST" action="{{ route('sessions.sign-out-others') }}">
        @csrf
        @method('DELETE')
        <button type="submit">Sign out everywhere else</button>
    </form>

    <p><a href="{{ route('dashboard') }}">Back to the floor</a></p>
@endsection
