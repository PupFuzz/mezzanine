<?php

namespace Tests\Feature\Fold;

use App\Fold\Fold;
use App\Fold\FoldEvent;
use App\Fold\Projector;
use App\Fold\StateRecompute;
use Illuminate\Database\QueryException;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;

/**
 * § 6.5's poison-event rule: a quarantined event's cause reaches the server log once, naming the
 * event and the seat, and carrying nothing the event said.
 *
 * The event is a real one the store refuses, through the real projector: a `tool.start` with no
 * `tool_name`, whose `descriptor` is the private text. The projector's subclass here only keeps what
 * it raised, so the test can show that the exception's own message holds that text.
 */
class AQuarantineLogsItsCauseTest extends FoldTestCase
{
    private const PRIVATE_TEXT = 'private-descriptor-text';

    /** @var list<MessageLogged> */
    private array $logged = [];

    protected function setUp(): void
    {
        parent::setUp();

        Event::listen(MessageLogged::class, function (MessageLogged $m) {
            $this->logged[] = $m;
        });
    }

    public function test_a_quarantined_event_logs_its_cause_once_and_none_of_its_content(): void
    {
        $projector = new class extends Projector
        {
            /** @var list<\Throwable> */
            public array $raised = [];

            public function apply(FoldEvent $e): void
            {
                try {
                    parent::apply($e);
                } catch (\Throwable $raised) {
                    $this->raised[] = $raised;

                    throw $raised;
                }
            }
        };

        $this->deliver([
            $this->event('turn.start', ['prompt_chars' => 20]),
            $this->event('tool.start', [
                'call_id' => $this->ulid(), 'descriptor' => self::PRIVATE_TEXT,
                'descriptor_truncated' => false, 'agent_scope' => 'main', 'parent_call_id' => null,
                'harness_call_ref' => null, 'open_calls_before' => 0,
            ]),
        ]);

        // More passes than the event needs: the cause is logged at the quarantine, not at each pass.
        for ($i = 0; $i < 3; $i++) {
            (new Fold($projector, new StateRecompute))->pass();
        }

        $this->assertSame(1, $this->counter('fold_error'));
        $this->assertCount(3, $projector->raised, 'the window and both one-event attempts were meant to raise');

        $this->assertCount(1, $this->logged);
        $this->assertSame('error', $this->logged[0]->level);

        $row = DB::table('events')->where('seat_ref', $this->seatRef)->where('kind', 'tool.start')->first();
        $context = $this->logged[0]->context;
        $at = $context['at'];
        unset($context['at']);

        $this->assertSame([
            'seat_ref' => $this->seatRef,
            'event_ref' => (int) $row->id,
            'event_id' => $row->event_id,
            'kind' => 'tool.start',
            'exception' => QueryException::class,
            'code' => $projector->raised[0]->getCode(),
            'driver_code' => $projector->raised[0]->errorInfo[1],
        ], $context);

        $this->assertIsInt($context['driver_code']);

        // The projector's own statement, not the framework file every store error is thrown from.
        $this->assertMatchesRegularExpression('#^app/Fold/Projector\.php:\d+$#', $at);

        // The exception's message holds the event's text and the connection's; the log holds neither.
        $message = $projector->raised[0]->getMessage();
        $database = (string) DB::connection()->getDatabaseName();
        $this->assertStringContainsString(self::PRIVATE_TEXT, $message);
        $this->assertStringContainsString($database, $message);

        $written = $this->logged[0]->message.json_encode($this->logged[0]->context);
        $this->assertStringNotContainsString(self::PRIVATE_TEXT, $written);
        $this->assertStringNotContainsString($database, $written);
    }

    public function test_an_event_that_lands_on_its_second_attempt_logs_nothing(): void
    {
        $projector = new class extends Projector
        {
            public int $raises = 0;

            public function apply(FoldEvent $e): void
            {
                if ($e->kind === 'tool.end' && $this->raises < 2) {
                    $this->raises++;

                    throw new \RuntimeException('planted: transient');
                }

                parent::apply($e);
            }
        };

        $this->deliver($this->cleanTurn());
        (new Fold($projector, new StateRecompute))->pass();

        $this->assertSame(2, $projector->raises);
        $this->assertFalse($this->behind());
        $this->assertSame(0, $this->counter('fold_error'));
        $this->assertSame([], $this->logged);
    }
}
