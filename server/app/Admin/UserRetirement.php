<?php

namespace App\Admin;

use App\Auth\RememberedBrowser;
use App\Models\User;
use App\Support\RetirementAttribution;
use Illuminate\Support\Facades\DB;

/**
 * ⛔ THE ONLY WRITER OF `users.retired_at`.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * SELF-LOCKOUT IS A REFUSAL, NOT A WARNING. An install whose last active operator is retired cannot be administered
 * by anyone: there is no self-service registration (`config/fortify.php` says so and `AuthSurfaceTest` holds it) and
 * no password-reset path, and every console route is behind `auth`. The emailed reset does not change that: it clears
 * a SECOND FACTOR, never a password, it signs nobody in, and `App\Auth\TwoFactorReset` reads the subject through
 * `User::scopeActive()` at BOTH ends — so a retired account cannot use it and retirement is not reversible by anyone
 * holding the mailbox. The only way back is shell access and `mezzanine:user:create` (or `mezzanine:user:role` to
 * promote an account that exists), which is why those commands are documented as the escape hatch in `README.md`. A
 * confirm dialog would not do: a dialog is a READ, and it is the operator — the one person already sure — who clicks
 * through it.
 *
 * ⛔ THE LAST ONE THAT COUNTS IS THE LAST ACTIVE OPERATOR, not the last active account. An observer cannot reach
 * the console (`can:operate` on its route group), so an install left with only observers is as locked out as one
 * left with nobody — and a count of active accounts would let exactly that happen: one operator and one observer
 * count two, and retiring the operator would pass. The question is `App\Admin\UserRoles::leavesNoOperator()`, the
 * same one a demotion asks, over the same locked rows.
 *
 * ⛔ THE COUNT IS TAKEN UNDER A ROW LOCK IN THE SAME TRANSACTION AS THE WRITE. Two operators
 * retiring the last two accounts at the same moment would each see a count of 2, each pass the
 * check, and leave zero — the exact state the refusal exists to make unreachable. `lockForUpdate()` is
 * honoured by MariaDB, the only store this application runs on (`docs/PLAN.md` D-15), so the guard
 * is correct on the store that can actually race — though the single-connection suite has no
 * second session to race it, so that leg is reasoned rather than executed.
 *
 * ⛔ AN AUTHOR AND A REASON ARE THIS ACT'S OBLIGATION, NOT ITS CALLERS'. § 4.5 calls retirement "an
 * act with an AUTHOR and a REASON", and the rule is held here, so a second caller inherits it. A
 * default would put a fabricated author on an administrative record. The console refuses an empty
 * reason first, with a field error, which is better than an exception.
 * `App\Support\RetirementAttribution` owns the predicate, which the seat retirement shares, so the
 * two acts cannot disagree about what counts as empty.
 *
 * ⚠ RE-RETIRING IS A NO-OP, NOT AN ERROR — the same answer `mezzanine:retire` gives for a seat,
 * for the same two reasons: an operator re-running an act they are unsure landed must not be told
 * the system is broken, and a second write would OVERWRITE the original author, reason and
 * timestamp with the re-run's. Who retired an account is recorded once.
 */
final class UserRetirement
{
    /** The act happened: the account is retired as of now. */
    public const RETIRED = 'retired';

    /** The account was already retired; nothing was written and nothing was overwritten. */
    public const ALREADY_RETIRED = 'already_retired';

    /** This is the last active operator — the last account that can administer the install. Refused. */
    public const REFUSED_LAST_OPERATOR = 'refused_last_operator';

    /**
     * @return self::RETIRED|self::ALREADY_RETIRED|self::REFUSED_LAST_OPERATOR
     *
     * @throws \InvalidArgumentException if the author or the reason is empty
     */
    public static function retire(User $target, string $by, string $reason): string
    {
        RetirementAttribution::demand($by, $reason);

        return DB::transaction(function () use ($target, $by, $reason): string {
            // Re-read the target INSIDE the transaction and under the same lock as the count:
            // the model handed in was loaded before the request reached here, so its
            // `retired_at` is a value from the past, and deciding a no-op on a stale read is how
            // a second act gets written.
            $active = UserRoles::lockActive();

            if (! $active->contains('id', $target->getKey())) {
                return self::ALREADY_RETIRED;
            }

            if (UserRoles::leavesNoOperator($active, $target)) {
                return self::REFUSED_LAST_OPERATOR;
            }

            User::query()->whereKey($target->getKey())->update([
                'retired_at' => now(),
                'retired_by' => $by,
                'retired_reason' => $reason,
            ]);

            // A retired account keeps no remembered browser. Called here rather than
            // from `User::booted()`, because the write above fires no model event.
            RememberedBrowser::forgetAll($target->getKey());

            return self::RETIRED;
        });
    }
}
