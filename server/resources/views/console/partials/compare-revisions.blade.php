{{-- The form that opens a diff at `$action`, offering the oldest revision against the newest; nothing to compare below two. --}}
@if (count($revisions) > 1)
    <h2>Compare two revisions</h2>
    <form method="GET" action="{{ $action }}">
        <label for="from">From revision</label>
        <input id="from" name="from" type="number" min="1" required
               value="{{ $revisions[count($revisions) - 1]['revision'] }}">

        <label for="to">To revision</label>
        <input id="to" name="to" type="number" min="1" required
               value="{{ $revisions[0]['revision'] }}">

        <button type="submit">Show the diff</button>
    </form>
@endif
