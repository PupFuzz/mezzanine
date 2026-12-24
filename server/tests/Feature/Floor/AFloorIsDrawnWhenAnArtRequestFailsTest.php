<?php

namespace Tests\Feature\Floor;

use App\Floor\FurnitureBox;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Feature\Support\DrivesAShippedClientModule;
use Tests\TestCase;

/**
 * **A floor is drawn when a request for its art fails** — `docs/design/FLOOR.md` § 9 F14 and § 10.3's furniture box: the
 * page as the route serves it, its own wiring (`floor/floor-page.js`) started over it by `floor-art-loss-probe.mjs` with
 * one art request refused, the first time or every time. The renderer there is a stand-in, so what is held is that the
 * page builds a scene with its desks in it — never what either floor paints of it.
 */
class AFloorIsDrawnWhenAnArtRequestFailsTest extends TestCase
{
    use DrivesAShippedClientModule;
    use RefreshDatabase;

    private const PAGES = ['/floor/aimla', '/floor/aimla/3d'];

    protected function moduleDir(): string
    {
        return $this->jsRoot().'/floor';
    }

    protected function probeScript(): string
    {
        return __DIR__.'/floor-art-loss-probe.mjs';
    }

    /** @return array<string, array{0: string|null, 1: int|null}> [the refused path, how many of its requests] */
    public static function losses(): array
    {
        $cases = ['nothing refused' => [null, null]];

        foreach (['floor/furniture-box.js', 'characters/index.js', 'floor/themes/index.js', 'floor/themes/studio/theme.js'] as $path) {
            $cases["{$path} refused once"] = ["/art/{$path}", 1];
            $cases["{$path} refused every time"] = ["/art/{$path}", null];
        }

        return $cases;
    }

    #[DataProvider('losses')]
    public function test_the_floor_is_drawn_with_its_desks(?string $refuse, ?int $times): void
    {
        foreach (self::PAGES as $path) {
            $drawn = $this->started($path, $refuse, $times);

            $this->assertSame(4, $drawn['desks'], "{$path}: the floor drew no scene with its four desks in it");
            $this->assertNotSame([], $drawn['asked'], "{$path}: the probe saw no art module asked for, so it could refuse none");
        }
    }

    /** The box reaches the browser in the page, as its one source declares it, and by no request. */
    public function test_each_floor_page_carries_the_furniture_box_and_asks_for_it_nowhere(): void
    {
        $box = FurnitureBox::current();

        foreach (self::PAGES as $path) {
            $this->assertSame(['width' => $box->width, 'height' => $box->height],
                json_decode($this->rootData($this->page($path))['furnitureBox'] ?? 'null', true), "{$path} does not carry the furniture box");
            $this->assertNotContains('/art/floor/furniture-box.js', $this->started($path, null, null)['asked'], $path);
        }
    }

    /** RED: the page's scene waiting on an art module, as it would on a furniture box it had to fetch. */
    public function test_red_a_scene_that_waits_on_an_art_module_is_not_drawn_without_it(): void
    {
        $dir = $this->mutatedModules(['floor-page.js',
            'screen.sceneInputs(artInputs(', 'if (characters !== null) screen.sceneInputs(artInputs(']);

        $this->assertSame(4, $this->started('/floor/aimla', null, null, $dir)['desks'], 'CONTROL: the planted page draws with nothing refused');
        $this->assertNull($this->started('/floor/aimla', '/art/characters/index.js', null, $dir)['desks'],
            'RED (a scene waiting on an art module) did not fail');
    }

    /**
     * One floor page's wiring started, with one art path's requests refused.
     *
     * @return array{desks: int|null, asked: list<string>}
     */
    private function started(string $path, ?string $refuse, ?int $times, ?string $dir = null): array
    {
        $html = $this->page($path);
        $this->assertGreaterThan(0, preg_match_all('/\sid="([^"]+)"/', $html, $ids));

        $run = json_decode((string) file_get_contents(__DIR__.'/fixtures/fx-snapshot-4.json'), true)['runs']['slots'];

        return $this->probe([
            'ids' => $ids[1],
            'root' => $this->rootData($html),
            'http' => array_map(static fn (array $responses): array => $responses[0]['body'], $run['http']),
            'refuse' => $refuse,
            'times' => $times,
        ], $dir);
    }

    private function page(string $path): string
    {
        return $this->actingAs(User::factory()->twoFactorConfirmed()->create())->get($path)->assertOk()->getContent() ?: '';
    }

    /**
     * `#floor`'s data attributes, under the names the browser's `dataset` gives them.
     *
     * @return array<string, string>
     */
    private function rootData(string $html): array
    {
        $this->assertSame(1, preg_match('/<section id="floor"[^>]*>/', $html, $tag), 'the page serves no #floor');
        preg_match_all('/\sdata-([a-z-]+)="([^"]*)"/', $tag[0], $m, PREG_SET_ORDER);

        $data = [];

        foreach ($m as [, $name, $value]) {
            $data[lcfirst(str_replace('-', '', ucwords($name, '-')))] = html_entity_decode($value);
        }

        return $data;
    }
}
