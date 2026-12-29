<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * `docs/design/FLOOR.md § 2.2`: the stream and the snapshot are requested in parallel, so the server can
 * answer a snapshot, commit a change, and only then read the stream's cursor. The change is then on no
 * stream and in no snapshot already asked for. The read issued behind the stream's first message finds it.
 *
 * Every run in `fx-live-read` is that order. Its `final` is the seat as the server holds it after the change.
 */
class TheClientReadsAgainBehindALiveStreamTest extends TestCase
{
    use DrivesTheFleetClientModule;

    /** The runs whose change only the read behind the stream carries. */
    private const LOST_WITHOUT_IT = ['live_read_connect', 'live_read_reconnect', 'live_read_lobby', 'live_read_refused', 'live_read_store_down'];

    public function test_a_change_committed_before_the_cursor_was_read_is_not_lost(): void
    {
        $unread = $this->plantedClientWith(FleetClientPlants::NOLIVEREAD);

        foreach (self::LOST_WITHOUT_IT as $run) {
            $result = $this->replay($run);

            $this->assertSame($this->fixture($run)['final'], $this->finalSeats($result), "[{$run}] the change was lost");
            $this->assertSame(5501, $this->finalSeats($this->replay($run, $unread))['aimla-layout']['state_version'],
                "[{$run}] the control did not bite: with no read behind the stream the change still arrived");
        }
    }

    /** `building.layout` and `room.map` have no version gap to reveal a lost one, and no snapshot carries either. */
    public function test_a_layout_and_a_map_that_changed_before_the_cursor_was_read_are_fetched(): void
    {
        $unread = $this->mutatedModules(['../floor/floor-screen.js', "            this.#building.fetchLayout();\n", '']);

        foreach (['live_read_connect', 'live_read_reconnect'] as $run) {
            $this->assertSame(['Floor 8', 2], $this->floorAndMaps($this->replay($run)), "[{$run}] the layout or the map was lost");
            $this->assertSame(['Floor 7', 1], $this->floorAndMaps($this->replay($run, $unread)), "[{$run}] the control did not bite");
        }

        $asked = $this->mutatedModules(['../lobby/lobby-screen.js', "            this.#layoutAsked = false;\n", '']);
        $plaque = fn (array $result): string => end($result['lobby_renders'])['frame']['summary']['floors'][0]['name'];

        $this->assertSame('Floor 8', $plaque($this->replay('live_read_lobby')), 'the lobby kept a layout older than its stream');
        $this->assertSame('Floor 7', $plaque($this->replay('live_read_lobby', $asked)), 'the lobby control did not bite');
    }

    /** One read paints and one closes the window, on a load; a re-opened stream is the recovery's poll and one more. */
    public function test_each_live_stream_costs_one_snapshot_read(): void
    {
        $this->assertCount(2, $this->snapshotRequests($this->replay('live_read_connect')));
        $this->assertCount(4, $this->snapshotRequests($this->replay('live_read_reconnect')));
    }

    /** A read already in flight may have been answered before the cursor was read: joining it closes nothing. */
    public function test_the_read_behind_the_stream_is_a_new_one(): void
    {
        $joined = $this->replay('live_read_connect', $this->plantedClientWith(FleetClientPlants::JOINEDREAD));

        $this->assertSame(5501, $this->finalSeats($joined)['aimla-layout']['state_version'],
            'the joined read carried the change, so this run cannot tell a new read from a joined one');
    }

    /** The older of two overlapping reads neither puts a removed seat back nor reports a failure the newer one overtook. */
    public function test_an_older_answer_changes_nothing_after_a_newer_one(): void
    {
        $overlap = $this->replay('live_read_overlap');

        $this->assertSame($this->fixture('live_read_overlap')['final'], $this->finalSeats($overlap));
        $this->assertArrayHasKey('aimla-gone',
            $this->finalSeats($this->replay('live_read_overlap', $this->plantedClientWith(FleetClientPlants::OLDERAPPLIED))),
            'the control did not bite: the older answer was applied and the removed seat stayed away');

        $failed = $this->replay('live_read_late_failure');

        $this->assertSame($this->fixture('live_read_late_failure')['final'], $this->finalSeats($failed));
        $this->assertSame('live', $failed['final']['phase']);
        $this->assertNull($failed['final']['failure']['statement']);
        $this->assertCount(1, $failed['streams'], 'a late failure closed a healthy stream');

        $late = $this->replay('live_read_late_failure', $this->plantedClientWith(FleetClientPlants::OLDERFAILS), [], true);

        $this->assertCount(2, $late['streams'], 'the control did not bite: the late failure was acted on and the stream stayed');
    }

    /** A seat retired between the two reads goes with the newer one, though both were out when the older one listed it. */
    public function test_a_seat_only_the_older_read_listed_is_removed_by_the_newer_one(): void
    {
        $this->assertSame($this->fixture('live_read_retired')['final'], $this->finalSeats($this->replay('live_read_retired')));

        $undated = $this->mutatedModules(['fleet-client.js', "'snapshot', body.server_time, issued);", "'snapshot', body.server_time);"]);

        $this->assertArrayHasKey('aimla-gone', $this->finalSeats($this->replay('live_read_retired', $undated)),
            'the control did not bite: a seat dated by the newest read issued was still removed');
    }

    /** @return array{string, int} the drawn floor's name, and how many times its room's map was fetched */
    private function floorAndMaps(array $result): array
    {
        return [
            end($result['floor_renders'])['frame']['floor']['name'],
            count(array_keys($result['final']['requests'], '/api/building/rooms/aimla/map', true)),
        ];
    }
}
