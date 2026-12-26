#!/usr/bin/env bash
# deploy-gate-inputs.selftest.sh — hermetic, network-free acceptance for bin/deploy-gate-inputs.sh.
# card#9637, card#9745
#
# WHY IT EXISTS. `bin/deploy-gate-inputs.sh` RUNS the target-tree gates bin/deploy.sh declares host-free
# over a commit. A lane that stopped running a gate stays GREEN, so each refusal a gate owes is a case
# against the REAL script, asserted on the message as well as the exit code.
#
# WHAT IS REAL AND WHAT IS NOT.
#   REAL: bash, git, the whole of `bin/deploy-gate-inputs.sh`, the whole of `bin/deploy.sh` (the lane
#         sources it and runs its gates), and a fixture repository built from THIS repository's own
#         tracked tree at HEAD — with `bin/deploy.sh` taken from the working copy, so that a change to
#         the deploy is tested before it is committed.
#   NOT RUN: a deploy. Nothing here reaches a host, opens a `.env`, needs a credential or touches the
#         network; every fixture lives under one temp dir.
#
# EACH CONTENT PREDICATE HAS A CONTROL, which differs from its red by the one line the gate judges. The
# unchanged repository is the lane's own next step, `bin/deploy-gate-inputs.sh --ref HEAD`.
#
# ⚠ A MUTATION THAT CHANGES NOTHING IS A FAILURE, NOT A PASS. The mutation of bin/deploy.sh is anchored on
# the definition line of `text_matches`. If that line moves or the function is renamed, `mutate` reds on
# the spot rather than letting the case run over the unmutated script and read its verdict as the check's.
#
# RUN: bin/deploy-gate-inputs.selftest.sh          (exit 0 = every case passed)

set -uo pipefail

HERE="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
CHECK="$HERE/deploy-gate-inputs.sh"
REPO="$(cd "$HERE/.." && pwd)"
[ -r "$CHECK" ] || { echo "selftest: $CHECK not found" >&2; exit 1; }
[ -r "$REPO/bin/deploy.sh" ] || { echo "selftest: $REPO/bin/deploy.sh not found" >&2; exit 1; }

T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT

# The assertion basics — ok, bad, exits, has, hasnt, section and the counters — are
# bin/lib/selftest-assert.sh's, shared with bin/deploy.selftest.sh (card#11562). Every exit-code assertion
# is `exits`, so a red prints what the run said: deploy-gate-inputs.sh's 1 is every gate that refused, and
# a status alone cannot say which. Sourced FAIL-CLOSED: without them this suite has no assertions.
# ⛔ WHAT `exits` CAN PRINT HERE is deploy-gate-inputs.sh's output over a fixture built from this
# repository's tracked tree in a temp dir: the gates' own words and the paths they read. The fixture has
# no .env, and the check opens none (its header: NO CREDENTIAL).
# shellcheck source=bin/lib/selftest-assert.sh
. "$HERE/lib/selftest-assert.sh" || { echo "selftest: cannot source $HERE/lib/selftest-assert.sh" >&2; exit 1; }
declare -F ok bad exits has hasnt section >/dev/null \
  || { echo "selftest: $HERE/lib/selftest-assert.sh did not define every assertion this suite uses" >&2; exit 1; }

# git, with an identity and no signing: the fixtures are commits, and a machine whose global config
# signs or names nobody must not turn this suite red for a reason that is not about the check.
G() { local d="$1"; shift; git -c user.email=selftest@invalid -c user.name=selftest \
        -c commit.gpgsign=false -c init.defaultBranch=main -C "$d" "$@"; }

# ── the base fixture: this repository's own tree at HEAD ───────────────────────────────────────
mkdir -p "$T/base"
git -C "$REPO" archive HEAD | tar -x -C "$T/base" || { echo "selftest: git archive HEAD failed" >&2; exit 1; }
cp "$REPO/bin/deploy.sh" "$T/base/bin/deploy.sh"
G "$T/base" init -q
G "$T/base" add -A
G "$T/base" commit -q -m "fixture: this repository at HEAD"
BASE_SHA="$(G "$T/base" rev-parse HEAD)"
DIR="$T/base"; OUT=""; RC=0

# One fixture repository, restored to its base commit before each case: `reset --hard <the base
# commit>` + `clean -fdx` against an ABSOLUTE sha — never `HEAD~1`, which would walk backwards through
# whatever the last case happened to commit.
mkcase() { G "$DIR" reset -q --hard "$BASE_SHA"; G "$DIR" clean -qfdx; }
# mutate <sed script> — edit the fixture's bin/deploy.sh, and red if the edit changed nothing.
mutate() {
  cp "$DIR/bin/deploy.sh" "$T/before"
  sed -i "$1" "$DIR/bin/deploy.sh"
  cmp -s "$T/before" "$DIR/bin/deploy.sh" \
    && bad "mutation '$1' changed nothing in bin/deploy.sh — its anchor has moved, so the case below tests nothing"
  return 0
}
run() { # run — commit $DIR's mutation and ask the checker about it
  G "$DIR" add -A >/dev/null
  G "$DIR" diff --cached --quiet || G "$DIR" commit -q -m mutation
  OUT="$(cd "$DIR" && bash "$CHECK" --ref HEAD 2>&1)"; RC=$?
  # VERBOSE=1 prints what each mutation actually made the check SAY.
  [ -z "${VERBOSE:-}" ] || { printf '    → exit %s\n' "$RC"
                             printf '%s' "$OUT" | grep -E '⛔|✅' | head -3 | sed 's/^/      /'; }
}

# ── findings about the RELEASE — exit 1, the gate named, and the deploy's own words ────────────
section "FINDINGS — a gate REFUSES this commit, so a real deploy of it would"

mkcase; rm -f "$DIR/server/package-lock.json"; run
exits "an absent lockfile: exit 1 (a finding, not a failure)" 1
has "absent lockfile: the refusing gate is named"      "REFUSES" "$OUT"
has "absent lockfile: …as the gate function"            "REFUSED  gate_a12_target_lockfile" "$OUT"
has "absent lockfile: in the deploy's own words"        "server/package-lock.json is missing from" "$OUT"
has "absent lockfile: says it is the deploy's gate, not a rule of this lane" "This is the deploy's OWN gate" "$OUT"

mkcase; : > "$DIR/server/composer.json"; run
exits "an empty composer.json: exit 1"                   1
has "empty composer.json: A6's refusal"                "server/composer.json is missing or empty" "$OUT"

mkcase; rm -f "$DIR/server/bootstrap/app.php"; ln -s ../top.txt "$DIR/server/bootstrap/app.php"; run
exits "app.php committed as a SYMLINK: exit 1"           1
has "symlink: the deploy's reader refuses it by its mode" "is a symbolic link at" "$OUT"

mkcase; rm -f "$DIR/bin/supervision.sh"; run
exits "no bin/supervision.sh: exit 1"                    1
has "no bin/supervision.sh: A13's target half refuses" "bin/supervision.sh is missing or empty" "$OUT"

# ⭐ THE CONTENT PREDICATES — what this lane did not assert before card#9745. Each red beside a control
# that differs by the one line the gate judges.
alter_events() { # alter_events <algorithm clause or nothing>
  cat > "$DIR/server/database/migrations/2099_01_01_000000_alter_events_selftest.php" <<MIG
<?php
// $1
return new class { public function up(): void { Schema::table('events', fn (\$t) => \$t->string('x')->nullable()); } };
MIG
}
mkcase; alter_events ""; run
exits "an ALTER on events with no ALGORITHM=: exit 1"    1
has "ALTER without ALGORITHM=: A10's refusal, naming the migration" "2099_01_01_000000_alter_events_selftest.php" "$OUT"
has "ALTER without ALGORITHM=: in the deploy's words"  "without stating an ALGORITHM" "$OUT"
mkcase; alter_events "ALGORITHM=INSTANT"; run
exits "the control: the same ALTER declaring ALGORITHM=INSTANT: exit 0" 0

mkcase
# shellcheck disable=SC2016  # PHP source, written as it is: `$m` is PHP's, not the shell's
printf '<?php return Application::configure()->withMiddleware(fn ($m) => $m->trustProxies(at: '"'"'*'"'"'))->create();\n' \
  > "$DIR/server/bootstrap/app.php"
run
exits "trustProxies('*'): exit 1"                        1
has "trustProxies('*'): A11's refusal"                 "trusts ALL proxies" "$OUT"
mkcase
# shellcheck disable=SC2016  # PHP source, written as it is: `$m` is PHP's, not the shell's
printf '<?php return Application::configure()->withMiddleware(fn ($m) => $m->trustProxies(at: '"'"'10.0.0.1'"'"'))->create();\n' \
  > "$DIR/server/bootstrap/app.php"
run
exits "the control: trustProxies naming one proxy: exit 0" 0
hasnt "the control: and no warning that none is configured" "no trustProxies() configured" "$OUT"

# ⭐ A WRITER THAT OUTLIVES grep (card#11562). A10 and A11 judge a file's text through text_matches. Its
# grep must read ALL of the text: one that left at its first match (`grep -q`) killed the writer still
# feeding it with SIGPIPE, and under `pipefail` a line that MATCHED read as one that did not — a refusal
# of a clean tree in one direction, a `trustProxies('*')` waved through in the other. That race needs
# host load to show, so these cases hold the writer 0.2 s after its first 2400 bytes, every time: the
# same three verdicts must come out. Each file puts the line that decides it in the first 2400 bytes and
# enough padding after it that the writer is still writing when an early grep would have gone.
LATE="$(cat <<'SED'
/^text_matches() {/s/printf '%s' "\$3" |/{ printf '%s' "${3:0:2400}"; sleep 0.2; printf '%s' "${3:2400}"; } |/
SED
)"
pad="$(for i in $(seq 1 60); do printf '// padding line %02d, past the 2400 bytes the writer is held after\n' "$i"; done)"
mkcase; mutate "$LATE"
# shellcheck disable=SC2016  # PHP source, written as it is: `$t` is PHP's, not the shell's
printf '<?php\n// ALGORITHM=INSTANT\n%s\nreturn new class { public function up(): void { Schema::table('"'"'events'"'"', fn ($t) => $t->string('"'"'x'"'"')->nullable()); } };\n' \
  "$pad" > "$DIR/server/database/migrations/2099_01_01_000000_alter_events_selftest.php"
run
exits "a held writer: an ALTER on events declaring ALGORITHM= early in a long file: exit 0" 0
mkcase; mutate "$LATE"
# shellcheck disable=SC2016  # PHP source, written as it is: `$t` is PHP's, not the shell's
printf '<?php\nreturn new class { public function up(): void { Schema::table('"'"'events'"'"', fn ($t) => $t->string('"'"'x'"'"')->nullable()); } };\n%s\n' \
  "$pad" > "$DIR/server/database/migrations/2099_01_01_000000_alter_events_selftest.php"
run
exits "a held writer: an ALTER on events early in a long file, with no ALGORITHM=: exit 1" 1
# On its offender line (`| <path>`), not merely anywhere: every path A10 reads is printed (`read  <path>`).
has "a held writer: A10's refusal, naming the migration" "| server/database/migrations/2099_01_01_000000_alter_events_selftest.php" "$OUT"
mkcase; mutate "$LATE"
# shellcheck disable=SC2016  # PHP source, written as it is: `$m` is PHP's, not the shell's
printf '<?php return Application::configure()->withMiddleware(fn ($m) => $m->trustProxies(at: '"'"'*'"'"'))->create();\n%s\n' \
  "$pad" > "$DIR/server/bootstrap/app.php"
run
exits "a held writer: trustProxies('*') early in a long app.php: exit 1" 1
has "a held writer: A11's refusal"                     "trusts ALL proxies" "$OUT"

mkcase; printf '{"lockfileVersion":9}\n' > "$DIR/server/package-lock.json"; run
exits "a lockfileVersion A12 cannot map: exit 1"         1
has "unmappable lockfileVersion: A12's refusal"        "which A12 cannot map to an npm floor" "$OUT"

# Every gate is run, not only the first to refuse: a PR author learns every refusal in one round.
mkcase; rm -f "$DIR/server/package-lock.json"; : > "$DIR/server/composer.json"; run
exits "two gates refuse at once: exit 1"                 1
has "two refusals: both are named"                     "gate_a6_target_php_floor gate_a12_target_lockfile" "$OUT"

printf '\n──────────────────────────────────────────────\n'
if [ "$fails" -eq 0 ]; then
  printf 'deploy-gate-inputs.selftest.sh: %d assertions, all passed\n' "$cases"; exit 0
fi
printf 'deploy-gate-inputs.selftest.sh: %d assertions, %d FAILED\n' "$cases" "$fails" >&2; exit 1
