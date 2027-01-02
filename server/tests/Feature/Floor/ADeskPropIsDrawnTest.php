<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **What a desk stands because of its seat: a waiting desk's pennant, the strap of a desk stuck on its account and the
 * in-tray as full as the agent's context, on both floors, and the prop of what a working agent is doing, on the 2-D floor**
 * (`docs/design/FLOOR.md` § 5.1's *the pennant*, *the strap* and *the in-tray*, § 6.2 A7 and A8, § 6.9, § 7.6, § 10.6's *The desk, re-laid*, § 12's *In-tray steps*) — read through `desk-prop-probe.mjs`, which draws the shipped picture through the shipped painter and 3-D labels.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE PENNANT WAVES WITH THE RAISED HAND AND NEVER ALONE. Its two frames alternate on A7's loop while the character sits there and
 * that loop runs; on an away desk, under reduced motion, on a desk whose treatment stops its loop, and with no character
 * tree loaded, it is its first frame throughout, on both floors. Beside one character the loaded tree could not draw, only
 * the 2-D painter is held to that.
 *
 * ⛔ THE STRAP IS FOR THE ERRORS § 7.6 GIVES TO THE ACCOUNT. Every published `api_error_type` is a case: § 7.6's own list of them
 * stands it and every other stands nothing. Its star twinkles on A8's loop on the pennant's terms, on both floors — the 3-D
 * one drawing its padlock alone as the label — and the character beside it is one drawing throughout.
 *
 * ⛔ THE IN-TRAY IS THE GAUGE'S AND NEVER MOVES. A context on each side of every step of § 12's row is a case, and a desk whose
 * gauge reports nothing stands no tray, which is not the empty one.
 *
 * ⛔ A WORK ACT'S PROP MOVES WITH THE CHARACTER AT WORK, on the pennant's terms, and the question card never. The one drawing the
 * loop steps is also the one a swap replaces: the prop that stood there shows no more.
 *
 * ⛔ THE FACE IS THE ACT'S. One seat is painted at each act in turn by one painter, as a page draws it, and the character's image
 * is the face § 6.9 gives that act.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: that a picture reads as what it is of, or where the 3-D label falls on the screen.
 */
class ADeskPropIsDrawnTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/desk-prop-probe.mjs';

    private const WAVES = ['seated', 'no furniture'];

    private const STILL = ['away', 'reduced', 'lagged', 'no characters'];

    private const NONE = ['unconfirmed', 'working', 'working at nothing named', 'act, away', 'act, unconfirmed', 'stale', 'stuck: no type', 'stuck: a type unknown here', 'locked, unconfirmed', 'locked, stale'];

    /** The strap's cases beside one for each of § 7.6's account errors: still, and twinkling. */
    private const LOCKED_STILL = ['locked, away', 'locked, reduced', 'locked, lagged', 'locked, no characters'];

    private const LOCKED = [...self::LOCKED_STILL, 'locked, no furniture'];

    /** § 12's *Strap twinkle*: the loop's frames. */
    private const TWINKLE = 10;

    /** What a work act's prop and the strap stand in front of: the sitter and its chair, on the desk — or F14's placeholder in their place. */
    private const BEHIND_PROP = ['chair', 'character', 'desk-sprite', 'placeholder'];

    /** The in-tray at 97 %, whatever else the page says of its desk. */
    private const FULL = ['tray, away', 'tray, reduced', 'tray, lagged', 'tray, no furniture', 'tray, no characters'];

    /** The in-tray beside the other prop a desk may stand. */
    private const PAIRED = ['tray beside a pennant' => 'pennant', 'tray beside a strap' => 'strap', 'tray beside an act' => 'run'];

    /** What the in-tray's rect may meet: the frame the character may be drawn past its own rect in, and F14's placeholder. */
    private const BEHIND_TRAY = ['character', 'placeholder'];

    /** The acts whose prop moves, by their case's name, and the cases of one of them, `run`, that are drawn still. */
    private const ACTS_MOVING = ['write', 'read', 'search', 'browse', 'run', 'plan', 'tool', 'delegate'];

    private const ACTS_STILL = ['act: question' => 'question', 'act, reduced' => 'run', 'act, lagged' => 'run', 'act, no such body' => 'run'];

    /** The face of each act — § 6.9's table, written out here. */
    private const FACES = [
        'write' => 'working', 'read' => 'reading', 'search' => 'reading', 'browse' => 'reading', 'run' => 'working', 'plan' => 'reading',
        'question' => 'neutral', 'tool' => 'working', 'delegate' => 'watching', 'work' => 'working', 'think' => 'thinking',
    ];

    /** @var array<string, mixed>|null the shipped tree's answer, read once */
    private static ?array $shipped = null;

    /** @return array<string, mixed> */
    private function read(?string $dir = null): array
    {
        return $dir === null ? self::$shipped ??= $this->treeProbe(self::PROBE, 'the desk prop probe') : $this->treeProbe(self::PROBE, 'the desk prop probe', dirname($dir));
    }

    /** @return list<string> § 7.6's `api_error_type` members an account causes, as the document lists them */
    private function accountErrors(): array
    {
        $doc = (string) file_get_contents(__DIR__.'/../../../../docs/design/FLOOR.md');

        $this->assertSame(1, preg_match('/\*\*The account errors are (.+?)\.\*\*/s', $doc, $list), '§ 7.6 no longer lists the account errors');
        preg_match_all('/`(\w+)`/', $list[1], $m);
        $this->assertNotSame([], $m[1], "§ 7.6's list of account errors names none");

        return $m[1];
    }

    /** @return list<string> every way the strap the floors show disagrees with the rule */
    private function stuckDefects(array $read): array
    {
        $defects = [];
        $account = $this->accountErrors();

        $this->assertSame([], array_diff($account, $read['types']), '§ 7.6 gives the account an error its table does not publish');

        foreach ([...array_map(static fn (string $t): string => "stuck: {$t}", $account), ...self::LOCKED] as $case) {
            if (array_column($read['cases'][$case]['props'], 'prop') !== ['strap']) {
                $defects[] = "[{$case}] a desk stuck on its account stands no strap";

                continue;
            }

            $c = $read['cases'][$case];
            $defects = [...$defects, ...(in_array($case, self::LOCKED_STILL, true) ? $this->stillDefects($case, $c) : $this->twinkleDefects($case, $c)), ...$this->hiddenDefects($case, $c)];

            if ($c['body'] > 1) {
                $defects[] = "[{$case}] the character beside the strap is {$c['body']} drawings, not one";
            }
        }

        foreach (array_diff($read['types'], $account) as $type) {
            $defects = [...$defects, ...$this->noneDefects("stuck: {$type}", $read['cases']["stuck: {$type}"])];
        }

        return $defects;
    }

    /** @return list<string> */
    private function noneDefects(string $case, array $c): array
    {
        return $c['props'] === [] && $c['two_d'][0] === null && $c['three_d'][0]['frame'] === null
            ? []
            : ["[{$case}] a desk with nothing to say stands a prop"];
    }

    /** @return list<string> every way what the floors show disagrees with the pennant's rule, or stands a prop for no reason */
    private function drawingDefects(array $read): array
    {
        $cases = $read['cases'];
        $defects = array_unique($cases['no such body']['two_d']) === [0] ? [] : ['[no such body] the painter waves a pennant beside a character it could not draw'];

        foreach (self::WAVES as $case) {
            $defects = [...$defects, ...$this->waveDefects($case, $cases[$case]), ...$this->hiddenDefects($case, $cases[$case])];
        }

        foreach (self::STILL as $case) {
            $defects = [...$defects, ...$this->stillDefects($case, $cases[$case]), ...$this->hiddenDefects($case, $cases[$case])];
        }

        foreach (self::NONE as $case) {
            $defects = [...$defects, ...$this->noneDefects($case, $cases[$case])];
        }

        return $defects;
    }

    /** @return list<string> every way a desk's act prop disagrees with § 6.9's drawing rule, painted or swapped in */
    private function actDefects(array $read): array
    {
        $this->assertEqualsCanonicalizing([...self::ACTS_MOVING, 'question'], $read['acts'], 'an act prop has no case here');

        $moving = [...array_combine(array_map(static fn (string $a): string => "act: {$a}", self::ACTS_MOVING), self::ACTS_MOVING), 'act, no furniture' => 'run'];
        $defects = [];

        foreach ([...$moving, ...self::ACTS_STILL] as $case => $act) {
            $c = $read['cases'][$case];
            $moves = isset($moving[$case]);

            if (array_column($c['props'], 'prop') !== [$act]) {
                $defects[] = "[{$case}] the desk stands ".json_encode(array_column($c['props'], 'prop')).", not {$act}";
            }

            if ($moves ? ! $this->alternates($c['two_d']) : array_unique($c['two_d']) !== [0]) {
                $defects[] = "[{$case}] the painter shows ".json_encode($c['two_d']).($moves ? ', not its two frames in turn' : ', not its still throughout');
            }

            // one drawing shows no loop, so the row the card is held on is what says it is still
            if ($act === 'question' && $c['props'][0]['animation']['motion']) {
                $defects[] = "[{$case}] the question card is on a moving loop";
            }

            // a swap: the prop on the frame it joins the loop at, then in step with it; none, for an act with no prop. The
            // slot's motion is the case's, so a still case swaps in stills.
            foreach ($c['swapped'] as $prop => $frames) {
                $steps = $moves && $prop !== 'question' && $prop !== 'none';

                if ($steps ? ! $this->alternates(array_slice($frames, 1)) : array_values(array_unique($frames)) !== [$prop === 'none' ? null : 0]) {
                    $defects[] = "[{$case}] {$prop} swapped in shows ".json_encode($frames);
                }
            }

            if ($c['repainted']) {
                $defects[] = "[{$case}] a swap painted the drawing again";
            }

            // a body the tree cannot draw: the 3-D floor finds out as it builds it, and the scene after says there is none
            if ($case !== 'act, no such body') {
                $defects = [...$defects, ...$this->actLabelDefects($case, $c, $moves)];
            }
        }

        return $defects;
    }

    /** @return list<string> how an act's prop on the 3-D floor departs from the 2-D floor's: its frames, painted and swapped in, and its one element */
    private function actLabelDefects(string $case, array $c, bool $moves): array
    {
        $three = array_column($c['three_d'], 'frame');
        $defects = $this->hiddenDefects($case, $c);

        if ($moves ? ! $this->alternates($three) : array_unique($three) !== [0]) {
            $defects[] = "[{$case}] the 3-D floor shows ".json_encode($three).($moves ? ', not its two frames in turn' : ', not its still throughout');
        }

        foreach ($c['swapped_3d'] as $prop => $frames) {
            $steps = $moves && $prop !== 'question' && $prop !== 'none';

            if ($steps ? ! $this->alternates($frames) : array_values(array_unique($frames)) !== [$prop === 'none' ? null : 0]) {
                $defects[] = "[{$case}] {$prop} swapped in on the 3-D floor shows ".json_encode($frames);
            }
        }

        if ($c['relaid_3d']) {
            $defects[] = "[{$case}] a swap laid the 3-D floor's labels again";
        }

        return $defects;
    }

    /** @return list<string> how a waving pennant's drawing departs from its two frames in turn, on either floor */
    private function waveDefects(string $case, array $c): array
    {
        $defects = [];

        foreach (['2-D' => $c['two_d'], '3-D' => array_column($c['three_d'], 'frame')] as $floor => $frames) {
            if (! $this->alternates($frames)) {
                $defects[] = "[{$case}] the {$floor} pennant shows ".json_encode($frames).', not its two frames in turn';
            }
        }

        foreach (array_column($c['three_d'], 'wait') as $wait) {
            if ($wait === null || $wait <= 0 || $wait > 250) {
                $defects[] = "[{$case}] the 3-D pennant does not ask for its next frame within a quarter of a second";

                break;
            }
        }

        return $defects;
    }

    /** @return list<string> how a twinkling strap departs from its loop's frames in turn, on either floor; two frames as bright are one drawing, the lower */
    private function twinkleDefects(string $case, array $c): array
    {
        $defects = [];
        $lap = array_map(static fn (int $i): int => min($i, self::TWINKLE - $i), range(0, self::TWINKLE - 1));
        $turns = array_map(static fn (int $from): array => [...array_slice($lap, $from), ...array_slice($lap, 0, $from)], array_keys($lap));

        foreach (['2-D' => $c['two_d'], '3-D' => array_column($c['three_d'], 'frame')] as $floor => $frames) {
            if (! in_array($frames, $turns, true)) {
                $defects[] = "[{$case}] the {$floor} strap shows ".json_encode($frames).', not its twinkle';
            }
        }

        return $defects;
    }

    /** Whether the frames are 0 and 1 in turn, from either. */
    private function alternates(array $frames): bool
    {
        $turns = array_map(static fn (int $i): int => $i % 2, array_keys($frames));

        return $frames === $turns || $frames === array_map(static fn (int $turn): int => 1 - $turn, $turns);
    }

    /** @return list<string> how a still prop's drawing departs from its first frame, at rest */
    private function stillDefects(string $case, array $c): array
    {
        $defects = [];
        $three = array_column($c['three_d'], 'frame');

        if (array_unique($c['two_d']) !== [0] || array_unique($three) !== [0]) {
            $defects[] = "[{$case}] the prop is not its still throughout: ".json_encode([$c['two_d'], $three]);
        }

        if (array_unique(array_column($c['three_d'], 'wait')) !== [null]) {
            $defects[] = "[{$case}] a still 3-D prop asks for another frame";
        }

        return $defects;
    }

    /** @return list<string> */
    private function hiddenDefects(string $case, array $c): array
    {
        return $c['three_d'][0]['hidden'] === 'true' ? [] : ["[{$case}] the 3-D prop is in the accessibility tree"];
    }

    /**
     * @param  list<string>  $cases
     * @param  list<string>  $behind  the kinds a prop may stand in front of
     * @return list<string> every other element a prop's rect meets on its own desk, an art element by the viewport it may draw in
     */
    private function overlapDefects(array $read, array $cases, array $behind): array
    {
        $defects = [];

        foreach ($cases as $case) {
            $elements = $read['cases'][$case]['elements'];
            $props = array_values(array_filter($elements, static fn (array $e): bool => $e['kind'] === 'prop' && $e['prop'] !== null));
            $this->assertNotSame([], $props, "[{$case}] the desk stands no prop to measure");

            foreach ($props as $prop) {
                foreach ($elements as $e) {
                    if ($e !== $prop && ! in_array($e['kind'], $behind, true) && $this->intersect($prop, $e['overdraw'] ?? $e)) {
                        $defects[] = "[{$case}] the {$prop['prop']} meets the desk's {$e['kind']}";
                    }
                }
            }
        }

        return $defects;
    }

    /** @return array{few: float, pile: float, full: float} § 12's *In-tray steps* */
    private function traySteps(): array
    {
        $doc = (string) file_get_contents(__DIR__.'/../../../../docs/design/FLOOR.md');

        $this->assertSame(1, preg_match('/^\| \*\*In-tray steps\*\* \| \*\*([\d.]+) %, ([\d.]+) % and ([\d.]+) %\*\* \|/m', $doc, $m), '§ 12 states no *In-tray steps* in the form this check reads');

        return ['few' => (float) $m[1], 'pile' => (float) $m[2], 'full' => (float) $m[3]];
    }

    /** @return list<string> every way the in-tray the floors show disagrees with the gauge */
    private function trayDefects(array $read): array
    {
        $steps = $this->traySteps();
        $filled = [];

        foreach (array_keys($read['cases']) as $case) {
            if (preg_match('/^context at ([\d.]+)$/', $case, $m) === 1) {
                $reached = array_keys(array_filter($steps, static fn (float $from): bool => (float) $m[1] >= $from));
                $filled[$case] = end($reached) ?: 'empty';
            }
        }

        $this->assertEqualsCanonicalizing(['empty', 'few', 'pile', 'full'], array_values(array_unique($filled)), 'the probe fills the tray to other levels than the four');
        $defects = $this->noneDefects('context with no percentage', $read['cases']['context with no percentage']);

        foreach ([...$filled, ...array_fill_keys(self::FULL, 'full')] as $case => $level) {
            $c = $read['cases'][$case];
            $stands = array_column($c['props'], 'prop');

            if ($stands !== ["tray-{$level}"]) {
                $defects[] = "[{$case}] the desk stands [".implode(', ', $stands)."], not the {$level} in-tray";

                continue;
            }

            $defects = [...$defects, ...$this->stillDefects($case, $c), ...$this->hiddenDefects($case, $c)];
        }

        foreach (self::PAIRED as $case => $other) {
            if (array_column($read['cases'][$case]['props'], 'prop') !== [$other, 'tray-full']) {
                $defects[] = "[{$case}] the desk does not stand both";
            }
        }

        return $defects;
    }

    public function test_green_the_in_tray_stands_as_full_as_the_context_and_nowhere_without_a_reading(): void
    {
        $this->assertSame([], $this->trayDefects($this->read()));
    }

    /**
     * FLOOR.md § 7.3's lighting, the opacity and the saturation of the whole desk, with § 7.4's fold-lag fade on its art.
     *
     * @return list<string> each case whose prop on the 3-D floor is drawn under other figures than on the 2-D one
     */
    private function lightDefects(array $read): array
    {
        $defects = [];

        foreach ($read['cases'] as $case => $c) {
            if ($c['props'] !== [] && $c['light']['two_d'] !== $c['light']['three_d']) {
                $defects[] = "[{$case}] the 3-D prop is drawn under ".json_encode($c['light']['three_d']).', on the 2-D floor under '.json_encode($c['light']['two_d']);
            }
        }

        return $defects;
    }

    /** § 7.3: a desk that is not live is faded or desaturated with everything it stands, on both floors; § 7.4: a lagging one's props are faded with its art. */
    public function test_green_a_prop_is_lit_as_its_desk_is(): void
    {
        $read = $this->read();

        $this->assertSame([], $this->lightDefects($read));

        foreach ([
            'context at 95' => ['opacity' => '', 'filter' => ''],
            'tray, catching up' => ['opacity' => '', 'filter' => 'saturate(0.3)'],
            'tray, stale' => ['opacity' => '0.72', 'filter' => ''],
            'tray, offline' => ['opacity' => '0.45', 'filter' => ''],
            'tray, lagged' => ['opacity' => '0.5', 'filter' => ''],
            'tray, stale, lagged' => ['opacity' => '0.36', 'filter' => ''],
        ] as $case => $light) {
            $this->assertSame(['tray-full'], array_column($read['cases'][$case]['props'], 'prop'), $case);
            $this->assertSame($light, $read['cases'][$case]['light']['three_d'], $case);
        }
    }

    public function test_green_the_in_tray_meets_nothing_else_at_its_desk(): void
    {
        $this->assertSame([], $this->overlapDefects($this->read(), self::FULL, self::BEHIND_TRAY));
        $this->assertSame([], $this->overlapDefects($this->read(), ['tray beside a pennant'], self::BEHIND_TRAY));
        $this->assertSame([], $this->overlapDefects($this->read(), ['tray beside an act'], self::BEHIND_PROP));
    }

    /** A pile's tab is the page's warning colour and a full tray's its alarm, and no two levels are one picture. */
    public function test_green_each_level_of_the_in_tray_is_its_own_picture(): void
    {
        $css = (string) file_get_contents(__DIR__.'/../../../public/css/mezzanine.css');
        $levels = array_map(fn (string $level): string => $this->read()['drawings']["tray-{$level}"][0], ['empty' => 'empty', 'few' => 'few', 'pile' => 'pile', 'full' => 'full']);

        $this->assertCount(4, array_unique($levels));

        foreach (['warn' => 'pile', 'alarm' => 'full'] as $token => $wears) {
            $this->assertSame(1, preg_match("/^\\s*--{$token}:\\s*(#[0-9a-f]{6});/m", $css, $m), "the sheet declares no `--{$token}` colour");
            $this->assertSame([$wears], array_keys(array_filter($levels, static fn (string $svg): bool => str_contains($svg, 'fill="'.$m[1].'"'))), "`--{$token}` is not the {$wears} tray's tab and no other's");
        }
    }

    public function test_green_the_pennant_waves_with_the_raised_hand_and_is_still_without_it(): void
    {
        $this->assertSame([], $this->drawingDefects($this->read()));
    }

    public function test_green_the_pennant_meets_nothing_else_on_its_desk(): void
    {
        // F14's placeholder stands in for the furniture, the pennant's own ground
        $this->assertSame([], $this->overlapDefects($this->read(), [...self::WAVES, ...self::STILL], ['placeholder']));
    }

    public function test_green_an_acts_prop_moves_with_the_character_at_work_and_a_swap_puts_another_in_its_place(): void
    {
        $this->assertSame([], $this->actDefects($this->read()));
    }

    public function test_green_an_acts_prop_stands_in_front_of_the_sitter_and_meets_no_fact(): void
    {
        $cases = [...array_map(static fn (string $a): string => "act: {$a}", self::ACTS_MOVING), ...array_keys(self::ACTS_STILL), 'act, no furniture'];

        $this->assertSame([], $this->overlapDefects($this->read(), $cases, self::BEHIND_PROP));
    }

    public function test_green_a_desk_stuck_on_its_account_is_strapped_shut_its_star_twinkling_and_no_other_stall_is(): void
    {
        $this->assertSame([], $this->stuckDefects($this->read()));
    }

    /** Its ink and not its rect, whose corners over the desk's props and under the monitor are empty. */
    public function test_green_the_strap_lies_across_the_desks_front_and_covers_nothing_else(): void
    {
        $this->assertSame([], $this->strapDefects($this->read()));
        $this->assertContains('character', $this->read()['cases']['locked, reduced']['layers'], 'no sitter was painted beside the strap');
    }

    /** @return list<string> every way the strap's ink meets another element of its desk, fails to cross its front, or lies behind the character the 2-D painter drew */
    private function strapDefects(array $read): array
    {
        $defects = [];

        foreach ([...self::LOCKED, 'tray beside a strap'] as $case) {
            $elements = $read['cases'][$case]['elements'];
            $layers = $read['cases'][$case]['layers'];
            $strap = array_values(array_filter($elements, static fn (array $e): bool => $e['kind'] === 'prop' && $e['prop'] === 'strap'))[0];
            $ink = $this->strapInk($strap, $read['drawings']);

            if (in_array('character', $layers, true) && array_search('character', $layers, true) > array_search('prop', $layers, true)) {
                $defects[] = "[{$case}] the strap is painted behind the sitter";
            }

            foreach ($elements as $e) {
                foreach ($ink as $part => $r) {
                    if ($e !== $strap && ! in_array($e['kind'], self::BEHIND_PROP, true) && $this->intersect($r, $e['kind'] === 'side-table' ? $e : ($e['overdraw'] ?? $e))) {
                        $defects[] = "[{$case}] the strap's {$part} covers the desk's {$e['kind']}";
                    }
                }

                if ($e['kind'] === 'desk-sprite' && ($ink['band']['w'] < 0.9 * $e['w'] || $ink['band']['x'] < $e['x'] || $ink['band']['x'] + $ink['band']['w'] > $e['x'] + $e['w'])) {
                    $defects[] = "[{$case}] the band does not cross the desk's front from edge to edge";
                }
            }
        }

        return $defects;
    }

    /** @return array{band: array<string, float>, buckle: array<string, float>} where the strap's drawing has ink on its desk, read off the drawing */
    private function strapInk(array $strap, array $drawings): array
    {
        $svg = $drawings['strap'][0];

        $this->assertSame(1, preg_match('/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="url\(#candy\)"/', $svg, $band), 'the strap draws no candy-striped band');
        $this->assertSame(1, preg_match('/<g transform="translate\(([\d.]+) 0\)">/', $svg, $at), 'the strap places no buckle');
        $this->assertSame(1, preg_match('/viewBox="0 0 ([\d.]+) ([\d.]+)"/', $drawings['padlock'][0], $buckle), 'the padlock states no box');

        return [
            'band' => ['x' => $strap['x'] + $band[1], 'y' => $strap['y'] + $band[2], 'w' => (float) $band[3], 'h' => (float) $band[4]],
            'buckle' => ['x' => $strap['x'] + $at[1], 'y' => $strap['y'], 'w' => (float) $buckle[1], 'h' => (float) $buckle[2]],
        ];
    }

    /** § 9 F14: with no drawing loaded the desk is drawn without its prop, on both floors, and the asset is named. */
    public function test_green_a_missing_drawing_is_reported_and_costs_the_desk_nothing_else(): void
    {
        foreach (['no drawings' => 'prop:pennant', 'locked, no drawings' => 'prop:strap', 'tray, no drawings' => 'prop:tray-full'] as $name => $asset) {
            $case = $this->read()['cases'][$name];

            $this->assertContains($asset, $case['failed']['two_d'], 'the 2-D painter names no missing drawing');
            $this->assertContains($asset, $case['failed']['three_d'], 'the 3-D labels name no missing drawing');
            $this->assertSame([null], array_values(array_unique($case['two_d'])));
            $this->assertSame([null], array_values(array_unique(array_column($case['three_d'], 'frame'))));
        }
    }

    /** The floor's strip names a strap's or a pennant's missing drawing (§ 9 F14), which the scene lists as failed only for a desk that stands one. */
    public function test_green_the_scene_names_the_missing_drawing_of_what_a_desk_stands(): void
    {
        $failed = ['prop:strap', 'prop:pennant'];

        $this->assertSame(['prop:strap'], $this->stuckScene(null, $failed)['failed']);
        $this->assertSame(['prop:pennant'], $this->waitingScene(null, $failed)['failed']);

        $silent = $this->mutatedModules(['../floor/scene.js', "            used.add(propAsset('pennant'));\n", '']);
        $this->assertSame([], $this->waitingScene($silent, $failed)['failed'], 'CONTROL: a scene that never asks for the pennant named it all the same');
    }

    /** Each prop is its state's colour, which a drawing behind an image cannot read from the page. */
    public function test_green_each_prop_is_its_states_colour(): void
    {
        $css = (string) file_get_contents(__DIR__.'/../../../public/css/mezzanine.css');
        $drawings = $this->read()['drawings'];

        foreach (['pennant' => ['blocked', 2], 'strap' => ['stalled', self::TWINKLE / 2 + 1], 'padlock' => ['stalled', self::TWINKLE / 2 + 1]] as $prop => [$state, $frames]) {
            $this->assertSame(1, preg_match("/^\\s*--state-{$state}:\\s*(#[0-9a-f]{6});/m", $css, $token), "the sheet declares no `--state-{$state}` colour");
            $this->assertCount($frames, array_unique($drawings[$prop]), "the {$prop} is not {$frames} pictures");

            foreach ($drawings[$prop] as $i => $svg) {
                $this->assertStringContainsString('fill="'.$token[1].'"', $svg, "the {$prop}'s frame {$i} is not `--state-{$state}`");
            }
        }
    }

    public function test_green_each_act_wears_its_face_on_a_desk_that_goes_from_one_to_the_next(): void
    {
        $this->assertSame(self::FACES, $this->read()['faces']);
    }

    public function test_green_an_acts_missing_drawing_is_reported_by_name_and_by_the_scene(): void
    {
        $case = $this->read()['cases']['act, no drawings'];

        foreach (['two_d' => $case['two_d'], 'three_d' => array_column($case['three_d'], 'frame')] as $floor => $frames) {
            $this->assertContains('prop:run', $case['failed'][$floor], "the {$floor} floor names no missing drawing");
            $this->assertSame([null], array_values(array_unique($frames)), $floor);
        }

        $floor = [...$this->fixture('scene_default')['floor'], 'asset_failures' => [['at_ms' => 50, 'assets' => ['prop:run', 'prop:browse']]]];
        $this->assertSame(['prop:run'], $this->sceneOf('scene_default', null, ['floor' => $floor])['failed']);
    }

    // ── RED ───────────────────────────────────────────────────────────────────────────────────────

    public function test_red_a_pennant_that_waves_with_nobody_beside_it(): void
    {
        $dir = $this->mutatedModules(['../floor/painter.js', 'animation: sat ? e.animation : null', 'animation: characters === null ? null : e.animation']);
        $this->assertStringContainsString('[no such body]', implode("\n", $this->drawingDefects($this->read($dir))));
    }

    public function test_red_an_act_drawn_or_swapped_wrongly(): void
    {
        foreach ([
            'a question card that moves' => [['../desk/desk-render.js', "act !== 'question' && (state", '(state'], '[act: question] the question card is on a moving loop'],
            'an act that moves with nobody beside it' => [['../floor/painter.js', 'animation: sat ? e.animation : null', 'animation: characters === null ? null : e.animation'], '[act, no such body] the painter shows'],
            'a swap that leaves the old prop standing' => [['../floor/painter.js', "            slot.node.replaceChildren();\n", ''], 'two props at once'],
            'a swap on the 3-D floor that leaves the old prop\'s pictures' => [['../floor3d/floor-labels.js', 'if (prop === entry.prop) {', 'if (prop === entry.prop || entry.prop !== null) {'], 'swapped in on the 3-D floor shows'],
            'a swap on the 3-D floor that keeps the old prop\'s loop' => [['../floor3d/floor-labels.js', "        entry.animation = animation;\n", ''], 'the 3-D floor shows'],
            'an act drawn through reduced motion' => [['../desk/desk-render.js', 'permitted && moves, options.reduce === true)', 'permitted && moves, false)'], '[act, reduced]'],
        ] as $name => [$plant, $caught]) {
            $this->assertStringContainsString($caught, implode("\n", $this->actDefects($this->read($this->mutatedModules($plant)))), $name);
        }
    }

    public function test_red_an_act_that_wears_another_acts_face(): void
    {
        foreach ([
            'a question asked over the typing face' => [['../desk/work-act.js', "question: pictured(DESK.working, 'asking', 'present'),", 'question: TYPING,'], ['question' => 'working']],
            'a reader with the typing face' => [['../desk/work-act.js', "read: reading('read'),", 'read: TYPING,'], ['read' => 'working']],
            'a desk that draws its state and not its act' => [['../desk/desk-render.js', 'act === null ? desk : PICTURE_OF_ACT[act]', 'desk'], ['read' => 'working', 'search' => 'working', 'browse' => 'working', 'plan' => 'working', 'question' => 'working', 'delegate' => 'working']],
            'frames cached without the glyph' => [['../floor/painter.js', '#${at.pose}/${at.glyph ?? \'\'}@', '#${at.pose}@'], ['read' => 'working', 'search' => 'working', 'browse' => 'working', 'plan' => 'working', 'question' => 'working', 'delegate' => 'working']],
        ] as $name => [$plant, $wrong]) {
            $this->assertSame([...self::FACES, ...$wrong], $this->read($this->mutatedModules($plant))['faces'], $name);
        }
    }

    public function test_red_a_3d_pennant_that_never_steps(): void
    {
        $dir = $this->mutatedModules(['../floor3d/floor-labels.js', 'const at = animation?.motion === true && characters !== null', 'const at = false && characters !== null']);
        $this->assertStringContainsString('[seated] the 3-D pennant', implode("\n", $this->drawingDefects($this->read($dir))));
    }

    public function test_red_a_pennant_for_a_seat_the_page_cannot_confirm(): void
    {
        $dir = $this->mutatedModules(['../desk/desk-render.js', 'asking: !unconfirmed && isAsking(seat)', 'asking: isAsking(seat)']);
        $this->assertStringContainsString('[unconfirmed]', implode("\n", $this->drawingDefects($this->read($dir))));
    }

    public function test_red_a_pennant_laid_over_the_monitor(): void
    {
        $dir = $this->mutatedModules(['../floor/desk-layout.js', 'pennant: { x: frame.x + frame.w + 1,', 'pennant: { x: frame.x + frame.w - 1,']);
        $this->assertStringContainsString("meets the desk's monitor-frame", implode("\n", $this->overlapDefects($this->read($dir), self::WAVES, ['placeholder'])));
    }

    /** The planted defects of the in-tray's rule, each with the case it must be caught on. */
    public function test_red_an_in_tray_that_is_not_the_gauges(): void
    {
        $gauge = '../wire/context-gauge.js';

        foreach ([
            'an empty tray where nothing is reported' => [$gauge, "    if (!gauge.reported) {\n        return null;\n    }\n", '', '[context with no percentage]'],
            'a step passed only above it' => [$gauge, 'gauge.bar >= from', 'gauge.bar > from', '[context at 80]'],
            'a step moved' => [$gauge, "['full', 95]", "['full', 94]", '[context at 94.9]'],
            'the character alone' => ['../floor/desk-layout.js', 'if (desk.in_tray !== null) {', 'if (desk.in_tray !== null && desk.character) {', '[tray, away]'],
            'one prop a desk' => ['../floor/desk-layout.js', 'if (desk.in_tray !== null) {', 'if (desk.in_tray !== null && !desk.asking) {', '[tray beside a pennant]'],
        ] as $name => [$file, $from, $to, $caught]) {
            $this->assertStringContainsString($caught, implode("\n", $this->trayDefects($this->read($this->mutatedModules([$file, $from, $to])))), $name);
        }
    }

    public function test_red_a_3d_in_tray_in_full_colour_at_a_dark_desk(): void
    {
        $labels = '../floor3d/floor-labels.js';

        foreach ([
            'no lighting' => ['light(entry.element, desk.lighting, desk.art_fade);', '', '[tray, stale]'],
            'no fade' => ["style.opacity = fade === 1 ? '' : String(fade);", '', '[tray, offline]'],
            'no desaturation' => ["style.filter = saturation === 1 ? '' : `saturate(\${saturation})`;", '', '[tray, catching up]'],
            'no fold-lag fade' => ['lightOf(lighting, artFade)', 'lightOf(lighting)', '[tray, lagged]'],
            'a desk that comes back left dark' => ["style.opacity = fade === 1 ? '' : String(fade);", 'if (fade !== 1) style.opacity = String(fade);', '[context at 95]'],
        ] as $name => [$from, $to, $caught]) {
            $this->assertStringContainsString($caught, implode("\n", $this->lightDefects($this->read($this->mutatedModules([$labels, $from, $to])))), $name);
        }
    }

    public function test_red_an_in_tray_laid_over_the_desk(): void
    {
        $dir = $this->mutatedModules(['../floor/desk-layout.js', "'in-tray': { x: desk.x - IN_TRAY.w - 1,", "'in-tray': { x: desk.x - IN_TRAY.w + 1,"]);
        $this->assertStringContainsString("the tray-full meets the desk's desk-sprite", implode("\n", $this->overlapDefects($this->read($dir), self::FULL, self::BEHIND_TRAY)));
    }

    /** The planted defects of the strap's rule, each with the case it must be caught on. */
    public function test_red_a_strap_drawn_for_the_wrong_desks(): void
    {
        $model = '../desk/desk-render.js';

        foreach ([
            'every stall' => [[$model, ' && ACCOUNT_ERRORS.includes(seat.api_error_type)', ''], '[stuck: rate_limit]'],
            'an account error left out' => [['../desk/state-words.js', "'billing_error', 'account_on_hold'", "'billing_error'"], '[stuck: account_on_hold]'],
            'the character alone' => [['../floor/desk-layout.js', 'if (desk.account_stuck) {', 'if (desk.account_stuck && desk.character) {'], '[locked, away]'],
        ] as $name => [$plant, $caught]) {
            $this->assertStringContainsString($caught, implode("\n", $this->stuckDefects($this->read($this->mutatedModules($plant)))), $name);
        }

        foreach ([
            'a seat the page cannot confirm' => ['accountStuck = !unconfirmed && ', 'accountStuck = ', '[locked, unconfirmed]'],
            'a stall the seat has gone quiet over' => ['isStuck(seat) && ACCOUNT', 'ACCOUNT', '[locked, stale]'],
        ] as $name => [$from, $to, $caught]) {
            $this->assertStringContainsString($caught, implode("\n", $this->drawingDefects($this->read($this->mutatedModules([$model, $from, $to])))), $name);
        }
    }

    /** The strap over what it must leave clear, each way round, and under the character it must cover. */
    public function test_red_a_strap_laid_over_a_fact(): void
    {
        foreach ([
            'over the monitor' => ['strap: { x: desk.x, y: slab,', 'strap: { x: desk.x, y: slab - 2,', "buckle covers the desk's monitor-frame"],
            'over the name' => ['strap: { x: desk.x, y: slab,', 'strap: { x: desk.x, y: slab + 30,', "covers the desk's nameplate"],
            'short of the desk\'s end' => ['strap: { x: desk.x, y: slab,', 'strap: { x: desk.x + 12, y: slab,', 'the band does not cross'],
            'behind the character' => ["asset: propAsset('strap'), animation: beside });", "asset: propAsset('strap'), animation: beside });\n        elements.splice(elements.findIndex((e) => e.kind === 'character'), 0, elements.pop());", '[locked, reduced] the strap is painted behind the sitter'],
        ] as $name => [$from, $to, $caught]) {
            $this->assertStringContainsString($caught, implode("\n", $this->strapDefects($this->read($this->mutatedModules(['../floor/desk-layout.js', $from, $to])))), $name);
        }
    }

    public function test_red_a_strap_that_moves_when_it_may_not_or_not_when_it_may(): void
    {
        foreach ([
            'never twinkling' => [['../floor/desk-layout.js', "asset: propAsset('strap'), animation: beside", "asset: propAsset('strap'), animation: null"], '[locked, no furniture] the 2-D strap shows'],
            'through reduced motion' => [['../desk/desk-render.js', 'permitted && moves, options.reduce === true)', 'permitted && moves, false)'], '[locked, reduced]'],
            'pictures that never change on the 3-D floor' => [['../floor3d/floor-labels.js', 'const at = animation?.motion === true && characters !== null', 'const at = false && characters !== null'], '[locked, no furniture] the 3-D strap shows'],
            'a creature that walks beside it' => [['../floor/painter.js', "poseFrames(seatId, { pose: at.pose,", "poseFrames(seatId, { pose: at.pose === 'head-in-hands' ? 'at-keyboard' : at.pose,"], 'the character beside the strap is 3 drawings'],
        ] as $name => [$plant, $caught]) {
            $this->assertStringContainsString($caught, implode("\n", $this->stuckDefects($this->read($this->mutatedModules($plant)))), $name);
        }
    }
}
