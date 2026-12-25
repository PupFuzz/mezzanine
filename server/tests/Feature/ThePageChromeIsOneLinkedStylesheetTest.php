<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Support\HoldsEveryColourMixToAFallback;
use Tests\TestCase;

/**
 * **The page chrome is one stylesheet, linked once, from the layout** — card#11045 PR-A
 * (`docs/design/FLOOR.md` § 4.2's page chrome, § 10.4's token home).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ ONE LINK, IN THE LAYOUT, VERSIONED BY THE FILE's OWN MTIME. Every view extends
 * `layouts/app.blade.php`, so the sheet is linked there and nowhere else; a page served without it is
 * a page with no chrome, and a `?v=` that is not the file's mtime is a sheet a browser keeps serving
 * from its cache after a deploy changed it. This counts LINKED sheets: the layout's one inline `<style>`
 * — the elevator ride's view-transition rules and nothing else (card#11795), inline because a linked
 * opt-in resolved the inbound transition only some of the time — is deliberate, and
 * `TheRideArrivalIsTheLayoutsTest` holds its shape and its one copy.
 *
 * ⛔ THE PALETTE HAS ONE HOME, AND THE DRAWING READS IT. `public/js/floor/painter.js`'s embedded style
 * names its colours as `var(--…)` tokens; a token the sheet does not declare resolves to nothing and
 * the drawing loses that colour with no error anywhere — so every token the painter reads must be
 * declared on the sheet's `:root`. ⛔ THE STYLE IS READ AS THE PAINTER BUILDS IT, NOT AS ITS SOURCE IS
 * WRITTEN: several of its rules are generated from a member set (each room theme's plane, each
 * `render_state`'s chip — `var(--state-${state})`), and a token spelled through `${…}` is no token to a
 * reading of the source text, so that reading passed every generated token unread (card#11058 B2). The
 * style is `painter.js`'s exported `STYLE`, evaluated by `node`.
 *
 * ⛔ THE 3-D FLOOR READS THE SAME HOME. The modules of `public/js/floor3d/` take the page's colours through one function,
 * `cssColour('--…')` (`floor-paint.js`), which throws on a token the sheet does not define and leaves the page its list;
 * so every token named there must be declared on `:root`, each call names its token as a literal this can read, and no
 * call carries a fallback, which would be a second copy of the palette. The check reads the calls only: a fallback where
 * the returned colour is used, or a hex literal in place of a call, passes it. The elevator cab's colours are
 * `CAB_STYLE`'s, which the painter's `STYLE` carries whole.
 *
 * ⛔ THE ELEVATOR's TWO COLOURS ARE COPIES, AND THIS IS THEIR DRIFT CHECK (design review r3 MINOR-7).
 * The lobby's `INK.door` / `INK.doorEdge` (`public/js/lobby/building-scene.js`) are hex constants the
 * lobby's room paints as SVG presentation attributes, which read no CSS custom property; the sheet's `--door` / `--door-edge` are the floor's copies of them, and they must
 * stay equal so the floor's elevator and the lobby's cab read as one building. The sheet's `--lobby-mat`
 * is `INK.mat`'s copy on the same terms (card#12113: the lobby view behind the cab's doors lays it).
 *
 * ⛔ EVERY `color-mix()` HAS A PLAIN FALLBACK, ON THE SHEET AND IN THE PAINTER's STYLE ALIKE (card#12070). A browser
 * without `color-mix()` keeps a mixed declaration that holds `var()` and paints nothing, so each one sits in an
 * `@supports (… color-mix(…))` block after a plain rule of its selector that sets the same property to one of the mix's
 * own colours (`HoldsEveryColourMixToAFallback` owns the shape). A `color-mix()` written anywhere else — a third copy of
 * the defect card#12052 and card#12070 fixed — reds here. What the popup's fallback colours read as is
 * `TheCabPanelReconcilesByKeyTest`'s contrast check, in both branches.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: evidence that any page lays out or looks right — there is no browser on
 * the build host. The screenshots on the PR's review round are where the look is checked.
 */
class ThePageChromeIsOneLinkedStylesheetTest extends TestCase
{
    use HoldsEveryColourMixToAFallback;
    use RefreshDatabase;

    private const SHEET = 'css/mezzanine.css';

    public function test_every_page_links_the_sheet_once_versioned_by_its_mtime(): void
    {
        foreach ($this->pages() as $page => $html) {
            $this->assertSame([], $this->linkDefects($html), "[{$page}]");
        }
    }

    public function test_every_token_the_painter_reads_is_declared_on_the_sheet(): void
    {
        $this->assertSame([], $this->tokenDefects($this->painterStyle(), $this->sheet()));
    }

    public function test_every_token_the_3d_floor_reads_is_declared_on_the_sheet(): void
    {
        $this->assertSame([], $this->floor3dTokenDefects($this->floor3dJs(), $this->sheet()));
    }

    public function test_the_3d_floors_token_check_goes_red_against_the_defect_it_exists_to_catch(): void
    {
        $js = $this->floor3dJs();
        $sheet = $this->sheet();

        foreach ([
            'a token renamed on the sheet' => ['sheet', '--restroom-vacant:', '--restroom-free:', 'undeclared'],
            'a token renamed in the room' => ['js', "cssColour('--scene-monitor-on')", "cssColour('--scene-monitor-lit')", 'undeclared'],
            'a token spelled through a variable' => ['js', "cssColour('--house-wall')", 'cssColour(`--house-${part}`)', 'unread'],
            'a second copy of a colour' => ['js', "cssColour('--door')", "cssColour('--door') || '#dbe5ee'", 'copy'],
            'a second reader of the page\'s custom properties' => ['js', "cssColour('--scene-ink')", "css.getPropertyValue('--scene-ink')", 'reader'],
        ] as $what => [$in, $from, $to, $reason]) {
            $this->assertSame(1, substr_count($in === 'js' ? $js : $sheet, $from), "CONTROL ({$what}): its anchor is not there exactly once");
            $defects = $in === 'js'
                ? $this->floor3dTokenDefects(str_replace($from, $to, $js), $sheet)
                : $this->floor3dTokenDefects($js, str_replace($from, $to, $sheet));
            $this->assertArrayHasKey($reason, $defects, "CONTROL ({$what}) did not bite for its reason: ".json_encode($defects));
        }
    }

    public function test_the_floors_elevator_colours_are_the_lobbys(): void
    {
        $this->assertSame([], $this->doorDefects($this->sheet(), $this->buildingSceneJs()));
    }

    public function test_every_colour_mix_has_a_plain_fallback_on_the_sheet_and_in_the_painters_style(): void
    {
        $this->assertSame([], [...$this->colourMixDefects($this->sheet(), 'mezzanine.css'), ...$this->colourMixDefects($this->painterStyle(), 'STYLE')]);
    }

    /** ⛔ THE CONTROLS for the `color-mix()` fallback — each plants one break of its shape in the sheet, or in the style. */
    public function test_the_colour_mix_check_goes_red_against_the_defect_it_exists_to_catch(): void
    {
        $sheet = $this->sheet();

        foreach ([
            // The defect itself, as card#12070 found it: the current floor's plate mixed with no fallback.
            'a mix outside its block' => ["    border-color: var(--scene-ink);\n    background: var(--door);\n}", "    border-color: var(--scene-ink);\n    background: color-mix(in srgb, var(--door) 65%, var(--cab-lamp));\n}", 'outside an @supports'],
            // PR #344 review F4: a CSS function name is case-insensitive, so a mix in capitals is a mix.
            'a mix outside its block, in capitals' => ["    border-color: var(--scene-ink);\n    background: var(--door);\n}", "    border-color: var(--scene-ink);\n    background: COLOR-MIX(in srgb, var(--door) 65%, var(--cab-lamp));\n}", 'outside an @supports'],
            'a mixed rule with no plain rule of its selector' => ["    [role=\"alert\"] {\n        background: color-mix(", "    [role=\"note\"] {\n        background: color-mix(", 'no plain rule'],
            // PR #343 review F4: the fallback rule is there, but sets another property.
            'a fallback that sets another property' => ["    --cab-rim: var(--scene-ink);\n", "    --cab-edge: var(--scene-ink);\n", 'sets no `--cab-rim`'],
            'a fallback off the mix\'s colours' => ['    border-bottom: 1px solid var(--warn);', '    border-bottom: 1px solid var(--alarm);', 'one of its own colours'],
            'a plain rule after its block' => ["\n.cab-name {", "\n.cab-cap {\n    background: var(--door);\n}\n\n.cab-name {", 'comes after its @supports block'],
        ] as $what => [$from, $to, $reason]) {
            $this->assertSame(1, substr_count($sheet, $from), "CONTROL ({$what}): its anchor is not in the sheet exactly once");
            $defects = $this->colourMixDefects(str_replace($from, $to, $sheet), 'mezzanine.css');
            $this->assertNotSame([], array_filter($defects, fn (string $d): bool => str_contains($d, $reason)), "CONTROL ({$what}) did not bite for its reason: ".json_encode($defects));
        }

        $style = $this->painterStyle();
        $mixed = str_replace('.cab-sill{fill:var(--door-edge)}', '.cab-sill{fill:color-mix(in srgb,var(--door-edge) 50%,var(--door))}', $style);
        $this->assertNotSame($mixed, $style, 'the style control\'s anchor is gone — it mutated nothing');
        $this->assertNotSame([], $this->colourMixDefects($mixed, 'STYLE'), 'CONTROL (a mix outside its block in the painter\'s style) did not bite');
    }

    /** ⛔ THE CONTROLS — each re-mints one defect this file exists to catch. */
    public function test_each_check_goes_red_against_the_defect_it_exists_to_catch(): void
    {
        $html = $this->pages()['the lobby'];
        $sheet = $this->sheet();

        $unlinked = preg_replace('/<link rel="stylesheet"[^>]*>/', '', $html);
        $this->assertNotSame($unlinked, $html, 'the link control\'s anchor is gone — it mutated nothing');
        $this->assertArrayHasKey('link', $this->linkDefects($unlinked), 'CONTROL (a page with no stylesheet) did not bite');

        $twice = preg_replace('/(<link rel="stylesheet"[^>]*>)/', '$1$1', $html);
        $this->assertArrayHasKey('link', $this->linkDefects($twice), 'CONTROL (the sheet linked twice) did not bite');

        $stale = preg_replace('/\?v=\d+/', '?v=1', $html);
        $this->assertNotSame($stale, $html, 'the version control\'s anchor is gone — it mutated nothing');
        $this->assertArrayHasKey('version', $this->linkDefects($stale), 'CONTROL (a version that is not the file\'s mtime) did not bite');

        $style = $this->painterStyle();
        $undeclared = str_replace('var(--scene-ink)', 'var(--scene-inkk)', $style);
        $this->assertNotSame($undeclared, $style, 'the token control\'s anchor is gone — it mutated nothing');
        $this->assertArrayHasKey('undeclared', $this->tokenDefects($undeclared, $sheet),
            'CONTROL (the painter reading a token the sheet does not declare) did not bite');

        // A GENERATED token — one rule per `render_state`, spelled `var(--state-${state})` in the source —
        // left undeclared on the sheet: the reading of the source text this replaced passed it.
        $ungenerated = preg_replace('/^\s*--state-catching_up:[^;]*;\n/m', '', $sheet);
        $this->assertNotSame($ungenerated, $sheet, 'the generated-token control\'s anchor is gone — it mutated nothing');
        $this->assertArrayHasKey('undeclared', $this->tokenDefects($style, $ungenerated),
            'CONTROL (a token the painter generates from a member set, undeclared on the sheet) did not bite');

        $hexed = str_replace('var(--scene-ink)', '#3b2f2a', $style);
        $this->assertArrayHasKey('hex', $this->tokenDefects($hexed, $sheet),
            'CONTROL (a hex colour back in the painter\'s style) did not bite');

        $drifted = preg_replace('/--door:\s*#[0-9a-f]{6};/i', '--door: #ffffff;', $sheet);
        $this->assertNotSame($drifted, $sheet, 'the door control\'s anchor is gone — it mutated nothing');
        $this->assertArrayHasKey('door', $this->doorDefects($drifted, $this->buildingSceneJs()),
            'CONTROL (the floor\'s door colour drifted from the lobby\'s) did not bite');

        // card#12113: the lobby view's mat is a copy too.
        $matDrifted = preg_replace('/--lobby-mat:\s*#[0-9a-f]{6};/i', '--lobby-mat: #ffffff;', $sheet);
        $this->assertNotSame($matDrifted, $sheet, 'the mat control\'s anchor is gone — it mutated nothing');
        $this->assertArrayHasKey('door', $this->doorDefects($matDrifted, $this->buildingSceneJs()),
            'CONTROL (the lobby view\'s mat drifted from the lobby\'s) did not bite');
    }

    /** @return array<string, string> */
    private function linkDefects(string $html): array
    {
        $path = public_path(self::SHEET);

        $this->assertFileExists($path, 'the page chrome stylesheet does not exist');

        preg_match_all('/<link\b[^>]*\brel="stylesheet"[^>]*>/i', $html, $links);

        if (count($links[0]) !== 1) {
            return ['link' => 'the page links '.count($links[0]).' stylesheets — the layout links exactly one, the page chrome'];
        }

        if (preg_match('#href="[^"]*/'.preg_quote(self::SHEET, '#').'\?v=(\d+)"#', $links[0][0], $m) !== 1) {
            return ['link' => "the page's stylesheet is not the page chrome sheet with a version: {$links[0][0]}"];
        }

        return (int) $m[1] === filemtime($path)
            ? []
            : ['version' => "the sheet is linked at v={$m[1]}, which is not its mtime — a browser keeps the old one"];
    }

    /**
     * @param  string  $style  the painter's style as built (`painterStyle()`)
     * @return array<string, string>
     */
    private function tokenDefects(string $style, string $sheet): array
    {
        $declared = $this->rootTokens($sheet);
        $defects = [];

        // The tokens read BARE — `var(--name)`, with no fallback of its own, at least once; a token every read of which is
        // the fallback form (`var(--name, …)`, the cab's `--dv-*` carriers) keeps its fallback and is exempt.
        $m = [1 => $this->bareTokens($style)];

        $this->assertNotSame([], $m[1], 'the painter\'s style reads no token — the parse has stopped reading it');

        // The custom properties the painter sets on an element itself (an envelope's path) are its own.
        preg_match_all("/setProperty\\('--([a-z0-9_-]+)'/", $this->painterJs(), $own);
        $this->assertNotSame([], $own[1], 'the painter sets no property of its own — the parse has stopped reading it');

        $undeclared = array_values(array_diff(array_unique($m[1]), array_keys($declared), $own[1]));

        if ($undeclared !== []) {
            $defects['undeclared'] = 'the painter reads tokens the sheet does not declare: '.implode(', ', $undeclared);
        }

        if (preg_match('/#[0-9a-f]{3,6}\b/i', $style, $hex) === 1) {
            $defects['hex'] = "the painter's style carries a colour of its own ({$hex[0]}) — the palette's home is the sheet";
        }

        return $defects;
    }

    /**
     * @param  string  $js  every module of `public/js/floor3d/`
     * @return array<string, string>
     */
    private function floor3dTokenDefects(string $js, string $sheet): array
    {
        preg_match_all("/\\bcssColour\\('--([a-z0-9_-]+)'\\)/i", $js, $m);
        $this->assertNotSame([], $m[1], 'the 3-D floor reads no token — the parse has stopped reading it');

        $defects = [];
        $undeclared = array_values(array_diff(array_unique($m[1]), array_keys($this->rootTokens($sheet))));

        if ($undeclared !== []) {
            $defects['undeclared'] = 'the 3-D floor reads tokens the sheet does not declare: '.implode(', ', $undeclared);
        }

        if (preg_match_all('/\bcssColour\(/', $js) !== count($m[1])) {
            $defects['unread'] = 'a cssColour() call names its token by something other than a literal, so its token goes unchecked';
        }

        if (preg_match('/\bcssColour\([^)]*\)\s*(\|\||\?\?)/', $js) === 1) {
            $defects['copy'] = 'a cssColour() call carries a fallback — the palette\'s home is the sheet';
        }

        if (substr_count($js, 'getPropertyValue(') !== 1) {
            $defects['reader'] = 'a custom property is read other than through cssColour(), the one reader that throws where it is missing';
        }

        return $defects;
    }

    /** @return array<string, string> */
    private function doorDefects(string $sheet, string $scene): array
    {
        $tokens = $this->rootTokens($sheet);
        $defects = [];

        foreach (['door' => 'door', 'door-edge' => 'doorEdge', 'lobby-mat' => 'mat'] as $token => $ink) {
            $this->assertSame(1, preg_match("/^\\s*{$ink}: '(#[0-9a-f]{6})',/mi", $scene, $m), "INK.{$ink} is not in building-scene.js");

            if (strtolower($tokens[$token] ?? '') !== strtolower($m[1])) {
                $defects['door'] = "--{$token} is ".($tokens[$token] ?? 'undeclared')." on the sheet and INK.{$ink} is {$m[1]} in the lobby";
            }
        }

        return $defects;
    }

    /** @return array<string, string> the custom properties declared on the sheet's `:root`, name → value */
    private function rootTokens(string $sheet): array
    {
        $this->assertSame(1, preg_match('/:root\s*\{([^}]*)\}/', $sheet, $root), 'the sheet declares no :root block');
        preg_match_all('/--([a-z0-9_-]+)\s*:\s*([^;]+);/i', $root[1], $m);

        return array_combine($m[1], array_map('trim', $m[2]));
    }

    /** @return list<string> the custom properties a stylesheet text reads bare — `var(--name)` — at least once */
    private function bareTokens(string $css): array
    {
        preg_match_all('/var\(--([a-z0-9_-]+)\s*\)/i', $css, $m);

        return array_values(array_unique($m[1]));
    }

    /** The painter's style as the painter builds it — its exported `STYLE`, evaluated by `node`. */
    private function painterStyle(): string
    {
        $url = 'file://'.public_path('js/floor/painter.js');
        $out = [];
        exec('node --input-type=module -e '.escapeshellarg('const { STYLE } = await import('.json_encode($url).'); process.stdout.write(JSON.stringify(STYLE));').' 2>&1', $out, $rc);

        $this->assertSame(0, $rc, "node could not evaluate painter.js's STYLE:\n".implode("\n", $out));
        $style = json_decode(implode("\n", $out), true);
        $this->assertIsString($style, 'painter.js exports no STYLE string');

        return $style;
    }

    /** @return array<string, string> one page per kind of view the layout serves */
    private function pages(): array
    {
        $login = $this->get('/login')->assertOk()->getContent() ?: '';
        $user = User::factory()->twoFactorConfirmed()->create();

        return [
            'sign in' => $login,
            'the lobby' => $this->actingAs($user)->get('/dashboard')->assertOk()->getContent() ?: '',
            'the floor' => $this->actingAs($user)->get('/floor/aimla')->assertOk()->getContent() ?: '',
            'the console' => $this->actingAs($user)->get(route('admin.index'))->assertOk()->getContent() ?: '',
        ];
    }

    private function sheet(): string
    {
        return (string) file_get_contents(public_path(self::SHEET));
    }

    /** The painter's code — `painter.js` and the cab drawing its `STYLE` carries whole (`cab-paint.js`, card#12113). */
    private function painterJs(): string
    {
        return (string) file_get_contents(public_path('js/floor/painter.js'))
            .(string) file_get_contents(public_path('js/floor/cab-paint.js'));
    }

    private function floor3dJs(): string
    {
        return implode("\n", array_map('file_get_contents', (array) glob(public_path('js/floor3d').'/*.js')));
    }

    private function buildingSceneJs(): string
    {
        return (string) file_get_contents(public_path('js/lobby/building-scene.js'));
    }
}
