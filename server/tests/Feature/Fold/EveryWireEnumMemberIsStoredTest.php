<?php

namespace Tests\Feature\Fold;

use App\Ingest\KindRegistry;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * Every member the ingest accepts reaches its column as itself, for each enum field the fold stores.
 *
 * `EventSchemaDriftTest` holds `KindRegistry` to the document; this holds the fold and the store to
 * `KindRegistry`. A member the fold does not accept is stored as `null` and counted nowhere, and one
 * the column lacks is a write MariaDB refuses, which quarantines the event.
 *
 * Two members equal their column's own default (`post_tool_use`, `working`), so for those this
 * cannot tell a stored value from an absent one.
 */
class EveryWireEnumMemberIsStoredTest extends FoldTestCase
{
    /** Where the fold stores each enum field. */
    private const COLUMNS = [
        'session.start.source' => ['sessions', 'start_source'],
        'session.end.end_reason' => ['sessions', 'end_reason'],
        'turn.end.end_reason' => ['sessions', 'last_turn_end_reason'],
        'turn.end.api_error_type' => ['sessions', 'api_error_type'],
        'tool.start.agent_scope' => ['calls', 'agent_scope'],
        'tool.end.outcome' => ['calls', 'outcome'],
        'tool.end.abort_reason' => ['calls', 'abort_reason'],
        'tool.end.duration_source' => ['calls', 'duration_source'],
        'tool.end.close_source' => ['calls', 'close_source'],
        'tool.end.match' => ['calls', 'match_kind'],
        'subagent.stop.outcome' => ['calls', 'outcome'],
        'subagent.stop.abort_reason' => ['calls', 'abort_reason'],
        'subagent.stop.close_source' => ['calls', 'close_source'],
        'subagent.activity.activity_state' => ['calls', 'activity_state'],
        'context.sample.used_pct_source' => ['seat_state', 'context_source'],
        'attention.request.source' => ['attention_requests', 'source'],
        'attention.request.notification_kind' => ['attention_requests', 'notification_kind'],
        'attention.resolved.resolution' => ['attention_requests', 'resolution'],
        'attention.resolved.resolution_source' => ['attention_requests', 'resolution_source'],
        'reporter.heartbeat.protocol_agent_name_check' => ['seat_state', 'protocol_agent_name_check'],
        'reporter.heartbeat.roundtable_agent_name_check' => ['seat_state', 'roundtable_agent_name_check'],
    ];

    /** The enum fields the fold stores in no column: they stay in `events.data`. */
    private const NOT_STORED = [
        'compaction.start.trigger', 'compaction.end.close_source', 'context.sample.sample_reason',
    ];

    /** @return array<string, array{string, string, list<string>}> every single-valued enum field on the wire */
    private static function wireEnums(): array
    {
        $fields = [];

        foreach (KindRegistry::KINDS as $kind => $spec) {
            foreach ($spec['enums'] as $field => $enum) {
                if (! $enum['array']) {
                    $fields["{$kind}.{$field}"] = [$kind, $field, $enum['members']];
                }
            }
        }

        return $fields;
    }

    /** @return array<string, array{string, string, list<string>}> */
    public static function storedEnums(): array
    {
        return array_diff_key(self::wireEnums(), array_flip(self::NOT_STORED));
    }

    public function test_every_enum_field_on_the_wire_is_classified_here(): void
    {
        $this->assertEqualsCanonicalizing(
            array_keys(self::wireEnums()),
            [...array_keys(self::COLUMNS), ...self::NOT_STORED],
        );
    }

    /** @param  list<string>  $members */
    #[DataProvider('storedEnums')]
    public function test_every_member_is_stored_as_itself(string $kind, string $field, array $members): void
    {
        [$table, $column] = self::COLUMNS["{$kind}.{$field}"];
        $stored = [];

        foreach ($members as $member) {
            $this->deliver($this->eventsCarrying($kind, [$field => $member]));
            $this->fold();

            $stored[] = DB::table($table)->where('seat_ref', $this->seatRef)
                ->orderByDesc($table === 'seat_state' ? 'seat_ref' : 'id')->value($column);
        }

        $this->assertSame($members, $stored, "{$table}.{$column} does not hold every member of {$kind}.{$field}");
    }

    /**
     * One event of `$kind` on a session, call and request of its own, after whatever must precede it.
     *
     * @param  array<string, string>  $data
     * @return list<array<string, mixed>>
     */
    private function eventsCarrying(string $kind, array $data): array
    {
        $session = (string) Str::uuid();
        $call = ['call_id' => $this->ulid()];
        $request = ['request_id' => $this->ulid()];
        $asks = ['source' => 'notification_hook', 'notification_kind' => 'permission_required'];

        $before = match ($kind) {
            'subagent.activity' => [$this->event('tool.start', $call + ['tool_name' => 'Agent'], $session)],
            'attention.resolved' => [$this->event('attention.request', $request + $asks, $session)],
            default => [],
        };

        $data += match ($kind) {
            'turn.end' => ['end_reason' => 'api_error'],
            'tool.start', 'tool.end' => $call + ['tool_name' => 'Bash'],
            'subagent.stop', 'subagent.activity' => $call,
            'attention.request' => $request + $asks,
            'attention.resolved' => $request,
            default => [],
        };

        return [...$before, $this->event($kind, $data, $session)];
    }
}
