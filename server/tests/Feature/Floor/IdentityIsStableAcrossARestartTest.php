<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **AT-D3-3 — identity is stable across a restart.** `docs/design/FLOOR.md` Appendix B row 7's gate,
 * card#7341 step 7.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE CLAIM IS THAT A SLOT IS A FUNCTION OF THE KEY, and the runs are what make the three
 * WRONG functions observable: arrival order (a run whose messages arrive in another order), delivery
 * order (a snapshot whose seats are serialised in another order), and session (a seat that restarts).
 * Two browsers, two reloads and two server restarts must agree without a stored position and without
 * a server field (§ 3.2).
 *
 * ⛔ EVERY EXPECTED SLOT IS § 3.2's OWN PUBLISHED TABLE, READ FROM THE DOCUMENT ON EVERY RUN
 * (`DrivesTheFloorScreen::documentSlots()`), and so is § 3.3's worked collision. Nothing below
 * transcribes a slot number: this test and `tools/design/verify-floor.py`'s G8 read one table from
 * two sides, so the shipped function, the document's worked assignment and the shipped map's own
 * `desks` count are held to one answer.
 *
 * ⚠ AT-D3-3 NAMES NO DISCRIMINATING CONTROL, and that is stated rather than substituted for: what
 * stands in its place is the two-sidedness of the GREENs — the colliding arrival moves exactly one
 * desk and writes exactly one A16 row, the non-colliding arrival moves none and writes none, so a
 * client that moved everything and a client that logged nothing each fail one of the pair.
 */
class IdentityIsStableAcrossARestartTest extends TestCase
{
    use DrivesTheFloorScreen;

    /** § 3.2's own worked case, its two re-orderings, and the case with one seat's session restarted. */
    private const RUNS = ['slots', 'slots_reversed', 'slots_shuffled', 'session_restart'];

    private const ROOM = 'aimla';

    /**
     * GREEN — the four assignments of § 3.2's worked table, identically, however the same
     * seats arrive: the snapshot as served, the same seats in reverse order, the same seats shuffled, a
     * seat that restarted its session, and the first snapshot applied again by a discarded client (a reload).
     */
    public function test_green_every_run_assigns_section_32s_worked_table(): void
    {
        $published = $this->documentSlots();

        // The modulus the table is stated over IS the shipped map's slot count, and the fixture's
        // map declares that many — so `S` is one number in the document, in the shipped file and in
        // the bytes these runs replay, rather than three that agree today.
        $this->assertSame($published['modulus'], $this->shippedDefaultSlots(),
            '§ 3.2 works its assignment over a modulus the shipped default map does not declare as its `desks` count');

        foreach (self::RUNS as $run) {
            $frame = $this->lastFloor($this->floorRun($run));

            $this->assertSame($published['modulus'], $this->roomOf($frame, self::ROOM)['slots'],
                "[{$run}] the room renders a map whose `S` is not the modulus § 3.2 works its table over");
            $this->assertSame($published['slots'], $this->slotsOf($frame, self::ROOM),
                "[{$run}] the assignment is not § 3.2's worked table — the slot is a function of the "
                .'delivery order or the session rather than of the key');
        }

        // The RELOAD: the whole scenario replayed by a client discarded and rebuilt in one process.
        // Two runs of `repeat` are two clients over identical bytes, which is what a reload is.
        $reloads = $this->replayRepeatedly(self::RUNS[0], 2);

        $this->assertCount(2, $reloads);

        foreach ($reloads as $n => $run) {
            $frame = $run['floor_renders'][count($run['floor_renders']) - 1]['frame'];

            $this->assertSame($published['slots'], $this->slotsOf($frame, self::ROOM),
                "reload {$n} assigned a different slot set — the desk moved because the client restarted");
        }
    }

    /**
     * GREEN — an arrival that collides: § 3.3's worked case. The arriving seat takes the slot, the
     * incumbent probes off it, NO OTHER DESK MOVES, and the animation log carries exactly one A16
     * row whose cause is the arriving seat.
     */
    public function test_green_a_colliding_arrival_moves_one_desk_and_writes_one_a16_row(): void
    {
        $worked = $this->documentCollision();
        $published = $this->documentSlots()['slots'];
        $result = $this->floorRun('collision');
        $after = $this->slotsOf($this->lastFloor($result), self::ROOM);

        $arriving = $worked['arriving'];
        $displaced = $worked['displaced'];

        $this->assertSame($worked['slot'], $after[$arriving] ?? null,
            "the arriving seat did not take the slot § 3.3 works out for it");
        $this->assertSame($worked['moves_to'], $after[$displaced] ?? null,
            'the displaced incumbent did not probe to the slot § 3.3 works out for it');

        // "Every other desk is untouched" — asserted over the whole published table rather than by
        // spot-checking one desk, because the defect this clause exists against is a re-hash of the
        // room and that shows up on the desks nobody looked at.
        foreach ($published as $key => $slot) {
            if ($key === $displaced) {
                continue;
            }

            $this->assertSame($slot, $after[$key] ?? null,
                "[{$key}] a desk outside the collision chain moved — the arrival re-hashed the room");
        }

        $rows = $this->rowsFor($result, 'A16');

        $this->assertCount(1, $rows, 'the log does not carry exactly one A16 row for one displacement');
        $this->assertSame($arriving, $rows[0]['cause'],
            "A16's cause is not the arriving seat's key, which is § 11's own answer for this row");
        $this->assertSame($worked['displaced'], $rows[0]['seat_id'],
            'the A16 row names a seat other than the one that MOVED');
        $this->assertSame('edge', $rows[0]['class']);
        $this->assertSame('fired', $rows[0]['phase']);
    }

    /**
     * GREEN — an arrival that does not collide: it takes its own free slot, NO DESK MOVES AT ALL,
     * and the log carries no A16 row. Three times: `aimla-win-1` on a desk nobody holds;
     * a seat whose id sorts among the others', where a slot by sorted position would shift the desks
     * after it; and `aimla-impl-6` on the PM's own hash slot (card#11144) — which the PM, seated by its role at
     * the reserved desk, does not hold, so it is free.
     */
    public function test_green_a_non_colliding_arrival_moves_nothing_and_writes_no_a16_row(): void
    {
        $published = $this->documentSlots();

        foreach (['no_collision', 'alpha_arrival', 'pm_hash_slot'] as $run) {
            $result = $this->floorRun($run);
            $after = $this->slotsOf($this->lastFloor($result), self::ROOM);

            foreach ($published['slots'] as $key => $slot) {
                $this->assertSame($slot, $after[$key] ?? null,
                    "[{$run}] [{$key}] a desk moved on an arrival that collided with nothing");
            }

            // The arriving seat is whichever key the run added, and its slot is re-derived here from
            // § 3.2's published function rather than transcribed: `h mod S` with the slot free.
            $arrived = array_diff(array_keys($after), array_keys($published['slots']));

            $this->assertCount(1, $arrived, "[{$run}] the run did not add exactly one seat to the room");

            $key = (string) reset($arrived);

            $this->assertSame($this->fnv1a32($key) % $published['modulus'], $after[$key],
                "[{$run}] the non-colliding arrival did not take the slot § 3.2's function gives it at zero probes");
            $this->assertSame([], $this->rowsFor($result, 'A16'),
                "[{$run}] an A16 row was written although no arrival collided — a desk move was claimed that did not happen");
        }

        // `pm_hash_slot`'s arrival lands on the slot the PM's hash names — the case that tells a
        // client seating the PM by its role from one seating it by its hash.
        $pm = $published['holder'];

        $this->assertNotNull($pm, '§ 3.2 seats no holder by role, so `pm_hash_slot` tests nothing about the reservation');
        $this->assertSame($this->fnv1a32($pm) % $published['modulus'],
            $this->fnv1a32('aimla-impl-6') % $published['modulus'],
            '`pm_hash_slot`\'s arrival does not hash to the PM\'s own hash slot, so it no longer tests that slot is free');
    }

    /**
     * GREEN — TWO ARRIVALS IN ONE RENDER (§ 14 item 27). `fx-collision`'s `two_arrivals` run inserts
     * `aimla-linux-6`, which collides as § 3.3's worked arrival does, and the free-slotted
     * `aimla-win-20` in one turn, both released by one discovery snapshot. § 3.3's displaced
     * `aimla-impl-2` is displaced once, so the log carries exactly one A16 row, and § 11 names its
     * cause: the arrival that now holds `aimla-impl-2`'s former slot.
     *
     * ⛔ THE RUN IS FIRST CHECKED TO BE THE CASE THE RULING IS ABOUT. A run whose two seats landed
     * in two renders would hold two single-arrival turns, where any rule gives the same answer.
     *
     * ⚠ THE PAIR ALSO SEPARATES THE RULE FROM THE ONE IT REPLACED, and that is asserted rather than
     * assumed. The slot's taker, `aimla-linux-6`, is NOT the arrival that sorts lowest in § 3.2's
     * `order` (`aimla-win-20` hashes lower). So the old rule, which always named the lowest-order
     * arrival, names a seat that displaced nobody, and fails here.
     */
    public function test_green_two_arrivals_in_one_render_record_the_arrival_that_took_the_slot(): void
    {
        $result = $this->floorRun('two_arrivals');
        $render = $this->displacingRender($result);

        $this->assertCount(2, $render['arrivals'],
            'the displacing render did not carry both arrivals, so the case § 14 item 27 rules on never occurred');

        $displaced = $this->documentCollision()['displaced'];
        $taker = $this->takerOf($render, $displaced);

        $this->assertContains($taker, $render['arrivals'],
            'the displaced seat\'s former slot is not held by an arrival, so this run exercises the cascade clause instead');
        $this->assertNotSame($render['arrivals'][0], $taker,
            'the slot\'s taker is also the lowest-order arrival, so this GREEN would not tell the rule from the one it replaced');

        $rows = $this->rowsFor($result, 'A16');

        $this->assertCount(1, $rows, 'the log does not carry exactly one A16 row for one displacement');
        $this->assertSame($this->documentCollision()['displaced'], $rows[0]['seat_id'],
            'the A16 row names a seat other than the one § 3.3 says the colliding arrival displaces');
        $this->assertSame($taker, $rows[0]['cause'],
            "A16's cause is not the arrival that took the displaced seat's former slot (§ 11, § 14 item 27)");
    }

    /**
     * GREEN — A CASCADE (§ 14 item 27's second clause). `fx-collision`'s `cascade` run places
     * `aimla-impl-13` in slot 5 in one render, then delivers `aimla-linux-5`, which hashes to slot 0
     * and sorts below `aimla-review`: it takes `aimla-review`'s slot, `aimla-review` moves on into
     * `aimla-impl-1`'s, and `aimla-impl-1` probes past the reserved desk (card#11144) into
     * `aimla-impl-2`'s slot 3, which moves to 4. So three desks move, and two of their former slots are
     * held by seats that are NOT this render's arrivals.
     *
     * The first displacement names its taker, as in the GREEN above. The cascaded one takes the
     * stated approximation: the arrival that sorts lowest in § 3.2's `order` among this render's
     * arrivals. It must never name the non-arrival that took the slot.
     */
    public function test_green_a_cascade_names_the_lowest_order_arrival_and_never_a_seat_that_did_not_arrive(): void
    {
        $result = $this->floorRun('cascade');
        $render = $this->displacingRender($result);
        $rows = $this->rowsFor($result, 'A16');

        $this->assertCount(3, $rows, 'the cascade did not move exactly three desks');

        $cascaded = 0;

        foreach ($rows as $row) {
            $key = $row['seat_id'];
            $taker = $this->takerOf($render, $key);

            if (in_array($taker, $render['arrivals'], true)) {
                $this->assertSame($taker, $row['cause'],
                    "[{$key}] A16's cause is not the arrival that took the seat's former slot");

                continue;
            }

            $cascaded++;

            $this->assertSame($render['arrivals'][0], $row['cause'],
                "[{$key}] a cascaded displacement's cause is not the lowest-order arrival of its render");
            $this->assertNotSame($taker, $row['cause'],
                "[{$key}] a cascaded displacement names the seat that took the slot, which did not arrive");
        }

        $this->assertSame(2, $cascaded,
            'the cascade\'s two displaced seats whose former slots a non-arrival holds did not both take the cascade clause');
    }

    /**
     * The rig's own selftest (card#11144): `documentSlots()` holds § 3.2's table to the function it
     * publishes. CONTROL — the document as written has no defect. PLANTS — the holder's row written
     * with a numeric probe count (the loop never placed it), a hashed row whose probes land
     * elsewhere, and a `role` row over a map that reserves nothing — each reds.
     */
    public function test_the_slot_table_reader_refuses_a_table_that_does_not_work_the_function(): void
    {
        $md = $this->floorMd();
        $reservation = $this->shippedDefaultReservation();

        $this->assertNotNull($reservation, 'the shipped default reserves no desk, so the `role` row has nothing to be held to');
        $this->assertSame([], $this->slotTableDefects($this->slotTable($md), $reservation), 'CONTROL: the document reds');

        $holderRow = '| `aimla-pm` | 317082935 | 5 | role | **2** |';

        $this->assertStringContainsString($holderRow, $md, 'the holder row moved, so the plants below would plant nothing');

        foreach ([
            'a numeric probe on the holder' => [$holderRow, '| `aimla-pm` | 317082935 | 5 | 3 | **2** |', $reservation],
            'probes that land elsewhere' => ['| `aimla-impl-1` | 2220618360 | 0 | 1 | **1** |', '| `aimla-impl-1` | 2220618360 | 0 | 2 | **1** |', $reservation],
            'a hashed seat at the reserved desk' => ['| `aimla-impl-1` | 2220618360 | 0 | 1 | **1** |', '| `aimla-impl-1` | 2220618360 | 0 | 2 | **2** |', $reservation],
            'a role row over no reservation' => [$holderRow, $holderRow, null],
        ] as $name => [$from, $to, $planted]) {
            $this->assertNotSame([], $this->slotTableDefects($this->slotTable(str_replace($from, $to, $md)), $planted),
                "PLANT ({$name}) did not red the reader");
        }
    }

    /**
     * The render that moved a desk already on the floor: the room's slots before it and after it,
     * and its arrivals in § 3.2's `order`.
     *
     * @param  array<string, mixed>  $result
     * @return array{before: array<string, int|null>, after: array<string, int|null>, arrivals: list<string>}
     */
    private function displacingRender(array $result): array
    {
        $previous = null;

        foreach ($result['floor_renders'] as $render) {
            $composed = array_filter(
                $render['frame']['rooms'] ?? [],
                static fn (array $room): bool => ($room['install_id'] ?? null) === self::ROOM && array_key_exists('desks', $room),
            );

            if ($composed === []) {
                continue;
            }

            $slots = $this->slotsOf($render['frame'], self::ROOM);

            if ($previous !== null) {
                foreach ($previous as $key => $slot) {
                    if (array_key_exists($key, $slots) && $slots[$key] !== $slot) {
                        $arrivals = array_values(array_diff(array_keys($slots), array_keys($previous)));

                        // § 3.2: `order` = the room's seats ascending by (h, seat_id).
                        usort($arrivals, fn (string $a, string $b): int => [$this->fnv1a32($a), $a] <=> [$this->fnv1a32($b), $b]);

                        return ['before' => $previous, 'after' => $slots, 'arrivals' => $arrivals];
                    }
                }
            }

            $previous = $slots;
        }

        $this->fail('no frame of this run moved a desk already on the floor');
    }

    /**
     * The key that holds a displaced seat's former slot after the displacing render.
     *
     * @param  array{before: array<string, int|null>, after: array<string, int|null>, arrivals: list<string>}  $render
     */
    private function takerOf(array $render, string $displaced): string
    {
        $this->assertArrayHasKey($displaced, $render['before'], "{$displaced} was not on the floor before the render");

        $taker = array_search($render['before'][$displaced], $render['after'], true);

        $this->assertIsString($taker, "nobody holds {$displaced}'s former slot after the render");

        return $taker;
    }
}
