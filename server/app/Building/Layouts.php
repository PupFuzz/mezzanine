<?php

namespace App\Building;

use App\Feed\BuildingLayoutChanged;
use App\Feed\Outbox;
use App\Floor\FloorMap;
use App\Floor\FloorThemes;
use App\Fold\Clock;
use Illuminate\Support\Facades\DB;

/**
 * The one reader and the one writer of `building_layout` — `docs/design/FLEET-STATE.md § 6.11`'s
 * authored layout, card#9208's reversal (2026-09-12).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⭐ THE LAYOUT MOVED OUT OF `config/building.php` AND THE READER DID NOT CHANGE. § 4.6 wrote the
 * promise down before the store existed — "the SHAPE is the contract; the store is the caller's"
 * — and `App\Building\BuildingLayout` still takes a DECODED DOCUMENT and knows nothing about
 * where it came from. This class is that caller.
 *
 * ⚠ NO ROW IS THE EMPTY BUILDING, NOT A MISSING ONE. `docs/design/FLEET-STATE.md § 8.7`:
 * "`layout_version` is `0` with an empty `floors` when no layout was ever saved: every room on
 * the Unassigned floor." So `version()` answers 0 and `document()` answers
 * `{"floors": []}` — which § 4.6 calls "a legal and meaningful document". Nothing seeds a row to
 * say that, because a seeded revision 1 would claim an operator pressed save.
 *
 * ⛔ SERIALISATION IS THIS CLASS'S, AND BOTH WRITE PATHS TAKE IT. § 6.11: "**Both paths take the
 * `building_layout` current row `FOR UPDATE` first**, so a layout write and a room-map write
 * serialise and neither can pass its check against a state the other is replacing." A room map's
 * save changes that room's EXTENT, and the layout's plan is what says whether that extent now
 * collides — two checks reading each other's inputs, which is exactly the pair that must not
 * interleave. `serialise()` below is the one place that lock is taken, so a third write path
 * added later inherits it instead of re-deriving it.
 *
 * ⚠ WHAT THE LOCK DOES WHEN THERE IS NO ROW, since that is the state this deployment starts in:
 * on InnoDB, `SELECT … WHERE id = 1 FOR UPDATE` over a missing primary-key row takes a gap lock,
 * so a concurrent INSERT of that row blocks — the two writers still serialise. That is not a claim
 * this suite proves: § 6.1's concurrency cases need two connections at once and are card#7523's,
 * which `php-tests.yml` states in its own header.
 */
final class Layouts
{
    /** § 6.4: "always 1: the building has one layout", and the CHECK constraint says so too. */
    public const ROW_ID = 1;

    /** The current row, or `null` when no layout was ever saved. */
    public static function current(): ?object
    {
        return DB::table('building_layout')->where('id', self::ROW_ID)->first();
    }

    /** § 8.7: the current `layout_version`, and **0** when no layout was ever saved. */
    public static function version(): int
    {
        return self::versionOf(self::current());
    }

    /**
     * The stored document as TEXT — byte for byte as authored — or `null` when there is none.
     * This is what the console's editor shows and what a byte-identical save is compared against.
     */
    public static function documentText(): ?string
    {
        return self::textOf(self::current());
    }

    /** The stored document, decoded as `BuildingLayout` reads it — `{"floors": []}` when no layout was ever saved. */
    public static function document(): \stdClass
    {
        return self::decode(self::documentText());
    }

    /**
     * ⛔ THE CURRENT LAYOUT AND ITS `layout_version`, FROM ONE READ OF THE ROW. Anything that answers
     * both takes them from here rather than calling `version()` and `layout()`: each of those reads
     * the row again, so a save committing between the two calls pairs one revision's version with
     * another's floors — and a client holding that version treats the matching `building.layout`
     * message as already applied (§ 8.7), keeping the wrong building with nothing left to replace it.
     *
     * It throws as `layout()` does, on a stored document the reader refuses.
     */
    public static function read(): CurrentLayout
    {
        $row = self::current();

        return new CurrentLayout(self::versionOf($row), BuildingLayout::parse(self::decode(self::textOf($row))));
    }

    private static function versionOf(?object $row): int
    {
        return (int) ($row->layout_version ?? 0);
    }

    private static function textOf(?object $row): ?string
    {
        return $row === null ? null : (string) $row->document;
    }

    /**
     * A stored document's text, decoded — `{"floors": []}` for no row.
     *
     * ⛔ IN OBJECT MODE, as `BuildingLayout::fromJson()` decodes the console's text (card#9322). A
     * rule tightened after a document was written is re-asked per request (§ 4.6), and a stored
     * `"floors": {}` can only reach its refusal through a decode that kept it apart from `[]`.
     */
    private static function decode(?string $text): \stdClass
    {
        if ($text === null) {
            return (object) ['floors' => []];
        }

        try {
            $decoded = json_decode($text, false, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException $e) {
            throw new InvalidBuildingLayout(self::storedDocumentIsNot('JSON at all ('.$e->getMessage().')'), previous: $e);
        }

        if (! $decoded instanceof \stdClass) {
            // No JSON error to report — the decode succeeded and answered with an array or a scalar. Saying
            // so is the news; a `json_last_error_msg()` here would print *(No error)* beside a
            // sentence that says something went wrong (card#9295's shape, one surface over).
            throw new InvalidBuildingLayout(self::storedDocumentIsNot('a document at all, but a JSON '.get_debug_type($decoded)));
        }

        return $decoded;
    }

    /**
     * What a stored row this reader cannot use says to an operator — one sentence, because the
     * remedy is the same whatever the row holds: only the console writes it, so a row it would
     * not have written came from somewhere else, and the revision log still holds every document
     * that was ever saved.
     */
    private static function storedDocumentIsNot(string $what): string
    {
        return 'The stored building layout is not '.$what.'. Only the console writes this row '
            .'(docs/design/FLEET-STATE.md § 6.11), so this is a store that was written to from '
            .'somewhere else; the revision log still holds every document that was ever saved, '
            .'and restoring one repairs it.';
    }

    /**
     * The current layout, READ. It throws exactly as the deploy-time reader threw, and for § 4.6's
     * own reason: "a bad layout is a refusal and never a repair", reaching the author per REQUEST
     * on the surfaces that read it. A document the console accepted can still be refused later if
     * a rule tightens, and a reader that repaired it would hide that from the only person who can
     * fix it.
     */
    public static function layout(): BuildingLayout
    {
        return self::read()->layout;
    }

    /**
     * The current layout and null, or null and the reader's reason when it refuses the stored document
     * (docs/design/FLOOR.md § 9 F17) — for a console page that lists what it can without the layout and says why
     * the rest is missing.
     *
     * @return array{BuildingLayout, null}|array{null, string}
     */
    public static function layoutOrRefusal(): array
    {
        try {
            return [self::layout(), null];
        } catch (InvalidBuildingLayout $e) {
            return [null, $e->getMessage()];
        }
    }

    /**
     * § 6.11's serialisation: one transaction, with the `building_layout` current row locked
     * FIRST. Every write to the authored building store — the layout's and every room map's —
     * goes through here.
     *
     * @template T
     *
     * @param  callable(): T  $write
     * @return T
     */
    public static function serialise(callable $write): mixed
    {
        // `Outbox::transaction()` rather than `DB::transaction()` (card#9300): § 6.11's "on commit
        // … publish" is the `room.map` / `building.layout` row each write enqueues, inserted as this
        // transaction's LAST statement, so the message commits with the revision it announces.
        return Outbox::transaction(function () use ($write) {
            // The row is READ for the lock and the result deliberately discarded: what the
            // callers need is the lock, and each of them re-reads exactly the state it checks so
            // that no caller is reading a row somebody else fetched for a different reason.
            DB::table('building_layout')->where('id', self::ROW_ID)->lockForUpdate()->first();

            return $write();
        });
    }

    /**
     * ⭐ § 4.6's OVERLAP REFUSAL, resolved against the store and applied at BOTH of § 6.11's write
     * sites. It is one method for the reason § 6.11 gives: the second site is "the one an
     * implementer misses", and a second copy of this resolution is how the two would come to
     * check different things.
     *
     * @param  array<string, FloorMap|null>  $pending  documents about to become current in this transaction — see `App\Building\RoomExtents`
     */
    public static function refuseOverlaps(BuildingLayout $layout, array $pending = []): void
    {
        $placed = FloorPlan::placedRooms($layout->floors);

        if ($placed === []) {
            // No floor is planned, so there is no position to collide — § 4.6's default
            // arrangement is the client's and lays the rooms out side by side with a gap.
            return;
        }

        FloorPlan::refuseOverlaps($layout->floors, RoomExtents::resolve($placed, $pending));
    }

    /**
     * ⭐ § 4.6's `theme` refusal, at BOTH of § 6.11's write sites (card#11046, docs/design/FLOOR.md § 10.6
     * item 5): a floor naming a theme the build does not ship is refused by name — at the save, and at the
     * restore of a revision written while that theme shipped. The READ refuses nothing for it: a layout
     * already stored is drawn in the house theme under § 9 F23's notice, because a refusal there would take
     * the building down for an appearance. One method, for `refuseOverlaps()`'s reason.
     */
    public static function refuseUnshippedThemes(BuildingLayout $layout): void
    {
        $themes = FloorThemes::current();

        foreach ($layout->floors as $floor) {
            if (isset($floor['theme']) && ! $themes->ships($floor['theme'])) {
                throw new InvalidBuildingLayout(sprintf(
                    'Floor `%s` names the theme `%s`, which this build does not ship — the themes it ships '
                    .'are %s (resources/floor/themes/index.js). Name one of them, or leave `theme` out and '
                    .'the floor is drawn in the house theme, `%s` (docs/design/FLOOR.md § 4.6, § 10.6).',
                    $floor['floor'],
                    $floor['theme'],
                    '`'.implode('`, `', $themes->themes).'`',
                    $themes->house,
                ));
            }
        }
    }

    /**
     * Save an authored layout document — the console's textarea. Answers the new `layout_version`.
     *
     * ⛔ `$base` IS THE COMPARE-AND-SWAP (card#13117, `docs/design/FLEET-STATE.md § 6.11`): the
     * `layout_version` the author's form was rendered from, compared with the current one under the
     * lock. The textarea replaces the WHOLE document, so a save from a stale base would silently undo
     * whatever `amend()` — a console action — or another save wrote in between; unequal is refused,
     * naming both revisions, and the store is unchanged.
     *
     * @throws InvalidBuildingLayout on a stale base, on a document this reader refuses, on an
     *                               overlap, or on a byte-identical no-op
     */
    public static function save(string $document, string $by, int $base): int
    {
        $version = self::serialise(function () use ($document, $by, $base) {
            $current = self::versionOf(self::lockedCurrent());

            if ($current !== $base) {
                throw new InvalidBuildingLayout(sprintf(
                    'The layout changed since you opened it (revision %d is current; you edited from %d): '
                    .'reload and re-apply your edit. Nothing was saved (docs/design/FLEET-STATE.md § 6.11).',
                    $current,
                    $base,
                ));
            }

            self::refuseANoOp($document);

            self::validate(BuildingLayout::fromJson($document));

            return self::write($document, null, $by);
        });

        return $version;
    }

    /**
     * ⭐ THE ONE WRITER EVERY CONSOLE ACTION USES (card#13117, `docs/design/FLEET-STATE.md § 6.11`).
     * Inside `serialise()`'s lock it reads the CURRENT document, hands it to `$edit` — which returns
     * the new document or throws a named refusal — validates the result exactly as `save()` does,
     * refuses a no-op, and writes one revision. Answers the new `layout_version`.
     *
     * ⛔ SO A DECISION ABOUT THE DOCUMENT IS MADE AGAINST THE DOCUMENT THE WRITE REPLACES, never against
     * the one a form was rendered from: a console action that raced a textarea save, or another action,
     * sees the winner's document in `$edit`, and the textarea's own loser is refused by `save()`'s base.
     *
     * ⚠ THE NO-OP IS DECIDED ON THE DECODED DOCUMENT, NOT ON BYTES. The edited document is re-encoded
     * (pretty-printed), so a byte comparison against the operator's own formatting would call an edit
     * that changed nothing a change; the two decoded documents are compared through one encoder.
     *
     * @param  callable(\stdClass): \stdClass  $edit  handed a decoded copy of the current document
     *
     * @throws InvalidBuildingLayout on a stored document the reader refuses, on a refusal `$edit` throws, on an
     *                               edited document the reader refuses, on an overlap, a theme the build does not ship, a
     *                               retired room, or a no-op
     */
    public static function amend(callable $edit, string $by): int
    {
        return self::serialise(function () use ($edit, $by) {
            $current = self::lockedDocument();
            self::refuseAnUnreadableBase($current);
            $edited = $edit(self::decode(self::encode($current)));

            if (self::encode($edited) === self::encode($current)) {
                throw new InvalidBuildingLayout(
                    'That change leaves the building layout as it already is, so there is nothing to record. '
                    .'docs/design/FLEET-STATE.md § 6.11 refuses a no-op rather than minting an empty revision.'
                );
            }

            $document = self::encode($edited);

            self::validate(BuildingLayout::fromJson($document));

            return self::write($document, null, $by);
        });
    }

    /**
     * ⛔ `amend()` EDITS ONLY A DOCUMENT THE READER ACCEPTS. A stored document a later rule refuses (FLOOR.md § 9 F17)
     * can hold an entry of any shape, and a closure reading it would fail on the shape rather than refuse by name; the
     * textarea and a restore are what repair it, and the refusal says so.
     */
    private static function refuseAnUnreadableBase(\stdClass $current): void
    {
        try {
            BuildingLayout::parse($current);
        } catch (InvalidBuildingLayout $e) {
            throw new InvalidBuildingLayout(
                'The stored building layout is refused by this build\'s reader, so no console action can change it: '
                .$e->getMessage().' Repair it in the building layout editor, or restore a revision, first. Nothing '
                .'was changed.',
                previous: $e,
            );
        }
    }

    /**
     * The current document, decoded, by a LOCKING read — for a decision a caller takes inside `serialise()`
     * about whether to amend at all (`Rooms::retire()`: is the room placed?). `amend()`'s own closure is
     * handed the same read.
     */
    public static function lockedDocument(): \stdClass
    {
        return self::decode(self::textOf(self::lockedCurrent()));
    }

    /**
     * The current row by a LOCKING read — a current read, whatever snapshot the enclosing transaction
     * holds, so a caller nested in a longer transaction (a room's creation, its retirement) still
     * decides against the row the write replaces. The lock is `serialise()`'s, already held.
     */
    private static function lockedCurrent(): ?object
    {
        return DB::table('building_layout')->where('id', self::ROW_ID)->lockForUpdate()->first();
    }

    /** The one encoding `amend()` writes and compares through. */
    private static function encode(\stdClass $document): string
    {
        return json_encode($document, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    }

    /**
     * The checks every write of the layout runs against the store, beyond the reader's own — one list
     * for `save()`, `amend()` and `restore()`, so the three write sites cannot come to check different
     * things.
     */
    private static function validate(BuildingLayout $layout): void
    {
        self::refuseOverlaps($layout);
        self::refuseUnshippedThemes($layout);
        self::refuseRetiredRooms($layout);
    }

    /**
     * ⭐ A PLACED ROOM THE STORE HOLDS AS RETIRED IS REFUSED AT THE WRITE (card#13117,
     * `docs/design/FLEET-STATE.md § 6.11`). Retiring a room removes it from the layout in the same act
     * (`App\Building\Rooms::retire()`), so no stored layout places one, and this is what keeps that
     * true against the raw textarea and a restore of a revision written before the retirement. The
     * READ refuses nothing for it: no load can meet one.
     */
    private static function refuseRetiredRooms(BuildingLayout $layout): void
    {
        $placed = [];

        foreach ($layout->floors as $floor) {
            foreach ($floor['rooms'] as $room) {
                $placed[] = (string) $room['install'];
            }
        }

        $retired = DB::table('installs')->whereIn('install_id', $placed)->whereNotNull('retired_at')
            ->orderBy('install_id')->pluck('install_id')->all();

        if ($retired !== []) {
            throw new InvalidBuildingLayout(sprintf(
                'This layout places the retired room%s `%s`. A retired room is drawn nowhere and is listed in the '
                .'console\'s Rooms module only (docs/design/FLEET-STATE.md § 6.11, card#13117): take it out of the '
                .'document and save again.',
                count($retired) === 1 ? '' : 's',
                implode('`, `', $retired),
            ));
        }
    }

    /**
     * ⭐ § 6.11's RESTORE: "a new revision whose `document` copies revision K's, with
     * `restored_from = K`; history is never rewritten, and *undo the restore* is itself a
     * restore."
     *
     * ⛔ AND IT IS RE-CHECKED AGAINST TODAY'S ROOM MAPS, not the ones revision K was checked
     * against (§ 6.11, § 4.6) — "so *undo* cannot re-create an overlap a later map made". That is
     * the whole of why this method validates rather than trusting a document that was once valid.
     */
    public static function restore(int $revision, string $by): int
    {
        $version = self::serialise(function () use ($revision, $by) {
            $row = Revisions::get(Revisions::LAYOUT, Revisions::LAYOUT_SUBJECT, $revision);

            if ($row === null) {
                throw new InvalidBuildingLayout(sprintf(
                    'There is no layout revision %d to restore. The revisions list is the whole '
                    .'history (docs/design/FLEET-STATE.md § 6.11) and nothing removes a row from '
                    .'it, so a number that is not there was never written.',
                    $revision,
                ));
            }

            $document = (string) $row->document;

            self::refuseANoOp($document, $revision);

            self::validate(BuildingLayout::fromJson($document));

            return self::write($document, $revision, $by);
        });

        return $version;
    }

    /**
     * ⛔ § 6.11's no-op rule. The comparison itself is `App\Building\Revisions::noOp()` — one
     * byte comparison for both kinds — and what belongs here is only how the refusal is WORDED to
     * an operator who is looking at the building rather than at a room.
     */
    private static function refuseANoOp(string $document, ?int $restoring = null): void
    {
        if (Revisions::noOp(Revisions::LAYOUT, Revisions::LAYOUT_SUBJECT, $document) === null) {
            return;
        }

        throw new InvalidBuildingLayout($restoring === null
            ? 'This layout is byte for byte the one that is already current, so there is nothing '
                .'to record. docs/design/FLEET-STATE.md § 6.11 refuses it rather than minting an '
                .'empty revision — a revision always records a change.'
            : sprintf(
                'Revision %d is byte for byte the layout that is already current, so restoring it '
                .'would change nothing. docs/design/FLEET-STATE.md § 6.11 refuses a no-op rather '
                .'than minting an empty revision.',
                $restoring,
            ));
    }

    /**
     * The two writes § 6.11 puts in one transaction: the revision, and the current row pointed at
     * it. Called only from inside `serialise()`.
     */
    private static function write(string $document, ?int $restoredFrom, string $by): int
    {
        $at = Clock::sql(now());

        $revision = Revisions::insert(
            Revisions::LAYOUT,
            Revisions::LAYOUT_SUBJECT,
            $document,
            $restoredFrom,
            $by,
            $at,
        );

        DB::table('building_layout')->updateOrInsert(
            ['id' => self::ROW_ID],
            [
                'document' => $document,
                // § 6.4: "= authored_revisions.revision of the row this IS".
                'layout_version' => $revision,
                'updated_by' => $by,
                'updated_at' => $at,
            ],
        );

        // § 8.7's `building.layout`, enqueued here because every write of the layout — a save and a
        // restore — comes through this method, inside `serialise()`. `at` is the instant the
        // REVISION records, never the moment the message is serialized.
        Outbox::enqueue(new BuildingLayoutChanged($revision, (string) Clock::wire($at)));

        return $revision;
    }
}
