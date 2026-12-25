<?php

namespace Tests\Feature\DrillDown;

use App\Models\User;
use DOMDocument;
use DOMElement;
use DOMXPath;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * **A label is never drawn with nothing after it** — `docs/design/FLOOR.md` § 4.3 and § 5.6's null renders: the panel's
 * markup as the floor page serves it, filled and hidden as the shipped `drilldown/main.js` fills and hides its slots.
 *
 * A label is an element's own words; its value is the slot directly inside that element. A slot the markup itself declares
 * `hidden` is an addition to its line (*stale title dropped*) and owes the label nothing.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: evidence of what the sheet draws — the separators between a line's parts are its.
 */
class TheDrillDownDrawsNoLabelWithoutItsValueTest extends TestCase
{
    use DrivesTheDrillDownClient;
    use RefreshDatabase;

    /** Members with nothing to say, each one a null D2 § 8.2.1 permits. */
    private function nulled(): array
    {
        return [
            'a seat that has reported nothing' => [
                'task' => null, 'step' => null, 'action' => null, 'context' => null, 'session' => null, 'model_label' => null,
                'activity' => ['last_event_time' => null, 'last_received_at' => null, 'last_kind' => null],
                'delivery' => null, 'derivation' => null, 'reporter' => null, 'subagents' => [], 'subagents_open' => 0,
            ],
            'an action with no start' => ['action' => ['started_at' => null] + $this->seatBody()['action']],
            'an action with no scope' => ['action' => ['agent_scope' => null] + $this->seatBody()['action']],
            'a session with only its id' => ['model_label' => null, 'session' => ['session_id' => 'a7f2c918']],
            'a session with its harness alone' => ['model_label' => null, 'session' => ['session_id' => 'a7f2c918', 'harness_label' => 'claude-code/2.1.240']],
        ];
    }

    public function test_no_label_is_drawn_with_its_value_missing(): void
    {
        $html = $this->floorPage();

        foreach ($this->nulled() as $name => $members) {
            $this->assertSame([], $this->drawn($html, $members)['bare'], $name);
        }

        $this->assertSame([], $this->drawn($html, [], clock: false)['bare'], 'a page with no corrected clock, which draws no age');
    }

    /** A value the seat has keeps its label: nothing is hidden that has something to say. */
    public function test_a_value_the_seat_reported_keeps_its_label(): void
    {
        $html = $this->floorPage();
        $full = $this->drawn($html, [])['labels'];

        foreach (['answered by', 'started', 'scope', 'last:', 'sequence epoch', 'last sequence', 'computed', 'cursor', 'source', 'project', 'harness'] as $label) {
            $this->assertContains($label, $full, "a full seat's panel lost the label '{$label}'");
        }

        $harness = $this->drawn($html, ['model_label' => null, 'session' => ['session_id' => 'a7f2c918', 'harness_label' => 'claude-code/2.1.240']])['labels'];

        $this->assertContains('harness', $harness, "one missing part of the session line took its neighbour's value with it");
        $this->assertNotContains('project', $harness);

        // A value nobody reported is said, not dropped.
        $this->assertContains('version platform uptime', $this->drawn($html, ['reporter' => null])['labels']);
    }

    /** ⛔ THE CONTROLS. */
    public function test_the_check_goes_red_when_a_label_outlives_its_value(): void
    {
        $html = $this->floorPage();
        $bare = $this->nulled()['a seat that has reported nothing'];

        $dir = $this->mutatedModules(['main.js', "putLabelled(root, '[data-panel-task-source]'", "put(root, '[data-panel-task-source]'"]);
        $this->assertSame(['answered by'], $this->drawn($html, $bare, $dir)['bare'], 'CONTROL (the slot hidden without its label) did not bite');

        $joined = str_replace('<span>scope <span data-panel-action-scope></span></span>', 'scope <span data-panel-action-scope></span>', $html);
        $this->assertNotSame($html, $joined, 'CONTROL planted nothing');
        // The action line and the session line each say *started*.
        $started = fn (string $page) => array_count_values($this->drawn($page, ['action' => ['agent_scope' => null] + $this->seatBody()['action']])['labels'])['started'] ?? 0;
        $this->assertSame(2, $started($html), 'a missing scope took the start off its line');
        $this->assertSame(1, $started($joined), 'CONTROL (two parts sharing one element) did not bite: a missing scope left the start on the line');
    }

    /**
     * The served panel with the module's writes applied: `labels`, every label drawn, and `bare`, those whose value is not.
     *
     * @param  array<string, mixed>  $members
     * @return array{labels: list<string>, bare: list<string>}
     */
    private function drawn(string $html, array $members, ?string $dir = null, bool $clock = true): array
    {
        $dom = $this->probe(['seat' => $this->seatBody($members), 'timeline' => $this->timelineBody([]), 'now_ms' => $clock ? $this->nowMs() : null, 'drive_main' => true], $dir)['main']['dom'];

        $page = new DOMDocument;
        $page->loadHTML('<?xml encoding="utf-8"?>'.$html, LIBXML_NOERROR);
        $xpath = new DOMXPath($page);
        $panel = $page->getElementById('floor-panel');
        $this->assertNotNull($panel);
        // Open, as the page has it whenever the module fills it.
        $this->hide($panel, false);

        $added = [];

        foreach ($xpath->query('.//*[@hidden]', $panel) as $element) {
            $added[] = $element;
        }

        foreach ($dom as $selector => $slot) {
            $element = $xpath->query('.//*[@'.trim($selector, '[]').']', $panel)->item(0);
            $this->assertInstanceOf(DOMElement::class, $element, "{$selector} is not on the page");

            $element->textContent = $slot['rows'] === [] ? $slot['text'] : 'rows';
            $this->hide($element, $slot['hidden']);

            if ($slot['parent_written']) {
                $this->hide($element->parentNode, $slot['parent_hidden']);
            }
        }

        $labels = $bare = [];

        // Each element with words of its own directly around a slot, on a line that is drawn at all. The compose block is
        // `renderCompose()`'s, and its heading holds no slot.
        foreach ($xpath->query('.//*[not(ancestor-or-self::*[@hidden])]', $panel) as $element) {
            $words = trim(implode(' ', array_map(fn ($n) => trim($n->nodeValue, " \n·—"), iterator_to_array($xpath->query('./text()', $element)))));
            $slots = array_filter(iterator_to_array($xpath->query('./*[@*[starts-with(name(), "data-panel-")]]', $element)), fn ($s) => ! in_array($s, $added, true));

            if ($words === '' || $slots === []) {
                continue;
            }

            $labels[] = $words;

            if (array_filter($slots, fn ($s) => $s->hasAttribute('hidden') || trim($s->textContent) === '') !== []) {
                $bare[] = $words;
            }
        }

        $this->assertNotSame([], $labels, 'the panel was read as drawing no label at all');

        return ['labels' => $labels, 'bare' => $bare];
    }

    private function hide(DOMElement $element, bool $hidden): void
    {
        if ($hidden) {
            $element->setAttribute('hidden', '');
        } else {
            $element->removeAttribute('hidden');
        }
    }

    private function floorPage(): string
    {
        return $this->actingAs(User::factory()->twoFactorConfirmed()->create())->get('/floor/aimla')->assertOk()->getContent() ?: '';
    }
}
