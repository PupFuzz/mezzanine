# Mezzanine — rules for working in this repository

What Mezzanine is and how to install it: [`README.md`](README.md). This file holds the rules a change
to the repository must follow.

## Install standing rules

**Merge.** Work targets `dev`. Merging `main` is OPERATOR ONLY; OPENING a PR to it is ask-first.

**Canon.** `canon #N` in the documents and code comments is rule N of the engineering canon of the
Agent Board Framework (its `coord` plugin, `docs/engineering-canon.md`).

## PR bodies are judged against the fleet standard, and a body with findings fails its check

**The standard is not this repository's and is not restated here.** It is `skills/release-pr/SKILL.md
§ PR body — write it for the software installer` in the coord install, ratified twice, governing every
PR body an agent writes. The linter is upstream's own program, vendored at `bin/pr-body-lint.py`; its
docstring is the contract, including what it deliberately refuses to judge.

⛔ **THE STEP THAT JUDGES YOUR BODY FAILS THE `pr-body-lint` JOB WHEN THE BODY HAS FINDINGS** (card#9801).
It also fails when the linter could not judge the body at all, and says that is a wiring defect rather
than a verdict on the body. The job's pin and selftest steps judge the CHECKOUT — the vendored bytes,
the vendored linter's own controls, `bin/change-pr-body.py` — and red it too, so on a red, read which
step failed before editing anything: the body step's last lines name its outcome. Which branches
require the context is a repository setting; `docs/VERSIONING.md § Branch model` carries the command
that reads it. The workflow block that owns this lane's behaviour is the `pr-body-lint` job in
`.github/workflows/card-token-lint.yml`.

⚠ **THE BODY IS JUDGED BY THE BASE BRANCH'S LINTER, NOT THE PR'S** (card#13794, upstream's workflow
shape). A PR that changes `bin/pr-body-lint.py` is judged by the copy already on its base, so its
body must pass the old rules and the new ones. Judge such a body with both:
`git show origin/dev:bin/pr-body-lint.py > /tmp/base-lint.py` and run each over the body file.

**To clear a red body verdict, edit the PR body.** The workflow runs on `edited`, so the edit re-runs
the check with no new push. Judge a body before you open the PR with the commands further down.

The lane began report-only, the decision recorded on card#9767, and it rested on a measurement: most
of this repository's merged bodies failed the standard, and those reds were correct — the repo wrote
house sections that are none of them in the standard's closed allowed set (the
`change-pr-body:house-map` block below is the set, and where each one goes instead). A gate that reds
ordinary correct-looking work on its first day teaches the people it governs to route around it. The
window closed once the shape below was decided, `bin/change-pr-body.py` emitted it, and the open PR
bodies were measured passing (operator ruling 2026-09-21, card#9801). **No figure is written down
here** — a count of failing merged bodies is false at the next merge and nothing re-checks it. Derive
it:

```
gh pr list --repo PupFuzz/mezzanine --state merged --limit 20 --jq '.[].number' --json number |
while read -r n; do
  gh api "repos/PupFuzz/mezzanine/pulls/$n" --jq .body |
    python3 bin/pr-body-lint.py --body-file=- --label="#$n" >/dev/null || echo "#$n FAILS"
done
```

⚠ **THAT DERIVATION READS MERGED BODIES, AND A MERGED BODY IS NEVER EDITED** (operator ruling: the
historical record stands as written). ⇒ It goes green only as compliant bodies merge and displace the
old ones, so a run of it measures how far the ADOPTION has travelled and never how good the adoption
is. A red there blocks nothing: the job judges open PRs only. Judge a single body you are about to
push with the second command below instead.

### Mezzanine holds a change PR to the same allowed section set, by choice

⛔ **A CHANGE PR HERE IS HELD TO THE RELEASE SECTION SET AND SCOPE LINE, AND CI ENFORCES IT.** Since
coord 0.63.0 (upstream card#10493), § PR body owns the shape of the PR whose title opens `release:`.
It leaves a feature, fix, docs or dependency PR's shape to its repository, and the linter follows
the title. **Mezzanine chooses the same allowed set for its change PRs** (seat ruling on #298:
the gate stays as strict as it was before the re-vendor). The `pr-body-lint` job therefore judges a
change PR's body twice. The first run passes the title, as upstream's workflow does, and applies
the every-PR rules: banned openers, live-state readings, `Built:`, `**Coordinated in:**`, the
`Origin:` provenance lines and both attribution rules. The second run passes NO title, which is the linter's full release standard, so
the closed section set and the scope line hold on every change PR as well. A `release:` PR gets
the full standard from the first run. The OUT table binds every body. `bin/change-pr-body.py` emits
the shape below, and `bin/change-pr-body.selftest.py` holds that skeleton to the same no-title
verdict on every CI run. The allowed set is an ALLOWLIST, never a required list — nothing obliges a
change PR to carry a section — so what it leaves a PR into `dev` is exactly:

| Part | When |
|---|---|
| the scope line | always — one line, FIRST, naming the range this merges against its base, with the command that re-prints it and never a tally of it |
| `## Highlights` | whenever anything about the change has an installer-visible face |
| `## Upgrade warnings` | **only** when the installer cannot deploy or upgrade correctly without an action. Absent that need there is no section, not an empty one |
| `Built:`, `**Coordinated in:**`, `Origin:` | always, last — machine-read, and the installer POV does not reach them. `Design-approved:` follows `Origin:` when the origin is `agent-originated`. Nothing follows them: no AI-attribution trailer (below) |

Everything this repository used to put in a body keeps its obligation and changes its home:

<!-- change-pr-body:house-map — WHERE EACH OF THIS REPOSITORY'S HOUSE SECTIONS GOES, and the one
     surface an author reads instead of re-deriving it from the standard. It is a marker block
     rather than prose because `bin/change-pr-body.selftest.py` GRADES it (canon #16: a copy a
     program must load gets a guard, not a pointer): every left-hand heading is driven through
     `bin/pr-body-lint.py` and must still RED, and every destination spelled `## X` must be a
     heading that linter's own `ALLOWED_H2` admits AND that passes it. So a row that has drifted
     from the judge — because the standard moved, or the linter was re-vendored — reds the suite
     instead of sending an author to write a section that will red on their PR. One row per line:
     the house heading, a pipe, then where its content goes.
## What changes for you | ## Highlights
## What is in it | ## Highlights
## What you will see change | ## Highlights
## What you do | ## Upgrade warnings
## What you must do | ## Upgrade warnings
## What it replaces | the change's own note, docs/changelog.d/<card>.md — the defect, its history, and what the change replaced
## Evidence | the review-request round (`coord-review`), and the card
## Docs | the change's own note, docs/changelog.d/<card>.md; the Rule X1 doc-sync audit trail goes to the review round
## Not verified | a card, cited from the review round
-->

⚠ **The map's left column is not a closed list of what an author might invent** — the RULE is that
any H2 outside the allowlist has a home outside the body, and the job's no-title run names it on
every PR. The
map covers the sections this repository actually used; re-derive that population from the merged
bodies rather than trusting the column:

```
gh pr list --repo PupFuzz/mezzanine --state merged --limit 20 --json number --jq '.[].number' |
while read -r n; do gh api "repos/PupFuzz/mezzanine/pulls/$n" --jq .body; done | grep '^## '
```

### Generate a change PR's body — `bin/change-pr-body.py`

⛔ **`release-pr-body` CANNOT PRODUCE ONE, AND THAT IS NOT A MISCONFIGURATION.** On a PR into `dev`
it exits 2 with `could not resolve version`; it is structurally a release generator, and forcing
`--version` would emit a body asserting a release that is not happening. The standing rule that a
body is generated rather than hand-written therefore had no mechanical route for the commonest PR
class here until `bin/change-pr-body.py` (card#9801). Use it, then fill the marked sections:

```
python3 bin/change-pr-body.py \
  --built 'dispatched (coder ×N / mechanic ×M)' --coordinated-in 'card#NNNN' \
  --origin 'bug-fix card#NNNN' \
  > /tmp/body.md                                          # add --upgrade-warnings only if needed
python3 bin/pr-body-lint.py --body-file /tmp/body.md      # must be rc 0 BEFORE `gh pr create`
```

It refuses rather than guessing: `--built`, `--coordinated-in` and `--origin` are required (a count
nothing recorded is a fabricated attestation, and where a change came from is the author's to
declare — `USER-GATING.md` § 2g in the coord install owns the `Origin:` values, and
`--design-approved <opq-id>` adds the line an `agent-originated` origin needs), and a detached HEAD and an empty range are refused by name. The judgement sections come out as `<!-- AUTHOR: … -->` markers — the
same marker `release-pr-body` leaves — so `grep '<!-- AUTHOR:'` finds an unfilled body of either
kind. **A RELEASE PR still uses `release-pr-body`**; this tool emits no version, no bundled table
and no artifact checklist, and is wrong for one.

**The change's changelog line is a file of its own, never an edit to `docs/CHANGELOG.md`**
(card#12935): add `docs/changelog.d/<card>.md` holding the one bullet line, and check it with
`python3 bin/changelog-fragments.py check`. `docs/changelog.d/README.md` states the format;
`release-pr-guard` R4 and R8 enforce it, and the release gathers the notes (`docs/VERSIONING.md §
Release flow`, step 4).

⛔ **A PR BODY DOES NOT OPEN WITH A `FROM:` LINE.** Operator directive, 2026-09-17, fleet-wide with no
per-repo exemption; the linter's `attribution-line` rule reds it.

⛔ **A PR BODY CARRIES NO AI ATTRIBUTION** — no line naming the AI model (the `Generated with Claude
Code` footer included), no Claude session link, no Claude `Co-Authored-By` trailer. The operator's
standing instruction of 2026-09-27 (framework card#10673) covers every GitHub-bound text, and
upstream's linter carries it as the `ai-attribution` rule from coord 0.58.0 on. It supersedes the
2026-09-17 practice of recording the producing agent beside the Claude Code model line, so
`bin/change-pr-body.py` no longer has `--agent` or `--session-url`. The agent's identity gets no
body line in their place: upstream attributes a PR by the roster's repo binding (`docs/protocol-spec.md`
§ Addressing), and which subagent roles built the change is on `Built:`. Do not invent a field for it.

⚠ **A REGENERATED BODY DROPS `Built:` AND `Coordinated in:`, SILENTLY** — that is the defect card#9767
opened on, and it has already made one peer's careful API-level verification false. After regenerating
a body (release bodies especially — `release-pr-body` emits neither), put them back. Neither field has
a line window: put them anywhere outside a fenced block, in either the bold or the plain spelling.
`release-pr-body` emits no `Origin:` line either: a release body and a back-merge sync body each add
`Origin: bundle` (`docs/VERSIONING.md` § Release flow, steps 7 and 11).
`built-line.md` owns the `Built:` value set.

Read the verdict on a body before you push it, the same verdict the check will reach. These
commands pass no title on purpose: the no-title run applies every rule the titled run does and the
section set besides, so one run reproduces both of the job's verdicts.

```
gh api repos/PupFuzz/mezzanine/pulls/<N> --jq .body | python3 bin/pr-body-lint.py --body-file=-
```
