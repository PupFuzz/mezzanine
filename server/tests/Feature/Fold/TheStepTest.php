<?php

namespace Tests\Feature\Fold;

use App\Fold\Clock;
use App\Read\SeatObject;
use Illuminate\Support\Facades\DB;
use Tests\Feature\Feed\FeedTestCase;

/**
 * `docs/design/FLEET-STATE.md § 4.11` — the seat's `step`, driven through the real ingest, fold,
 * sweeper, rebuild and read plane, with the values asserted.
 *
 * The step is the main agent's newest non-dispatch call since the prompt that opened the seat's newest
 * turn, open or finished, whose session has not ended since it began. `StateRecompute` picks it on every pass, so
 * the cases below are orderings of ordinary events and never a write to the pointer.
 */
class TheStepTest extends FeedTestCase
{
    private const OTHER_SESSION = 'b8e3d029-5c11-4f88-9a0d-3e72d5c9b024';

    /** @return array<string, mixed>|null the published member, as the snapshot and the delta build it */
    private function step(): ?array
    {
        $seat = SeatObject::forSeatRef($this->seatRef, Clock::toMs(Clock::sql(now())));
        $this->assertArrayHasKey('step', $seat, 'the member is on every seat object');

        return $seat['step'];
    }

    private function prompt(?string $session = null): array
    {
        return $this->event('turn.start', ['prompt_chars' => 40], $session);
    }

    /** The seat is unreachable past the offline threshold, and the sweeper closes its turn. */
    private function goOffline(): void
    {
        $this->advanceServerClock(901);
        $this->sweep();

        $this->assertSame('server_offline', $this->sessionRow()->turn_close_source, 'the control: the turn was closed offline');
    }

    /** The replay runs no sweep, so it is the one path that never sees an offline close. */
    private function assertARebuildAgrees(): void
    {
        $read = fn (): array => [
            'step' => $this->step(),
            'call' => DB::table('calls')->where('id', $this->state()->step_call_ref)->value('call_id'),
            'opened' => DB::table('sessions')->where('seat_ref', $this->seatRef)->orderBy('session_id')->pluck('turn_opened_at', 'session_id')->all(),
        ];

        $live = $read();
        $this->artisan('mezzanine:rebuild', ['--seat' => self::SEAT])->assertSuccessful();
        $this->assertSame($live, $read(), 'the rebuild disagrees with the live fold');
    }

    // ── the field `purpose`, seat to wire ────────────────────────────────────────────────────

    public function test_purpose_is_a_declared_field_and_reaches_the_wire(): void
    {
        $call = $this->ulid();
        $mark = $this->wire->mark();

        $this->deliverAndFold([
            $this->prompt(),
            $this->toolStart($call, over: ['purpose' => 'Run the export tests', 'purpose_truncated' => false]),
        ]);

        $this->assertSame(0, $this->counter('ignored_unknown_fields'), 'the ingest counted a declared field as unknown');

        $expected = [
            'tool_name' => 'Bash', 'purpose' => 'Run the export tests', 'file' => null,
            'open' => true, 'turn_open' => true, 'asked' => false,
        ];
        $this->assertSame($expected, $this->step());

        $served = $this->asMachine($this->readToken(), '/api/fleet/seats/'.self::SEAT)->assertOk()->json();
        $this->assertSame($expected, $served['step']);

        $deltas = array_values(array_filter(
            $this->wire->ofTypeFrom('seat.delta', $mark),
            fn ($d) => in_array('step', $d['payload']['changed'], true),
        ));
        $this->assertNotEmpty($deltas, 'no seat.delta carried the step');
        $this->assertSame($expected, end($deltas)['payload']['patch']['step']);

        $this->artisan('mezzanine:rebuild', ['--seat' => self::SEAT])->assertSuccessful();
        $this->assertSame($expected, $this->step(), 'the rebuild lost the purpose');

        // The control for the counter: a key § 6.5 does not declare does move it.
        $this->deliverAndFold([$this->toolStart($this->ulid(), over: ['purpos' => 'x'])]);
        $this->assertSame(1, $this->counter('ignored_unknown_fields'));
    }

    /** Every reporter that does not send the key: the event is ordinary and the purpose is null. */
    public function test_a_tool_start_without_the_key_is_a_step_with_no_purpose(): void
    {
        $this->deliverAndFold([$this->prompt(), $this->toolStart($this->ulid(), over: ['descriptor' => 'Bash: composer test'])]);

        $this->assertSame('Bash', $this->step()['tool_name']);
        $this->assertNull($this->step()['purpose']);
        $this->assertSame(0, $this->counter('ignored_unknown_fields'));
    }

    // ── which call is the step ───────────────────────────────────────────────────────────────

    public function test_the_step_outlives_its_call_and_its_turn(): void
    {
        $call = $this->ulid();

        $this->deliverAndFold([$this->prompt(), $this->toolStart($call)]);
        $this->assertTrue($this->step()['open']);

        $this->deliverAndFold([$this->toolEnd($call)]);
        $this->assertNull($this->state()->current_call_ref, 'the control: no call is open');
        $this->assertSame([false, true], [$this->step()['open'], $this->step()['turn_open']]);

        $this->deliverAndFold([$this->turnEnd()]);
        $this->assertSame([false, false], [$this->step()['open'], $this->step()['turn_open']]);
    }

    public function test_a_prompt_in_any_session_of_the_seat_ends_the_step(): void
    {
        // The same terminal.
        $this->deliverAndFold([$this->prompt(), $this->toolStart($a = $this->ulid()), $this->toolEnd($a), $this->turnEnd()]);
        $this->assertNotNull($this->step(), 'the control: there is a step to end');
        $this->deliverAndFold([$this->prompt()]);
        $this->assertNull($this->step());

        // A second terminal, while the first one's command is still running.
        $this->deliverAndFold([$this->toolStart($this->ulid())]);
        $this->assertTrue($this->step()['open'], 'the control: the first terminal has a running step');
        $this->deliverAndFold([$this->sessionStart('startup', self::OTHER_SESSION)]);
        $this->assertNotNull($this->step(), 'opening a terminal is not a prompt');
        $this->deliverAndFold([$this->prompt(self::OTHER_SESSION)]);
        $this->assertNull($this->step(), "the first terminal's step survived the second one's prompt");
        $this->assertNull(DB::table('sessions')->where('session_id', $this->sessionId)->value('ended_at'),
            'the control: the first session never reported its end, as a killed harness never does');

        // Either terminal's next command is the step.
        $this->deliverAndFold([$this->toolStart($this->ulid(), 'Read')]);
        $this->assertSame('Read', $this->step()['tool_name']);
    }

    // ── a prompt inside a running turn ───────────────────────────────────────────────────────

    /** Also what an Esc while the agent is thinking leaves: no event reports it, so the retyped prompt lands in the same turn. */
    public function test_a_prompt_inside_a_running_turn_keeps_a_finished_step(): void
    {
        $this->deliverAndFold([
            $this->prompt(), $this->toolStart($a = $this->ulid(), 'Read'), $this->toolEnd($a, 'Read'), $this->prompt(),
        ]);

        $this->assertNotNull($this->step(), 'a prompt inside a running turn blanked the step');
        $this->assertSame(['Read', false, true],
            [$this->step()['tool_name'], $this->step()['open'], $this->step()['turn_open']]);

        // The control: the same log with the turn ended before the second prompt.
        $this->deliverAndFold([$this->turnEnd(), $this->prompt()]);
        $this->assertNull($this->step());
    }

    public function test_a_prompt_inside_a_running_turn_keeps_a_running_step(): void
    {
        $this->deliverAndFold([$this->prompt(), $this->toolStart($this->ulid(), 'Read'), $this->prompt()]);

        $this->assertNotNull($this->step(), 'a prompt inside a running turn blanked the step');
        $this->assertSame(['Read', true], [$this->step()['tool_name'], $this->step()['open']]);
    }

    public function test_an_idle_desk_keeps_its_last_command_across_a_prompt_inside_the_turn(): void
    {
        $this->deliverAndFold([
            $this->prompt(), $this->toolStart($a = $this->ulid(), 'Read'), $this->toolEnd($a, 'Read'),
            $this->prompt(), $this->turnEnd(),
        ]);

        $this->assertNotNull($this->step(), 'the idle desk lost the last command its agent ran');
        $this->assertSame(['Read', false, false],
            [$this->step()['tool_name'], $this->step()['open'], $this->step()['turn_open']]);
    }

    public function test_a_prompt_inside_one_terminals_turn_leaves_the_others_step(): void
    {
        $this->deliverAndFold([
            $this->prompt(),
            $this->sessionStart('startup', self::OTHER_SESSION), $this->prompt(self::OTHER_SESSION),
            $this->toolStart($b = $this->ulid(), sessionId: self::OTHER_SESSION), $this->toolEnd($b, sessionId: self::OTHER_SESSION),
            $this->toolStart($this->ulid(), 'Read'),
        ]);
        $this->assertSame('Read', $this->step()['tool_name'], 'the control: the first terminal runs the step');

        $this->deliverAndFold([$this->prompt(self::OTHER_SESSION)]);
        $this->assertSame('Read', $this->step()['tool_name'] ?? null);
    }

    public function test_a_turn_closed_under_its_sessions_end_is_not_continued(): void
    {
        $this->deliverAndFold([$this->prompt(), $this->toolStart($this->ulid(), 'Read'), $this->sessionEnd('inferred_silence')]);
        $this->assertSame('session_close', $this->sessionRow()->turn_close_source, 'the control');

        $this->deliverAndFold([$this->prompt()]);
        $this->assertNull($this->sessionRow()->ended_at, 'the control: the prompt re-opened the session');
        $this->assertNull($this->step(), 'a dead turn came back with its last command');
    }

    public function test_a_turn_closed_offline_is_continued_live_and_rebuilt(): void
    {
        $this->deliverAndFold([$this->prompt(), $this->toolStart($a = $this->ulid(), 'Read'), $this->toolEnd($a, 'Read')]);
        $this->goOffline();

        $this->deliverAndFold([$this->prompt()]);
        $this->assertSame('Read', $this->step()['tool_name'] ?? null, 'the seat never said its turn ended');
        $this->assertARebuildAgrees();
    }

    /** The mark the sweeper left is not the last word once a `session.end` follows it. */
    public function test_a_session_end_after_an_offline_close_ends_the_turn_live_and_rebuilt(): void
    {
        $this->deliverAndFold([$this->prompt(), $this->toolStart($a = $this->ulid(), 'Read'), $this->toolEnd($a, 'Read')]);
        $this->goOffline();

        $this->deliverAndFold([$this->sessionEnd('inferred_silence')]);
        $this->assertSame('session_close', $this->sessionRow()->turn_close_source);

        $this->deliverAndFold([$this->prompt()]);
        $this->assertNull($this->step(), 'the command of a turn that ended is the step again');
        $this->assertARebuildAgrees();
    }

    /**
     * An exit of the run before the resume, arriving after the sweeper closed a turn of the resumed run:
     * it says nothing of that turn. The compaction re-opens the session without re-opening its turn,
     * which is what lets the late exit reach the turn record at all.
     */
    public function test_an_exit_from_before_a_resume_does_not_end_the_resumed_runs_turn(): void
    {
        $this->deliverAndFold([$this->prompt()]);
        $exit = $this->sessionEnd('prompt_input_exit');
        $this->deliverAndFold([
            $this->sessionStart('resume'), $opener = $this->prompt(),
            $this->toolStart($a = $this->ulid(), 'Read'), $this->toolEnd($a, 'Read'),
        ]);
        $openedAt = $this->sessionRow()->turn_opened_at;
        $this->assertSame(Clock::fromMs($this->wireToMs($opener['event_time'])), $openedAt, 'the control: the resumed run has its own turn');

        $this->goOffline();
        $this->deliverAndFold([$this->event('compaction.start', ['trigger' => 'auto'])]);
        $this->assertNull($this->sessionRow()->ended_at, 'the control: the session is open again');
        $this->assertSame('server_offline', $this->sessionRow()->turn_close_source, 'the control: its turn is not');

        $this->deliverAndFold([$exit]);
        $this->assertSame('server_offline', $this->sessionRow()->turn_close_source, "an older run's exit ended this turn");

        $this->deliverAndFold([$this->prompt()]);
        $this->assertSame($openedAt, $this->sessionRow()->turn_opened_at);
        $this->assertSame('Read', $this->step()['tool_name'] ?? null);
        $this->assertARebuildAgrees();
    }

    /** The harness was killed mid-turn, so nothing closed the turn the prompt would otherwise continue. */
    public function test_a_resumed_sessions_first_prompt_opens_a_turn(): void
    {
        $this->deliverAndFold([$this->prompt(), $this->toolStart($this->ulid(), 'Read')]);
        $this->deliverAndFold([$this->sessionStart('resume'), $first = $this->prompt()]);

        $openedAt = Clock::fromMs($this->wireToMs($first['event_time']));
        $this->assertSame($openedAt, $this->sessionRow()->turn_opened_at, 'the prompt continued the turn of the killed run');
        $this->assertNull($this->step());

        $this->deliverAndFold([$this->prompt()]);
        $this->assertSame($openedAt, $this->sessionRow()->turn_opened_at, 'the second prompt of the turn moved its opener');
        $this->assertARebuildAgrees();
    }

    public function test_a_resumed_sessions_first_prompt_clears_the_other_terminals_step(): void
    {
        $this->deliverAndFold([
            $this->prompt(),
            $this->sessionStart('startup', self::OTHER_SESSION), $this->prompt(self::OTHER_SESSION),
            $this->toolStart($b = $this->ulid(), sessionId: self::OTHER_SESSION), $this->toolEnd($b, sessionId: self::OTHER_SESSION),
            $this->turnEnd(sessionId: self::OTHER_SESSION),
        ]);
        $this->assertNotNull($this->step(), 'the control: there is a step to end');

        $this->deliverAndFold([$this->sessionStart('resume'), $this->prompt()]);
        $this->assertNull($this->step(), 'the other terminal\'s finished command stands over a turn that just began');
        $this->assertARebuildAgrees();
    }

    public function test_the_end_of_the_steps_session_ends_the_step(): void
    {
        $this->deliverAndFold([$this->prompt(), $this->toolStart($a = $this->ulid()), $this->toolEnd($a), $this->turnEnd()]);
        $this->assertNotNull($this->step(), 'the control: there is a step to end');

        $this->deliverAndFold([$this->sessionEnd('prompt_input_exit')]);
        $this->assertNull($this->step());

        // Resumed under the same id: the session is open again, and the call belongs to the run before it.
        $this->deliverAndFold([$this->sessionStart('resume')]);
        $this->assertNull($this->sessionRow()->ended_at, 'the control: the resume reopened the session');
        $this->assertNull($this->step(), 'a call opened before its session ended came back as the step');
    }

    public function test_a_helpers_call_and_a_dispatch_are_never_the_step(): void
    {
        $own = $this->ulid();
        $dispatch = $this->ulid();

        $this->deliverAndFold([$this->prompt(), $this->toolStart($own, 'Read'), $this->toolEnd($own, 'Read')]);
        $before = $this->step();
        $this->assertSame('Read', $before['tool_name']);

        $this->deliverAndFold([$this->toolStart($dispatch, 'Agent')]);
        $this->assertSame($before, $this->step(), 'a dispatch became the step');

        $this->deliverAndFold([$this->toolStart($this->ulid(), 'Bash', ['agent_scope' => 'subagent', 'parent_call_id' => $dispatch])]);
        $this->assertSame($before, $this->step(), "a helper's call became the step");
    }

    /** D1 § 6.5: `agent_scope` is null when the payload could not be read. That is not a helper's call. */
    public function test_a_call_with_no_agent_scope_is_the_main_agents(): void
    {
        $this->deliverAndFold([$this->prompt(), $this->toolStart($this->ulid(), 'Grep', ['agent_scope' => null])]);

        $this->assertNull(DB::table('calls')->where('seat_ref', $this->seatRef)->value('agent_scope'), 'the control');
        $this->assertSame('Grep', $this->step()['tool_name'] ?? null);
    }

    public function test_a_session_resumed_after_an_exit_has_its_new_command_as_the_step(): void
    {
        $this->deliverAndFold([
            $this->prompt(), $this->toolStart($a = $this->ulid(), 'Read'), $this->toolEnd($a, 'Read'), $this->turnEnd(),
            $this->sessionEnd('prompt_input_exit'),
        ]);
        $this->deliverAndFold([$this->sessionStart('resume'), $this->prompt(), $this->toolStart($this->ulid())]);

        $this->assertNull($this->sessionRow()->ended_at, 'the control: the resume reopened the session');
        $this->assertTrue((bool) $this->state()->open_turn);
        $this->assertSame(['Bash', true, true],
            [$this->step()['tool_name'], $this->step()['open'], $this->step()['turn_open']]);
    }

    /**
     * The offline close ends the session one millisecond after the newest event applied to it, and a
     * `tool.start` is not applied to its session — so a command started after the prompt is newer than
     * that close and stays the step, closed, for as long as the seat is away.
     */
    public function test_a_seat_that_goes_offline_keeps_its_step_closed_and_picks_up_on_return(): void
    {
        $this->deliverAndFold([$this->prompt(), $this->toolStart($this->ulid(), 'Read')]);

        $this->advanceServerClock(901);
        $this->sweep();

        $this->assertSame('server_offline', $this->sessionRow()->closed_by, 'the control: the seat was closed offline');
        $this->assertSame(['Read', false, false],
            [$this->step()['tool_name'], $this->step()['open'], $this->step()['turn_open']]);

        $this->deliverAndFold([$this->toolStart($this->ulid(), 'Bash')]);
        $this->assertNull($this->sessionRow()->ended_at, 'the control: the event reopened the session');
        $this->assertSame(['Bash', true, true],
            [$this->step()['tool_name'], $this->step()['open'], $this->step()['turn_open']]);
    }

    /** A session the reporter closed for silence ends its step; the next command after it is the step. */
    public function test_a_silence_close_ends_the_step_and_the_next_command_is_the_new_one(): void
    {
        $this->deliverAndFold([$this->prompt(), $this->toolStart($a = $this->ulid(), 'Read'), $this->toolEnd($a, 'Read'), $this->turnEnd()]);
        $this->deliverAndFold([$this->sessionEnd('inferred_silence')]);
        $this->assertNull($this->step());

        $this->deliverAndFold([$this->toolStart($this->ulid())]);
        $this->assertSame('Bash', $this->step()['tool_name'] ?? null);
    }

    /** A turn of ten commands with a gap after each: there is a step at every instant after the first starts. */
    public function test_a_working_turn_has_a_step_at_every_instant_after_its_first_command(): void
    {
        $this->deliverAndFold([$this->prompt()]);
        $this->assertNull($this->step(), 'a prompt with no command yet has no step');

        foreach (range(1, 10) as $i) {
            $call = $this->ulid();
            $this->deliverAndFold([$this->toolStart($call, over: ['purpose' => "Step {$i}"])]);
            $this->assertSame(["Step {$i}", true], [$this->step()['purpose'], $this->step()['open']]);
            $this->deliverAndFold([$this->toolEnd($call)]);
            $this->assertSame(["Step {$i}", false], [$this->step()['purpose'], $this->step()['open']], "blank in the gap after step {$i}");
        }
    }

    // ── who writes the pointer ───────────────────────────────────────────────────────────────

    /** The state every seat is in when the column is added: no pointer, and no event on its way. */
    public function test_one_sweeper_pass_fills_a_null_pointer_with_no_new_event(): void
    {
        $this->deliverAndFold([$this->prompt(), $this->toolStart($this->ulid())]);
        $folded = $this->step();
        $this->assertNotNull($folded, 'the control');

        DB::table('seat_state')->where('seat_ref', $this->seatRef)->update(['step_call_ref' => null]);
        $this->assertNull($this->step());

        $this->sweep();
        $this->assertSame($folded, $this->step());
    }

    public function test_a_rebuild_reproduces_the_step(): void
    {
        $dispatch = $this->ulid();

        $this->deliverAndFold([
            $this->prompt(), $this->toolStart($a = $this->ulid(), 'Read'), $this->toolEnd($a, 'Read'), $this->turnEnd(),
            $this->sessionEnd('prompt_input_exit'), $this->sessionStart('resume'), $this->prompt(),
            $this->toolStart($own = $this->ulid(), 'Edit', ['descriptor' => 'Edit: ~/app/Sweep.php']), $this->toolEnd($own, 'Edit'),
            $this->toolStart($dispatch, 'Agent'),
            $this->toolStart($this->ulid(), 'Bash', ['agent_scope' => 'subagent', 'parent_call_id' => $dispatch]),
        ]);

        $folded = $this->step();
        $row = fn () => DB::table('calls')->where('id', $this->state()->step_call_ref)->value('call_id');
        $this->assertSame($own, $row(), 'the control: the newest main-agent call is the step');

        $this->advanceServerClock(300);
        $this->artisan('mezzanine:rebuild', ['--seat' => self::SEAT])->assertSuccessful();

        $this->assertSame($own, $row(), 'the rebuild named a different call');
        $this->assertSame($folded, $this->step());
    }

    // ── the other members ────────────────────────────────────────────────────────────────────

    public function test_asked_is_true_only_for_an_open_request_that_names_the_steps_call(): void
    {
        $other = $this->ulid();
        $step = $this->ulid();
        $request = function (?string $call): array {
            $id = $this->ulid();

            return [$id, $this->event('attention.request', [
                'request_id' => $id, 'source' => 'permission_request_hook',
                'notification_kind' => 'permission_required', 'call_id' => $call, 'open_calls' => 1,
            ])];
        };
        $resolve = fn (string $id): array => $this->event('attention.resolved', [
            'request_id' => $id, 'resolution' => 'denied', 'resolution_source' => 'permission_denied_hook', 'waited_ms' => 10,
        ]);

        $this->deliverAndFold([$this->prompt(), $this->toolStart($other), $this->toolStart($step)]);
        $this->assertFalse($this->step()['asked']);

        foreach (['no call' => null, 'another call' => $other] as $named => $call) {
            [$id, $event] = $request($call);
            $this->deliverAndFold([$event]);
            $this->assertNotNull($this->state()->open_attention_ref, "the control: a request naming {$named} is open");
            $this->assertFalse($this->step()['asked'], "a request naming {$named} marked the step as asked about");
            $this->deliverAndFold([$resolve($id)]);
        }

        [$id, $event] = $request($step);
        $this->deliverAndFold([$event]);
        $this->assertTrue($this->step()['asked']);

        $this->deliverAndFold([$resolve($id)]);
        $this->assertFalse($this->step()['asked'], 'a resolved request still marks the step');
    }

    public function test_file_is_the_last_segment_of_a_file_tools_descriptor(): void
    {
        $long = str_repeat('n', 65);

        $cases = [
            ['Read', 'Read: ~/…/Fold/Projector.php', false, 'Projector.php'],
            ['Write', 'Write: notes.md', false, 'notes.md'],
            ['Edit', 'Edit: C:\\src\\app\\Main.cs', false, 'Main.cs'],
            ['Read', 'Read: /srv/'.substr($long, 1), false, substr($long, 1)],
            ['Read', "Read: /srv/{$long}", false, null],
            ['Read', 'Read: /srv/‹redacted:blob›.php', false, null],
            ['Read', 'Read: ~/My Documents/quarterly repo…', true, null],
            ['Read', 'Read', false, null],
            ['Read', null, false, null],
            ['Bash', 'Bash: cat /srv/notes.md', false, null],
            ['Glob', 'Glob: src/*.php', false, null],
        ];

        $this->deliverAndFold([$this->prompt()]);

        foreach ($cases as [$tool, $descriptor, $truncated, $file]) {
            $this->deliverAndFold([$this->toolStart($this->ulid(), $tool, ['descriptor' => $descriptor, 'descriptor_truncated' => $truncated])]);
            $this->assertSame([$tool, $file], [$this->step()['tool_name'], $this->step()['file']], (string) $descriptor);
        }
    }

    // ── what the read costs ──────────────────────────────────────────────────────────────────

    /**
     * The recompute runs on every fold of a seat and for every seat on every sweeper pass, so what it
     * reads must be bounded by the calls since the newest turn opened and never by the seat's history. The
     * statement judged is the one the recompute ran, taken off the connection, on the case that reads
     * furthest: a long history, many sessions, and no eligible call since the turn opened.
     *
     * Naming the index is not enough: the same statement with the opening time as an inline subquery
     * also reads `ix_step` in order, and walks every call the seat has.
     */
    public function test_the_step_read_is_bounded_by_the_newest_turns_opening(): void
    {
        $this->deliverAndFold([$this->prompt()]);

        $old = fn (int $secondsBefore): string => Clock::fromMs($this->clockMs - $secondsBefore * 1000);
        $applied = ['applied_event_time' => $old(9000), 'applied_seq_epoch' => '01K3T0000A5N7M2X9V4B6D0FGH', 'applied_seq' => 1];

        DB::table('sessions')->insert(array_map(fn (int $i) => [
            'seat_ref' => $this->seatRef, 'session_id' => "past-{$i}", 'updated_at' => $old(0),
            'turn_started_at' => $old(8000 - $i), 'turn_opened_at' => $old(8000 - $i),
        ] + $applied, range(1, 150)));
        $sessions = DB::table('sessions')->where('seat_ref', $this->seatRef)->where('session_id', 'like', 'past-%')->pluck('id')->all();

        foreach (array_chunk(range(1, 5000), 1000) as $chunk) {
            DB::table('calls')->insert(array_map(fn (int $i) => [
                'seat_ref' => $this->seatRef, 'session_ref' => $sessions[$i % 150], 'call_id' => sprintf('%026d', $i),
                'tool_name' => 'Bash', 'agent_scope' => 'main', 'is_dispatch' => false,
                'opened_at' => $old(6000 - $i), 'opened_received_at' => $old(6000 - $i),
                'closed_at' => $old(6000 - $i), 'closed_received_at' => $old(6000 - $i),
            ] + $applied, $chunk));
        }

        $reads = [];
        DB::listen(function ($query) use (&$reads): void {
            if (str_contains($query->sql, 'agent_scope') && str_starts_with($query->sql, 'select')) {
                $reads[] = [$query->sql, $query->bindings];
            }
        });
        $this->sweep();
        $this->assertCount(1, $reads, "the sweeper pass did not run exactly one step read for the fleet's one seat");
        [$sql, $bindings] = $reads[0];
        $this->assertNull($this->step(), 'the control: no call is eligible since the turn opened');

        $plan = collect(DB::select("EXPLAIN {$sql}", $bindings))->firstWhere('table', 'calls');
        $this->assertSame('ix_step', $plan->key);
        $this->assertStringNotContainsString('filesort', (string) $plan->Extra);
        // `seat_ref` INT is 4 bytes and a nullable DATETIME(3) is 8: both columns bound the range.
        $this->assertSame('12', (string) $plan->key_len, 'the opening time does not bound the index range');

        $rowsRead = fn (): int => (int) collect(DB::select("SHOW SESSION STATUS WHERE Variable_name IN ('Handler_read_next', 'Handler_read_prev')"))->sum('Value');
        $before = $rowsRead();
        $this->assertSame([], DB::select($sql, $bindings));
        $this->assertLessThan(10, $rowsRead() - $before, 'the read walked calls older than the newest turn');
    }
}
