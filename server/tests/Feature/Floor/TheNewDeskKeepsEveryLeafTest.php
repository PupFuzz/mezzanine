<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **The new desk keeps every leaf** — card#11058 B1, `docs/design/FLOOR.md § 5.1`'s *the glance set*
 * (the operator's ruling of 2026-10-02, Q0 (a) + Q1 (B)): the desk draws exactly the ruled set, and
 * every fact it gave up is guaranteed in the drill-down panel AND the desk list.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE CHECK IS `desk-leaves-probe.mjs`, OVER THE REAL MODULES — `deskModel()`, `placeDesk()` /
 * `placeBubbles()`, `deskListLines()` and `renderDrillDown()` into a fake root holding the floor page's
 * own slots. Rule (i): every leaf of the committed baseline — the desk as it was drawn before this card
 * (`desk-leaves/fx-desk-leaves-before-11058.json`) — is carried by the panel without `detail` AND by
 * the list. Rule (ii): the desk draws exactly the expected set, a table of predicates each citing its
 * ruling. The population of rule (ii) is every seat of every fixture file plus the planted seats
 * (`desk-leaves/fx-desk-leaves-planted.json`), as their variants; the probe derives it on every run.
 *
 * ⛔ EVERY CRITERION OF THE DESIGN's § 5 B1 IS AN ASSERTION WITH A PLANTED CONTROL seen red here: the
 * module mutations go through `mutatedModules()`, one anchored edit each; the controls on the guard
 * itself (the partition's lock, a ruling, the baseline's keys, the page's slots) mutate a copy of the
 * probe or of its inputs. One `node` process judges every mutated tree of a test.
 */
class TheNewDeskKeepsEveryLeafTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/desk-leaves-probe.mjs';

    private const DATA = __DIR__.'/desk-leaves';

    /** `desk-layout.js`'s § 7.4 fade (card#12346) — the anchor its controls replace. */
    private const FADE = "    if (desk.lag !== null) {\n        for (const e of elements) {\n            e.opacity = FOLD_LAG_OPACITY;\n        }\n    }\n";

    /** The treatment the fade replaced, planted back: § 7.4's hatched overlay over the art column, the art at full opacity. */
    private const HATCH = "    if (desk.lag !== null) {\n        rect('lag-overlay', 'lag', { x: 0, y: 0, w: ART_W, h: 200 });\n    }\n";

    /** How many `node` processes judge a batch of mutated trees at once. */
    private const PARALLEL = 4;

    /** How many scratch files this test has written — each is removed as the application is torn down. */
    private int $scratch = 0;

    // ── GREEN ──────────────────────────────────────────────────────────────────────────────────

    public function test_green_the_shipped_desk_keeps_every_leaf_and_draws_exactly_the_ruled_set(): void
    {
        $out = $this->probeRun();
        $result = $out['results'][0];

        $this->assertGreaterThan(0, $out['baseline']['desks'], 'the baseline holds no desk — rule (i) would read nothing');
        $this->assertGreaterThan(0, $result['leaves'], 'no baseline leaf was checked — rule (i) read nothing');
        $this->assertGreaterThan(0, $out['population']['fixture_seats'], 'the fixture walk found no seat — rule (ii) would read nothing');
        $this->assertGreaterThan(0, $out['population']['planted'], 'the planted seats were not read');
        $this->assertGreaterThan(0, $result['desks'], 'rule (ii) judged no desk');
        $this->assertSame([], $result['findings'], $this->say($result['findings']));
    }

    // ── 1. Typed list ──────────────────────────────────────────────────────────────────────────

    /** Criterion 1: a leaf matches only a list line of its own role — the `unrecognised:` line's leaves red without it. */
    public function test_1_the_list_is_read_typed_and_the_unrecognised_line_is_owed_by_every_seat_carrying_one(): void
    {
        $dir = $this->listDropped('unrecognised');
        $findings = $this->probeRun([$dir])['results'][0]['findings'];
        $red = $this->desksWith($findings, fn (array $f): bool => $f['rule'] === 'i-list' && $f['homes'] === ['unrecognised']);

        $owed = $this->baselineDesksWith(fn (array $l): bool => in_array($l[0], ['unrecognised', 'badge.unrecognised'], true));

        $this->assertNotSame([], $owed, 'no baseline desk carries an unrecognised value — the control has nothing to bite on');
        $this->assertSame([], array_values(array_diff($owed, $red)),
            'CONTROL (the unrecognised: line dropped) did not red on every seat carrying one');
    }

    // ── 2. The parts are a partition ───────────────────────────────────────────────────────────

    /**
     * Criterion 2: no rendered text gives both itself and a piece of itself. The property is asserted
     * directly (the green's `partition` findings are none); its control removes the lock — the
     * design-time `parts()` — and the property reds; and with the list read untyped, the dropped
     * `unrecognised:` line reds on the `plant-badges-sparkle…` seats whose one unrecognised value is that
     * badge only while the lock holds.
     */
    public function test_2_the_parts_of_a_text_are_a_partition(): void
    {
        $unlocked = $this->probeCopy('const overlaps = (t, p) => t.taken.some((q) => q.s < p.e && p.s < q.e);',
            'const overlaps = () => false;');

        $this->assertNotSame([], array_filter($this->probeRun([], [], $unlocked)['results'][0]['findings'], fn ($f) => $f['rule'] === 'partition'),
            'CONTROL (the partition\'s lock removed) did not red the property');

        // The seats whose one unrecognised value is the `sparkle` badge: there the `badges:` line can give
        // `badges: sparkle` AND `sparkle` only by giving a text and its own piece.
        $dropped = $this->listDropped('unrecognised');
        $sparkle = fn (array $findings): array => array_values(array_filter(
            $this->desksWith($findings, fn (array $f): bool => $f['rule'] === 'i-list'),
            fn (string $key): bool => str_contains($key, '|plant-badges-sparkle') && ! str_contains($key, 'glitter'),
        ));

        $this->assertNotSame([], $sparkle($this->probeRun([$dropped], ['--untyped-list'])['results'][0]['findings']),
            'CONTROL (untyped, the unrecognised: line dropped) did not red on the plant-badges-sparkle seats');
        $this->assertSame([], $sparkle($this->probeRun([$dropped], ['--untyped-list'], $unlocked)['results'][0]['findings']),
            'without the lock the untyped list still caught the drop — the control no longer shows what the lock adds');
    }

    // ── 3. `hidden` on every node ──────────────────────────────────────────────────────────────

    public function test_3_a_hidden_row_is_never_a_part(): void
    {
        $dir = $this->mutatedModules(['../drilldown/main.js', "        li.textContent = row.text;\n",
            "        li.textContent = row.text;\n        li.hidden = selector === '[data-panel-badges]' || selector === '[data-panel-interns]';\n"]);
        $findings = $this->probeRun([$dir])['results'][0]['findings'];

        foreach (['badges', 'interns'] as $slot) {
            $this->assertNotSame([], array_filter($findings, fn ($f) => $f['rule'] === 'i-panel' && in_array($slot, $f['homes'], true)),
                "CONTROL (every [data-panel-{$slot}] row hidden) did not red");
        }
    }

    // ── 4. `+N more` is a leaf ─────────────────────────────────────────────────────────────────

    public function test_4_the_more_tags_are_leaves(): void
    {
        [$list, $layout] = $this->probeRun([
            $this->listDropped('stool-more'),
            $this->mutatedModules(['../floor/desk-layout.js',
                "        text('stool-more', 'side_table', MORE(more), R['stool-more']);\n", '']),
        ])['results'];

        $this->assertNotSame([], array_filter($list['findings'], fn ($f) => $f['rule'] === 'i-list' && $f['kind'] === 'stool-more'),
            'CONTROL (MORE(table.more) dropped from the list) did not red');
        $this->assertNotSame([], array_filter($layout['findings'], fn ($f) => $f['rule'] === 'ii-missing' && $f['kind'] === 'stool-more'),
            'CONTROL (the stool tag dropped from the desk) did not red');

        $badgeTag = $this->baselineDesksWith(fn (array $l): bool => $l[0] === 'badge-more');
        $this->assertNotSame([], $badgeTag, 'no baseline desk drew the badge row\'s +N more — criterion 4\'s badge half reads nothing');

        $badgesDropped = $this->probeRun([$this->listDropped('badges')])['results'][0]['findings'];
        $this->assertNotSame([], array_filter($badgesDropped, fn ($f) => $f['rule'] === 'i-list' && $f['kind'] === 'badge-more'),
            'CONTROL (the badges line dropped) did not red on a badge the +N more tag counted');
    }

    // ── 5. Baseline keys unique ────────────────────────────────────────────────────────────────

    public function test_5_the_baseline_keys_are_unique_at_load(): void
    {
        $text = (string) file_get_contents(self::DATA.'/fx-desk-leaves-before-11058.json');
        $this->assertSame(1, preg_match('/^( {4}"[^"]*": \{"seat":[^\n]*),\n/m', $text, $m), 'the baseline\'s first desk line did not parse');

        $root = $this->scratchDir();
        file_put_contents($root.'/fx-desk-leaves-before-11058.json', str_replace($m[0], $m[0].$m[1].",\n", $text));
        copy(self::DATA.'/fx-desk-leaves-planted.json', $root.'/fx-desk-leaves-planted.json');

        $this->assertNotSame([], array_filter($this->probeRun([], ['--root', $root])['results'][0]['findings'], fn ($f) => $f['rule'] === 'baseline'),
            'CONTROL (two baseline desks under one key) did not red at load');
    }

    // ── 6. One plant per home ──────────────────────────────────────────────────────────────────

    public function test_6_every_panel_slot_the_guard_types_to_is_a_home_its_plant_reds(): void
    {
        $homes = $this->probeRun()['panel_homes'];
        $this->assertNotSame([], $homes);

        $dirs = array_map(fn (string $slot): string => $this->mutatedModules(['../drilldown/main.js',
            "'[data-panel-{$slot}]'", "'[data-panel-{$slot}-planted]'"]), $homes);

        foreach ($this->probeRun($dirs)['results'] as $i => $result) {
            $this->assertNotSame([], array_filter($result['findings'], fn ($f) => str_starts_with($f['rule'], 'i-panel') && in_array($homes[$i], $f['homes'], true)),
                "CONTROL ([data-panel-{$homes[$i]}] emptied) did not red");
        }
    }

    public function test_6_every_line_role_of_the_list_is_a_home_its_plant_reds(): void
    {
        $roles = $this->probeRun()['list_homes'];
        $this->assertNotSame([], $roles);

        foreach ($this->probeRun(array_map(fn (string $role): string => $this->listDropped($role), $roles))['results'] as $i => $result) {
            $this->assertNotSame([], array_filter($result['findings'], fn ($f) => $f['rule'] === 'i-list' && in_array($roles[$i], $f['homes'], true)),
                "CONTROL (the list's {$roles[$i]} line dropped) did not red");
        }
    }

    // ── 7. Plants as module mutations; the adapter ─────────────────────────────────────────────

    /** Criterion 7: each ruled element's drop, and each thing outside the set, planted in the module it would live in. */
    public function test_7_every_ruled_element_dropped_or_added_reds_rule_ii(): void
    {
        $layout = '../floor/desk-layout.js';
        $plants = [
            // § 7.4's fade (card#12346): dropped, drawn on a desk without the badge, and the old hatch drawn in its place.
            'the fade' => [[$layout, "            e.opacity = FOLD_LAG_OPACITY;\n", ''], 'ii-missing', 'fold-lag.fade'],
            'the fade on every desk' => [[$layout, "    if (desk.lag !== null) {\n        for (const e of elements) {", "    if (true) {\n        for (const e of elements) {"], 'ii-extra', 'fold-lag.fade'],
            'the hatch drawn back' => [[$layout, self::FADE, self::HATCH], 'ii-extra', 'lag-overlay'],
            'the descriptor' => [[$layout, "        text('monitor-text', 'monitor', desk.action === null ? desk.desk_label : desk.monitor.text, R['monitor-text'],\n            { role: 'screen', lit: desk.monitor.lit });\n", ''], 'ii-missing', 'monitor-text'],
            'the quiet age' => [[$layout, "    text('quiet-age', 'quiet_age', desk.quiet_age, R['quiet-age']);\n", ''], 'ii-missing', 'quiet-age'],
            'the flag off by one' => [[$layout, 'const n = flagCount(desk, row);', 'const n = flagCount(desk, row) + 1;'], 'ii-missing', 'flag'],
            'the flag dropped' => [[$layout, "        elements.push({\n            kind: 'flag',", "        false && elements.push({\n            kind: 'flag',"], 'ii-missing', 'flag'],
            'the chip read from render_state' => [[$layout, 'fit(desk.render_state.recognised ? desk.glyph : UNRECOGNISED,', 'fit(desk.render_state.value,'], 'ii-missing', 'chip'],
            'the 8th intern' => [[$layout, "    const shown = stools.slice(0, STOOL_CAP);\n    const more = (desk.side_table.more ?? 0) + (stools.length - shown.length);",
                "    const shown = stools.slice(0, STOOL_CAP - 1);\n    const more = (desk.side_table.more ?? 0) + Math.max(0, stools.length - STOOL_CAP);"], 'ii-missing', 'stool'],
            'unrecognised badges in the row' => [[$layout, 'const known = desk.badges.filter((id) => !unknown.has(id));', 'const known = desk.badges;'], 'ii-extra', 'badge'],
            'fold_lag out of the row' => [[$layout, '...known.filter((id) => TREATMENT_BADGES.includes(id)),', "...known.filter((id) => TREATMENT_BADGES.includes(id) && id !== 'fold_lag'),"], 'ii-missing', 'badge'],
            'config_invalid out of the row' => [[$layout, '...known.filter((id) => TREATMENT_BADGES.includes(id)),', "...known.filter((id) => TREATMENT_BADGES.includes(id) && id !== 'config_invalid'),"], 'ii-missing', 'badge'],
            'the label line' => [[$layout, "    text('label', 'desk_label', desk.desk_label, R.label);\n", ''], 'ii-missing', 'label'],
            'the currency label' => [[$layout, "    text('currency', 'desk_currency', desk.desk_currency, R.currency);\n", ''], 'ii-missing', 'currency'],
            'the lag line' => [[$layout, "    text('lag', 'lag', desk.lag?.line ?? null, R.lag);\n", ''], 'ii-missing', 'lag'],
            'the nameplate' => [[$layout, "    elements.push({\n        kind: 'nameplate',", "    false && elements.push({\n        kind: 'nameplate',"], 'ii-missing', 'nameplate'],
            'the chip' => [[$layout, "    elements.push({\n        kind: 'chip',", "    false && elements.push({\n        kind: 'chip',"], 'ii-missing', 'chip'],
            'a marker drawn' => [[$layout, "    rect('plate', 'nameplate', R.plate);\n", "    rect('plate', 'nameplate', R.plate);\n    rect('marker', null, R.plate);\n"], 'ii-extra', 'marker'],
            'the monitor dropped with the art' => [[$layout, "    rect('monitor', 'monitor', R.monitor, { lit: desk.monitor.lit });\n",
                "    if (!ctx.placeholder) rect('monitor', 'monitor', R.monitor, { lit: desk.monitor.lit });\n"], 'ii-missing', 'monitor.lit'],
            'the dimming lost (the placed desk lit full)' => [['../floor/scene.js', "        lighting: model.lighting,\n        bubble_model: bubble,",
                "        lighting: 'full',\n        bubble_model: bubble,"], 'ii-missing', 'group.lighting'],
            'motion forced' => [['../floor/scene.js', "    const moved = elements.map((e) => Object.freeze({\n        ...e,\n",
                "    const moved = elements.map((e) => Object.freeze({\n        ...e,\n        ...(e.kind === 'character' ? { animation: { ...e.animation, motion: true } } : {}),\n"],
                'ii-missing', 'character.motion'],
        ];

        $results = $this->probeRun(array_map(fn (array $p): string => $this->mutatedModules($p[0]), array_values($plants)))['results'];

        foreach (array_keys($plants) as $i => $name) {
            [, $rule, $kind] = $plants[$name];
            $hit = array_filter($results[$i]['findings'], fn ($f) => $f['rule'] === $rule && $f['kind'] === $kind);

            $this->assertNotSame([], $hit, "CONTROL ({$name}) did not red as {$rule} {$kind}: ".$this->say($results[$i]['findings']));
        }
    }

    // ── 8. The gauge's % is read ───────────────────────────────────────────────────────────────

    public function test_8_the_gauge_percentage_is_the_models_own_string(): void
    {
        $dir = $this->mutatedModules(['../floor/desk-layout.js', "text('gauge-pct', 'gauge', gauge.pct, R['gauge-pct']);",
            "text('gauge-pct', 'gauge', `\${Math.round(gauge.bar)}%`, R['gauge-pct']);"]);

        $this->assertNotSame([], array_filter($this->probeRun([$dir])['results'][0]['findings'], fn ($f) => $f['rule'] === 'ii-missing' && $f['kind'] === 'gauge-pct'),
            'CONTROL (the % re-formatted on the desk) did not red');
    }

    // ── 9. The expected set is data citing its ruling ──────────────────────────────────────────

    public function test_9_every_row_of_the_expected_set_cites_its_ruling_and_a_failure_prints_it(): void
    {
        $out = $this->probeRun();

        $this->assertNotSame([], $out['rows']);

        foreach ($out['rows'] as $row) {
            $this->assertNotSame('', trim((string) $row['ruling']), "the expected-set row {$row['kind']} cites no ruling");
        }

        $unruled = $this->probeCopy("ruling: 'Q5 (b) — the quiet age stays on the desk' },", "ruling: '' },");
        $this->assertNotSame([], array_filter($this->probeRun([], [], $unruled)['results'][0]['findings'], fn ($f) => $f['rule'] === 'ruling'),
            'CONTROL (a row with no ruling) did not fail the build');

        // A rule (ii) failure carries the row's ruling, which `say()` prints beside it.
        $dir = $this->mutatedModules(['../floor/desk-layout.js', "    text('quiet-age', 'quiet_age', desk.quiet_age, R['quiet-age']);\n", '']);
        $missing = array_values(array_filter($this->probeRun([$dir])['results'][0]['findings'], fn ($f) => $f['rule'] === 'ii-missing'));

        $this->assertNotSame([], $missing);
        $this->assertStringContainsString('Q5 (b)', $this->say($missing), 'a rule (ii) failure does not print its ruling');
    }

    // ── 10. No raw unrecognised string on the desk ─────────────────────────────────────────────

    public function test_10_no_raw_unrecognised_string_is_drawn_on_the_desk(): void
    {
        $dir = $this->mutatedModules(['../floor/desk-layout.js',
            'const known = desk.badges.filter((id) => !unknown.has(id));', 'const known = desk.badges;']);

        $noRaw = array_filter($this->probeRun([$dir])['results'][0]['findings'], fn ($f) => $f['rule'] === 'no-raw');

        $this->assertNotSame([], $noRaw, 'CONTROL (unrecognised badges re-admitted to the row) did not red Q0');

        // A 64-character single-token id is drawn CUT in a chip: still the raw id on the desk
        // (`raw-on-desk.mjs`, review r1 m1). The planted seat carries one.
        $this->assertNotSame([], array_filter($noRaw, fn ($f) => str_contains($f['where'], 'plant-unrec-badge-single-token')),
            'CONTROL (a cut single-token raw id in the row) did not red Q0');

        // The nameplate is outside the predicate: `plant-dreaming`'s name carries its raw state's word,
        // and the green above holds it — so the seat must be in the population.
        $this->assertNotSame([], $this->baselineDesksWith(fn (array $l): bool => $l[0] === 'nameplate' && $l[2] === 'plant-dreaming'),
            'the plant-dreaming seat is not in the population — the nameplate exclusion is untested');
    }

    /**
     * Rule (ii) accepts a text drawn cut only when its whole value does not fit the width design § 2.2
     * gives it (review r1 m2): a nameplate cut at 30 px fits whole in 148 and reds.
     */
    public function test_ii_a_text_is_drawn_cut_only_when_its_whole_value_does_not_fit(): void
    {
        $dir = $this->mutatedModules(['../floor/desk-layout.js', 'const PLATE_TEXT_W = 148;', 'const PLATE_TEXT_W = 30;']);

        $this->assertNotSame([], array_filter($this->probeRun([$dir])['results'][0]['findings'], fn ($f) => $f['rule'] === 'ii-cut-fits' && $f['kind'] === 'nameplate'),
            'CONTROL (the nameplate cut though it fits) did not red');
    }

    /**
     * The PAINTER puts every node of a desk exactly where its layout element is, and inside that desk's box
     * (`painter-probe.mjs`, review r1 m3 and r2) — the class of a desk-local offset painted as an absolute
     * one, and of a node displaced INSIDE its box, which containment alone reads clean.
     */
    public function test_the_painter_draws_every_node_at_its_layout_element_and_inside_its_desks_box(): void
    {
        $shipped = $this->painterRun();

        $this->assertGreaterThan(0, $shipped['painted'], 'the painter probe read no painted node');
        $this->assertSame([], $shipped['defects']);

        // card#11058 PR-C: both forms of an intern — the sprite and § 9 F14's per-stool glyph — titled and
        // untitled, were painted and held to their elements, and the reorder check read interns.
        foreach (['sprite', 'glyph', 'untitled_sprite', 'untitled_glyph', 'swapped'] as $form) {
            $this->assertGreaterThan(0, $shipped['interns'][$form], "the painter probe painted no intern as {$form} — that leg reads nothing");
        }

        // card#12448: interns were painted both typing (a moving desk) and still (a desk that draws no motion).
        foreach (['typing', 'still'] as $form) {
            $this->assertGreaterThan(0, $shipped['intern_forms'][$form], "the painter probe painted no intern {$form} — that half of A23 reads nothing");
        }

        // § 6.2 A17: the leg's scene carried the heartbeat's row, with a frame to run.
        $this->assertSame([['animation_id' => 'A17', 'frames' => 1]], $shipped['room_tick']['effects']);

        // § 6.2 A5, A11, A12: the leg's scene drew its one desk and carried the three rows at it, each with a frame to run.
        $this->assertSame(1, $shipped['desk_rows']['desk']);
        $this->assertSame(array_map(fn (string $id): array => ['animation_id' => $id, 'frames' => 1, 'at_desk' => true], ['A5', 'A11', 'A12']),
            $shipped['desk_rows']['effects']);

        $controls = [
            "a heartbeat's room tick drawn over the band" => ['../floor/painter.js',
                "            if (fx.animation_id === 'A24') {",
                "            if (fx.target === 'band') {\n                node('circle', { r: 12 }, layer);\n            }\n\n            if (fx.animation_id === 'A24') {"],
            'a mark drawn at the point of any effect with no drawing of its own' => ['../floor/painter.js',
                "            if (fx.animation_id === 'A24') {",
                "            if (fx.at && fx.frames > 0) {\n                node('circle', { cx: fx.at.x, cy: fx.at.y, r: 12 }, layer);\n            }\n\n            if (fx.animation_id === 'A24') {"],
            'the badge text drawn at its desk-local offset' => ['../floor/painter.js', 'x: e.x + e.text_dx, id', 'x: e.text_dx, id'],
            // In-box displacements (review r2): each stays inside the box, so only the equality reds.
            "the chip's rect drawn 40 px right of its element" => ['../floor/painter.js',
                'x: e.x, y: e.y, width: e.w, height: e.h, rx: 7', 'x: e.x + 40, y: e.y, width: e.w, height: e.h, rx: 7'],
            "an intern's glyph drawn 10 px right in its rect" => ['../floor/painter.js',
                'x: e.x + (e.w - STOOL_GLYPH) / 2,', 'x: e.x + (e.w - STOOL_GLYPH) / 2 + 10,'],
            // Q2: the nameplate measured in the fact role and drawn in the name role.
            'the nameplate measured in the wrong type role' => ['../floor/desk-layout.js',
                "fit(desk.nameplate, PLATE_TEXT_W, measure, 'name')", 'fit(desk.nameplate, PLATE_TEXT_W, measure)'],
            // § 5.4 / AT-D3-11: an unrecognised state painted as a healthy recognised chip (review r1 MAJOR-1).
            'an unrecognised state painted as a working chip' => ['../floor/painter.js',
                "e.unrecognised ? 'unrecognised' : `state-\${e.render_state}`,", "`state-\${e.unrecognised ? 'working' : e.render_state}`,"],
            "a held seat's chip not marked unconfirmed" => ['../floor/painter.js', "e.unconfirmed ? 'unconfirmed' : null,", 'null,'],
            // The page's real measurer measuring the name role in the fact font (review r1 MINOR-1).
            "the page's measurer in one font for every role" => ['../floor/painter.js', 'context.font = type.font;', 'context.font = TYPE_ROLES.fact.font;'],
            // The text classes of the badge and the flag (PR #269 review r2's residue): the flag's text
            // painted in the badge's ink.
            "the flag's text painted as a badge's" => ['../floor/painter.js', "e.kind === 'badge' ? 'badge-text' : 't-flag'", "'badge-text'"],
            // card#11058 PR-C — the interns. Q3: keyed by their place in the row rather than their call
            // (the probe's reorder check and its tree-key check both read it).
            'an intern keyed by its place in the row' => ['../floor/desk-layout.js',
                'key: internKey(desk.seat_id, stool.call_id),', 'key: internKey(desk.seat_id, `intern${i}`),'],
            'an untitled intern drawn solid' => ['../floor/painter.js', "e.untitled ? 'intern untitled' : 'intern'", "'intern'"],
            "an untitled intern's dashed edge dropped" => ['../floor/painter.js',
                "node('rect', { x: e.x, y: e.y, width: e.w, height: e.h, rx: 3, class: 'intern-edge' }, g);", ''],
            // The designer's rulings on the untitled look (card#11058 PR-C): the edge's corners and width.
            "the untitled edge's rx dropped" => ['../floor/painter.js', "rx: 3, class: 'intern-edge'", "class: 'intern-edge'"],
            "the untitled edge's stroke width dropped" => ['../floor/painter.js',
                'stroke:var(--scene-stool);stroke-width:1.5;stroke-dasharray:3 2}', 'stroke:var(--scene-stool);stroke-dasharray:3 2}'],
            'an intern drawn as the glyph with its art intact' => ['../floor/painter.js', '                    if (e.art) {', '                    if (false) {'],
            "an intern's sprite outside its clipping viewport" => ['../floor/painter.js',
                "heldArt(g, drawn, e, cls, e.key);",
                "heldArt(g, drawn, { ...e, overdraw: e }, cls, e.key);"],
            // An intern's key is minted per dispatch: the painter drops the frames of each one it no longer
            // draws — its Map is the only cache (card#11046: the tree holds none, and has no forget()).
            "an intern no longer drawn kept in the painter's frames" => ['../floor/painter.js',
                "                for (const key of [...frames.keys()].filter((k) => k.startsWith(`\${asset}~`))) {\n                    frames.delete(key);\n                }", ''],
            // card#12448 — § 6.2 A23: the intern types exactly while its stool's rendering moves, from its own offset,
            // and the rendering is held by its interns' own `activity_state` and moves while the desk's treatment permits it
            // (card#12451).
            'an intern that never types' => ['../floor/painter.js',
                "heldArt(g, drawn, e, cls, e.key);",
                "heldArt(g, drawn, { ...e, animation: null }, cls, e.key);"],
            "an intern typing off its desk's render rather than its stool's own" => ['../floor/painter.js',
                "heldArt(g, drawn, e, cls, e.key);",
                "heldArt(g, drawn, { ...e, animation: desk.held }, cls, e.key);"],
            'an intern typing on a desk whose treatment stills it' => ['../desk/desk-render.js',
                "return heldRendering('A23', permitted, reduce);", "return heldRendering('A23', true, reduce);"],
            // card#11046 — AT-D3-24's painter half, each planted in the shipped module the painter draws it through.
            'a character shown through an image that is not an SVG document (a raster frame)' => ['../floor/cab-paint.js',
                'export const svgUri = (doc) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(doc)}`;',
                'export const svgUri = (doc) => `data:image/png;base64,${encodeURIComponent(doc)}`;'],
            'a canvas made for a character' => ['../floor/painter.js',
                '                frames.set(key, { uris: drawn.frames.map(svgUri), loopFrom: drawn.loopFrom });', "                document.createElement('canvas');\n                frames.set(key, { uris: drawn.frames.map(svgUri), loopFrom: drawn.loopFrom });"],
            'a desk that loses its character for a pose it has no frame for' => ['../floor/painter.js',
                'const drawn = characterFrames(desk.seat_id, e.asset, e.species, { pose: e.pose, glyph: e.glyph, desk_top: e.desk_top, clear: e.clear });',
                "const drawn = e.pose === 'asleep' ? null : characterFrames(desk.seat_id, e.asset, e.species, { pose: e.pose, glyph: e.glyph, desk_top: e.desk_top, clear: e.clear });"],
            // card#12159 — the desk draws the tree's frames for its POSE: the walk drawn for every pose (the
            // defect the sleeper was hidden behind), the pose's frames drawn without the desk's edge, and a held
            // loop stepping the walk's three frames whatever the drawing holds.
            "a desk drawn in the walk's frames whatever its pose" => ['../floor/painter.js',
                'characters.poseFrames(seatId, { pose: at.pose, glyph: at.glyph ?? null, deskTop: at.desk_top, clear: at.clear, species })', '{ frames: characters.walkFrames(seatId, species), loopFrom: 0 }'],
            "a pose's frames drawn without the desk's top edge" => ['../floor/desk-layout.js',
                "desk_top: (R['desk-sprite'].y - R.character.y) / R.character.h,", 'desk_top: 0.5,'],
            'a held loop that steps three frames whatever the drawing holds' => ['../floor/painter.js',
                "el.setAttribute('href', uris[loopFrom + ((tick + offset) % (uris.length - loopFrom))]);", "el.setAttribute('href', uris[loopFrom + ((tick + offset) % 3)]);"],
            // card#12187 — § 6.2's per-seat loop phase: a moving loop started at frame 0 whatever its seat's offset.
            "a moving held loop started at frame 0, not at its seat's offset" => ['../floor/painter.js',
                'art(g, moves ? uris[loopFrom + offset] : uris[0], e.overdraw,', 'art(g, uris[0], e.overdraw,'],
            // card#12187 — § 10.4 item 4's tree → painter interface: the loop's start dropped (the moving loop steps the
            // still as one of its frames), the offset drawn over the list's length and not the loop's, and a sleeper's
            // image drawn in its element's rect instead of its overdraw.
            "the held loop's start dropped" => ['../floor/painter.js',
                "el.setAttribute('href', uris[loopFrom + ((tick + offset) % (uris.length - loopFrom))]);", "el.setAttribute('href', uris[(tick + offset) % uris.length]);"],
            "a loop offset drawn over the list's length, not the loop's" => ['../floor/painter.js',
                'characters.loopOffset(key, uris.length - loopFrom)', 'characters.loopOffset(key, uris.length)'],
            "a sleeper drawn in its element's rect, not its overdraw" => ['../floor/painter.js',
                'art(g, moves ? uris[loopFrom + offset] : uris[0], e.overdraw,', 'art(g, moves ? uris[loopFrom + offset] : uris[0], e,'],
            // card#12187 impl review N5: a walk stepped from past its stand frame, and a desk's frames cached without its pose.
            "a walker's walk stepped from loopFrom 1" => ['../floor/painter.js',
                'stepping.push([el, drawn.uris, drawn.loopFrom, 0, window]);', 'stepping.push([el, drawn.uris, 1, 0, window]);'],
            "a desk's frames cached without its pose" => ['../floor/painter.js',
                '`${asset}#${at.pose}/${at.glyph ?? \'\'}@${at.desk_top}`', '`${asset}#/${at.glyph ?? \'\'}@${at.desk_top}`'],
            // N8: a frame list copied onto the element instead of held in the painter's Map.
            "a held loop's frames copied onto the element" => ['../floor/painter.js',
                "            stepping.push([el, uris, loopFrom, offset]);\n        }", "            el.dataset.frames = JSON.stringify(uris);\n        }"],
            // § 9 F14's two causes for a code-drawn character (§ 10.2): unreported, or thrown out of the paint.
            'a tree that failed to load left unreported' => ['../floor/painter.js',
                "        if (characters === null || typeof species !== 'string') {\n            report(asset);", "        if (characters === null || typeof species !== 'string') {\n            void asset;"],
            // card#12443 — AT-D3-24's body legs: the seat's frames drawn from its key alone, the delivered species
            // dropped (the operator's "two characters have the same image", re-made); the frame cache keyed on the
            // asset alone; a species the tree does not hold drawn as the key's own body instead of F14. card#13258 — an
            // intern drawn in a body not its own (its key's draw, its seat's), its frames cached without its species, and
            // an intern — seated or walking — with no species drawn in some body rather than F14.
            "a seat drawn from its key, the delivered species dropped" => ['../floor/painter.js',
                "characters.poseFrames(seatId, { pose: at.pose, glyph: at.glyph ?? null, deskTop: at.desk_top, clear: at.clear, species })",
                "characters.poseFrames(seatId, { pose: at.pose, glyph: at.glyph ?? null, deskTop: at.desk_top, clear: at.clear })"],
            "a character's frames cached on the asset alone, not its species" => ['../floor/painter.js',
                '`${asset}#${at.pose}/${at.glyph ?? \'\'}@${at.desk_top}`}~${species}`;', '`${asset}#${at.pose}/${at.glyph ?? \'\'}@${at.desk_top}`}`;'],
            "an unheld species drawn as the key's own body" => ['../floor/painter.js',
                "                frames.set(key, { uris: drawn.frames.map(svgUri), loopFrom: drawn.loopFrom });\n            } catch {\n                report(asset);",
                "                frames.set(key, { uris: drawn.frames.map(svgUri), loopFrom: drawn.loopFrom });\n            } catch {\n                frames.set(key, { uris: characters.poseFrames(seatId, { pose: at?.pose ?? 'present', deskTop: at?.desk_top ?? 0.5, clear: at?.clear }).frames.map(svgUri), loopFrom: 0 });\n                return frames.get(key);"],
            "an intern drawn in its key's own body, its delivered species dropped" => ['../floor/painter.js',
                'characters.internFrames(seatId, species)', 'characters.internFrames(seatId)'],
            "an intern drawn in its seat's body" => ['../floor/desk-layout.js',
                '            species: stool.species,', '            species: desk.species,'],
            "an intern's frames cached without its species" => ['../floor/painter.js',
                '`${asset}#${at.pose}/${at.glyph ?? \'\'}@${at.desk_top}`}~${species}`;', '`${asset}#${at.pose}/${at.glyph ?? \'\'}@${at.desk_top}`}${intern === null ? `~${species}` : \'\'}`;'],
            "an intern with no species drawn in its seat's body" => ['../floor/desk-layout.js',
                '            species: stool.species,', '            species: stool.species ?? desk.species,'],
            "a walking intern with no species drawn in some body" => ['../floor/desk-layout.js',
                'species: fx.species, intern: true,', "species: fx.species ?? 'otter', intern: true,"],
            // § 9 F14's third cause (§ 10.2): an undecodable frame's <image> error event, unreported.
            "an undecodable frame's error event left unreported" => ['../floor/painter.js',
                "        el.addEventListener('error', () => report(asset ?? href), { once: true });\n", ''],
            // The held loop's list reset at every paint, so no detached node is stepped for the page's life.
            "the held loop's list kept across paints" => ['../floor/painter.js', "        stepping = [];\n", ''],
            "a generator's throw for one key let out of the paint" => ['../floor/painter.js',
                "            } catch {\n                report(asset);\n\n                return null;\n            }", "            } finally {\n                void asset;\n            }"],
        ];

        foreach ($controls as $what => $edit) {
            $defects = $this->painterRun(dirname($this->mutatedModules($edit)))['defects'];

            $this->assertNotSame([], $defects, "CONTROL ({$what}) did not red");

            if ($what !== 'the badge text drawn at its desk-local offset') {
                $this->assertSame([], array_values(array_filter($defects, fn (string $d): bool => str_contains($d, "leaves the desk's box"))),
                    "CONTROL ({$what}) left the box — it is planted to stay inside it, where containment alone reads clean");
            }
        }
    }

    /**
     * § 7.4's fade (card#12346, the operator's ruling of 2026-10-25): a desk whose seat carries `fold_lag` draws its art —
     * the chair, the character, the desk, the monitor's frame, the desk props and the side table, or F14's placeholder —
     * in one group at `FOLD_LAG_OPACITY`, and every fact at full opacity; a desk without the badge draws every node at
     * full opacity. `painter-probe.mjs` reads it on what was painted, and the figure is held to § 12's *Fold-lag fade* row.
     */
    public function test_a_fold_lagged_desk_draws_its_art_faded_and_a_healthy_desk_at_full_opacity(): void
    {
        $fadeDefects = fn (array $run): array => array_values(array_filter($run['defects'], fn (string $d): bool => str_contains($d, "§ 7.4's fade")));
        $shipped = $this->painterRun();

        $this->assertGreaterThan(0, $shipped['fade']['faded'], 'no fold_lag desk was painted — the faded half reads nothing');
        $this->assertGreaterThan(0, $shipped['fade']['full'], 'no desk without fold_lag was painted — the full-opacity half reads nothing');
        $this->assertSame([], $fadeDefects($shipped));
        $this->assertSame($this->foldLagFadeRow(), $shipped['fade']['opacity'], "desk-layout.js's FOLD_LAG_OPACITY is not § 12's *Fold-lag fade* figure");

        // The old treatment planted back — the hatch drawn over the art column, the art at full opacity.
        $hatched = $this->mutatedModules(['../floor/desk-layout.js', self::FADE, self::HATCH]);
        $painter = dirname($hatched).'/floor/painter.js';
        $this->assertSame(1, substr_count((string) file_get_contents($painter), "                case 'plate':\n"), "the hatch control's painter anchor is not in painter.js exactly once");
        file_put_contents($painter, str_replace("                case 'plate':\n", "                case 'plate':\n                case 'lag-overlay':\n", (string) file_get_contents($painter)));

        $controls = [
            'the old hatch planted back' => [dirname($hatched), 'at opacity 1, not '],
            'the facts faded with the art' => [dirname($this->mutatedModules(['../floor/painter.js',
                "            if (e.opacity === undefined) {\n                faded = null;", "            if (false) {\n                faded = null;"])), 'not 1 on a fold_lag desk'],
            'the fade on a desk without fold_lag' => [dirname($this->mutatedModules(['../floor/desk-layout.js',
                "    if (desk.lag !== null) {\n        for (const e of elements) {", "    if (true) {\n        for (const e of elements) {"])), 'on a desk without fold_lag'],
            'each faded element in a group of its own' => [dirname($this->mutatedModules(['../floor/painter.js',
                '            } else if (faded === null) {', '            } else {'])), 'fold-lag group(s) on a desk with fold_lag'],
        ];

        foreach ($controls as $what => [$tree, $needle]) {
            $hit = array_filter($fadeDefects($this->painterRun($tree)), fn (string $d): bool => str_contains($d, $needle));

            $this->assertNotSame([], $hit, "CONTROL ({$what}) did not red the fade leg with «{$needle}»");
        }

        // The pin's own control: the figure moved in the layout alone reds against § 12's row.
        $moved = $this->painterRun(dirname($this->mutatedModules(['../floor/desk-layout.js',
            'export const FOLD_LAG_OPACITY = 0.5;', 'export const FOLD_LAG_OPACITY = 0.6;'])));
        $this->assertNotSame($this->foldLagFadeRow(), $moved['fade']['opacity'], 'CONTROL (the fade figure moved in the layout alone) did not red the § 12 pin');
    }

    /** § 12's *Fold-lag fade* figure, read from the document. */
    private function foldLagFadeRow(): float
    {
        $doc = (string) file_get_contents(__DIR__.'/../../../../docs/design/FLOOR.md');

        $this->assertSame(1, preg_match('/^\| \*\*Fold-lag fade\*\* \| \*\*(\d+(?:\.\d+)?)\*\* opacity\b/m', $doc, $m), '§ 12 carries no *Fold-lag fade* row');

        return (float) $m[1];
    }

    /**
     * Q3 (the operator's ruling of 2026-10-02: "intern sprites keyed by call_id"): two interns that swap
     * their order in `subagents[]` keep their sprites. `painter-probe.mjs` paints every planted seat of two
     * or more interns in the wire's order and reversed, each on a fresh painter, and reads each intern's
     * sprite by its place in the row; the control keys the sprite by that place instead.
     */
    public function test_an_intern_keeps_its_sprite_when_subagents_reorder(): void
    {
        $swap = fn (array $run): array => array_values(array_filter($run['defects'], fn (string $d): bool => str_contains($d, 'keyed by its place in the row')));
        $shipped = $this->painterRun();

        $this->assertGreaterThan(0, $shipped['interns']['swapped'], 'no intern was painted in both orders — the check reads nothing');
        $this->assertSame([], $swap($shipped));

        $byPlace = $this->painterRun(dirname($this->mutatedModules(['../floor/desk-layout.js',
            'key: internKey(desk.seat_id, stool.call_id),', 'key: internKey(desk.seat_id, `intern${i}`),'])));

        $this->assertNotSame([], $swap($byPlace), 'CONTROL (interns keyed by their place in the row) did not red the reorder check');
    }

    /**
     * The painter's `host` and `omit`: a painter given a host paints into it, and one
     * given `omit = {'nameplate'}` paints a staffed desk with no plate rect and no name text and every other node — the
     * chip's, the facts', the monitor's, the character's — as the default painter paints it. The default painter's own
     * drawing of the same desk is the control (`painter-probe.mjs`'s `omit` leg).
     */
    public function test_the_painters_omit_leaves_out_its_member_and_nothing_else(): void
    {
        $omitDefects = fn (array $run): array => array_values(array_filter($run['defects'], fn (string $d): bool => str_starts_with($d, 'omit:')));
        $shipped = $this->painterRun();

        $this->assertSame([], $omitDefects($shipped));
        $this->assertGreaterThan(0, $shipped['omit']['plate'], 'the omit leg\'s control drew no plate');
        $this->assertGreaterThan(0, $shipped['omit']['chip'], 'the omit leg\'s control drew no chip');

        foreach ([
            'omit read off the element\'s kind, not its member' => ['../floor/painter.js', '            if (omit.has(e.member)) {', '            if (omit.has(e.kind)) {'],
            'omit skipping the chip too' => ['../floor/painter.js', '            if (omit.has(e.member)) {', "            if (omit.has(e.member) || (omit.size > 0 && e.kind === 'chip')) {"],
            'the host option ignored' => ['../floor/painter.js', "    if (host === null) {\n        throw new Error('the painter has no host", "    host = document.getElementById('floor-drawing');\n\n    if (host === null) {\n        throw new Error('the painter has no host"],
        ] as $what => $edit) {
            $this->assertNotSame([], $omitDefects($this->painterRun(dirname($this->mutatedModules($edit)))), "CONTROL ({$what}) did not red");
        }
    }

    /** @return array{desks: int, painted: int, interns: array<string, int>, defects: list<string>} */
    private function painterRun(?string $jsRoot = null): array
    {
        $out = shell_exec('node '.escapeshellarg(__DIR__.'/painter-probe.mjs').($jsRoot === null ? '' : ' --js '.escapeshellarg($jsRoot)).' 2>&1');
        $decoded = json_decode((string) $out, true);

        $this->assertIsArray($decoded, "the painter probe printed something that is not JSON:\n".substr((string) $out, 0, 500));

        return $decoded;
    }

    // ── 11. The panel holds without `detail`; PR-A's slots exist ───────────────────────────────

    public function test_11_the_panel_home_holds_without_detail_and_its_slots_are_the_pages(): void
    {
        $dir = $this->mutatedModules(['../drilldown/main.js', "putLabelled(root, '[data-panel-quiet]', transport.quiet_age);",
            "putLabelled(root, '[data-panel-quiet]', model.interns.sourced ? transport.quiet_age : null);"]);

        $this->assertNotSame([], array_filter($this->probeRun([$dir])['results'][0]['findings'], fn ($f) => $f['rule'] === 'i-panel-without-detail'),
            'CONTROL (a slot drawn only when detail answered) did not red F11');

        $blade = $this->scratchDir().'/floor.blade.php';
        file_put_contents($blade, str_replace('data-panel-open-calls', 'data-panel-gone',
            (string) file_get_contents(__DIR__.'/../../../resources/views/partials/floor-page.blade.php')));

        $this->assertNotSame([], array_filter($this->probeRun([], ['--blade', $blade])['results'][0]['findings'], fn ($f) => $f['rule'] === 'slots'),
            'CONTROL (a PR-A slot missing from the page) did not red');
    }

    // ── the rig ────────────────────────────────────────────────────────────────────────────────

    /**
     * Run the probe over `$trees` (each a `mutatedModules()` directory; none = the shipped tree), split
     * across up to `PARALLEL` `node` processes run at once; the results come back in `$trees`' order.
     *
     * @param  list<string>  $trees
     * @param  list<string>  $args
     * @return array<string, mixed>
     */
    private function probeRun(array $trees = [], array $args = [], string $probe = self::PROBE): array
    {
        static $shipped = null;

        if ($trees === [] && $args === [] && $probe === self::PROBE && $shipped !== null) {
            return $shipped;
        }

        $chunks = $trees === [] ? [[]] : array_chunk($trees, (int) ceil(count($trees) / self::PARALLEL));
        $running = [];

        foreach ($chunks as $chunk) {
            $argv = ['node', $probe];

            foreach ($chunk as $tree) {
                array_push($argv, '--js', dirname($tree));
            }

            $process = proc_open([...$argv, ...$args], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);

            if (! is_resource($process)) {
                $this->fail('node could not be started — the guard drives the shipped modules and has nothing to drive them with');
            }

            $running[] = [$process, $pipes, count($chunk)];
        }

        $out = null;

        foreach ($running as [$process, $pipes, $n]) {
            $stdout = (string) stream_get_contents($pipes[1]);
            $stderr = (string) stream_get_contents($pipes[2]);
            fclose($pipes[1]);
            fclose($pipes[2]);

            $this->assertSame(0, proc_close($process), "the desk leaf probe failed:\n".$stderr);

            $decoded = json_decode($stdout, true);
            $this->assertIsArray($decoded, "the desk leaf probe printed something that is not JSON:\n".substr($stdout, 0, 500));
            $this->assertCount(max(1, $n), $decoded['results'], 'the probe did not judge every tree it was handed');

            $out === null ? $out = $decoded : array_push($out['results'], ...$decoded['results']);
        }

        if ($trees === [] && $args === [] && $probe === self::PROBE) {
            $shipped = $out;
        }

        return $out;
    }

    /**
     * A tree with one of `deskListLines()`'s roles dropped from the row: the line's `text` renamed, so
     * the line has none and the row's own filter drops it.
     */
    private function listDropped(string $role): string
    {
        $source = (string) file_get_contents($this->jsRoot().'/desk/desk-list.js');

        foreach (["role: '{$role}', text: ", "role: '{$role}',\n            text: "] as $anchor) {
            if (substr_count($source, $anchor) === 1) {
                return $this->mutatedModules(['../desk/desk-list.js', $anchor, str_replace('text: ', 'dropped: ', $anchor)]);
            }
        }

        $this->fail("desk-list.js has no line of role `{$role}` to drop");
    }

    /** A copy of the probe beside it (so it reads the same tree and data) with one anchored edit. */
    private function probeCopy(string $anchor, string $replacement): string
    {
        $source = (string) file_get_contents(self::PROBE);
        $this->assertSame(1, substr_count($source, $anchor), 'the probe control\'s anchor is not in the probe exactly once');

        $copy = __DIR__.'/.desk-leaves-probe.control-'.getmypid().'-'.$this->scratch++.'.mjs';
        file_put_contents($copy, str_replace($anchor, $replacement, $source));
        $this->beforeApplicationDestroyed(static fn () => @unlink($copy));

        return $copy;
    }

    private function scratchDir(): string
    {
        $dir = (string) tempnam(sys_get_temp_dir(), 'leaves');
        unlink($dir);
        mkdir($dir);
        $this->beforeApplicationDestroyed(static function () use ($dir): void {
            array_map('unlink', (array) glob($dir.'/*'));
            @rmdir($dir);
        });

        return $dir;
    }

    /**
     * The baseline desk keys any of whose leaves `$leaf` accepts.
     *
     * @return list<string>
     */
    private function baselineDesksWith(callable $leaf): array
    {
        static $baseline = null;
        $baseline ??= json_decode((string) file_get_contents(self::DATA.'/fx-desk-leaves-before-11058.json'), true);

        return array_keys(array_filter($baseline['desks'], fn (array $d): bool => array_filter($d['leaves'], $leaf) !== []));
    }

    /**
     * @param  list<array<string, mixed>>  $findings
     * @return list<string>
     */
    private function desksWith(array $findings, callable $keep): array
    {
        return array_values(array_unique(array_column(array_filter($findings, $keep), 'where')));
    }

    /** The findings, each with the ruling of the expected-set row it failed beside it. */
    private function say(array $findings): string
    {
        return implode("\n", array_map(fn (array $f): string => sprintf('%s %s = «%s» at %s%s',
            $f['rule'], $f['kind'] ?? '', mb_substr((string) ($f['value'] ?? $f['what'] ?? ''), 0, 60), $f['where'] ?? '—',
            isset($f['ruling']) ? "  [ruling: {$f['ruling']}]" : ''), array_slice($findings, 0, 25)))
            .(count($findings) > 25 ? "\n… and ".(count($findings) - 25).' more' : '');
    }
}
