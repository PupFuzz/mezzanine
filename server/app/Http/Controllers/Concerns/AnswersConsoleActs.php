<?php

namespace App\Http\Controllers\Concerns;

use App\Building\InvalidBuildingLayout;
use App\Building\RoomRefused;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/**
 * How the console's Rooms and Floors modules answer an act: back to the module's page, with the sentence that says
 * what was done, or — the form's input kept — the refusal that says why nothing was.
 */
trait AnswersConsoleActs
{
    /**
     * @param  callable(): string  $act  answers the status line
     * @param  string  $page  the module's index route
     * @param  string  $field  the error bag key a refusal is shown under
     */
    private static function answer(callable $act, string $page, string $field): RedirectResponse
    {
        try {
            $status = $act();
        } catch (RoomRefused|InvalidBuildingLayout $e) {
            return redirect()->route($page)->withInput()->withErrors([$field => $e->getMessage()]);
        }

        return redirect()->route($page)->with('status', $status);
    }

    /** Who the act is recorded as authored by. */
    private static function by(Request $request): string
    {
        return (string) $request->user()->email;
    }
}
