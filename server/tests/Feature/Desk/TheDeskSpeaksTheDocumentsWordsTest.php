<?php

namespace Tests\Feature\Desk;

use Tests\TestCase;

/**
 * ⛔ THE DRIFT GUARD FOR EVERY PUBLISHED STRING THE DESK RENDER RESTATES — `public/js/desk/
 * desk-render.js`'s copies of `docs/design/FLOOR.md` § 7.1's state sentences and its seven
 * `unknown_reason` sentences, § 7.6's twelve `api_error_type` phrases, § 7.1's Desk column, and
 * the single words § 7.2, § 7.3 and § 5.6 fix, and the glance words of § 4.2's roster table, § 7.1 and § 7.2 — each RE-DERIVED from the document on every run.
 * The state sentences and the phrases live in `desk/state-words.js` since card#12113 (the lobby's
 * attention line speaks them too) and are read here through `desk-render.js`'s re-exports, so
 * CONTROLS 2 and 3 plant their drift in that file.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * WHY THE COPIES EXIST AT ALL: a browser cannot read FLOOR.md, so the desk carries the words, and
 * the rule for a restatement a consumer cannot follow a pointer to is DELETE it or GUARD it. This
 * is the guard. It compares the module against the document, never against a hand-written third
 * list that would be free to agree with the module while D3 says something else.
 *
 * ⛔ § 7.1's LABEL CELLS ARE WORKED INSTANCES, SO WHAT IS HELD IS THEIR FIXED WORDS. § 7.1's own
 * convention says a cell is "a *rendering* of a rule this table does not own", with an age or a
 * timestamp spliced in; the module holds each cell's stem and the guard requires the cell's first
 * italic span to BEGIN with it — and, where the cell completes its sentence with a value, to
 * continue with the separator or the timestamp the module splices after it.
 *
 * ⚠ WHAT THIS DOES NOT CHECK: that a desk DRAWS these words in the right place, which is
 * AT-D3-5's and AT-D3-14's (`Tests\Feature\Floor`). This is the words; those are the desks.
 */
class TheDeskSpeaksTheDocumentsWordsTest extends TestCase
{
    use DrivesTheDeskClient;

    /**
     * The two § 7.1 members with no Label-line stem in the module, each for a reason the document
     * states in its own cell: `unknown`'s cell is a pointer to the seven-sentence table below it,
     * and `retired` has no desk to put a label on (§ 7.1: "none on the floor").
     */
    private const NO_STEM = ['unknown', 'retired'];

    public function test_every_word_the_desk_restates_is_the_documents(): void
    {
        $this->assertSame([], $this->wordDefects($this->probe([])['words'], $this->floorMd()));
    }

    /** ⛔ THE CONTROLS — the parsers read a real population, and each direction reds when broken. */
    public function test_the_guard_goes_red_against_each_defect_it_exists_to_catch(): void
    {
        $md = $this->floorMd();

        // CONTROL 1 — the populations are the document's own counts: ten members, seven reasons,
        // twelve error members, each stated in its section's own words.
        $this->assertCount(10, $this->labelCells($md), '§ 7.1\'s table did not parse to its ten members');
        $this->assertCount(7, $this->italicTable($md, '**The seven `unknown_reason` members', '⭐ **The state\'s word'),
            '§ 7.1\'s unknown_reason table did not parse to its seven members');
        $this->assertCount(19, $this->badgeWords($md), '§ 7.2\'s table did not parse to its nineteen badges');
        $this->assertCount(12, $this->italicTable($md, '| `api_error_type` | The line beside the raw value |', 'The last two rows are one distinction'),
            '§ 7.6\'s api_error_type table did not parse to its twelve members');

        // CONTROL 2 — a module phrase edited away from the document reds.
        $edited = $this->probe([], $this->mutatedModules(['state-words.js', "rate_limit: 'rate limit',", "rate_limit: 'rate-limit',"]))['words'];

        $this->assertNotSame([], $this->wordDefects($edited, $md), 'CONTROL 2 did not bite: a phrase drifted from § 7.6 and the guard passed');

        // CONTROL 3 — a state sentence edited away from the document reds.
        $label = $this->probe([], $this->mutatedModules(['state-words.js', "catching_up: 'replaying history',", "catching_up: 'replaying',"]))['words'];

        $this->assertNotSame([], $this->wordDefects($label, $md), 'CONTROL 3 did not bite: a state sentence drifted from § 7.1 and the guard passed');

        // CONTROL 4 — a document that gained a reason the module does not carry reds (direction two).
        $gained = str_replace('| `no_data_yet` | *no data yet — this seat has never reported* |',
            "| `no_data_yet` | *no data yet — this seat has never reported* |\n| `turn_lost` | *the turn was lost* |", $md);

        $this->assertNotSame($md, $gained, 'CONTROL 4 planted nothing — its anchor is gone from § 7.1');
        $this->assertNotSame([], $this->wordDefects($this->probe([])['words'], $gained),
            'CONTROL 4 did not bite: § 7.1 gained an unknown_reason and the guard passed');

        // CONTROL 5 — a dark desk drawn as the sleeper in the module reds against the Desk column.
        $sleeper = $this->probe([], $this->mutatedModules(['desk-poses.js',
            "stale: { pose: 'empty-chair',", "stale: { pose: 'asleep',"]))['words'];

        $this->assertNotSame([], $this->wordDefects($sleeper, $md), 'CONTROL 5 did not bite: the stale desk was drawn asleep and the guard passed');
    }

    /** Each state's chip, state line, currency label and lag line as § 7.1's *the glance words* write them. */
    private const GLANCES = [
        'working' => [['render_state' => 'working', 'open_turn' => false], ['working', 'working', null, null]],
        'thinking' => [['render_state' => 'working', 'open_turn' => true, 'open_calls' => 0], ['thinking', 'working', null, null]],
        'finished' => [['render_state' => 'idle'], ['finished', 'finished · last activity 4m 12s ago', null, null]],
        'finished, never active' => [['render_state' => 'idle', 'activity' => ['last_received_at' => null]], ['finished', 'finished · no activity yet', null, null]],
        'asking' => [['render_state' => 'blocked', 'blocked_since' => '2026-08-23T14:31:00.000Z'], ['needs you', 'needs you since 14:31', null, null]],
        'asking, with no time' => [['render_state' => 'blocked', 'blocked_since' => null], ['needs you', 'needs you', null, null]],
        'stuck' => [['render_state' => 'stalled', 'api_error_type' => 'rate_limit'], ['stuck', 'stuck — rate limit', null, null]],
        'stuck on a new error' => [['render_state' => 'stalled', 'api_error_type' => 'overheated'], ['stuck', 'stuck — an error this page does not know', null, null]],
        'unsure' => [['render_state' => 'unknown', 'unknown_reason' => 'turn_aborted_calls'], ['unsure', 'the last turn ended with calls aborted', null, null]],
        'unsure, no reason' => [['render_state' => 'unknown', 'unknown_reason' => null], ['unsure', 'unsure — no reason was given', null, null]],
        'unsure, a new reason' => [['render_state' => 'unknown', 'unknown_reason' => 'moonlight'], ['unsure', 'unsure — a reason this page does not know', null, null]],
        'catching up' => [['render_state' => 'catching_up', 'link_state' => 'catching_up', 'activity_state' => 'idle'],
            ['catching up', 'catching up on older reports', "before that: finished (14:20, agent's clock)", null]],
        'catching up from a new state' => [['render_state' => 'catching_up', 'link_state' => 'catching_up', 'activity_state' => 'moonwalking'],
            ['catching up', 'catching up on older reports', "before that: unrecognised (14:20, agent's clock)", null]],
        'gone quiet' => [['render_state' => 'stale', 'link_state' => 'stale', 'delivery' => ['last_receipt_at' => '2026-08-23T14:30:10.000Z', 'no_data_since' => '2026-08-23T14:30:10.000Z']],
            ['gone quiet', 'not heard from since 14:30 · 11m', null, null]],
        'never heard from' => [['render_state' => 'offline', 'link_state' => 'offline', 'delivery' => ['last_receipt_at' => null, 'no_data_since' => null]], ['has not reported yet', 'has not reported yet', null, null]],
        'switched off' => [['render_state' => 'disabled', 'activity_state' => 'working'],
            ['reporting off', 'its reporter is switched off — the agent may still be working', "before that: working (14:20, agent's clock)", null]],
        'a new state' => [['render_state' => 'napping'], ['unrecognised', 'unrecognised', null, null]],
        'running behind' => [['render_state' => 'working', 'open_turn' => false, 'badges' => ['fold_lag'], 'derivation' => ['fold_lag_ms' => 117000]], ['working', 'working', null, 'this picture is 1m 57s behind']],
    ];

    public function test_every_state_line_is_the_one_the_document_writes(): void
    {
        $run = json_decode((string) file_get_contents(__DIR__.'/../Floor/fixtures/fx-snapshot-4.json'), true)['runs']['slots'];
        $held = $run['http']['/api/fleet/snapshot'][0]['body']['installs'][0]['seats'][0];
        $seat = static fn (array $members): array => $members + [
            'activity' => ['last_received_at' => '2026-08-23T14:36:58.000Z', 'last_event_time' => '2026-08-23T14:20:00.000Z'], 'link_state' => 'live', 'badges' => [],
        ] + $held;
        $models = array_map(static fn (array $case): array => ['seat' => $seat($case[0])], self::GLANCES);
        $said = $this->probe(['now_ms' => strtotime('2026-08-23T14:41:10Z') * 1000, 'models' => [
            ...array_values($models), ['missing' => true] + $models['asking'],
        ]])['models'];

        $this->assertSame(["can't confirm", 'this page could not re-read this agent'], array_slice(array_pop($said), 0, 2));
        $this->assertSame(array_map(static fn (array $case): array => $case[1], self::GLANCES), array_combine(array_keys(self::GLANCES), $said));
    }

    /** Each glance word drifted from the document, in the module: a chip's, a badge's and a state line's. */
    public function test_a_glance_word_that_drifts_reds(): void
    {
        foreach (["blocked: 'needs you'" => "blocked: 'waiting'", "lossy: 'reports lost'" => "lossy: 'lossy'",
            "catching_up: 'catching up on older reports'" => "catching_up: 'replaying'"] as $word => $drifted) {
            $words = $this->probe([], $this->mutatedModules(['state-words.js', $word, $drifted]))['words'];

            $this->assertCount(1, $this->wordDefects($words, $this->floorMd()), "{$drifted} went unseen");
        }
    }

    /**
     * Every disagreement between the module's words and the document's.
     *
     * @param  array<string, mixed>  $words  the probe's `words`
     * @return list<string>
     */
    private function wordDefects(array $words, string $md): array
    {
        $d = [];
        $cells = $this->labelCells($md);
        $stems = array_values(array_diff(array_keys($cells), self::NO_STEM));

        // § 7.1's Label line: both directions over the members, then each stem against its cell.
        if (array_diff($stems, array_keys($words['label'])) !== [] || array_diff(array_keys($words['label']), $stems) !== []) {
            $d[] = 'the module\'s state sentences cover '.json_encode(array_keys($words['label'])).', § 7.1 has '.json_encode($stems);
        }

        foreach ($words['label'] as $member => $stem) {
            $span = $this->firstItalic($cells[$member] ?? '');

            if ($span === null || ! str_starts_with($span, $stem)) {
                $d[] = "§ 7.1's {$member} cell reads *{$span}*, which does not begin with the module's `{$stem}`";

                continue;
            }

            $rest = substr($span, strlen($stem));

            // What may follow a stem is what the module splices after one: § 7.6's dash before a
            // value, or a timestamp. Anything else means the stem is a truncation of the sentence.
            if ($rest !== '' && ! str_starts_with($rest, $words['dash']) && preg_match('/^ \d{2}:\d{2}/', $rest) !== 1) {
                $d[] = "§ 7.1's {$member} cell continues `{$rest}` after the stem, which the module does not splice";
            }
        }

        if (! str_contains($cells['offline'] ?? '', '***'.$words['no_data_yet'].'***')) {
            $d[] = "§ 7.1's offline cell does not read ***{$words['no_data_yet']}*** for the never-reported seat";
        }

        // § 7.1's Desk column: every member but `retired` has a picture, and the empty chair is
        // exactly the characterless desks the column names.
        $members = array_keys($cells);
        $pictured = array_merge(array_keys($words['desk']), ['retired']);

        if (array_diff($members, $pictured) !== [] || array_diff($pictured, $members) !== []) {
            $d[] = 'the module pictures '.json_encode(array_keys($words['desk'])).', § 7.1\'s Desk column has '.json_encode($members);
        }

        $empty = array_keys(array_filter($words['desk'], static fn (array $p): bool => $p['pose'] === 'empty-chair'));
        $documented = array_values(array_diff($this->documentNoCharacterStates($md), ['retired']));

        if ($empty !== $documented) {
            $d[] = 'the module draws the empty chair for '.json_encode($empty).', § 7.1\'s Desk column for '.json_encode($documented);
        }

        // § 7.1's seven reasons and § 7.6's twelve phrases: the whole table, key and words.
        foreach ([
            'unknown_reason' => ['**The seven `unknown_reason` members', '⭐ **The state\'s word'],
            'api_error_phrase' => ['| `api_error_type` | The line beside the raw value |', 'The last two rows are one distinction'],
        ] as $set => [$open, $close]) {
            $document = $this->italicTable($md, $open, $close);

            if ($document !== $words[$set]) {
                $d[] = "the module's {$set} is ".json_encode($words[$set]).', the document\'s is '.json_encode($document);
            }
        }

        // The glance words: § 4.2's chip column, by the state its first cell names alone, § 7.2's last column, and each
        // line of § 7.1's own table.
        $chips = $this->italicTable($md, '| What the page holds, first match wins | The chip | The line |', 'The task is the seat\'s own');
        $glance = $this->between($md, '⭐ **The glance words**', '### 7.2');

        foreach (['glance_state' => array_merge($words['glance_state'], $chips), 'glance_badge' => $this->badgeWords($md)] as $set => $document) {
            ksort($document);
            ksort($words[$set]);

            if ($document !== $words[$set] || ($set === 'glance_state' && array_diff_key($document, $chips) !== [])) {
                $d[] = "the module's {$set} is ".json_encode($words[$set]).', the document\'s is '.json_encode($document);
            }
        }

        foreach ($words['glance_line'] as $line => $word) {
            if (preg_match('/\*([^*]+ — )?'.preg_quote($word, '/').'\*/u', $glance) !== 1) {
                $d[] = "§ 7.1's glance words have no *{$word}* for {$line}";
            }
        }

        // The single words: § 7.3's `config_invalid` row and § 7.2's cluster line.
        foreach ([$words['sending_nothing'], $words['oldest_badge_since']] as $word) {
            if (! str_contains($md, '*'.$word)) {
                $d[] = "the document nowhere renders *{$word}…*";
            }
        }

        return $d;
    }

    /**
     * § 7.1's ten rows: member → its Label line cell.
     *
     * @return array<string, string>
     */
    private function labelCells(string $md): array
    {
        $open = strpos($md, '| `render_state` | Desk | Label line | Animation | Never |');
        $close = strpos($md, '**The seven `unknown_reason` members');

        if ($open === false || $close === false || $close < $open) {
            return [];
        }

        $out = [];

        foreach (explode("\n", substr($md, $open, $close - $open)) as $line) {
            $cells = explode(' | ', trim($line, " |\t"));

            if (count($cells) === 5 && preg_match('/^`([a-z_]+)`$/', $cells[0], $m) === 1 && $m[1] !== 'render_state') {
                $out[$m[1]] = $cells[2];
            }
        }

        return $out;
    }

    /**
     * A `| `member` | *words* … |` table between two anchors: member → its first italic span, with
     * the code ticks a rendered sentence does not draw removed.
     *
     * @return array<string, string>
     */
    private function italicTable(string $md, string $open, string $close): array
    {
        preg_match_all('/^\| `([a-z_]+)` \| (.+) \|$/m', $this->between($md, $open, $close), $rows, PREG_SET_ORDER);

        $out = [];

        foreach ($rows as [, $member, $cell]) {
            $span = $this->firstItalic($cell);

            if ($span !== null) {
                $out[$member] = str_replace('`', '', $span);
            }
        }

        return $out;
    }

    /** @return array<string, string> § 7.2's badges, each with the *Glance word* its last column gives */
    private function badgeWords(string $md): array
    {
        preg_match_all('/^\| `([a-z_]+)` \| .+ \| \*([^*|]+)\* \|$/m', $this->between($md, '| Badge | Origin | Rendered on the desk |', "\n\n"), $rows);

        return array_combine($rows[1], $rows[2]);
    }

    /** The document from one anchor to the next `$close` after it, or nothing where either is gone. */
    private function between(string $md, string $open, string $close): string
    {
        $from = strpos($md, $open);
        $to = $from === false ? false : strpos($md, $close, $from);

        return $from === false || $to === false ? '' : substr($md, $from, $to - $from);
    }

    /** The first single-asterisk italic span of a cell, or `null`. */
    private function firstItalic(string $cell): ?string
    {
        return preg_match('/(?<!\*)\*([^*]+)\*(?!\*)/', $cell, $m) === 1 ? $m[1] : null;
    }
}
