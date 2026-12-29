<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Factories\UserFactory;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * The `login` limiter (`App\Providers\FortifyServiceProvider`) through the real `POST /login`: one
 * limit per address and source, one per source. The constants below restate its two figures, and
 * these arms red when either moves.
 *
 * ⚠ THE COLLATION IS PART OF WHAT IS MEASURED, so these arms mean something only against the
 * MariaDB store the suite runs on: it is `utf8mb4_unicode_ci` that matches a spelling carrying a
 * zero-width space to the real account, and the first arm shows that it does before the others
 * rely on it. `CACHE_STORE=array` keeps the limiter's counts for the length of one test.
 */
class LoginRateLimitTest extends TestCase
{
    use RefreshDatabase;

    private const PER_SOURCE = 20;

    private const PER_ADDRESS = 5;

    private const ZERO_WIDTH_SPACE = "\u{200B}";

    /**
     * `ops@example.com` with `$n` zero-width spaces after its first letter. Each `$n` is a different
     * text, and so a different per-address key, for one and the same account.
     */
    private static function spelling(int $n): string
    {
        return 'o'.str_repeat(self::ZERO_WIDTH_SPACE, $n).'ps@example.com';
    }

    private function attempt(string|array $email, string $password, string $ip): TestResponse
    {
        return $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->post('/login', ['email' => $email, 'password' => $password]);
    }

    private function account(): User
    {
        return User::factory()->twoFactorUnenrolled()->create(['email' => 'ops@example.com']);
    }

    public function test_a_zero_width_spelling_of_an_address_signs_in_to_the_account(): void
    {
        $user = $this->account();

        $this->attempt(self::spelling(1), UserFactory::password(), '198.51.100.1');

        $this->assertAuthenticatedAs($user);
    }

    /**
     * Each attempt spells the address differently, so the per-address limit never fills; the
     * per-source limit is what refuses the attempt after the twentieth — even one carrying the
     * right password.
     */
    public function test_altered_spellings_of_one_address_cannot_exceed_the_per_source_bound(): void
    {
        $this->account();

        for ($n = 1; $n <= self::PER_SOURCE; $n++) {
            $this->attempt(self::spelling($n), 'not-the-password', '198.51.100.2')->assertRedirect();
        }

        $this->attempt(self::spelling(self::PER_SOURCE + 1), UserFactory::password(), '198.51.100.2')
            ->assertStatus(429);
        $this->assertGuest();

        // The bound is the source's, not the site's: another source still signs in.
        $this->attempt(self::spelling(1), UserFactory::password(), '198.51.100.3');
        $this->assertAuthenticated();
    }

    public function test_probing_many_addresses_from_one_source_hits_the_per_source_bound(): void
    {
        User::factory()->twoFactorUnenrolled()->count(3)->create();
        $known = User::query()->pluck('email')->all();

        for ($i = 0; $i < self::PER_SOURCE; $i++) {
            $email = $i % 2 === 0 ? $known[$i % count($known)] : "nobody-{$i}@example.com";

            $this->attempt($email, 'not-the-password', '198.51.100.4')->assertRedirect();
        }

        $this->attempt($known[0], 'not-the-password', '198.51.100.4')->assertStatus(429);
        $this->attempt('nobody-else@example.com', 'not-the-password', '198.51.100.4')->assertStatus(429);
    }

    /**
     * ⛔ THE LIMITER IS NOT AN ENUMERATION ORACLE. One source repeats one address and another source
     * cycles spellings of it; each sequence is run for an address with an account and for one
     * without, and the status at every attempt must be the same for both.
     */
    public function test_known_and_unknown_addresses_get_the_same_status_at_every_attempt(): void
    {
        $this->account();

        $sequence = function (string $local, string $ipPrefix): array {
            $statuses = ['repeated' => [], 'respelled' => []];

            for ($i = 1; $i <= self::PER_ADDRESS + 1; $i++) {
                $statuses['repeated'][] = $this->attempt("{$local}@example.com", 'not-the-password', "{$ipPrefix}.1")->status();
            }

            for ($n = 1; $n <= self::PER_SOURCE + 1; $n++) {
                $spelled = $local[0].str_repeat(self::ZERO_WIDTH_SPACE, $n).substr($local, 1).'@example.com';
                $statuses['respelled'][] = $this->attempt($spelled, 'not-the-password', "{$ipPrefix}.2")->status();
            }

            return $statuses;
        };

        $known = $sequence('ops', '203.0.113');
        $unknown = $sequence('nop', '192.0.2');

        $this->assertSame($known, $unknown);
        $this->assertSame([...array_fill(0, self::PER_ADDRESS, 302), 429], $known['repeated']);
        $this->assertSame([...array_fill(0, self::PER_SOURCE, 302), 429], $known['respelled']);
    }

    /**
     * `email[]=x` arrives as an array. The form refuses it as it refuses any address that is not text,
     * the page it returns to renders, and the attempt still counts against the source: nineteen more
     * addresses are tried from it and the twenty-first attempt is a 429.
     */
    public function test_an_address_sent_as_a_list_is_refused_by_the_form_and_still_counted(): void
    {
        $this->from('/login')->followingRedirects()
            ->attempt(['x'], 'not-the-password', '198.51.100.5')
            ->assertOk()
            ->assertSee('The email field must be a string.');

        for ($n = 2; $n <= self::PER_SOURCE; $n++) {
            $this->attempt("nobody-{$n}@example.com", 'not-the-password', '198.51.100.5')->assertRedirect();
        }

        $this->attempt('nobody-else@example.com', 'not-the-password', '198.51.100.5')->assertStatus(429);
    }
}
