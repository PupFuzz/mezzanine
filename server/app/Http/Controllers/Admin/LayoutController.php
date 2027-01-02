<?php

namespace App\Http\Controllers\Admin;

use App\Building\AuthoredDocument;
use App\Building\InvalidBuildingLayout;
use App\Building\Layouts;
use App\Building\RevisionDiff;
use App\Building\Revisions;
use App\Floor\FloorThemes;
use App\Http\Controllers\Concerns\AnswersConsoleActs;
use App\Http\Controllers\Concerns\ReviewsRevisions;
use App\Http\Controllers\Controller;
use Illuminate\Contracts\View\View;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * The console's BUILDING LAYOUT module — the layout document edited as text, and its revisions, diff, restore and
 * export (`docs/design/FLEET-STATE.md § 6.11`, `docs/design/FLOOR.md § 4.6`).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ WHAT AN OPERATOR AUTHORS HERE IS *WHERE A ROOM IS DRAWN*, AND NOTHING ELSE. § 4.6: "the
 * layout decides where a room is drawn and contributes no count, no state, no membership and no
 * message". No form here names a seat, no route takes a floor's address, and nothing here is fleet state.
 *
 * ⛔ THE DOCUMENT IS EDITED AS JSON. The everyday acts — name a floor, place a room — are the Floors and Rooms
 * modules', each writing a revision of this same document; what they do not do, a planned floor's positions and
 * hallway, is written here. What the console owes an author of text is a REFUSAL THEY CAN ACT ON, which is what
 * `App\Building\BuildingLayout` is written to produce.
 *
 * ⚠ THE CONSOLE DOES NOT PREVIEW A DOCUMENT, so restore is the only thing between a bad save and
 * every viewer. Every page in this module therefore puts the revisions list one click away.
 */
class LayoutController extends Controller
{
    use AnswersConsoleActs;
    use ReviewsRevisions;

    /** What the editor offers when nothing was ever saved: § 4.6's empty building. */
    private const EMPTY_DOCUMENT = "{\n    \"floors\": []\n}";

    public function edit(): View
    {
        $current = Layouts::current();
        // § 10.6 item 5: the designs a floor may name, read off the registry the save checks against.
        $themes = FloorThemes::current();

        return view('console.layout.edit', [
            'active' => 'layout',
            'themes' => $themes->themes,
            'houseTheme' => $themes->house,
            'document' => $current === null ? self::EMPTY_DOCUMENT : (string) $current->document,
            'version' => (int) ($current->layout_version ?? 0),
            'updatedBy' => $current?->updated_by,
            'updatedAt' => $current?->updated_at,
        ]);
    }

    public function update(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'layout' => ['required', 'string'],
            // The revision the form was rendered from — `Layouts::save()`'s compare-and-swap.
            'base_layout_version' => ['required', 'integer', 'min:0'],
        ]);

        $document = AuthoredDocument::fromForm($validated['layout']);

        try {
            $version = Layouts::save($document, self::by($request), (int) $validated['base_layout_version']);
        } catch (InvalidBuildingLayout $e) {
            return back()->withInput()->withErrors(['layout' => $e->getMessage()]);
        }

        return redirect()->route('admin.layout.edit')->with('status', sprintf(
            'The building layout is saved as revision %d. Rooms the layout does not place still '
            .'render, on the Unassigned floor (docs/design/FLOOR.md § 4.6), so this document is '
            .'a departure from that default and never a list anything depends on being complete.',
            $version,
        ));
    }

    public function revisions(): View
    {
        return view('console.layout.revisions', [
            'active' => 'layout',
            'version' => Layouts::version(),
            'revisions' => Revisions::history(Revisions::LAYOUT, Revisions::LAYOUT_SUBJECT)
                ->map(fn (object $row) => [
                    'revision' => (int) $row->revision,
                    'restored_from' => $row->restored_from === null ? null : (int) $row->restored_from,
                    'authored_by' => (string) $row->authored_by,
                    'authored_at' => (string) $row->authored_at,
                    'floors' => self::floorCount($row->document),
                    'bytes' => strlen((string) $row->document),
                ])->all(),
        ]);
    }

    public function diff(Request $request): View
    {
        [$from, $to] = self::compared($request, Revisions::LAYOUT, Revisions::LAYOUT_SUBJECT);

        return view('console.layout.diff', [
            'active' => 'layout',
            'from' => (int) $from->revision,
            'to' => (int) $to->revision,
            'diff' => RevisionDiff::between((string) $from->document, (string) $to->document),
        ]);
    }

    /**
     * § 6.11's export, for the layout: the operator's own copy against a lost store. It is
     * `.json` rather than `.tmj` because a layout is not a Tiled map — the hallway inside it is,
     * and it is exported as part of the document it belongs to, which is the same reason it has
     * no `map_version` of its own (§ 4.6).
     */
    public function export(int $revision): Response
    {
        $row = Revisions::get(Revisions::LAYOUT, Revisions::LAYOUT_SUBJECT, $revision);

        abort_if($row === null, 404);

        return self::download((string) $row->document, 'building-layout-r'.$revision.'.json');
    }

    /**
     * ⛔ A RESTORE IS RE-CHECKED AGAINST TODAY'S ROOM MAPS (§ 6.11, § 4.6) — not the ones revision
     * K was checked against — "so *undo* cannot re-create an overlap a later map made". The
     * refusal that produces is the operator's to act on and comes back on this page.
     */
    public function restore(Request $request, int $revision): RedirectResponse
    {
        try {
            $version = Layouts::restore($revision, self::by($request));
        } catch (InvalidBuildingLayout $e) {
            return redirect()->route('admin.layout.revisions')->withErrors(['revision' => $e->getMessage()]);
        }

        return redirect()->route('admin.layout.revisions')->with('status', sprintf(
            'Revision %d is the current layout again, as revision %d. A restore is a forward '
            .'revision (docs/design/FLEET-STATE.md § 6.11), so nothing was rewritten and undoing '
            .'this restore is itself a restore.',
            $revision,
            $version,
        ));
    }

    /** How many floors a revision composed — the one figure a revisions list can honestly show. */
    private static function floorCount(?string $document): ?int
    {
        $decoded = json_decode((string) $document, true);

        return is_array($decoded) && is_array($decoded['floors'] ?? null) ? count($decoded['floors']) : null;
    }
}
