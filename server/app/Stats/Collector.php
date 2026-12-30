<?php

namespace App\Stats;

use App\Fold\Clock;
use App\Fold\Derivation;
use App\Fold\Projector;
use App\Ingest\KindRegistry;
use App\Ingest\Wire;
use Illuminate\Support\Facades\DB;

/**
 * What each agent did in each five-minute bucket of one stretch of time, from the rows the ingest, the
 * fold and the sweep already wrote (`docs/design/plan-16028-stats.md §§ 4.2–4.4, 5.2`).
 *
 * A figure is what the dashboard showed at the time, on the server's clock: an event counts when it was
 * received, a state lasts from one transition to the next, a helper runs while the floor had it. So a
 * bucket is final once time has passed it, and a scheduled run, a first fill and a repair of one stretch
 * compute the same rows.
 *
 * ⛔ IT READS ROWS INTO PHP AND WRITES THEM IN A LATER STATEMENT. An `INSERT … SELECT` over `events` or
 * `calls` would lock the rows it reads, which the ingest and the fold write.
 */
final class Collector
{
    public const BUCKET_MS = 300_000;

    public const HOUR_MS = 3_600_000;

    /**
     * How far before a stretch its sources reach: the early close (`offline_quiesce`) of a helper whose
     * ceiling is still to come when the stretch starts. The sweep writes that close after the helper's last
     * command, and a helper that has started another since is not bounded by it (`helpers()`), so outside a
     * rebuild (FLEET-STATE.md § 6.7) the ceiling is less than one dispatch ceiling after the close. A wait for
     * a person keeps that true: the sweep's hold writes a ceiling one hour ahead at most, and the end of a wait
     * leaves the ceiling of a helper the server let go where it is. The purge
     * keeps this much behind the collected position (`App\Sweep\Purge`).
     */
    public const LOOKBACK_MS = Projector::ORPHAN_DISPATCH_MS;

    /** The rendered states of an agent that is there. Every other one is away. */
    private const PRESENT = ['working', 'idle', 'blocked', 'stalled', 'unknown', 'catching_up'];

    /** The rendered states with a time column of their own. */
    private const NAMED = ['working', 'idle', 'blocked', 'stalled'];

    /** Every `attention.resolved` resolution that is a person's answer. */
    private const ANSWERED = ['granted', 'denied', 'human_input'];

    /** Kind => the column that counts it, for the kinds that count whatever they carry. */
    private const COUNTED = [
        'turn.start' => 'turns',
        'tool.start' => 'tool_calls',
        'attention.request' => 'asks',
        'compaction.start' => 'compactions',
        'session.start' => 'sessions_started',
        'subagent.spawn' => 'helpers_started',
    ];

    /** An event sent this long after it happened was delayed. */
    private const LATE_AFTER_S = 300;

    /**
     * The non-zero rows of `[$fromMs, $toMs)`, both on a bucket boundary.
     */
    public function collect(int $fromMs, int $toMs): Stretch
    {
        $stretch = new Stretch;

        $this->countEvents($stretch, $fromMs, $toMs);

        $helpers = $this->helpers($fromMs, $toMs);

        foreach ($this->reportingSpans($fromMs, $toMs) as $seatRef => $reporting) {
            $present = Spans::common($this->states($seatRef, $fromMs, $toMs), $reporting);

            foreach ($present as [$from, $to, $state]) {
                foreach (Spans::byBucket($from, $to, self::BUCKET_MS) as $bucket => $ms) {
                    $stretch->add($bucket, $seatRef, 'seen_ms', $ms);

                    if (in_array($state, self::NAMED, true)) {
                        $stretch->add($bucket, $seatRef, $state.'_ms', $ms);
                    }
                }
            }

            $there = Spans::merged($present);

            foreach ($helpers[$seatRef] ?? [] as [$from, $to, $type]) {
                foreach (Spans::common([[$from, $to]], $there) as [$a, $b]) {
                    foreach (Spans::byBucket($a, $b, self::BUCKET_MS) as $bucket => $ms) {
                        $stretch->add($bucket, $seatRef, 'helper_ms', $ms);

                        if ($type !== null) {
                            $stretch->addLabel($bucket, $seatRef, 'helper_type', $type, ms: $ms);
                        }
                    }
                }
            }
        }

        // These labels are whatever the agent's reporter sends, and the hourly rows are kept for good: without
        // this, one agent's token sending a new label with every event adds about 20,000 rows an hour. It comes
        // last because a helper that started before the stretch brings its label with its time.
        foreach (['model', 'helper_type'] as $dim) {
            $stretch->capLabels($dim, $this->heldLabels($dim, $fromMs, $toMs));
        }

        return $stretch;
    }

    private function countEvents(Stretch $stretch, int $fromMs, int $toMs): void
    {
        foreach ($this->eventGroups($fromMs, $toMs) as $row) {
            $bucket = $fromMs + (int) $row->bucket * self::BUCKET_MS;
            $seatRef = (int) $row->seat_ref;
            $n = (int) $row->n;
            $label = $row->label;

            $stretch->add($bucket, $seatRef, 'late_events', (int) $row->late);

            if (isset(self::COUNTED[$row->kind])) {
                $stretch->add($bucket, $seatRef, self::COUNTED[$row->kind], $n);
            }

            if ($row->kind === 'turn.end' && $label !== null) {
                $stretch->add($bucket, $seatRef, 'turns_errored', $n);

                if (in_array($label, KindRegistry::KINDS['turn.end']['enums']['api_error_type']['members'], true)) {
                    $stretch->addLabel($bucket, $seatRef, 'error', $label, n: $n);
                }
            } elseif ($row->kind === 'tool.end' && $label === 'failed') {
                $stretch->add($bucket, $seatRef, 'tool_calls_failed', $n);
            } elseif ($row->kind === 'attention.resolved' && in_array($label, self::ANSWERED, true)) {
                $stretch->add($bucket, $seatRef, 'asks_answered', $n);
                $stretch->add($bucket, $seatRef, 'ask_wait_ms', (int) $row->waited_ms);
            } elseif ($row->kind === 'subagent.spawn' && Wire::conforms($label, Wire::SUBAGENT_TYPE)) {
                $stretch->addLabel($bucket, $seatRef, 'helper_type', $label, n: $n);
            } elseif ($row->kind === 'context.sample') {
                // The key compares a label without its trailing spaces, so one that differs only there is the same.
                $model = rtrim((string) $label, ' ');

                if ($model !== '') {
                    $stretch->addLabel($bucket, $seatRef, 'model', $model, n: $n);
                }
            }
        }
    }

    /**
     * The labels of `$dim` stored in the hours the stretch touches, outside the stretch itself.
     *
     * @return array<int, array<int, array<string, true>>> hour start => seat_ref => labels
     */
    private function heldLabels(string $dim, int $fromMs, int $toMs): array
    {
        $hour = self::HOUR_MS;
        $held = [];

        foreach ([[$fromMs - $fromMs % $hour, $fromMs], [$toMs, $toMs + ($hour - $toMs % $hour) % $hour]] as [$from, $to]) {
            foreach (DB::table('stats_dim_5m')->where('dim', $dim)->where('label', '!=', Stretch::OTHER)
                ->where('bucket_start', '>=', StatsJob::at($from))->where('bucket_start', '<', StatsJob::at($to))
                ->distinct()->get(['seat_ref', 'label']) as $row) {
                $held[$from - $from % $hour][(int) $row->seat_ref][$row->label] = true;
            }
        }

        return $held;
    }

    /**
     * How many events each agent sent of each kind and label, by bucket of the stretch.
     *
     * @return list<object{seat_ref: int, bucket: int, kind: string, label: string|null, n: int, waited_ms: int, late: int}>
     */
    private function eventGroups(int $fromMs, int $toMs): array
    {
        // `label` is the one member of `data` each kind is told apart by, grouped as `stats_dim_5m` compares
        // its key. A wait is taken only where it is a whole number of at most ten digits (115 days): the
        // ingest does not check the member, and one the column could not hold would fail every run here.
        return DB::select(sprintf(<<<'SQL'
            SELECT e.seat_ref,
                   TIMESTAMPDIFF(MICROSECOND, ?, e.received_at) DIV %d AS bucket,
                   e.kind,
                   CASE e.kind
                       WHEN 'turn.end' THEN IF(JSON_VALUE(e.data, '$.end_reason') = 'api_error',
                                               COALESCE(JSON_VALUE(e.data, '$.api_error_type'), ''), NULL)
                       WHEN 'tool.end' THEN JSON_VALUE(e.data, '$.outcome')
                       WHEN 'attention.resolved' THEN JSON_VALUE(e.data, '$.resolution')
                       WHEN 'context.sample' THEN JSON_VALUE(e.data, '$.model_label')
                       WHEN 'subagent.spawn' THEN JSON_VALUE(e.data, '$.subagent_type')
                   END COLLATE utf8mb4_bin AS label,
                   COUNT(*) AS n,
                   SUM(CASE WHEN e.kind = 'attention.resolved' AND JSON_VALUE(e.data, '$.waited_ms') REGEXP '^[0-9]{1,10}$'
                            THEN CAST(JSON_VALUE(e.data, '$.waited_ms') AS UNSIGNED) ELSE 0 END) AS waited_ms,
                   SUM(b.sent_at > e.event_time + INTERVAL %d SECOND) AS late
            FROM events e JOIN batches b ON b.id = e.batch_ref
            WHERE e.received_at >= ? AND e.received_at < ?
            GROUP BY e.seat_ref, bucket, e.kind, label
            SQL, self::BUCKET_MS * 1000, self::LATE_AFTER_S), [Clock::fromMs($fromMs), Clock::fromMs($fromMs), Clock::fromMs($toMs)]);
    }

    /**
     * When each agent's reports were arriving: the `STALE_AFTER_S` after each batch, which is when the
     * floor itself turns a silent agent to *gone quiet*. While this server was down no sweep recorded that,
     * and without this condition an outage would read as hours of whatever each agent was last doing.
     *
     * @return array<int, list<array{int, int}>> seat_ref => spans
     */
    private function reportingSpans(int $fromMs, int $toMs): array
    {
        $length = Derivation::STALE_AFTER_S * 1000;
        $arrivals = [];

        foreach (DB::table('batches')
            ->where('received_at', '>', Clock::fromMs($fromMs - $length))
            ->where('received_at', '<', Clock::fromMs($toMs))
            ->orderBy('received_at')
            ->get(['seat_ref', 'received_at']) as $batch) {
            $arrivals[(int) $batch->seat_ref][] = Clock::toMs($batch->received_at);
        }

        return array_map(fn (array $at): array => Spans::following($at, $length), $arrivals);
    }

    /**
     * The present states of one agent through the stretch, in order.
     *
     * @return list<array{int, int, string}>
     */
    private function states(int $seatRef, int $fromMs, int $toMs): array
    {
        $rows = DB::table('seat_state_transitions')->where('seat_ref', $seatRef);
        $from = Clock::fromMs($fromMs);

        $before = (clone $rows)->where('at', '<', $from)->orderByDesc('at')->orderByDesc('id')->value('to_render_state');

        if ($before !== null) {
            $state = $before;
        } else {
            // Nothing earlier is held. The next row says what the agent was until then, and is null on the
            // row a rebuild writes; with no row at all the agent has not changed state in all that time.
            $next = (clone $rows)->where('at', '>=', $from)->orderBy('at')->orderBy('id')->first(['from_render_state']);
            $state = $next === null
                ? DB::table('seat_state')->where('seat_ref', $seatRef)->value('render_state')
                : $next->from_render_state;
        }

        $changes = $rows->where('at', '>=', $from)->where('at', '<', Clock::fromMs($toMs))
            ->orderBy('at')->orderBy('id')->get(['at', 'to_render_state']);

        $spans = [];
        $since = $fromMs;

        foreach ([...$changes, (object) ['at' => Clock::fromMs($toMs), 'to_render_state' => null]] as $change) {
            $at = Clock::toMs($change->at);

            if ($at > $since && in_array($state, self::PRESENT, true)) {
                $spans[] = [$since, $at, $state];
            }

            $since = $at;
            $state = $change->to_render_state;
        }

        return $spans;
    }

    /**
     * When the floor had each helper: from its call's open to when it last left, less each absence it came back
     * from. It left at the earliest of its close, its ceiling, and its agent's first early close
     * (`offline_quiesce`) after it was last put on the floor. The ceiling and the early close are asked for
     * beside the close because a stop that arrives later moves `closed_received_at` past them, and the floor
     * had already dropped the helper by then.
     *
     * @return array<int, list<array{int, int, string|null}>> seat_ref => [from, to, type]
     */
    private function helpers(int $fromMs, int $toMs): array
    {
        $from = Clock::fromMs($fromMs);

        // A call whose open was never received has neither `opened_received_at` nor `orphan_due_at`: the
        // comparisons leave it out, and it was never on the floor. Every open writes both.
        $calls = DB::table('calls')->where('is_dispatch', true)
            ->where(fn ($q) => $q->whereNull('closed_received_at')->orWhere('closed_received_at', '>', $from))
            ->where('orphan_due_at', '>', $from)
            ->where('opened_received_at', '<', Clock::fromMs($toMs))
            ->get(['seat_ref', 'call_id', 'subagent_type', 'opened_received_at', 'closed_received_at', 'orphan_due_at']);

        if ($calls->isEmpty()) {
            return [];
        }

        $quiesced = DB::table('seat_state_transitions')->where('cause', 'offline_quiesce')
            ->where('at', '>=', $calls->min('opened_received_at'))->where('at', '<', Clock::fromMs($toMs))
            ->orderBy('at')->get(['seat_ref', 'at'])->groupBy('seat_ref');

        $returns = DB::table('helper_returns')
            ->where('returned_at', '>', $calls->min('opened_received_at'))->where('left_at', '<', Clock::fromMs($toMs))
            ->orderBy('returned_at')->get()->groupBy(['seat_ref', 'call_id']);

        $helpers = [];

        foreach ($calls as $call) {
            $absences = $returns->get($call->seat_ref)?->get($call->call_id) ?? collect();
            $since = $absences->last()->returned_at ?? $call->opened_received_at;
            $early = $quiesced->get($call->seat_ref)?->first(fn (object $row): bool => $row->at >= $since);

            // An open call has no close, and most calls no early close: a null is not a time.
            $left = min(
                Clock::toMs($call->orphan_due_at),
                Clock::toMs($call->closed_received_at) ?? PHP_INT_MAX,
                Clock::toMs($early?->at) ?? PHP_INT_MAX,
            );

            $away = $absences->map(fn (object $row): array => [Clock::toMs($row->left_at), Clock::toMs($row->returned_at)])->all();

            foreach (Spans::less(Clock::toMs($call->opened_received_at), min($left, $toMs), $away) as [$there, $gone]) {
                $helpers[(int) $call->seat_ref][] = [$there, $gone, $call->subagent_type];
            }
        }

        return $helpers;
    }
}
