<?php

namespace Tests\Feature\Admin;

use App\Admin\ConsoleModules;
use App\Building\Layouts;
use App\Building\Rooms;
use App\Fleet\SeatRetirement;
use App\Fleet\SeatTokens;
use App\Floor\FloorMap;
use App\Floor\Floors;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Tests\Feature\Support\DrivesTheSeatTokensPage;
use Tests\TestCase;

/**
 * The console's landing page (`docs/design/plan-15935-practical-ux.md` § 11): one card per module, its count the
 * number of rows the page it opens lists as current, and at most one line that asks for action.
 *
 * Every count is read off the served card and compared with the rows the module's own page was given, over a store
 * holding a retired, revoked or unplaced row of each kind — so a card that counted those too would differ.
 */
class TheConsoleOverviewCountsWhatItsPagesListTest extends TestCase
{
    use DrivesTheSeatTokensPage;
    use RefreshDatabase;

    public function test_there_is_one_card_per_module_in_the_modules_order_and_each_is_one_link(): void
    {
        $this->confirmedOperator();
        $modules = ConsoleModules::all();
        $cards = $this->cards();

        $this->assertSame(array_column($modules, 'label'), array_keys($cards));

        foreach ($modules as $module) {
            $this->assertSame(route($module['route']), $cards[$module['label']]['href']);
            $this->assertStringContainsString($module['blurb'], $cards[$module['label']]['text']);
        }
    }

    public function test_the_users_card_counts_the_accounts_not_retired(): void
    {
        $this->confirmedOperator();
        User::factory()->observer()->create();
        User::factory()->create()->forceFill(['retired_at' => now(), 'retired_by' => 'ops', 'retired_reason' => 'left'])->save();

        $this->assertCard('Users', 2, null);
        $this->assertSame(2, $this->listed('admin.users.index', 'users')->whereNull('retired_at')->count());
    }

    public function test_the_floors_card_counts_the_floors_of_the_layout(): void
    {
        $this->confirmedOperator();
        $this->assertCard('Floors', 0, null);

        $this->fourRoomsAndTwoFloors();

        $this->assertCard('Floors', 2, null);
        $this->assertCount(2, $this->listed('admin.building.index', 'floors'));
    }

    public function test_the_room_maps_card_counts_the_live_rooms_with_a_map(): void
    {
        $this->confirmedOperator();
        $this->fourRoomsAndTwoFloors();

        foreach (['burrow', 'attic', 'gone'] as $room) {
            Floors::save($room, FloorMap::parse(FloorMapFixture::valid(8)), 'suite');
        }
        Rooms::retire('gone', 'suite');

        $this->assertCard('Room maps', 2, null);
        // The page keeps a retired room's map as a record, on no floor.
        $this->assertSame(2, $this->listed('admin.floors.index', 'rows')->where('authored', true)->whereNotNull('floor')->count());
    }

    public function test_the_building_layout_card_says_when_it_was_last_saved(): void
    {
        $this->confirmedOperator();
        $this->assertCard('Building layout', null, null);
        $this->assertStringNotContainsString('Last saved', $this->cards()['Building layout']['text']);

        $this->fourRoomsAndTwoFloors();

        $this->assertCard('Building layout', null, null);
        $this->assertMatchesRegularExpression('/Last saved \d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC$/', $this->cards()['Building layout']['text']);
    }

    public function test_the_rooms_card_counts_the_live_rooms_and_names_those_on_no_floor(): void
    {
        $this->confirmedOperator();
        $this->fourRoomsAndTwoFloors();
        Rooms::retire('gone', 'suite');

        $this->assertCard('Rooms', 3, '1 on no floor');
        $live = $this->listed('admin.rooms.index', 'rooms')->whereNull('retired_at');
        $this->assertCount(3, $live);
        $this->assertSame(['attic'], $live->whereNull('floor')->pluck('key')->all());

        Rooms::retire('attic', 'suite');
        $this->assertCard('Rooms', 2, null);
    }

    public function test_the_agents_card_counts_the_live_agents_and_names_those_needing_an_update(): void
    {
        $this->confirmedOperator();

        foreach (['fox', 'bun', 'frog', 'bear'] as $seat) {
            SeatTokens::issue($seat, 'suite');
        }
        app(SeatRetirement::class)->retire('bear', 'suite', 'left');

        $this->assertCard('Agents', 3, null);
        $this->assertCount(3, $this->listed('admin.agents.index', 'seats'));
        $this->assertSame([], $this->marked());

        // The retired one is behind as well, and is not asked for.
        $this->badge(['fox', 'bear'], ['update_required']);
        $this->badge(['bun'], ['clock_skew']);
        $this->assertCard('Agents', 3, '1 needs a reporter update');
        $this->assertSame(['fox'], $this->marked());

        $this->badge(['bun'], ['update_required']);
        $this->assertCard('Agents', 3, '2 need a reporter update');
        $this->assertSame(['bun', 'fox'], $this->marked());
    }

    public function test_the_agent_tokens_card_counts_the_active_tokens_and_names_those_never_used(): void
    {
        $this->confirmedOperator();
        $prefix = [];

        foreach (['fox', 'bun', 'frog', 'bear'] as $seat) {
            $prefix[$seat] = SeatTokens::issue($seat, 'suite')->prefix;
        }
        SeatTokens::revoke($prefix['bear'], 'suite');
        DB::table('ingest_tokens')->where('prefix', $prefix['fox'])->update(['last_used_at' => now()]);

        $this->assertCard('Agent tokens', 3, '2 issued and never used');
        $this->assertSame(3, $this->listed('admin.tokens.index', 'tokens')->whereNull('revoked_at')->count());

        DB::table('ingest_tokens')->update(['last_used_at' => now()]);
        $this->assertCard('Agent tokens', 3, null);
    }

    /**
     * A stored layout a later rule refuses (`docs/design/FLOOR.md` § 9 F17) still opens the console, since the editor
     * that repairs it is reached from here; no floor is counted and no room is called unplaced on the strength of it.
     */
    public function test_a_layout_that_cannot_be_read_is_said_once_and_nothing_is_counted_from_it(): void
    {
        $this->confirmedOperator();
        $this->fourRoomsAndTwoFloors();
        DB::table('building_layout')->update(['document' => '{"floors": {}}']);

        $this->assertCard('Building layout', null, 'The saved layout cannot be read');
        $this->assertCard('Floors', null, null);
        $this->assertCard('Rooms', 4, null);
    }

    private function fourRoomsAndTwoFloors(): void
    {
        foreach (['burrow', 'greenhouse', 'gone', 'attic'] as $room) {
            Rooms::create($room, ucfirst($room), null, 'suite');
        }

        Layouts::save((string) json_encode(['floors' => [
            ['name' => 'The Burrow', 'rooms' => ['burrow' => ['form' => 'open'], 'gone' => ['form' => 'open']]],
            ['name' => 'The Greenhouse', 'rooms' => ['greenhouse' => ['form' => 'office']]],
        ]]), 'suite', 0);
    }

    /**
     * @param  list<string>  $seats
     * @param  list<string>  $badges
     */
    private function badge(array $seats, array $badges): void
    {
        DB::table('seat_state')
            ->whereIn('seat_ref', DB::table('seats')->whereIn('seat_id', $seats)->pluck('id'))
            ->update(['server_badges' => json_encode($badges)]);
    }

    private function assertCard(string $label, ?int $count, ?string $action): void
    {
        $card = $this->cards()[$label];

        $this->assertSame($label.($count === null ? '' : ', '.$count), $card['heading']);
        $this->assertSame($action, $card['action'], $label);
    }

    /** @return list<string> the agents the Agents page marks as needing a reporter update, by name */
    private function marked(): array
    {
        $marks = $this->xpath('admin.agents.index')->query('//tr/td/strong[normalize-space()="needs a reporter update"]');
        $names = array_map(static fn (\DOMNode $mark): string => trim($mark->parentNode->firstChild->textContent), iterator_to_array($marks));
        sort($names);

        return $names;
    }

    private function xpath(string $route): \DOMXPath
    {
        $page = new \DOMDocument;
        $this->assertTrue(@$page->loadHTML('<?xml encoding="utf-8"?>'.$this->get(route($route))->assertOk()->getContent()));

        return new \DOMXPath($page);
    }

    /** @return array<string, array{heading: string, href: string, text: string, action: string|null}> by module name, in the page's order */
    private function cards(): array
    {
        $xpath = $this->xpath('admin.index');
        $text = fn (\DOMNode $node): string => trim((string) preg_replace('/\s+/', ' ', $node->textContent));
        $cards = [];

        foreach ($xpath->query('//ul[@class="console-cards"]/li') as $item) {
            $links = $xpath->query('./*', $item);
            $this->assertSame([1, 'a'], [$links->length, $links->item(0)->nodeName], 'a card is not one link');
            $heading = $text($xpath->query('.//h2', $item)->item(0));
            $actions = $xpath->query('.//p[@class="console-card-action"]', $item);
            $this->assertLessThanOrEqual(1, $actions->length, "{$heading}: more than one action line");

            $cards[explode(',', $heading)[0]] = [
                'heading' => $heading,
                'href' => $links->item(0)->getAttribute('href'),
                'text' => $text($item),
                'action' => $actions->length === 0 ? null : $text($actions->item(0)),
            ];
        }

        return $cards;
    }

    /** The rows a module's own index page was given, under its view's name for them. */
    private function listed(string $route, string $rows): Collection
    {
        return collect($this->get(route($route))->assertOk()->viewData($rows));
    }
}
