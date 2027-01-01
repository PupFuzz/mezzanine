#!/usr/bin/env bash
# promote-cards-by-token.selftest.sh — hermetic, network-free acceptance for
# bin/promote-cards-by-token.
#
# ⚑ VENDORED, NOT AUTHORED HERE — same provenance, same rule, as the script it tests:
# everything from `set -uo pipefail` down is a copy of
# PupFuzz/agent-board-framework `bin/promote-cards-by-token.selftest.sh` at commit
# e2f131f796baa93a5aa9cec620969bcaa21ac7fe, EXCEPT THE DECLARED SITES NAMED HERE. One is the selftest
# half of the mover's declared site (3) (card#11527): the `foreign` fixture helper, the `%20id=`
# stub key, the control card `card 1 13 93` in reset_fixtures, case 6's skip assertions, and case
# 9c — located by the fragment `9c. A 403 card read is judged`. The second is card#12260's: commit
# subjects in the fixtures that cite a coordination-thread number, and this public repository carries
# no reference to the fleet's private coordination repository, so each reads `ref #N` instead — still a
# non-card `#N` token beside a real card token, which is all each case exercises. Located by the
# fragments `(card#101, ref #9)` and `(card#5085, ref #148)`. The third is a REMOVAL, which leaves no
# text for a fragment to name, so the body pin alone holds it: only the cases that keep a write or the
# token from going where it must not, and the ones that keep a stranded card from reading as released,
# are carried here; the case numbers are upstream's. Fix defects upstream and re-vendor. Paths and
# `card#NNNN` references inside the body resolve in THAT repo, not this one, except card#11527.
# ⚑ AND THAT CLAIM IS CHECKED, not asserted: `bin/vendor-pin-check.sh` pins the sha256 of this
# file's body and runs on EVERY PR (the `card-token-lint` workflow). Any edit below reds CI
# until the pin is updated in the same commit. The mover's header says why this exists — its
# own identical claim had quietly been false since #51, with nothing checking it.
#
# WHY IT SHIPS HERE rather than being left upstream. The mover writes to a TERMINAL board
# stage on every release, and this repo's CI runs the mover, not upstream's. Two failure
# directions are both unacceptable and both LOOK like a green run:
#   - a false promotion drags a backlog/declined card into a terminal stage, and
#   - a silent no-op leaves a shipped card stranded forever.
# So every guard is exercised against a REAL fixture through the REAL script with `curl`
# stubbed on PATH and a real git-fixture repo for the range derivation — no assertion on an
# exit code alone, and no live board write. It needs no kanban credential and no network,
# which is exactly why it can run on a public runner.
#
# RED-FIRST EVIDENCE. Each block upstream names the mutation that turns it red. A pass is
# evidence only if failure was possible.
#
# ⚠ THE BOARD AND STAGE IDS IN THE FIXTURES BELOW (board 13, stages 93/97) ARE NOT THIS
# REPO'S. They are upstream's, and they stay upstream's for two reasons: keeping them is what
# keeps this body identical to its pin — the thing `bin/vendor-pin-check.sh` now enforces
# rather than merely asserting — and a fixture that used board 14's real ids
# would read as though this suite writes to the live board. It writes to nothing — `curl` is
# a stub on PATH and the git history is a throwaway fixture repo. This repo's real ids live
# in `.release-pr.json`, which this file never reads.
#
# The grammar matrix at the end EXTRACTS both regexes from the mover (never restating them),
# so it can only ever pin the constants the mover actually uses — which is also what makes
# `bin/card-token-lint.py`'s run-time extraction of the same two lines safe to rely on.
set -uo pipefail

HERE="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
PRC="$HERE/promote-cards-by-token"
[ -x "$PRC" ] || { echo "selftest: $PRC not found or not executable" >&2; exit 1; }

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
export HOME="$TMP/home"; mkdir -p "$HOME"

fails=0
ok()  { printf '  ok   %s\n' "$1"; }
bad() { printf '  FAIL %s\n' "$1" >&2; fails=$((fails + 1)); }
eq()  { [ "$2" = "$3" ] && ok "$1" || bad "$1 — expected '$2' got '$3'"; }
# has <needle> <haystack> — literal substring test (robust to JSON/emoji punctuation).
has() { case "$2" in *"$1"*) echo true ;; *) echo false ;; esac; }

# ── fake curl on PATH ────────────────────────────────────────────────────────────────
# Serves canned per-resource responses out of $FIX and records every call. Mirrors the
# real api() contract: writes the body to the `-o` file and prints the status code.
mkdir -p "$TMP/bin" "$TMP/fix"
FIX="$TMP/fix"; export FIX
export CALL_LOG="$TMP/calls.log" PATCH_LOG="$TMP/patches.log"
cat > "$TMP/bin/curl" <<'STUB'
#!/usr/bin/env bash
method=GET; url=""; out=""; data=""; want=""
for a in "$@"; do
  case "$want" in
    X) method="$a"; want=""; continue ;;
    o) out="$a"; want=""; continue ;;
    d) data="$a"; want=""; continue ;;
  esac
  case "$a" in
    -X) want=X ;;
    -o) want=o ;;
    -d|--data-binary) want=d ;;
    http://*|https://*) url="$a" ;;
  esac
done
printf '%s\t%s\n' "$method" "$url" >> "$CALL_LOG"
if [ "$method" = PATCH ]; then
  printf '%s\t%s\n' "$url" "$data" >> "$PATCH_LOG"
  [ -n "$out" ] && printf '{"data":{"id":0}}' > "$out"
  # per-card override first ($FIX/patch.<id>.code), then the blanket $FIX/patch.code.
  pid="${url##*/tasks/}"; pid="${pid%%.json*}"
  printf '%s' "$(cat "$FIX/patch.$pid.code" 2>/dev/null || cat "$FIX/patch.code" 2>/dev/null || echo 200)"
  exit 0
fi
case "$url" in
  # The PAGED whole-board read (the stranded-card residue report) carries `page=N`; the
  # preflight's one-row visibility probe does not. They must serve DIFFERENT fixtures or a
  # residue case could not distinguish "the board has one visible card" from "page 1 of the
  # board", and every residue assertion would be reading the preflight's body.
  *"/tasks/search.json"*"page="*) key="board.page${url##*page=}" ;;
  # The BOARD-SCOPED id lookup a 403 triggers (`q=board_id=N%20id=M`) is a third shape: it
  # must not read the preflight's body either, or a foreign-card case would be judged against
  # the preflight's row instead of the lookup's answer.
  *"/tasks/search.json"*"%20id="*) key="search.id${url##*%20id=}"; key="${key%%&*}" ;;
  *"/tasks/search.json"*)         key=search ;;
  *"/tasks/"*)            key="${url##*/tasks/}"; key="${key%%.json*}" ;;
  *)                      key=unknown ;;
esac
[ -n "$out" ] && { [ -f "$FIX/$key.body" ] && cat "$FIX/$key.body" > "$out" || : > "$out"; }
printf '%s' "$(cat "$FIX/$key.code" 2>/dev/null || echo 404)"
STUB
chmod +x "$TMP/bin/curl"
export PATH="$TMP/bin:$PATH"

# card <id> <board_id> <stage> [archived_at] — install a GET /tasks/<id>.json fixture.
card() {
  printf '200' > "$FIX/$1.code"
  printf '{"data":{"id":%s,"board_id":%s,"workflow_stage_id":%s,"archived_at":%s,"deleted_at":null}}\n' \
    "$1" "$2" "$3" "$([ -n "${4:-}" ] && printf '"%s"' "$4" || printf 'null')" > "$FIX/$1.body"
}
# foreign <id> — install a card the token is REFUSED (403) and that the board-scoped lookup
# does not find on the configured board: kanban's answer for another board's card id.
foreign() {
  printf '403' > "$FIX/$1.code"
  printf '{"message":"This action is unauthorized."}' > "$FIX/$1.body"
  printf '200' > "$FIX/search.id$1.code"
  printf '{"data":[],"meta":{"total":0}}' > "$FIX/search.id$1.body"
}
# board_page <n> <cards-json-array> [meta.total] [meta.last_page] — install page <n> of the
# PAGED whole-board read the stranded-card residue report performs. Omitted meta fields are
# served as null, which is the "server declares nothing" shape the census must tolerate.
board_page() {
  printf '200' > "$FIX/board.page$1.code"
  printf '{"data":%s,"meta":{"total":%s,"last_page":%s}}\n' "$2" "${3:-null}" "${4:-null}" \
    > "$FIX/board.page$1.body"
}
# reset_fixtures — a visible board and a clean call log.
# The default whole-board page is ONE already-released card: every case that is not about the
# residue then has an empty Shipped-class residue and stays quiet, so the report cannot make a
# pre-existing case pass or fail for a reason it never meant to assert.
reset_fixtures() {
  rm -f "$FIX"/*.code "$FIX"/*.body
  printf '200' > "$FIX/search.code"
  printf '{"data":[{"id":1}],"meta":{"total":132}}' > "$FIX/search.body"
  board_page 1 '[{"id":1,"board_id":13,"workflow_stage_id":93,"archived_at":null,"deleted_at":null}]' 1 1
  # The preflight's row, readable on its own: the CONTROL a 403 is judged against.
  card 1 13 93
  : > "$CALL_LOG"; : > "$PATCH_LOG"
}

# ── config: board 13, released 93 (terminal), shipped-class 97 ───────────────────────
CFG="$TMP/release-pr.json"
cat > "$CFG" <<'JSON'
{
  "tag_format": "v{{version}}",
  "promote": {
    "board_id": 13,
    "released_stage_id": 93,
    "shipped_stage_ids": "97",
    "api_base": "https://kanban.test/api/v3"
  }
}
JSON

export KANBAN_WRITEBACK_TOKEN=tkn
export KANBAN_EXPECTED_HOST=kanban.test

# ── git fixture: a MERGE-commit release tip over two card-token squash commits ───────
# HOME is a scratch dir, so there is NO global git identity here: set one EXPLICITLY on
# each fixture repo. `git merge` needs it just as much as `git commit` does, and a fixture
# that fails to build must fail LOUDLY — a half-built repo silently turns every range
# assertion below into a meaningless refusal.
GFX="$TMP/gitfx"; mkdir -p "$GFX"
gitfx_init() {
  git -C "$1" init -q -b main
  git -C "$1" config user.email t@t
  git -C "$1" config user.name t
}
gitfx_init "$GFX"
gc() { git -C "$GFX" commit -q --allow-empty -m "$1" || { echo "selftest: fixture commit failed: $1" >&2; exit 1; }; }
gc "baseline"
git -C "$GFX" tag v0.0.1
git -C "$GFX" checkout -q -b rel
gc "feat: do a thing (card#101, ref #9) (#7)"
gc "docs: adjust the thing (card#102) (#8)"
gc "chore: mention card4 in prose (#10)"       # near-miss: must WARN, must not correlate
                                               # (single-digit glued — below the DL-233
                                               #  two-digit floor; `card123` CORRELATES)
gc "release: bump to 0.0.2 + CHANGELOG entry"
git -C "$GFX" checkout -q main
git -C "$GFX" merge -q --no-ff -m "Merge pull request #11 from PupFuzz/release/v0.0.2" rel \
  || { echo "selftest: fixture merge failed — the range fixtures would be meaningless" >&2; exit 1; }
git -C "$GFX" tag v0.0.2
MERGE_SHA="$(git -C "$GFX" rev-parse HEAD)"
# Fixture sanity: the tip MUST be a merge commit, or case 10 asserts nothing real.
[ "$(git -C "$GFX" rev-list --parents -n1 HEAD | wc -w)" -ge 3 ] \
  || { echo "selftest: fixture tip is not a merge commit — fixture build is broken" >&2; exit 1; }

# A SQUASHED release tip on its own branch: one non-merge commit naming no card.
git -C "$GFX" checkout -q -b squashed v0.0.1
gc "release: v0.0.3 (squashed)"
SQUASH_SHA="$(git -C "$GFX" rev-parse HEAD)"
# A squashed tip whose range STILL CARRIES a card token — the shape that used to exit 0.
# The incomplete-derivation guard was nested inside `if moved == 0`, so one surviving token
# suppressed it entirely; case 10 pins that it now fires on the tip, not on the count.
git -C "$GFX" checkout -q -b squashed-with-token v0.0.1
gc "fix: hotfix that reached main (card#101) (#12)"
gc "release: v0.0.3 (squashed — the release commit names no card)"
SQUASH_TOK_SHA="$(git -C "$GFX" rev-parse HEAD)"
git -C "$GFX" checkout -q main
# Fixture sanity: BOTH squash tips must be non-merge, or case 10 asserts nothing real.
for s in "$SQUASH_SHA" "$SQUASH_TOK_SHA"; do
  [ "$(git -C "$GFX" rev-list --parents -n1 "$s" | wc -w)" -eq 2 ] \
    || { echo "selftest: squash fixture tip $s is a merge commit — fixture build is broken" >&2; exit 1; }
done

# run <args...> — invoke the REAL mover from the git fixture; capture rc/out/err/patches.
run() {
  rc=0
  out="$(cd "$GFX" && "$PRC" --config "$CFG" "$@" 2>"$TMP/err")" || rc=$?
  err="$(cat "$TMP/err")"
  patched="$(cat "$PATCH_LOG")"
  calls="$(cat "$CALL_LOG")"
}

# run_with <VAR> <VALUE> [args...] — run() with one env var temporarily overridden, then
# restored. NOT a subshell: run() must publish rc/out/err/patched into THIS shell (a
# `( export X=…; run )` silently discards them, so every following assertion would read
# the PREVIOUS case's result and pass vacuously).
run_with() {
  local var="$1" val="$2"; shift 2
  local had=0 old=""
  [ -n "${!var+x}" ] && { had=1; old="${!var}"; }
  export "$var=$val"
  run "$@"
  if [ "$had" = 1 ]; then export "$var=$old"; else unset "$var"; fi
}

echo "== 3. Won't-Do card carrying a matched token is also guarded =="
reset_fixtures
card 101 13 98            # Won't Do
card 102 13 98
run
eq "nothing PATCHed"                               ""      "$patched"
eq "0 moved, complete derivation → rc 0"           "0"     "$rc"
eq "0-promoted run still WARNs"                    "true"  "$(has '0 cards newly promoted' "$err")"

echo "== 5. A token that matches NO card on the board is reported, not ignored =="
# RED when: the 404 arm stops counting `unmatched` (or exits 0) → rc drops to 0.
reset_fixtures
card 101 13 97
printf '404' > "$FIX/102.code"
run
eq "unresolved token → rc 3 (distinct from a refusal)" "3" "$rc"
eq "the resolvable card still moved"               "true"  "$(has '/tasks/101.json' "$patched")"
eq "the unresolved token is named"                 "true"  "$(has 'card#102' "$err")"
eq "the report offers the archived explanation"    "true"  "$(has 'archived' "$err")"

echo "== 6. BOARD-SCOPE: a token resolving to ANOTHER board's card is skipped, never moved =="
# RED when: the `[ "$cbd" != "$BOARD" ]` guard is removed → card#102 (board 3) is PATCHed.
# A release legitimately carries another board's card token (card#11527: v0.8.0 named a
# framework-board card), so the skip is NAMED and the run stays green — it is not exit 3.
reset_fixtures
card 101 13 97
card 102 3 97             # a sola board-3 card that happens to share the id space
run
eq "out-of-board token → rc 0"                     "0"     "$rc"
eq "out-of-board card NOT PATCHed"                 "false" "$(has '/tasks/102.json' "$patched")"
eq "  … the in-board card still moved"             "true"  "$(has '/tasks/101.json' "$patched")"
eq "skip is a 'not on this board' line"            "true"  "$(has 'card#102: not on this board' "$err")"
eq "skip names the board the card IS on"           "true"  "$(has 'on board 3' "$err")"
eq "summary counts it"                             "true"  "$(has '1 not on this board' "$out")"

echo "== 9c. A 403 card read is judged, never trusted: foreign card skipped, lost credential refused =="
# A 403 body is the SAME for another board's card and for this board's card read by a token
# that lost board view ("This action is unauthorized." — measured 2026-10-08, card#11527), so
# the status alone can never decide. The mover reads the preflight's own row back (the
# CONTROL) and looks the id up on this board before it calls a 403 foreign.
#
# 9c-1. Another board's card: skipped and named; the rest move; green.
# RED when: the 403 arm is dropped (pre-card#11527) → rc 2 and nothing moves.
reset_fixtures
card 101 13 97
foreign 102
run
eq "foreign 403 card → rc 0"                       "0"     "$rc"
eq "  … the in-board card still moved"             "true"  "$(has '/tasks/101.json' "$patched")"
eq "  … the foreign card is NOT PATCHed"           "false" "$(has '/tasks/102.json' "$patched")"
eq "  … named on a 'not on this board' line"       "true"  "$(has 'card#102: not on this board' "$err")"
eq "  … after reading the control card"            "true"  "$(has '/tasks/1.json' "$calls")"
eq "  … and looking the id up on this board"       "true"  "$(has 'q=board_id=13%20id=102' "$calls")"
eq "  … summary counts it"                         "true"  "$(has '1 not on this board' "$out")"
# 9c-2. CREDENTIAL LOSS: every card read 403s, the control included. RED when: a 403 is
# trusted as 'foreign' on its status alone → rc 0, every card 'skipped', nothing moved, green.
reset_fixtures
foreign 101; foreign 102; foreign 1
run
eq "every card read 403 → rc 2"                    "2"     "$rc"
eq "  … ZERO writes"                               ""      "$patched"
eq "  … no card called foreign"                    "false" "$(has 'not on this board' "$err")"
eq "  … the refusal names the token"               "true"  "$(has 'cannot read board 13' "$err")"
# 9c-3. The board-scoped lookup FINDS the 403 card on this board: the token's scope is wrong,
# not the card's board. RED when: the lookup's rows are not checked → card skipped, rc 0.
reset_fixtures
card 101 13 97
foreign 102
printf '{"data":[{"id":102,"board_id":13}],"meta":{"total":1}}' > "$FIX/search.id102.body"
run
eq "403 card found on this board → rc 2"           "2"     "$rc"
eq "  … ZERO writes"                               ""      "$patched"
# 9c-4. The lookup ignored its id filter (a row naming another card): no verdict, refuse.
reset_fixtures
card 101 13 97
foreign 102
printf '{"data":[{"id":555,"board_id":13}],"meta":{"total":1}}' > "$FIX/search.id102.body"
run
eq "unfiltered scoped lookup → rc 2"               "2"     "$rc"
eq "  … ZERO writes"                               ""      "$patched"
# 9c-5. The lookup itself fails: no verdict, refuse.
reset_fixtures
card 101 13 97
foreign 102
printf '503' > "$FIX/search.id102.code"
run
eq "failed scoped lookup → rc 2"                   "2"     "$rc"
eq "  … ZERO writes"                               ""      "$patched"

echo "== 10. A range with NO card token: merge tip = nothing to do; squash tip = FAIL =="
# RED when: the merge_commit_tip discriminator is dropped from the empty-token branch →
# the squash case silently exits 0, which is exactly the v0.32.0 silent-green class.
reset_fixtures
run --base "$MERGE_SHA" --head "$MERGE_SHA"
eq "empty range, merge tip → rc 0"                 "0"     "$rc"
eq "empty range → nothing to do"                   "true"  "$(has 'nothing to do' "$out")"
# An empty token set is the MAXIMAL-residue case, so the stranded-card report runs here too
# (card#5128) — this deliberately replaces the older "no board calls at all" assertion, which
# pinned an INCIDENTAL property of the nothing-to-do path rather than a safety one. The
# safety invariant is unchanged and asserted directly: no writes, and no per-card reads.
eq "empty range → ZERO writes"                     ""      "$patched"
eq "empty range → every board call is the READ-ONLY residue page" \
                                                   "0"     "$(printf '%s\n' "$calls" | grep -vc 'search\.json')"
eq "empty range → the residue report still measured the board" "true" "$(has 'page=1' "$calls")"
reset_fixtures
run --base v0.0.1 --head "$SQUASH_SHA"
eq "no tokens + squash tip → rc 4"                 "4"     "$rc"
eq "the die names the squash cause"                "true"  "$(has 'NOT a merge commit' "$err")"
# THE CASE THE `moved == 0` GATING HID. A squash/rebase tip whose range still carries ONE
# card token: the token resolves, the card moves — and the incomplete-derivation guard used
# to be skipped entirely because it was nested inside `if moved == 0`, so the run exited 0
# with no warning at all while every collapsed subject's card stayed stranded forever.
# RED when: the guard is put back under `if [ "$moved" = 0 ]` → rc 0 and an EMPTY stderr.
reset_fixtures
card 101 13 97
run --base v0.0.1 --head "$SQUASH_TOK_SHA"
eq "squash tip + a SURVIVING token → rc 4"         "4"     "$rc"
eq "  … the token it did find is still promoted"   "true"  "$(has '/tasks/101.json' "$patched")"
eq "  … and the tip is still called out"           "true"  "$(has 'NOT a merge commit' "$err")"
eq "  … naming the stranded-card risk"             "true"  "$(has 'silently un-promoted' "$err")"
# Two degraded states at once: EVERY one is reported, and the exit code is the most severe.
# An exit taken inside the first matching branch is the same suppression shape as the bug
# above, one level up — so the report is cumulative and only the LAST step picks the code.
# RED when: any of the summary branches exits inside itself again → whichever condition is
# checked first wins and the other's message never reaches the operator.
reset_fixtures
card 101 13 97
printf '500' > "$FIX/patch.101.code"
run --base v0.0.1 --head "$SQUASH_TOK_SHA"
eq "squash tip + failed write → rc 1 (most severe)" "1"    "$rc"
eq "  … the write failure is reported"             "true"  "$(has 'card move(s) errored' "$err")"
eq "  … AND the squash tip is reported too"        "true"  "$(has 'NOT a merge commit' "$err")"

echo "== 11. CREDENTIALS: absent token / absent expected-host fail closed, pre-network =="
# RED when: either guard gains a default → rc 0/other, and `calls` becomes non-empty
# (the token would already have left the runner).
reset_fixtures
card 101 13 97; card 102 13 97
run_with KANBAN_WRITEBACK_TOKEN ''
eq "no writeback token → rc 2"                     "2"     "$rc"
eq "no writeback token → says which secret"        "true"  "$(has 'KANBAN_WRITEBACK_TOKEN is not set' "$err")"
eq "no writeback token → ZERO network calls"       ""      "$(cat "$CALL_LOG")"
: > "$CALL_LOG"
run_with KANBAN_EXPECTED_HOST ''
eq "no expected-host → rc 2"                       "2"     "$rc"
eq "no expected-host → refuses to send"            "true"  "$(has 'refusing to send' "$err")"
eq "no expected-host → ZERO network calls"         ""      "$(cat "$CALL_LOG")"

echo "== 12. HOST GUARD: the token is never sent to an unexpected host =="
# RED when: host_ok's authority terminator narrows from [/?#] to / — then
# `https://evil.test#@kanban.test/…` parses as kanban.test (the userinfo strip reaches
# into the FRAGMENT) while curl sends to evil.test, and the token leaks. Also RED when the
# subdomain arm loosens from `*.$EXPECT_HOST` to a substring match — then
# kanban.test.evil.test is accepted.
for bad_base in "https://evil.test/api/v3" "https://kanban.test@evil.test/api/v3" \
                "https://evil.test#@kanban.test/api/v3" \
                "https://kanban.test.evil.test/api/v3" "http://kanban.test/api/v3"; do
  : > "$CALL_LOG"
  run_with KANBAN_API_BASE "$bad_base"
  eq "refuses api_base $bad_base (rc 2)"           "2"     "$rc"
  eq "  … and sends nothing"                       ""      "$(cat "$CALL_LOG")"
done
reset_fixtures
card 101 13 97; card 102 13 97
run_with KANBAN_API_BASE "https://sub.kanban.test/api/v3"
eq "accepts a subdomain of the expected host"      "0"     "$rc"

echo "== 17. NEAR-MISS tokens WARN instead of vanishing =="
# RED when: the near-miss probe is deleted → the 'card4' subject in the fixture range
# passes silently and this assertion flips.
reset_fixtures
card 101 13 97; card 102 13 97
run
eq "near-miss subject WARNs"                       "true"  "$(has 'near-miss card token' "$err")"
eq "  … and names the offending subject"           "true"  "$(has 'card4' "$err")"
eq "near-miss does NOT correlate a card"           "false" "$(has '/tasks/4.json' "$calls")"

echo "== 21. card-token grammar — accept-set parity + PROVE-TO-FAIL =="
# The accept-set is owned by plugins/coord/docs/BRIDGE-WRITEBACK.md § The `card#<task-id>`
# convention, item 2; this matrix pins what the mover REALLY uses, because both constants are
# EXTRACTED from it rather than restated here.
eval "$(grep -E '^(CARD_RE|NEAR_MISS_RE)=' "$PRC")"
[ -n "${CARD_RE:-}" ] && [ -n "${NEAR_MISS_RE:-}" ] \
  || bad "could not extract CARD_RE/NEAR_MISS_RE from $PRC — were they renamed?"
# The digit extraction reproduces the mover's `numlist` — including the leading-zero strip,
# without which `card007` would read as 007 here and 7 in the mover.
tok()  { printf '%s\n' "$1" | grep -oiE "$CARD_RE" | grep -oE '[0-9]+' \
           | sed 's/^0*\([0-9]\)/\1/' | head -1; }
# near() reproduces the MOVER's gating, not the raw probe: the mover pipes the probe hits
# through `grep -viE "$CARD_RE"`, so a subject that CORRELATES is never warned about. The probe
# pattern is deliberately broader than the miss set (it still matches glued `card123`), so a
# raw-probe version of this helper would assert the opposite of what the mover does.
near() { printf '%s\n' "$1" | grep -qiE "$NEAR_MISS_RE" \
           && ! printf '%s\n' "$1" | grep -qiE "$CARD_RE" && echo true || echo false; }
# The two superseded spellings, kept ONLY to prove the matrix is non-vacuous.
OLD_RE='\bcard#[0-9]+\b'                 # pre-DL-201: hash-only, trailing boundary
PRE233_RE='\bcard[-#][0-9]+'              # pre-DL-233: separated arms only, no glued arm
oldtok()  { printf '%s\n' "$1" | grep -oiE "$OLD_RE" | grep -oE '[0-9]+' \
              | sed 's/^0*\([0-9]\)/\1/' | head -1; }
pre233()  { printf '%s\n' "$1" | grep -oiE "$PRE233_RE" | grep -oE '[0-9]+' \
              | sed 's/^0*\([0-9]\)/\1/' | head -1; }

while IFS='|' read -r text want; do
  [ -n "$text" ] || continue
  eq "correlates '$text' → $want"                  "$want" "$(tok "$text")"
done <<'CASES'
card#123|123
card-123|123
card#3054_fix|3054
card-123-foo|123
Fix widget (Card#12)|12
feature/card-3639-tag-coverage|3639
feature/card#88-fix|88
refactor: hoist temp-dir cleanup across selftests (card#5085, ref #148) (#473)|5085
card#3|3
card42|42
card123|123
card5086|5086
docs/skeleton-crossref-audit-card5086|5086
card007|7
card#007|7
CASES

# `card4` / `card2go` are the near-misses DL-233 MINTED: the glued arm takes two or more
# digits, and the floor is what keeps an ordinary word from naming a card.
for text in "card_123" "card:123" "card #123" "card.123" "card4" "card2go"; do
  eq "near-miss '$text' does not correlate"        ""      "$(tok "$text")"
  eq "near-miss '$text' is FLAGGED"                "true"  "$(near "$text")"
done
# … and the inverse, which is what the mover's `grep -v` gating buys: a glued token that
# CORRELATES must not be warned about, even though the raw probe pattern matches it.
for text in "card123" "card42"; do
  eq "correlating '$text' is NOT flagged as a near-miss" "false" "$(near "$text")"
done
for text in "fix #123 regression" "cards#9" "discard 5 items" "plain refactor"; do
  eq "non-token '$text' stays quiet (no match)"    ""      "$(tok "$text")"
  eq "non-token '$text' stays quiet (no warn)"     "false" "$(near "$text")"
done
# PROVE-TO-FAIL: the old hash-only pattern MISSES exactly the shapes DL-201 rescued. If any
# of these starts matching under OLD_RE, this matrix has stopped proving a real difference.
for text in "card-123" "card#3054_fix" "card-123-foo" "feature/card-3639-tag-coverage"; do
  eq "OLD pattern misses '$text' (the defect DL-201 closed)" "" "$(oldtok "$text")"
  [ -n "$(tok "$text")" ] && ok "NEW pattern rescues '$text'" || bad "NEW pattern must correlate '$text'"
done
# … and against the PRE-DL-233 pattern, which is the one this mover actually carried until
# card#5274. Without this leg the matrix could not tell a widened CARD_RE from a stale one —
# exactly how the python twin stayed green through the whole divergence.
for text in "card123" "card5086" "docs/skeleton-crossref-audit-card5086" "card007"; do
  eq "PRE-DL-233 pattern misses '$text' (the defect card#5274 closed)" "" "$(pre233 "$text")"
  [ -n "$(tok "$text")" ] && ok "NEW pattern rescues '$text'" || bad "NEW pattern must correlate '$text'"
done
# The floor is a REAL constraint, not a side effect: both patterns must still reject these.
for text in "card4" "card2go"; do
  eq "the two-digit floor holds under the OLD pattern too: '$text'" "" "$(pre233 "$text")"
  eq "  … and under the current one"               ""      "$(tok "$text")"
done
eq "plain hash form survived old→new (additive)"   "123"   "$(oldtok 'card#123')"

if [ "$fails" -gt 0 ]; then
  echo "promote-cards-by-token.selftest: $fails check(s) FAILED" >&2
  exit 1
fi
echo "promote-cards-by-token.selftest: all checks passed"
