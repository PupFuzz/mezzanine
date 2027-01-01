<?php

namespace Tests\Support;

use App\Fold\Clock;
use Illuminate\Support\Carbon;

/**
 * A seat with helpers that waits for a person, driven by the time of day: `at()` runs the clock to a time, with a
 * heartbeat, the fold and the sweep on every whole minute, and `send()` stamps events with the moment it is.
 * The sequences two test classes run are here too. For a `Tests\Feature\Sweep\SweepTestCase`.
 */
trait DrivesAWait
{
    use DrivesAHelper;

    /** A second terminal's session. */
    protected const SECOND = 'b8e3d029-5c11-4f88-9a0d-3e72d5c9b024';

    /** How far the seat's clock runs ahead of the server's. */
    private int $aheadMs = 0;

    /** What the seat's heartbeats say of its `enabled` switch. */
    private bool $reports = true;

    /** Runs after the sweep of every minute `at()` drives. */
    private ?\Closure $eachMinute = null;

    // ── driving ──────────────────────────────────────────────────────────────────────────────

    /** Run the clock to `$time`, the whole minute it falls on included. A time without a date is of the day it is. */
    private function at(string $time, int $everyMinutes = 1): void
    {
        $end = Clock::toMs((strlen($time) > 8 ? $time : now()->format('Y-m-d').' '.$time).'.000');
        $step = $everyMinutes * 60_000;

        for ($minute = (intdiv($this->nowMs(), $step) + 1) * $step; $minute <= $end; $minute += $step) {
            $this->clocksTo($minute);
            $this->deliverAndFoldNow([$this->beat()]);
            $this->sweep();
            $this->eachMinute === null || ($this->eachMinute)();
        }

        $this->clocksTo($end);
    }

    private function clocksTo(int $ms): void
    {
        Carbon::setTestNow(Carbon::createFromTimestampMs($ms, 'UTC'));
        $this->clockMs = $ms + $this->aheadMs - 60_000;   // `heartbeats()` adds the minute
    }

    /** @return array<string, mixed> */
    private function beat(): array
    {
        return array_replace_recursive($this->heartbeats(1)[0], ['data' => ['enabled' => $this->reports]]);
    }

    /** Contact comes back at `$time`, with this heartbeat, folded seven seconds later. */
    private function backInContact(string $time): void
    {
        $at = Clock::toMs(now()->format('Y-m-d').' '.$time.'.000');
        $this->clocksTo($at);
        $this->deliver([$this->beat()], age: false);
        $this->clocksTo($at + 7_000);
        $this->fold();
    }

    /** @param  array<string, mixed>  ...$events */
    private function send(array ...$events): void
    {
        $now = $this->wireTime($this->nowMs() + $this->aheadMs);
        $this->deliverAndFoldNow(array_map(fn (array $event): array => ['event_time' => $now] + $event, $events));
    }

    /** A dispatch and its spawn: a helper that has started nothing. */
    private function launch(?string $sessionId = null): string
    {
        $helper = $this->ulid();
        $this->send($this->toolStart($helper, 'Agent', sessionId: $sessionId), $this->spawn($helper, sessionId: $sessionId));

        return $helper;
    }

    /** The start of a command: `$helper`'s, or the main agent's own. */
    private function start(?string $helper, ?string $sessionId = null): string
    {
        $command = $this->ulid();
        $this->send($this->toolStart($command, 'Bash', ['agent_scope' => $helper === null ? 'main' : 'subagent', 'parent_call_id' => $helper], $sessionId));

        return $command;
    }

    private function ask(?string $sessionId = null): string
    {
        $request = $this->ulid();
        $this->send($this->event('attention.request', [
            'request_id' => $request, 'source' => 'notification_hook', 'notification_kind' => 'permission_required', 'call_id' => null,
        ], $sessionId));

        return $request;
    }

    /** @return array<string, mixed> */
    private function resolution(string $request, string $resolution = 'granted', ?string $sessionId = null): array
    {
        return $this->event('attention.resolved', [
            'request_id' => $request, 'resolution' => $resolution, 'resolution_source' => 'call_close', 'waited_ms' => 1000,
        ], $sessionId);
    }

    /** A person answers and the command the request was about finishes. */
    private function answer(string $request, string $command, ?string $sessionId = null): void
    {
        $this->send($this->toolEnd($command, sessionId: $sessionId), $this->resolution($request, sessionId: $sessionId));
    }

    /**
     * A command of `$helper`'s starts six seconds before `$time`, and its request opens then.
     *
     * @return array{string, string} the request and the command
     */
    private function askAt(string $time, ?string $helper, ?string $sessionId = null): array
    {
        $ask = Carbon::parse(strlen($time) > 8 ? $time : now()->format('Y-m-d').' '.$time, 'UTC');
        $this->at($ask->copy()->subSeconds(6)->format('Y-m-d H:i:s'));
        $command = $this->start($helper, $sessionId);
        $this->at($ask->format('Y-m-d H:i:s'));

        return [$this->ask($sessionId), $command];
    }

    // ── sequences ────────────────────────────────────────────────────────────────────────────

    /** Six hours of a helper's wait, then its commands, then its stop at 19:10. Launched at 12:00. */
    private function aLongWaitThenWork(): string
    {
        $helper = $this->launch();
        [$request, $command] = $this->askAt('12:06:00', $helper);
        $this->at('18:06:30');
        $this->answer($request, $command);

        foreach (['18:20:00', '18:50:00'] as $time) {
            $this->at($time);
            $this->start($helper);
        }

        $this->at('19:10:00');
        $this->send(...$this->stopHelper($helper));

        return $helper;
    }

    /** Six hours of a helper's wait, ended at 18:06:30 by the terminal closing: its reap, then the session's end. */
    private function aLongWaitEndedByTheTerminal(): string
    {
        $helper = $this->launch();
        $this->askAt('12:06:00', $helper);
        $this->at('18:06:30');
        $this->send(...$this->reap($helper, 'reap_session_boundary', 'session_ended'));
        $this->send($this->sessionEnd('logout'));

        return $helper;
    }

    /** A helper and the main agent each with a command open at the ask; the helper stops at 18:06:30, and the request ends at 18:10. */
    private function aLongWaitThatOutlastsItsHelper(): string
    {
        $helper = $this->launch();
        $own = $this->start(null);
        [$request] = $this->askAt('12:06:00', $helper);
        $this->at('18:06:30');
        $this->send(...$this->stopHelper($helper));
        $this->at('18:10:00');
        $this->answer($request, $own);

        return $helper;
    }

    /**
     * A helper launched on Friday at 16:30 asks at 17:00 and dies with its terminal; a new session starts on
     * Monday at 09:00 and asks at 09:30, with a silent helper of its own launched at 09:20 if `$another`.
     *
     * @return array{string, string|null, string, string} the dead helper, the new one, the open request and its command
     */
    private function aHelperThatDiedOnFriday(bool $another): array
    {
        $this->clocksTo(Clock::toMs('2026-08-28 16:30:00.000'));
        $dead = $this->launch();
        $this->askAt('17:00:00', $dead);
        $this->at('18:00:00');
        // Four minutes apart, the agent is still in contact, and a hold is an hour.
        $this->at('2026-08-31 08:00:00', everyMinutes: 4);
        $this->at('09:00:00');
        $this->send($this->sessionStart('startup', self::SECOND));
        $new = null;

        if ($another) {
            $this->at('09:20:00');
            $new = $this->launch(self::SECOND);
        }

        return [$dead, $new, ...$this->askAt('09:30:00', null, self::SECOND)];
    }

    /**
     * One helper asks at 14:00 and is answered at `$answered`, and stops at `$stops`. Another's command starts at
     * `$starts`, during that wait, and needs a person at `$asks`, with nothing started since.
     *
     * @return array{string, string, string} the other helper, its command and the second request
     */
    private function aCommandAcrossTheEndOfAWait(string $starts, string $answered, string $stops, string $asks): array
    {
        $this->at('13:50:00');
        [$first, $helper] = [$this->launch(), $this->launch()];
        [$request, $its] = $this->askAt('14:00:00', $first);
        $this->at($starts);
        $command = $this->start($helper);
        $this->at($answered);
        $this->answer($request, $its);

        $then = [$stops => fn () => $this->send(...$this->stopHelper($first)), $asks => function () use (&$request): void {
            $request = $this->ask();
        }];
        ksort($then);

        foreach ($then as $time => $happens) {
            $this->at($time);
            $happens();
        }

        return [$helper, $command, $request];
    }

    // ── reading ──────────────────────────────────────────────────────────────────────────────

    private function closedBy(string $call): ?string
    {
        $row = $this->dispatch($call);

        return $row->closed_at === null ? null : $row->close_source;
    }

    private function assertOpen(string ...$calls): void
    {
        foreach ($calls as $call) {
            $this->assertNull($this->closedBy($call), 'at '.now());
        }
    }

    /** The day and time of a helper's ceiling. */
    private function ceiling(string $helper): string
    {
        return substr($this->dispatch($helper)->orphan_due_at, 8);
    }

    private function rebuild(): void
    {
        $this->artisan('mezzanine:rebuild', ['--seat' => self::SEAT])->assertSuccessful();
    }
}
