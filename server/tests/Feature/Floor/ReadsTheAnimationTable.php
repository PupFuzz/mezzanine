<?php

namespace Tests\Feature\Floor;

/**
 * `docs/design/FLOOR.md § 6.2`'s ANIMATION TABLE, RE-DERIVED FROM THE DOCUMENT — the one walk every
 * reader of that table in this suite takes.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ ONE WALK, SEVERAL READERS. § 11's bound (v) says the § 6.2 id→class table is re-derived by the
 * suite and never hand-copied, and step 6 added three more readers of the same table — the animation
 * set's closed-set guard, AT-D3-1's hold predicate and the desk render's state→id map. A table with
 * two parsers is a table with two chances to be read wrongly, and the one that agrees with the module
 * is the one that reports clean. So the walk lives here, and `DrivesTheAnimationLogModule` and the
 * floor-level rigs both use it rather than each carrying a copy.
 *
 * ⚠ IT DEPENDS ON `floorMd()`, which `Tests\Feature\Support\DrivesAShippedClientModule` provides to
 * every rig that uses this one. Nothing here reads a file of its own.
 */
trait ReadsTheAnimationTable
{
    /** § 6.2's table, by the header row that opens it. */
    private const S62_TABLE = '| # | Class | Animation |';

    /** § 6.2's closing anchor — the next heading, which is where the walk must stop. */
    private const S62_CLOSE = '### 6.3 ';

    /**
     * The § 6.2 columns the walk reads, BY THEIR OWN HEADINGS. Their positions are resolved from the
     * header row on every run, so a column inserted or reordered moves the walk with it — where a
     * written index would silently start returning a neighbouring cell's words.
     */
    private const S62_READS = [
        'class' => 'Class',
        'animation' => 'Animation',
        'where' => 'Where',
        'driver' => 'Driving fact (D2)',
        'condition' => 'Edge that starts it, or the fact it is held by',
        'reduced' => 'Reduced-motion form',
    ];

    /**
     * § 6.2's **Class** column: `['A1' => 'edge', …]`. Three classes since card#12239: `edge`, `held`,
     * and `retired` — an id kept and never renumbered, which nothing fires (A18, A21).
     *
     * ⚠ IT IS A PROJECTION OF `documentAnimationRows()` AND NOT A SECOND WALK (card#7341 step 6).
     * Step 2 needed the Class column alone; step 6's animation set restates the Animation and
     * Reduced-motion form cells and is guarded against them, so the walk became one parse with
     * several readers rather than two parses with their own bounds to keep true.
     *
     * @return array<string, string>
     */
    protected function documentAnimationClasses(?string $md = null): array
    {
        return array_map(static fn (array $row): string => $row['class'], $this->documentAnimationRows($md));
    }

    /**
     * § 6.2's table, one entry per row, keyed by id and carrying every column `S62_READS` names.
     *
     * ⛔ `strpos` IS CHECKED BEFORE IT IS USED AS A BOUND. A renamed closing heading answers `false`,
     * and `false` in arithmetic is `0` — which would hand the walk the whole document.
     * `AnimationLogClassPopulationMatchesTheDocumentTest`'s CONTROL 1 plants that rename.
     *
     * ⛔ EVERY `| **A` ROW IN THE SLICE MUST PARSE, OR NONE IS RETURNED. A row whose Class cell is
     * spelled some other way would otherwise drop out silently and the population would shrink with
     * nothing reporting it — and a row whose cell COUNT has moved is a table whose columns have been
     * renumbered under a walk that resolves them by heading, so it refuses the same way.
     *
     * @return array<string, array<string, string>>
     */
    protected function documentAnimationRows(?string $md = null): array
    {
        $md ??= $this->floorMd();
        $open = strpos($md, self::S62_TABLE);
        $close = $open === false ? false : strpos($md, self::S62_CLOSE, $open);

        if ($open === false || $close === false) {
            return [];
        }

        $lines = explode("\n", substr($md, $open, $close - $open));
        $headings = $this->tableCells($lines[0]);
        $at = [];

        foreach (self::S62_READS as $name => $heading) {
            $index = array_search($heading, $headings, true);

            if ($index === false) {
                return [];
            }

            $at[$name] = $index;
        }

        $rows = [];
        $candidates = 0;

        foreach ($lines as $line) {
            if (! str_starts_with($line, '| **A')) {
                continue;
            }

            $candidates++;
            $cells = $this->tableCells($line);

            if (count($cells) !== count($headings)
                || preg_match('/^\*\*(A\d+)\*\*$/', $cells[0], $m) !== 1
                || preg_match('/^`(edge|held|retired)`$/', $cells[$at['class']], $c) !== 1) {
                continue;
            }

            $row = ['class' => $c[1]];

            foreach ($at as $name => $index) {
                if ($name !== 'class') {
                    $row[$name] = $this->plainCell($cells[$index]);
                }
            }

            $rows[$m[1]] = $row;
        }

        return $candidates === count($rows) ? $rows : [];
    }

    /**
     * § 6.2's ids run A1…An in table order, and an id missing from the run is one the delight plan still proposes
     * (`(proposed A<N>)`): a row the walk skipped is a gap the plan does not name, and reds here. An id is in the table or
     * proposed and never both, so a heading left standing over a built row cannot excuse that row's loss.
     *
     * @param  list<string>  $ids
     */
    protected function assertIdsRunInOrder(array $ids): void
    {
        $plan = (string) file_get_contents(base_path('../docs/design/plan-15935-delight.md'));
        preg_match_all('/\(proposed (A\d+)\)/', $plan, $proposed);
        $last = (int) substr((string) end($ids), 1);

        $this->assertSame([], array_values(array_intersect($proposed[1], $ids)),
            'the delight plan still heads an id "(proposed …)" that § 6.2 holds — take the heading\'s "proposed" off');
        $this->assertSame(
            array_values(array_diff(array_map(static fn (int $n): string => "A{$n}", range(1, $last)), $proposed[1])),
            $ids,
            '§ 6.2\'s ids did not parse as A1…An in table order, with no gap but an id the plan still proposes',
        );
    }

    /**
     * One markdown table row as its cells, trimmed — the outer pipes dropped, and no cell split on
     * anything but the delimiter.
     *
     * @return list<string>
     */
    protected function tableCells(string $line): array
    {
        return array_map('trim', explode('|', trim(trim($line), '|')));
    }

    /**
     * One § 6.2 cell as the PLAIN WORDS a module may carry: its links followed to their own text, its
     * emphasis and its backticks dropped, its whitespace collapsed.
     *
     * ⛔ THIS IS THE NORMALISER BOTH SIDES OF THE GUARD AGREE ON, and a module holds the OUTPUT of it
     * rather than the cell's markdown — so a cell that gains a link or an emphasis span does not red,
     * and a cell whose WORDS change does.
     */
    protected function plainCell(string $cell): string
    {
        $plain = (string) preg_replace('/\[([^\]]*)\]\([^)]*\)/', '$1', $cell);
        $plain = str_replace(['**', '`'], '', $plain);
        $plain = (string) preg_replace('/(?<![\w*])\*([^*]+)\*(?![\w*])/', '$1', $plain);

        return trim((string) preg_replace('/\s+/', ' ', $plain));
    }

    /**
     * § 6.2's HELD conditions, PARSED into the equalities each row states over a seat object:
     * `['A3' => ['render_state' => 'working'], 'A4' => ['render_state' => 'working',
     * 'open_calls' => 0, 'open_turn' => true], …]`.
     *
     * ⛔ ONLY THE `field == value` EQUALITIES ARE READ, AND THAT IS THE WHOLE INTERPRETER. A3's cell
     * argues its exclusion of A4 in PROSE — *and not A4's condition* — so this reads A3 as the bare
     * `working` row and `heldRowFor()` below resolves the exclusion by specificity, which is what
     * § 6.2 says the exclusion IS: A4 is A3 plus two further facts. A row whose cell states a
     * condition in some other shape parses to nothing and is not a desk row here, which is correct
     * for a `retired` row and would be loud for anything else.
     *
     * @return array<string, array<string, mixed>>
     */
    protected function documentHoldConditions(?string $md = null): array
    {
        $held = [];

        foreach ($this->documentAnimationRows($md) as $id => $row) {
            // A row held under a DERIVED episode key (`<seat key>~…`, § 6.2 A23's, A25's and A26's) is held BESIDE the desk's
            // own row, never instead of it, so it is no desk row here even where its condition names `render_state`
            // (A25's seat half, card#12749): its readers are `documentSideTableRow()` and `documentSnackRow()`.
            if ($row['class'] !== 'held' || ! str_starts_with($row['condition'], 'render_state == "')
                || str_contains($row['condition'], '<seat key>~')) {
                continue;
            }

            preg_match_all('/([a-z_]+) == ("[a-z_]+"|true|false|-?\d+)/', $row['condition'], $pairs, PREG_SET_ORDER);
            $conditions = [];

            foreach ($pairs as [, $field, $value]) {
                $conditions[$field] = match (true) {
                    $value === 'true' => true,
                    $value === 'false' => false,
                    str_starts_with($value, '"') => trim($value, '"'),
                    default => (int) $value,
                };
            }

            $held[$id] = $conditions;
        }

        return $held;
    }

    /**
     * Whether one seat object satisfies one § 6.2 row's hold condition — the predicate AT-D3-1's
     * closed-set half asserts on a held row's `entered` phase (its `left` phase is § 11's precedence).
     *
     * @param  array<string, mixed>  $seat
     * @param  array<string, mixed>  $conditions
     */
    protected function holds(array $seat, array $conditions): bool
    {
        foreach ($conditions as $field => $value) {
            if (($seat[$field] ?? null) !== $value) {
                return false;
            }
        }

        return $conditions !== [];
    }

    /**
     * The § 6.2 row ONE seat object holds, or `null` for a seat whose state holds none — the MOST
     * SPECIFIC satisfied row, which is how § 6.2's one stated exclusion (A3 against A4) resolves
     * without a second copy of it anywhere.
     *
     * @param  array<string, mixed>  $seat
     */
    protected function heldRowFor(array $seat, ?string $md = null): ?string
    {
        $best = null;
        $depth = 0;

        foreach ($this->documentHoldConditions($md) as $id => $conditions) {
            if ($this->holds($seat, $conditions) && count($conditions) > $depth) {
                $best = $id;
                $depth = count($conditions);
            }
        }

        return $best;
    }

    /**
     * § 6.2's SIDE-TABLE row (A23, card#12448) — the one `held` row whose Where cell is the side table, or
     * `null` where the table holds none, or more than one, or one whose condition is not the published
     * *an element reads `activity_state == "working"`* (card#12451; so a reworded condition is loud here rather than
     * read as another).
     */
    protected function documentSideTableRow(?string $md = null): ?string
    {
        $rows = array_filter($this->documentAnimationRows($md), static fn (array $row): bool => $row['class'] === 'held'
            && $row['where'] === 'side table' && str_contains($row['condition'], 'activity_state == "working"'));

        return count($rows) === 1 ? array_key_first($rows) : null;
    }

    /**
     * The side-table row ONE seat object holds: § 6.2's A23 where an element of its `subagents[]` reads
     * `working` (card#12451), else `null`. It is held BESIDE the desk's own row (`heldRowFor()`), never instead of it.
     *
     * @param  array<string, mixed>  $seat
     */
    protected function sideTableRowFor(array $seat, ?string $md = null): ?string
    {
        // card#12451: held while an element reads `working` — § 6.2 A23's condition, read off the row above.
        $working = array_filter(is_array($seat['subagents'] ?? null) ? $seat['subagents'] : [], static fn ($s): bool => ($s['activity_state'] ?? null) === 'working');

        return $working !== [] ? $this->documentSideTableRow($md) : null;
    }

    /**
     * § 6.2's ROOM row (A29) — the one `held` row held under the derived key `<install_id>~pet`, with the
     * `render_state` values its cell names — or `null` where the table holds none, or more than one.
     *
     * @return array{0: string, 1: list<string>}|null
     */
    protected function documentRoomRow(?string $md = null): ?array
    {
        $rows = array_filter($this->documentAnimationRows($md), static fn (array $row): bool => $row['class'] === 'held'
            && str_contains($row['condition'], '<install_id>~pet'));

        if (count($rows) !== 1 || preg_match('/render_state ∈ \{([^}]+)\}/u', reset($rows)['condition'], $m) !== 1) {
            return null;
        }

        preg_match_all('/"([a-z_]+)"/', $m[1], $states);

        return [array_key_first($rows), $states[1]];
    }

    /**
     * The row § 6.2 predicts for the HOLD an entered row belongs to — the side table's when the row is
     * the side-table row, else the desk's own (`heldRowFor()`) — so a predicate written for one hold per
     * seat reads each of a desk's two holds against its own condition (card#12448). The room row is predicted for a
     * seat of the room whose state its cell names.
     *
     * @param  array<string, mixed>  $seat
     */
    protected function predictedRowFor(array $seat, string $enteredId, ?string $md = null): ?string
    {
        [$room, $needing] = $this->documentRoomRow($md) ?? [null, []];

        if ($enteredId === $room) {
            return in_array($seat['render_state'], $needing, true) ? $enteredId : null;
        }

        foreach (['snack', 'restroom'] as $stem) {
            if ($enteredId === $this->documentBreakRow($stem, $md)) {
                return $this->breakHalvesFor($stem, $seat, $md) !== [] ? $enteredId : null;
            }
        }

        return $enteredId === $this->documentSideTableRow($md) ? $this->sideTableRowFor($seat, $md) : $this->heldRowFor($seat, $md);
    }

    /**
     * The object an entered `held` row names: the one of `$seats` in the row's room at its `cause`'s `state_version` — the
     * row's own seat, or for the room row, which alone names no seat, any seat of the room.
     *
     * @param  array<string, mixed>  $row
     * @param  iterable<array<string, mixed>>  $seats
     * @return array<string, mixed>|null
     */
    protected function objectNamedBy(array $row, iterable $seats): ?array
    {
        $this->assertSame($row['animation_id'] === ($this->documentRoomRow()[0] ?? null), $row['seat_id'] === null,
            "{$row['animation_id']}'s row names ".json_encode($row['seat_id']).' — § 6.2\'s room row names no seat, and every other held row does');

        foreach ($seats as $seat) {
            if ($seat['install_id'] === $row['install_id'] && $seat['state_version'] === $row['cause']
                && in_array($row['seat_id'], [null, $seat['seat_id']], true)) {
                return $seat;
            }
        }

        return null;
    }

    /**
     * § 6.2's SNACK row (A25, card#12749) — the one `held` row held under BOTH derived keys `<seat key>~snack` and
     * `<seat key>~snack-interns`, or `null` where the table holds none or more than one. Its two halves' conditions are
     * read off its own cell by `snackHalvesFor()`. `documentBreakRow('snack')`.
     */
    protected function documentSnackRow(?string $md = null): ?string
    {
        return $this->documentBreakRow('snack', $md);
    }

    /** § 6.2's RESTROOM row (A26, card#12786), held under `<seat key>~restroom` and `~restroom-interns` — `documentBreakRow('restroom')`. */
    protected function documentRestroomRow(?string $md = null): ?string
    {
        return $this->documentBreakRow('restroom', $md);
    }

    /**
     * A BREAK row of § 6.2 (card#12749's A25 `snack`, card#12786's A26 `restroom`) — the one `held` row held under BOTH
     * derived keys `<seat key>~<stem>` and `<seat key>~<stem>-interns`, or `null` where the table holds none or more than
     * one.
     */
    protected function documentBreakRow(string $stem, ?string $md = null): ?string
    {
        $q = preg_quote($stem, '/');
        $rows = array_filter($this->documentAnimationRows($md), static fn (array $row): bool => $row['class'] === 'held'
            && str_contains($row['condition'], "<seat key>~{$stem}-interns") && preg_match("/<seat key>~{$q}(?!-)/", $row['condition']) === 1);

        return count($rows) === 1 ? array_key_first($rows) : null;
    }

    /**
     * The HALVES of § 6.2's snack row one seat object holds (card#12749, card#12785) — `breakHalvesFor('snack')`.
     *
     * @param  array<string, mixed>  $seat
     * @return list<string>
     */
    protected function snackHalvesFor(array $seat, ?string $md = null): array
    {
        return $this->breakHalvesFor('snack', $seat, $md);
    }

    /**
     * The HALVES of § 6.2's restroom row one seat object holds (card#12786) — `breakHalvesFor('restroom')`.
     *
     * @param  array<string, mixed>  $seat
     * @return list<string>
     */
    protected function restroomHalvesFor(array $seat, ?string $md = null): array
    {
        return $this->breakHalvesFor('restroom', $seat, $md);
    }

    /**
     * The HALVES of a § 6.2 break row one seat object holds (card#12749, card#12785, card#12786): `~<stem>` where the
     * seat's `render_state` is one of the values the cell names for the seat, `~<stem>-interns` where an element of its
     * `subagents[]` reads one of the `activity_state` values the cell names for its interns — each set read off the cell
     * (`render_state ∈ {"idle", "working"}`), so a reworded condition is loud here (`[]` with nothing parsed reads as no
     * half held, and the callers' expectations then name it).
     *
     * @param  array<string, mixed>  $seat
     * @return list<string> the suffixes held, in the order the set enters them
     */
    protected function breakHalvesFor(string $stem, array $seat, ?string $md = null): array
    {
        $id = $this->documentBreakRow($stem, $md);

        if ($id === null
            || preg_match('/^render_state ∈ \{([^}]+)\} for the seat/u', $this->documentAnimationRows($md)[$id]['condition'], $s) !== 1
            || preg_match('/reads activity_state ∈ \{([^}]+)\} for its interns/u', $this->documentAnimationRows($md)[$id]['condition'], $i) !== 1) {
            return [];
        }

        $values = static fn (string $set): array => preg_match_all('/"([a-z_]+)"/', $set, $m) > 0 ? $m[1] : [];
        $halves = [];

        if (in_array($seat['render_state'] ?? null, $values($s[1]), true)) {
            $halves[] = "~{$stem}";
        }

        foreach (is_array($seat['subagents'] ?? null) ? $seat['subagents'] : [] as $element) {
            if (in_array($element['activity_state'] ?? null, $values($i[1]), true)) {
                $halves[] = "~{$stem}-interns";

                break;
            }
        }

        return $halves;
    }

    /**
     * § 6.2's HELD rows keyed by the `render_state` each row's own condition names, one row per
     * state: `['working' => 'A3', 'idle' => 'A6', …]`.
     *
     * ⛔ A4 IS DELIBERATELY NOT IN IT, AND THAT IS THE POINT. A4's condition names `working` too, plus
     * two more facts, so a map keyed by state cannot hold both it and A3 — which is exactly why
     * `desk/desk-render.js` keys its own map by state and picks A4 separately. The row testing the
     * FEWEST facts takes the key, so a table edit giving A4 the bare state would move this map and
     * red that file's copy.
     *
     * @return array<string, string>
     */
    protected function documentHeldByState(?string $md = null): array
    {
        $byState = [];

        foreach ($this->documentHoldConditions($md) as $id => $conditions) {
            $state = $conditions['render_state'];

            if (! isset($byState[$state]) || count($conditions) < $byState[$state][1]) {
                $byState[$state] = [$id, count($conditions)];
            }
        }

        return array_map(static fn (array $pair): string => $pair[0], $byState);
    }

    /**
     * § 6.2's Driving fact cell for one row, as the TOP-LEVEL seat members a delta's `changed[]`
     * could carry it under — `action.tool_name` is delivered under `action`, and D2 § 8.3.1's
     * `changed` is the patch's own keys, which are top-level members.
     *
     * @return list<string>
     */
    protected function documentDrivingMembers(string $id, ?string $md = null): array
    {
        $cell = $this->documentAnimationRows($md)[$id]['driver'] ?? '';
        $members = [];

        foreach (preg_split('/[,\s]+/', $cell) ?: [] as $token) {
            if (preg_match('/^([a-z_]+)(\.[a-z_]+)?$/', trim($token, ' ,'), $m) === 1) {
                $members[] = $m[1];
            }
        }

        return array_values(array_unique($members));
    }
}
