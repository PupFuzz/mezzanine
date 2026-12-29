<?php

namespace App\Support;

/**
 * A form field read as text. A visitor chooses the field's shape as well as its value: `email[]=x`
 * arrives as an array, and an absent or blank field as null. Either reads as the empty string here,
 * for the code that handles a field without having validated it: a rate limiter, which runs before the
 * form's own validation, and a page that shows a refused value again.
 */
final class SubmittedText
{
    public static function of(mixed $value): string
    {
        return is_string($value) ? $value : '';
    }

    /**
     * What a form's text field shows when its page is drawn: the value a refusal sent back, or `$default` when
     * nothing was. A view prints an old value through this, because Blade cannot print an array.
     */
    public static function old(string $field, string $default = ''): string
    {
        return self::of(old($field, $default));
    }
}
