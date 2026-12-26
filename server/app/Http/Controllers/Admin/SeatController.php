<?php

namespace App\Http\Controllers\Admin;

use App\Building\Rooms;
use App\Fleet\SeatMove;
use App\Fleet\SeatMoveRefused;
use App\Fleet\SeatRetirement;
use App\Fleet\SeatRetirementOutcome;
use App\Http\Controllers\Controller;
use App\Read\SeatIdentity;
use App\Read\Snapshot;
use Illuminate\Contracts\Database\ConcurrencyErrorDetector;
use Illuminate\Contracts\View\View;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/**
 * The console's AGENT module — card#9070's third scope item, and deliberately the narrowest of
 * the three: **manage, move and remove only.**
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THIS MODULE CREATES NO SEAT; THE SEAT TOKENS MODULE DOES. A seat is provisioned by issuing its
 * token (`App\Fleet\SeatTokens::issue()`, from `App\Http\Controllers\Admin\SeatTokenController`
 * or `mezzanine:ingest-token:issue`), and `docs/design/FLOOR.md § 3.4` puts it on the floor from
 * that moment. This docblock used to say a seat exists because it REPORTED and that there is no
 * "add a seat" — card#9070's posture, which § 3.4 never stated and which card#12331 superseded on
 * the operator's 2026-10-25 request. What stays out of this module is `card#9071`'s ruling: nothing
 * here pins a seat to a desk or authors a fact the floor derives. It reads state and performs the
 * two acts it owns: retirement, and since card#13117 the room move (`App\Fleet\SeatMove`) — which places
 * a seat in a ROOM, never at a desk; the desk inside the room stays § 3.2's derivation.
 *
 * ⛔ THE RETIREMENT IT PERFORMS IS `mezzanine:retire`'s, NOT A COPY OF IT. Both call
 * `App\Fleet\SeatRetirement`, which is the single writer § 4.10 requires; a console that set the
 * three columns itself would skip the recompute, the `cause: operator` transition row and the
 * `seat.retired` publish, and the desk would stay on every connected floor until a sweep pass.
 *
 * ⚠ THE LIST IS `Snapshot::seats()` — THE SAME READ THE FLEET RENDERS — rather than a second
 * query. That means `App\Read\RetirementFilter` applies: a retired seat is not listed there,
 * exactly as it is not rendered on the floor. A second hand-written query is how the console and
 * the floor would come to disagree about which seats exist.
 *
 * ⭐ AND THAT IS WHY THIS PAGE CARRIES A SECOND LIST (card#9078). The operator ruled that a
 * retired seat's desk goes IMMEDIATELY — "a removal is a deliberate action by the operator … its
 * seat and desk should go away immediately" — so the retirement record has no desk left to live
 * on. It does not disappear; it MOVES HERE. `Snapshot::retiredSeats()` is the complement of the
 * same read, and this page renders it as **retired seats**: who was retired, when, by whom and
 * why. It is a better home than a ghost desk — queryable, unbounded by any window, and it does
 * not consume a slot on a floor whose slot count is finite. ⛔ A console that lost the record
 * when the desk went would make the ruling a DELETION, which § 4.10 forbids in terms.
 */
class SeatController extends Controller
{
    /**
     * ⚠ `docs/design/FLEET-STATE.md § 6.4` fixes `seats.retired_by` at 64 characters and says
     * names are final. An operator's own email may be up to 255 (`users.email`), so an author
     * that does not fit is REFUSED rather than truncated: a truncated author is a wrong answer to
     * the one question the column exists to answer, and under MySQL's strict mode it would be a
     * 500 instead.
     */
    private const AUTHOR_MAX = 64;

    public function index(): View
    {
        return view('console.seats.index', [
            'active' => 'agents',
            'seats' => Snapshot::seats(),
            'retired' => Snapshot::retiredSeats(),
            // The *Room* control's choices (card#13117): every live room, by key, with its name.
            'rooms' => Rooms::live(),
            'unassigned' => SeatIdentity::UNASSIGNED,
        ]);
    }

    /**
     * The *Room* control — card#13117's room move (`App\Fleet\SeatMove`, `docs/design/FLEET-STATE.md § 4.10`).
     * The two warnings it can carry are shown, never a refusal: the move is the operator's to make.
     */
    public function room(Request $request, SeatMove $move, string $seatId): RedirectResponse
    {
        $validated = $request->validate(['room' => ['required', 'string']]);

        try {
            $outcome = $move->move($seatId, $validated['room'], (string) $request->user()->email);
        } catch (SeatMoveRefused $e) {
            return redirect()->route('admin.agents.index')->withErrors(['room' => $e->getMessage()]);
        } catch (\Throwable $e) {
            // The move's bounded wait and retries are retirement's (card#9466), and so is this answer.
            if (! app(ConcurrencyErrorDetector::class)->causedByConcurrencyError($e)) {
                throw $e;
            }

            return redirect()->route('admin.agents.index')->withErrors([
                'room' => 'Busy: '.$seatId.' was held by another writer for longer than a move waits. Nothing was changed — try again.',
            ]);
        }

        $status = $outcome->moved
            ? sprintf('%s moved from %s to %s — state_version %d. Its desk is redrawn in the new room on every connected floor.',
                $seatId, $outcome->from, $outcome->to, $outcome->version)
            : sprintf('%s is already in %s; nothing changed.', $seatId, $outcome->to);

        return redirect()->route('admin.agents.index')->with('status', $status)->with('warnings', $outcome->warnings);
    }

    public function retire(
        Request $request,
        SeatRetirement $retirement,
        string $seatId,
    ): RedirectResponse {
        $validated = $request->validate([
            'reason' => ['required', 'string', 'max:255'],
        ]);

        $by = (string) $request->user()->email;

        if (mb_strlen($by) > self::AUTHOR_MAX) {
            return redirect()->route('admin.agents.index')->withErrors([
                'retire' => sprintf(
                    'Refused: this seat store records the retiring operator in %d characters '
                    .'(docs/design/FLEET-STATE.md § 6.4) and your address is %d. Retire from the '
                    .'shell with `php artisan mezzanine:retire --seat=%s --by=<short name> '
                    .'--reason=…` so the record names you correctly.',
                    self::AUTHOR_MAX, mb_strlen($by), $seatId,
                ),
            ]);
        }

        $seat = $seatId;

        try {
            $outcome = $retirement->retire($seatId, $by, $validated['reason']);
        } catch (\Throwable $e) {
            // card#9466: a seat another writer kept busy past the act's bounded wait and retries
            // (`SeatRetirement::LOCK_WAIT_TIMEOUT_S`, `LOCK_ATTEMPTS`) rolled back whole, so the
            // operator is told it is busy and that nothing changed, rather than handed a 500. Any
            // other error is not this answer's to give.
            if (! app(ConcurrencyErrorDetector::class)->causedByConcurrencyError($e)) {
                throw $e;
            }

            return redirect()->route('admin.agents.index')->withErrors([
                'retire' => 'Busy: '.$seat.' was held by another writer for longer than retirement waits. '
                    .'Nothing was changed — try again.',
            ]);
        }

        if ($outcome->outcome === SeatRetirementOutcome::NO_SUCH_SEAT) {
            return redirect()->route('admin.agents.index')->withErrors([
                'retire' => 'No such seat: '.$seat.'. Nothing was changed.',
            ]);
        }

        // card#9446: the flash names no time. It is a plain string the layout prints, so a time in it
        // could not reach the viewer's zone; the record below, under retired seats, carries the
        // instant through the one converter (`<x-utc-time>`).
        $message = $outcome->outcome === SeatRetirementOutcome::ALREADY_RETIRED
            ? $seat.' was already retired — no-op. The original author, time and reason are kept; '
                .'the record is below, under retired seats.'
            : $seat.' retired — state_version '.$outcome->version
                .'. Its access tokens no longer work. Its desk left every connected floor in the same transaction; the record, with '
                .'when it was retired, is below, under retired seats.';

        return redirect()->route('admin.agents.index')->with('status', $message);
    }
}
