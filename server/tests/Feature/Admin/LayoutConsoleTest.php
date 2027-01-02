<?php

namespace Tests\Feature\Admin;

use App\Admin\ConsoleModules;
use App\Building\Layouts;
use App\Building\Revisions;
use App\Floor\FloorThemes;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * The console's BUILDING LAYOUT module — card#9208's reversal (2026-09-12), ratified by the
 * operator in those terms (*"keep it in the console"*): `docs/design/FLOOR.md § 4.6`'s document
 * moved out of the deploy-time `config/building.php` and into
 * `docs/design/FLEET-STATE.md § 6.11`'s store.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ WHAT THIS SUITE HOLDS THAT THE STORE'S OWN DOES NOT: that the refusals REACH THE AUTHOR. A
 * layout is authored text, `App\Building\BuildingLayout` refuses it in the author's own terms, and
 * a console that answered a bad document with a 500 would turn every one of those messages into a
 * stack trace. Every refusal below is asserted as *comes back on the form with the reason*.
 *
 * ⚠ AND THAT THE DOCUMENT SURVIVES THE ROUND TRIP. A browser submits a textarea with CRLF; the
 * store's no-op rule is a BYTE comparison (§ 6.11), so without `App\Building\AuthoredDocument` an
 * operator who exported a revision and pasted it back would mint a revision recording no change.
 */
class LayoutConsoleTest extends TestCase
{
    use RefreshDatabase;
    use SeesAConvertedInstant;

    private const OPERATOR = 'ops@example.com';

    private ?User $operator = null;

    private function operator(): User
    {
        return $this->operator ??= User::factory()->twoFactorConfirmed()->create(['email' => self::OPERATOR]);
    }

    /** @param list<array<string, mixed>> $floors */
    private function document(array $floors): string
    {
        return (string) json_encode(['floors' => $floors], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    }

    /** A save from the form as the editor renders it now — its base the current revision (card#13117). */
    private function save(string $document): TestResponse
    {
        return $this->actingAs($this->operator())->patch(route('admin.layout.update'), [
            'layout' => $document, 'base_layout_version' => Layouts::version(),
        ]);
    }

    public function test_the_layout_module_is_an_entry_in_the_console_module_list(): void
    {
        // The nav is generated from `App\Admin\ConsoleModules` — a module nobody can navigate to
        // is a module that does not exist, and this repo's own rule is that no entry is listed
        // before its routes are.
        $this->assertContains('layout', array_column(ConsoleModules::all(), 'key'));

        $this->actingAs($this->operator())
            ->get(route('admin.index'))
            ->assertOk()
            ->assertSee('Building layout');
    }

    public function test_a_deployment_that_has_never_saved_one_is_offered_the_empty_building(): void
    {
        // § 8.7: no layout saved is `layout_version` 0 with an empty `floors` — today's building,
        // one floor per install. The page says so rather than showing a blank textarea.
        $this->actingAs($this->operator())
            ->get(route('admin.layout.edit'))
            ->assertOk()
            ->assertSee('No layout has ever been saved', false)
            // ⚠ ESCAPED, and that is the assertion rather than a detail: the document is rendered
            // inside a `<textarea>` through Blade's `{{ }}`, so the quotes reach the page as
            // `&quot;`. A raw-needle assertion here would red against a page that is correct.
            ->assertSee('"floors": []');
    }

    public function test_a_saved_layout_is_revision_one_and_the_page_says_which_revision_is_current(): void
    {
        $this->save($this->document([['name' => 'the solos', 'rooms' => [
            'sola' => ['form' => 'office'],
            'zeta' => ['form' => 'office'],
        ]]]))
            ->assertRedirect(route('admin.layout.edit'))
            ->assertSessionHas('status');

        $this->assertSame(1, Layouts::version());
        $this->assertSame('the-solos', Layouts::layout()->floors[0]['floor']);
        $this->assertSame(self::OPERATOR, Layouts::current()->updated_by);

        $page = $this->actingAs($this->operator())
            ->get(route('admin.layout.edit'))
            ->assertOk()
            ->assertSee('revision 1')
            ->assertSee(self::OPERATOR);

        // card#9446: when it was saved, through the one converter.
        $this->assertSeesConvertedInstant($page, Layouts::current()->updated_at);
    }

    public function test_a_document_this_reader_refuses_comes_back_on_the_form_with_the_reason(): void
    {
        // The author is holding the document; the refusal names the floor, the room and the rule
        // (§ 4.6), and a console that lost it would make every one of those messages pointless.
        $this->save($this->document([['name' => 'sola', 'rooms' => ['sola' => ['form' => 'cubicle']]]]))
            ->assertRedirect()
            ->assertSessionHasErrors('layout');

        $this->assertStringContainsString(
            'declares the form `cubicle`',
            (string) session('errors')->first('layout'),
        );

        // Nothing was stored: a refused save writes nothing (§ 6.11).
        $this->assertSame(0, Layouts::version());
    }

    public function test_text_that_is_not_a_document_at_all_is_refused_the_same_way(): void
    {
        $this->save('not a layout')
            ->assertRedirect()
            ->assertSessionHasErrors('layout');

        $this->assertSame(0, Layouts::version());
    }

    public function test_a_byte_identical_save_is_refused_as_a_no_op_and_says_which_revision_it_already_is(): void
    {
        $document = $this->document([['name' => 'sola', 'rooms' => ['sola' => ['form' => 'office']]]]);

        $this->save($document)->assertSessionHasNoErrors();
        $this->save($document)->assertSessionHasErrors('layout');

        $this->assertSame(1, Revisions::history(Revisions::LAYOUT, Revisions::LAYOUT_SUBJECT)->count());
    }

    public function test_the_same_document_submitted_by_a_browser_with_windows_line_endings_is_still_a_no_op(): void
    {
        // ⭐ THE ROUND TRIP THAT WOULD OTHERWISE MINT A REVISION PER SAVE. The HTML form spec says
        // a textarea is submitted with CRLF; the document an operator pasted in has LF. Without
        // `App\Building\AuthoredDocument` the two are different bytes, § 6.11's no-op rule never
        // fires, and the diff between the two revisions is every line.
        $document = $this->document([['name' => 'sola', 'rooms' => ['sola' => ['form' => 'office']]]]);

        $this->save($document)->assertSessionHasNoErrors();
        $this->save(str_replace("\n", "\r\n", $document))->assertSessionHasErrors('layout');

        $this->assertSame(1, Revisions::history(Revisions::LAYOUT, Revisions::LAYOUT_SUBJECT)->count());
        $this->assertStringNotContainsString("\r", (string) Layouts::documentText());
    }

    public function test_the_revisions_page_lists_the_history_and_restores_from_it(): void
    {
        $this->save($this->document([['name' => 'sola', 'rooms' => ['sola' => ['form' => 'office']]]]))->assertSessionHasNoErrors();
        $this->save($this->document([['name' => 'sola', 'rooms' => ['sola' => ['form' => 'open']]]]))->assertSessionHasNoErrors();

        $page = $this->actingAs($this->operator())
            ->get(route('admin.layout.revisions'))
            ->assertOk()
            ->assertSee('current')
            ->assertSee(self::OPERATOR);

        // card#9446: every revision's save, through the one converter.
        foreach ([1, 2] as $revision) {
            $this->assertSeesConvertedInstant($page, Revisions::get(Revisions::LAYOUT, Revisions::LAYOUT_SUBJECT, $revision)->authored_at);
        }

        $this->actingAs($this->operator())
            ->post(route('admin.layout.restore', 1))
            ->assertRedirect(route('admin.layout.revisions'))
            ->assertSessionHas('status');

        // A restore is a FORWARD revision: history is never rewritten (§ 6.11).
        $this->assertSame(3, Layouts::version());
        $this->assertSame('office', Layouts::layout()->floors[0]['rooms'][0]['form']);
        $this->assertSame(1, (int) Revisions::get(Revisions::LAYOUT, Revisions::LAYOUT_SUBJECT, 3)->restored_from);
        $this->assertSame(self::OPERATOR, Revisions::get(Revisions::LAYOUT, Revisions::LAYOUT_SUBJECT, 3)->authored_by);
    }

    public function test_a_revision_is_exported_as_the_document_that_was_authored(): void
    {
        $document = $this->document([['name' => 'sola', 'rooms' => ['sola' => ['form' => 'office']]]]);

        $this->save($document)->assertSessionHasNoErrors();

        $response = $this->actingAs($this->operator())
            ->get(route('admin.layout.export', 1))
            ->assertOk()
            ->assertHeader('Content-Disposition', 'attachment; filename="building-layout-r1.json"')
            ->assertHeader('Content-Type', 'application/json; charset=utf-8');

        $this->assertSame($document, $response->getContent());
    }

    public function test_the_diff_between_two_revisions_shows_what_moved(): void
    {
        $this->save($this->document([['name' => 'sola', 'rooms' => ['sola' => ['form' => 'office']]]]))->assertSessionHasNoErrors();
        $this->save($this->document([['name' => 'sola', 'rooms' => ['sola' => ['form' => 'open']]]]))->assertSessionHasNoErrors();

        $this->actingAs($this->operator())
            ->get(route('admin.layout.diff').'?from=1&to=2')
            ->assertOk()
            ->assertSee('office')
            ->assertSee('open');
    }

    public function test_the_revisions_page_offers_the_first_revision_against_the_latest_once_there_are_two(): void
    {
        $page = fn (): TestResponse => $this->actingAs($this->operator())->get(route('admin.layout.revisions'));

        $this->save($this->document([['name' => 'sola', 'rooms' => ['sola' => ['form' => 'office']]]]))->assertSessionHasNoErrors();
        $page()->assertOk()->assertDontSee('Compare two revisions');

        $this->save($this->document([['name' => 'sola', 'rooms' => ['sola' => ['form' => 'open']]]]))->assertSessionHasNoErrors();
        $page()->assertOk()
            ->assertSee('action="'.route('admin.layout.diff').'"', false)
            ->assertSeeInOrder(['name="from"', 'value="1"', 'name="to"', 'value="2"'], false);
    }

    public function test_a_revision_that_was_never_written_is_a_404_rather_than_an_empty_page(): void
    {
        $this->actingAs($this->operator())->get(route('admin.layout.export', 9))->assertNotFound();
        $this->actingAs($this->operator())->get(route('admin.layout.diff').'?from=1&to=9')->assertNotFound();
    }

    public function test_an_overlap_is_refused_at_the_layouts_own_save_and_names_both_rooms(): void
    {
        // card#9292's rule at the surface. Neither room has an authored map, so both are measured
        // against the SHIPPED DEFAULT's grid (§ 8.7, § 10.3) — and two rooms at one origin then
        // cover the same pixels. ⭐ Until card#9269 vendored that file the refusal an operator met
        // first was the missing default, and this arm asserted the file's name; the rule it is
        // actually about is the one it asserts now. What must not happen, in either state, is a
        // plan being stored with no extent ever measured.
        $this->save($this->document([['name' => 'sola', 'rooms' => [
            'sola' => ['form' => 'office', 'origin' => ['x' => 0, 'y' => 0]],
            'zeta' => ['form' => 'office', 'origin' => ['x' => 0, 'y' => 0]],
        ]]]))->assertSessionHasErrors('layout');

        $this->assertSame(0, Layouts::version());

        $refusal = (string) session('errors')->first('layout');

        $this->assertStringContainsString('would share pixels', $refusal);
        $this->assertStringContainsString('`sola`', $refusal);
        $this->assertStringContainsString('`zeta`', $refusal);
    }

    /**
     * card#12845: the page tells the operator a floor may name its design, and names every design the build ships and
     * the house one — read off the registry the save checks against, so the page and the refusal cannot disagree.
     */
    public function test_the_page_names_every_design_a_floor_may_name(): void
    {
        $themes = FloorThemes::current();
        $page = $this->actingAs($this->operator())->get(route('admin.layout.edit'))->assertOk()->assertSee('A floor may name its design');

        foreach ($themes->themes as $theme) {
            $page->assertSee("<code>{$theme}</code>", false);
        }

        $page->assertSee("the house design, <code>{$themes->house}</code>", false);
        $this->assertGreaterThan(1, count($themes->themes), 'card#12845 ships a second design beside the house one');
    }

    /**
     * § 4.6's `theme` at the WRITE (card#11046, docs/design/FLOOR.md § 10.6 item 5, AT-D3-25's selection
     * half): a floor naming a theme the build does not ship is refused at the save by name, the themes it
     * does ship named beside it, and nothing is stored; a shipped name saves.
     */
    public function test_an_unshipped_theme_is_refused_at_the_save_and_a_shipped_one_saves(): void
    {
        $this->save($this->document([['name' => 'sola', 'theme' => 'nowhere', 'rooms' => ['sola' => ['form' => 'office']]]]))
            ->assertSessionHasErrors('layout');

        $this->assertStringContainsString('names the theme `nowhere`, which this build does not ship', (string) session('errors')->first('layout'));
        $this->assertSame(0, Layouts::version());

        $this->save($this->document([['name' => 'sola', 'theme' => 'studio', 'rooms' => ['sola' => ['form' => 'office']]]]))
            ->assertSessionHasNoErrors();

        $this->assertSame('studio', Layouts::layout()->floors[0]['theme']);
    }

    /**
     * And at the RESTORE — § 6.11's second write site — of a revision written while a theme shipped that
     * this build no longer does: refused by name, and the current revision unchanged.
     */
    public function test_an_unshipped_theme_is_refused_at_the_restore(): void
    {
        $this->save($this->document([['name' => 'sola', 'rooms' => ['sola' => ['form' => 'office']]]]))->assertSessionHasNoErrors();

        // A revision a build that shipped `gone` accepted — written past the save, as that build wrote it.
        $revision = Revisions::insert(Revisions::LAYOUT, Revisions::LAYOUT_SUBJECT,
            $this->document([['name' => 'sola', 'theme' => 'gone', 'rooms' => ['sola' => ['form' => 'open']]]]), null, self::OPERATOR, '2026-10-07 00:00:00');
        // …and a later save, so that revision is history and its restore is no no-op.
        $this->save($this->document([['name' => 'sola', 'rooms' => ['sola' => ['form' => 'office'], 'zeta' => ['form' => 'office']]]]))->assertSessionHasNoErrors();

        $this->actingAs($this->operator())
            ->post(route('admin.layout.restore', $revision))
            ->assertSessionHasErrors();

        $this->assertStringContainsString('names the theme `gone`, which this build does not ship', (string) collect(session('errors')->all())->implode(' '));
        $this->assertSame(['sola', 'zeta'], array_column(Layouts::layout()->floors[0]['rooms'], 'install'));
    }

    public function test_no_route_in_this_module_takes_a_floor_id_because_a_floor_has_none(): void
    {
        // § 4.6: a floor has no authored id — it IS its rooms, and its key is DERIVED. A route
        // segment naming a floor would be the name the design does not have, arriving through the
        // one door that looks like a convenience.
        $layout = collect(Route::getRoutes()->getRoutes())
            ->filter(fn ($route) => str_starts_with($route->uri(), 'admin/layout'))
            ->map(fn ($route) => implode('|', $route->methods()).' '.$route->uri());

        $this->assertNotEmpty($layout, 'the layout module registered no routes at all');

        foreach ($layout as $signature) {
            $this->assertStringNotContainsString('floor', $signature);
            $this->assertStringNotContainsString('seat', $signature);
        }
    }
}
