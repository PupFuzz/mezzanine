{{--
    A box for what may be wider than the window and must not wrap: a table, or a document's lines. It scrolls sideways
    inside itself (`.table-box` in `mezzanine.css`), so the page around it does not. Not every browser lets the keyboard
    reach a box that only scrolls, so it is a stop of its own and the arrow keys move it; `label` is what a screen reader
    calls it there.
--}}
@props(['label'])
<div class="table-box" role="region" aria-label="{{ $label }}" tabindex="0">
    {{ $slot }}
</div>
