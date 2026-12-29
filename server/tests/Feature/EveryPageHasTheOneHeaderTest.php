<?php

namespace Tests\Feature;

use App\Building\Layouts;
use App\Floor\FloorMap;
use App\Floor\Floors;
use App\Models\User;
use Database\Factories\UserFactory;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Tests\Feature\Admin\FloorMapFixture;
use Tests\Feature\Floor\StartsTheFloorPage;
use Tests\TestCase;

/**
 * **One header on every page the layout serves** — `docs/design/FLOOR.md` § 4.2: the skip link, the brand, the
 * nav that marks the current page, the page's `<h1>` and the account menu.
 *
 * The pages are the `GET` routes behind the `mfa` middleware, read from the route table: a route added there is
 * a page that carries the header, or it is named in `NOT_PAGES`, or this reds.
 */
class EveryPageHasTheOneHeaderTest extends TestCase
{
    use RefreshDatabase;
    use StartsTheFloorPage;

    /** The `mfa` routes that answer no page: a stream, an empty answer, files, downloads and a redirect. */
    private const NOT_PAGES = [
        'api/fleet/stream', 'api/stats/series', 'api/stats/agents', 'api/session/keepalive', 'art/characters/{path}', 'art/floor/{path}',
        'admin/floors/{install_id}/revisions/{revision}/export', 'admin/layout/revisions/{revision}/export', 'building',
    ];

    public function test_every_page_behind_the_second_factor_carries_the_nav_and_the_account_menu(): void
    {
        $operator = User::factory()->twoFactorConfirmed()->create();
        $seen = [];

        foreach ($this->pagesFor($operator) as $uri => $url) {
            $header = $this->header($this->get($url)->assertOk()->getContent() ?: '');
            $here = $this->hereOn($uri);
            $floor = $here === 'Floor' ? ['Floor' => ''] : [];

            $this->assertSame(
                ['Lobby' => route('dashboard'), 'Stats' => route('stats')] + $floor + ['Admin' => route('admin.index')],
                $header['nav'],
                "{$uri}: the nav",
            );
            $this->assertSame($here === null ? [] : [$here], $header['current'], "{$uri}: the item marked as the current page");
            $this->assertSame([
                $operator->email, $operator->email, 'Second factor confirmed', 'Recovery codes and authenticator', 'Remembered browsers', 'Sign out',
            ], $header['menu'], "{$uri}: the account menu");
            $this->assertSame([route('two-factor.codes'), route('two-factor.codes'), route('logout')], $header['menu_leads_to'], $uri);
            $seen[$here ?? 'an account page'] = true;
        }

        $this->assertEqualsCanonicalizing(['Lobby', 'Stats', 'Floor', 'Admin', 'an account page'], array_keys($seen),
            'a kind of page was not walked — the route table is not being read');
    }

    public function test_a_page_before_the_second_factor_carries_the_brand_and_its_title_alone(): void
    {
        $challenged = User::factory()->twoFactorConfirmed()->create();
        $pages = [
            'sign in' => $this->get(route('login')),
            'the emailed reset' => $this->get(route('two-factor.reset')),
            'the reset\'s code' => $this->get(route('two-factor.reset.confirm')),
            'the challenge' => $this->withSession(['login.id' => $challenged->id])->get(route('two-factor.login')),
            'enrolment' => $this->actingAs(User::factory()->twoFactorUnenrolled()->create())->get(route('two-factor.enroll')),
            'the password confirm before enrolment' => $this->get(route('password.confirm')),
        ];

        foreach ($pages as $page => $response) {
            $header = $this->header($response->assertOk()->getContent() ?: '');

            $this->assertSame([], $header['nav'], "{$page}: the nav");
            $this->assertSame([], $header['menu'], "{$page}: the account menu");
        }
    }

    public function test_an_observers_nav_has_no_admin_item(): void
    {
        $this->actingAs(User::factory()->twoFactorConfirmed()->observer()->create());

        foreach ([route('dashboard'), route('stats'), route('floor', 'aimla')] as $url) {
            $nav = $this->header($this->get($url)->assertOk()->getContent() ?: '')['nav'];

            $this->assertArrayHasKey('Lobby', $nav);
            $this->assertArrayHasKey('Stats', $nav);
            $this->assertArrayNotHasKey('Admin', $nav, "{$url} offers an observer the console, which refuses it");
        }
    }

    public function test_the_floor_page_writes_the_floors_name_into_the_nav(): void
    {
        foreach (['/floor/aimla', '/floor/aimla/3d'] as $path) {
            $started = $this->startedPage($path, $this->snapshotHttp());

            $this->assertNotSame('', $started['name'], "{$path}: the page named no floor");
            $this->assertSame($started['name'], $started['nav'], $path);
        }

        $unnamed = $this->mutatedModules(['floor-page.js', "el('nav-floor').textContent = ", '']);
        $this->assertNotSame($started['name'], $this->startedPage($path, $this->snapshotHttp(), dir: $unnamed)['nav'],
            'CONTROL (the nav item left as served) did not bite');
    }

    /**
     * Every page behind the second factor, by its route's URI, over an install where each has something to show.
     *
     * @return array<string, string>
     */
    private function pagesFor(User $operator): array
    {
        // Two revisions of the map and of the layout, for the diff pages.
        foreach ([[12, 'open'], [8, 'office']] as $saved => [$slots, $form]) {
            Floors::save('aimla', FloorMap::parse(FloorMapFixture::valid($slots)), 'ops@example.com');
            Layouts::save('{"floors": [{"name": "aimla","rooms": {"aimla": {"form": "'.$form.'"}}}]}', 'ops@example.com', $saved);
        }

        $this->actingAs($operator)->post(route('password.confirm.store'), ['password' => UserFactory::password()])->assertSessionHasNoErrors();
        // The move page is served only while a move is under way.
        $this->post(route('two-factor.move.start'))->assertSessionHasNoErrors();

        $uris = collect(Route::getRoutes()->getRoutes())
            ->filter(fn ($route) => in_array('mfa', $route->gatherMiddleware(), true) && in_array('GET', $route->methods(), true))
            ->map(fn ($route) => $route->uri());

        $this->assertSame([], array_values(array_diff(self::NOT_PAGES, $uris->all())), 'NOT_PAGES names a route that is gone');

        $of = ['{floor}' => 'aimla', '{seat}' => 'aimla-pm', '{install_id}' => 'aimla', '{user}' => (string) $operator->id];

        return $uris->diff(self::NOT_PAGES)
            ->mapWithKeys(fn (string $uri) => [$uri => '/'.strtr($uri, $of).(str_ends_with($uri, '/diff') ? '?from=1&to=2' : '')])
            ->all();
    }

    private function hereOn(string $uri): ?string
    {
        return match (true) {
            $uri === 'dashboard' => 'Lobby',
            $uri === 'stats' => 'Stats',
            str_starts_with($uri, 'floor/') => 'Floor',
            str_starts_with($uri, 'admin') => 'Admin',
            default => null,
        };
    }

    /**
     * The page's one header, read as a browser would — and what holds on every page whoever is looking.
     *
     * @return array{nav: array<string, string>, current: list<string>, menu: list<string>, menu_leads_to: list<string>}
     */
    private function header(string $html): array
    {
        $page = new \DOMDocument;
        $this->assertTrue(@$page->loadHTML('<?xml encoding="utf-8"?>'.$html), 'the page does not parse');
        $xpath = new \DOMXPath($page);
        $all = fn (string $query): array => iterator_to_array($xpath->query($query), false);
        $text = fn (\DOMNode $node): string => trim($node->textContent);

        $header = '//main/header[@class="app-header"]';
        $this->assertCount(1, $all('//header'), 'the page has one header');

        [$skip, $brand] = $all("{$header}/a");
        $this->assertSame('Skip to the page', $text($skip));
        $this->assertTrue($skip->isSameNode($all("{$header}/*")[0]), 'the skip link is not the first thing in the header');
        $this->assertCount(1, $all('//main/*[@id="'.ltrim($skip->getAttribute('href'), '#').'"]'), 'the skip link leads nowhere');
        $this->assertSame(['Mezzanine', route('dashboard')], [$text($brand), $brand->getAttribute('href')]);
        $this->assertCount(1, $all("{$header}/h1[@class=\"visually-hidden\"]"), 'the page\'s title is not the header\'s one <h1>');
        $this->assertCount(1, $all('//h1'));

        $nav = [];

        foreach ($all("{$header}/nav[@aria-label=\"Mezzanine\"]/a") as $item) {
            $nav[$text($item)] = $item->getAttribute('href');
        }

        $menu = "{$header}/details[@class=\"account-menu\"]";

        return [
            'nav' => $nav,
            'current' => array_map($text, $all("{$header}/nav/a[@aria-current=\"page\"]")),
            'menu' => array_map($text, $all("{$menu}/summary | {$menu}//p | {$menu}//a | {$menu}//button")),
            'menu_leads_to' => array_map(fn (\DOMElement $to): string => $to->getAttribute('href') ?: $to->getAttribute('action'), $all("{$menu}//a | {$menu}//form")),
        ];
    }
}
