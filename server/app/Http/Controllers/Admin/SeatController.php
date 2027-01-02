<?php

namespace App\Http\Controllers\Admin;

use App\Building\Rooms;
use App\Fleet\SeatMove;
use App\Fleet\SeatMoveRefused;
use App\Fleet\SeatRetirement;
use App\Fleet\SeatRetirementOutcome;
use App\Http\Controllers\Concerns\AnswersConsoleActs;
use App\Http\Controllers\Controller;
use App\Read\SeatIdentity;
use App\Read\Snapshot;
use Illuminate\Contracts\Database\ConcurrencyErrorDetector;
use Illuminate\Contracts\View\View;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/**
 * The console's AGENT module, which does three things: **list, move and retire.**
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THIS MODULE CREATES NO SEAT; THE AGENT TOKENS MODULE DOES. A seat is provisioned by issuing its
 * token (`App\Fleet\SeatTokens::issue()`, from `App\Http\Controllers\Admin\SeatTokenController`
 * or `mezzanine:ingest-token:issue`), and `docs/design/FLOOR.md § 3.4` puts it on the floor from
 * that moment. And nothing here pins a seat to a desk or authors a fact the floor derives: the room
 * move (`App\Fleet\SeatMove`) places a seat in a ROOM, and the desk inside it stays § 3.2's derivation.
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
 * ⭐ AND THAT IS WHY THIS PAGE CARRIES A SECOND LIST. A retired seat's desk goes at once, so its
 * record — who was retired, when, by whom and why — is rendered HERE, from
 * `Snapshot::retiredSeats()`, the complement of the same read. A console that lost the record with
 * the desk would make a retirement a DELETION, which § 4.10 forbids.
 */
class SeatController extends Controller
{
    use AnswersConsoleActs;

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
            // The *Room* control's choices: every live room, by key, with its name.
            'rooms' => Rooms::live(),
            'unassigned' => SeatIdentity::UNASSIGNED,
        ]);
    }

    /**
     * The *Room* control — the room move (`App\Fleet\SeatMove`, `docs/design/FLEET-STATE.md § 4.10`).
     * The two warnings it can carry are shown, never a refusal: the move is the operator's to make.
     */
    public function room(Request $request, SeatMove $move, string $seatId): RedirectResponse
    {
        $validated = $request->validate(['room' => ['required', 'string']]);

        try {
            $outcome = $move->move($seatId, $validated['room'], self::by($request));
        } catch (SeatMoveRefused $e) {
            return redirect()->route('admin.agents.index')->withErrors(['room' => $e->getMessage()]);
        } catch (\Throwable $e) {
            // The move's bounded wait and retries are retirement's, and so is this answer.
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

        $by = self::by($request);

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

        try {
            $outcome = $retirement->retire($seatId, $by, $validated['reason']);
        } catch (\Throwable $e) {
            // A seat another writer kept busy past the act's bounded wait and retries
            // (`SeatRetirement::LOCK_WAIT_TIMEOUT_S`, `LOCK_ATTEMPTS`) rolled back whole, so the
            // operator is told it is busy and that nothing changed. Any other error is not this
            // answer's to give.
            if (! app(ConcurrencyErrorDetector::class)->causedByConcurrencyError($e)) {
                throw $e;
            }

            return redirect()->route('admin.agents.index')->withErrors([
                'retire' => 'Busy: '.$seatId.' was held by another writer for longer than retirement waits. '
                    .'Nothing was changed — try again.',
            ]);
        }

        if ($outcome->outcome === SeatRetirementOutcome::NO_SUCH_SEAT) {
            return redirect()->route('admin.agents.index')->withErrors([
                'retire' => 'No such seat: '.$seatId.'. Nothing was changed.',
            ]);
        }

        // The flash names no time. It is a plain string the layout prints, so a time in it
        // could not reach the viewer's zone; the record below, under retired seats, carries the
        // instant through the one converter (`<x-utc-time>`).
        $message = $outcome->outcome === SeatRetirementOutcome::ALREADY_RETIRED
            ? $seatId.' was already retired — no-op. The original author, time and reason are kept; '
                .'the record is below, under retired seats.'
            : $seatId.' retired — state_version '.$outcome->version
                .'. Its access tokens no longer work. Its desk left every connected floor in the same transaction; the record, with '
                .'when it was retired, is below, under retired seats.';

        return redirect()->route('admin.agents.index')->with('status', $message);
    }
}
