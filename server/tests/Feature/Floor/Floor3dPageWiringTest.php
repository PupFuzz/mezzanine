<?php

namespace Tests\Feature\Floor;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

/**
 * **The 3-D floor's page wiring** — `docs/design/plan-13033-stage2-3d-floor.md` § 8 item 4 (card#13033 stage 2 slice 4):
 * `/floor/{floor}/3d` serves the floor page's own body (`partials/floor-page.blade.php`) over the 3-D renderer, and the
 * page is the hoisted `floor/floor-page.js`'s, called a second time.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ WHAT IT HOLDS: the routes — `/floor/x/3d` is the 3-D floor, `/floor/x/3d/s` its drill-down on `s`, `/floor/x/s` still
 * the 2-D drill-down, all behind login and the second factor, and the route table caches; the page — every `floor-*` id
 * the 2-D page declares is declared here (the hoisted page addresses them all, which `FloorPageWiringTest` holds against
 * the 2-D page), and the 3-D stage's own ids are declared exactly where `floor3d/` addresses them, both ways; the wiring
 * — `startFloorPage(` once in each entry with its own route, the keys wired in `floor-page.js` alone, the house gesture
 * wire and the 2-D painter nowhere in `floor3d/`, the camera controls' own key listener connected nowhere, and every toon
 * material of the 3-D floor made by `floor3d/toon.js` on its one ramp (plan § 14.5 check 3).
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. `tools/design/floor3d.browser.mjs` is the browser leg that draws the floor and
 * reads it.
 */
class Floor3dPageWiringTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_routes_resolve_in_order_and_the_seat_route_still_opens_the_drill_down(): void
    {
        $this->assertSame([], $this->routeDefects());
    }

    public function test_the_routes_are_behind_login_and_the_second_factor(): void
    {
        foreach (['/floor/aimla/3d', '/floor/aimla/3d/aimla-pm'] as $path) {
            $this->get($path)->assertRedirect(route('login'));
            $this->actingAs(User::factory()->twoFactorUnenrolled()->create())->get($path)->assertRedirect(route('two-factor.enroll'));
            auth()->logout();
        }
    }

    public function test_the_route_table_caches(): void
    {
        $cache = sys_get_temp_dir().'/floor3d-routes-'.getmypid().'.php';
        $out = [];
        $code = 0;

        exec('cd '.escapeshellarg(base_path()).' && APP_ROUTES_CACHE='.escapeshellarg($cache).' php artisan route:cache 2>&1', $out, $code);

        try {
            $this->assertSame(0, $code, 'php artisan route:cache failed: '.implode("\n", $out));
            $this->assertFileExists($cache);
            $this->assertStringContainsString('floor3d.view', (string) file_get_contents($cache));
            $this->assertStringContainsString('floor3d.seat', (string) file_get_contents($cache));
        } finally {
            @unlink($cache);
        }
    }

    public function test_the_page_declares_every_id_the_floor_page_addresses_and_the_stage_ids_both_ways(): void
    {
        $this->assertSame([], $this->pageDefects($this->page('/floor/aimla/3d'), $this->page('/floor/aimla'), $this->floor3dJs()));
    }

    public function test_the_page_serves_the_3d_entry_with_its_segments(): void
    {
        $html = $this->page('/floor/aimla/3d/aimla-pm');

        $this->assertStringContainsString('/js/floor3d/main.js', $html);
        $this->assertStringNotContainsString('/js/floor/main.js', $html);
        $this->assertStringContainsString('data-floor="aimla"', $html);
        $this->assertStringContainsString('data-seat="aimla-pm"', $html);
        // A ride begun on a 3-D floor arrives on one (§ 4.5), so the route declares the arrival hold the 2-D floor does.
        $this->assertMatchesRegularExpression('/<html\b[^>]*\bdata-ride-reveals\b/', $html);
        // The two floor pages link each other, and each links the lobby, from the page header's nav.
        $flat = $this->page('/floor/aimla');
        $this->assertMatchesRegularExpression('#<a class="pill floor-route-pill" href="[^"]*/floor/aimla">2D</a>#', $html);
        $this->assertMatchesRegularExpression('#<a class="pill floor-route-pill" href="[^"]*/floor/aimla/3d">3D</a>#', $flat);
        $lobby = '#<nav class="app-nav"[^>]*>\s*<a href="'.preg_quote(route('dashboard'), '#').'"\s*>Lobby</a>#';
        $this->assertMatchesRegularExpression($lobby, $html);
        $this->assertMatchesRegularExpression($lobby, $flat);
    }

    /** The building view is retired: its address leads to the lobby, and neither floor page nor the lobby links it. */
    public function test_the_building_address_leads_to_the_lobby_and_no_page_links_it(): void
    {
        $this->actingAs(User::factory()->twoFactorConfirmed()->create())->get('/building')->assertRedirect(route('dashboard'));

        foreach (['/floor/aimla', '/floor/aimla/3d', '/dashboard'] as $path) {
            $this->assertDoesNotMatchRegularExpression('#href="[^"]*/building"#', $this->page($path), "{$path} still links the retired building view");
        }
    }

    public function test_the_wiring_is_the_hoisted_pages_and_the_3d_floor_wires_no_2d_camera(): void
    {
        $this->assertSame([], $this->wiringDefects($this->sources()));
    }

    /** A renderer that cannot be made: its reason opens the page's sentence, which the markup goes on with a comma. */
    public function test_a_renderers_failure_reads_as_one_sentence_with_the_markup(): void
    {
        $dir = sys_get_temp_dir().'/floor3d-entry-'.getmypid();
        $entry = (string) file_get_contents(public_path('js/floor3d/main.js'));
        $why = function (string $entry) use ($dir): string {
            File::ensureDirectoryExists($dir.'/floor3d');
            File::ensureDirectoryExists($dir.'/floor');
            File::put($dir.'/package.json', '{"type":"module"}');
            File::put($dir.'/floor3d/main.js', $entry);
            File::put($dir.'/floor3d/floor-paint.js', "export const worldRenderer = () => { throw new Error('Error creating WebGL context.'); };");
            File::put($dir.'/floor/floor-page.js', 'export const startFloorPage = () => {};');
            File::put($dir.'/run.mjs', <<<'JS'
                const ids = {};
                globalThis.document = {
                    getElementById: (id) => (ids[id] ??= { dataset: {} }),
                    createElement: () => ({ getContext: () => ({}) }),
                };
                globalThis.window = { matchMedia: () => ({ matches: false }) };
                console.error = () => {};
                await import('./floor3d/main.js');
                process.stdout.write(ids['floor3d-why'].textContent);
                JS);

            return Process::run(['node', $dir.'/run.mjs'])->throw()->output();
        };

        try {
            $this->assertSame('Error creating WebGL context', $why($entry));
            $this->assertStringContainsString('</span>, so this floor is not drawn in 3-D here.', $this->page('/floor/aimla/3d'));
        } finally {
            File::deleteDirectory($dir);
        }
    }

    /**
     * What each path resolves to, against what it owes.
     *
     * @return list<string>
     */
    private function routeDefects(): array
    {
        $routes = Route::getRoutes()->getRoutes();
        $match = function (string $path) use ($routes): ?array {
            $request = \Illuminate\Http\Request::create($path);

            foreach ($routes as $route) {
                if ($route->matches($request)) {
                    return [$route->getName(), $route->bind($request)->parameters()];
                }
            }

            return null;
        };

        $want = [
            '/floor/aimla/3d' => ['floor3d.view', ['floor' => 'aimla']],
            '/floor/aimla/3d/aimla-pm' => ['floor3d.seat', ['floor' => 'aimla', 'seat' => 'aimla-pm']],
            '/floor/aimla/aimla-pm' => ['floor.seat', ['floor' => 'aimla', 'seat' => 'aimla-pm']],
            '/floor/aimla' => ['floor', ['floor' => 'aimla']],
        ];
        $defects = [];

        foreach ($want as $path => $expected) {
            $got = $match($path);

            if ($got !== $expected) {
                $defects[] = "{$path} resolves to ".json_encode($got).', not '.json_encode($expected);
            }
        }

        return $defects;
    }

    private function page(string $path): string
    {
        return $this->actingAs(User::factory()->twoFactorConfirmed()->create())->get($path)->assertOk()->getContent() ?: '';
    }

    /** @return list<string> */
    private function ids(string $html, string $prefix): array
    {
        preg_match_all('/id="('.preg_quote($prefix, '/').'[a-z-]+)"/', $html, $m);
        $ids = array_values(array_unique($m[1]));
        sort($ids);

        return $ids;
    }

    /** @return list<string> */
    private function pageDefects(string $page, string $flat, string $js): array
    {
        $defects = [];
        $missing = array_diff($this->ids($flat, 'floor-'), $this->ids($page, 'floor-'));

        if ($missing !== []) {
            $defects[] = 'the 3-D page lacks floor page ids the hoisted page addresses: '.implode(', ', $missing);
        }

        preg_match_all("/getElementById\\('(floor3d-[a-z-]+)'\\)/", $js, $m);
        $addressed = array_values(array_unique($m[1]));
        sort($addressed);
        $this->assertGreaterThan(2, count($addressed), 'floor3d/ addresses almost no element — the parse has stopped reading it');
        $declared = $this->ids($page, 'floor3d-');

        foreach (array_diff($addressed, $declared) as $id) {
            $defects[] = "floor3d/ addresses #{$id}, which the page does not declare";
        }

        foreach (array_diff($declared, $addressed) as $id) {
            $defects[] = "the page declares #{$id}, which nothing in floor3d/ addresses";
        }

        return $defects;
    }

    private function floor3dJs(): string
    {
        return implode("\n", array_map('file_get_contents', (array) glob(public_path('js/floor3d').'/*.js')));
    }

    /** @return array<string, string> every module of `floor/` and `floor3d/`, by its path under `public/js` */
    private function sources(): array
    {
        $out = [];

        foreach (['floor', 'floor3d'] as $dir) {
            foreach ((array) glob(public_path("js/{$dir}").'/*.js') as $file) {
                $out[$dir.'/'.basename((string) $file)] = (string) file_get_contents((string) $file);
            }
        }

        return $out;
    }

    /** @return array<string, string> every page module under `public/js` but the vendored ones, by its path there */
    private function pageModules(): array
    {
        $out = [];
        $root = public_path('js');

        foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($root, \FilesystemIterator::SKIP_DOTS)) as $file) {
            $rel = substr((string) $file, strlen($root) + 1);

            if (str_ends_with($rel, '.js') && ! str_starts_with($rel, 'vendor/')) {
                $out[$rel] = (string) file_get_contents((string) $file);
            }
        }

        return $out;
    }

    /**
     * @param  array<string, string>  $sources
     * @return list<string>
     */
    private function wiringDefects(array $sources): array
    {
        $defects = [];
        $in = fn (string $needle, string $dir) => array_keys(array_filter($sources, fn ($s, $f) => str_starts_with($f, $dir.'/') && str_contains($s, $needle), ARRAY_FILTER_USE_BOTH));

        foreach (['floor/main.js' => "route: '2d'", 'floor3d/main.js' => "route: '3d'"] as $entry => $route) {
            if (substr_count($sources[$entry], 'startFloorPage(') !== 1 || substr_count($sources[$entry], $route) !== 1) {
                $defects[] = "{$entry} does not call startFloorPage( once with {$route}";
            }
        }

        foreach (['cameraKeys(', 'offerKeys('] as $call) {
            $where = [...$in($call, 'floor'), ...$in($call, 'floor3d')];

            if ($where !== ['floor/floor-page.js']) {
                $defects[] = "{$call} is wired in ".implode(', ', $where).' — the hoisted page alone wires the keys';
            }
        }

        foreach (['cameraGestures(', 'createPainter(', 'cameraView('] as $call) {
            if ($in($call, 'floor3d') !== []) {
                $defects[] = "{$call} appears in ".implode(', ', $in($call, 'floor3d')).' — the 3-D floor runs no 2-D camera or painter';
            }
        }

        foreach ([...$this->pageModules(), ...$sources] as $file => $source) {
            if (str_contains($source, 'listenToKeyEvents')) {
                $defects[] = "{$file} connects the camera controls' own key listener — the keys have one reader, the house wire";
            }
        }

        // One ramp: a toon material is made by `toon()`, which alone constructs one (plan § 14.3 (c)).
        if (($where = $in('new MeshToonMaterial(', 'floor3d')) !== ['floor3d/toon.js']) {
            $defects[] = 'new MeshToonMaterial( appears in '.implode(', ', $where).' — floor3d/toon.js alone makes a toon material, on the one ramp';
        }

        if (! str_contains($sources['floor3d/floor-paint.js'], "from '../vendor/three/examples/jsm/controls/OrbitControls.js'")) {
            $defects[] = 'floor-paint.js does not import OrbitControls from the vendored add-on';
        }

        return $defects;
    }
}
