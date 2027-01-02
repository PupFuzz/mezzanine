<?php

namespace App\Support;

/**
 * A board card's label, `card#<id>` — the spelling `seat_state.task_ref` stores, the desk shows and a compose post
 * carries as its `expected_ref` (`docs/design/BOARD-TASK.md § 15.6`). The fold writes it and the compose path reads it
 * back, so the two share this one statement of it.
 */
final class CardLabel
{
    /** The unanchored body `Anchored::pattern()` takes, capturing the id. */
    public const PATTERN = 'card#([1-9][0-9]*)';

    public static function of(int $cardId): string
    {
        return 'card#'.$cardId;
    }
}
