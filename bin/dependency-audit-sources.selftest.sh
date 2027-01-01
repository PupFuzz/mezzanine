#!/usr/bin/env bash
# ── VENDORED from coord 0.90.0 — the selftest of the dependency-advisory audit's Packagist source. A body edit reds bin/vendor-pin-check.sh until declared below. ──
#
#   upstream repo     PupFuzz/agent-board-framework  (PRIVATE — a public CI runner cannot clone it)
#   upstream path     plugins/coord/templates/security/dependency-audit-sources.selftest.sh
#   vendored from     efff7be27eb572bd2403eac5afc9f8ea2211746f   (marketplace, the v0.90.0 release merge)
#   plugin version    coord 0.90.0
#   upstream sha256   e3ce05e2bb2ff5a3c751ddc504f40b69361a4c8c759a9f8f8ddce09b22f5a291
#
# That sha256 is the WHOLE upstream file; `bin/vendor-pin-check.sh` pins the BODY (from the first
# line that is neither blank nor a comment), which is a different figure. Re-derive this one
# against a marketplace clone:   git show efff7be2:plugins/coord/templates/security/dependency-audit-sources.selftest.sh | sha256sum
#
# DECLARED LOCAL EDITS — one, a REMOVAL, so it leaves no text for a fragment to name and the body pin
# alone holds it: the legs over the audit run itself (which rows red, fail-closed reads,
# who is asked, the blind-to count, the range, aliases, the judging helper's error arms). The
# identity legs are upstream's.
#
# RUN IT WITH THIS REPOSITORY'S WORKFLOW DIRECTORY, which is not where upstream's default looks:
#     bash bin/dependency-audit-sources.selftest.sh --workflows .github/workflows
# That is what `.github/workflows/dependency-audit-selftest.yml` runs. With no argument the suite
# looks for `bin/workflows/`, finds nothing, and FAILS naming the path it tried.
# ShellCheck's findings on this file are recorded in bin/shell-lint.baseline.tsv rather than
# annotated in the body, so the body stays upstream's.
#
# TO RE-VENDOR: this file moves with `bin/dependency-audit.selftest.sh`, whose header names the
# whole set and the procedure.
# ── END MEZZANINE VENDOR HEADER ────────────────────────────────────────────────────────────────
# dependency-audit-sources.selftest.sh — holds the identity rule of source 3 of the dependency audit,
# Packagist's advisory API: each frozen row gets one id, by name. It runs the adapter program of the
# SHIPPED callee, extracted by `dependency-selftest-lib.sh`, over fixtures: zero network. Each tier of the
# rule has a mutant that removes it and must change an id.
#
# Usage: bash dependency-audit-sources.selftest.sh [--workflows <dir>]
set -uo pipefail

SUITE=dependency-audit-sources
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$HERE/dependency-selftest-lib.sh" || { echo "FAIL: dependency-selftest-lib.sh is not beside this selftest, so no leg ran"; exit 1; }
check_workflows_input dependency-audit.yml

# ══ IDENTITY — one id per row, by the rule; asserted by name, so a permutation fails ═════
ADAPT="$(printf '%s\n' "$BLOCKS" | sed -n "/^PKSA_ADAPT_JQ='/,/end'\$/p" | sed "1s/^PKSA_ADAPT_JQ='//; \$s/'\$//")"
IDENTITY_WANT="PKSA-qw7k-npv6-3pbk=GHSA-3prj-6hqw-cm82 PKSA-237v-kv6c-dpkr=GHSA-5739-39v2-5754
PKSA-66dc-42nb-26yy=GHSA-6vvh-pxr4-25r7 PKSA-58h1-qnck-61bt=GHSA-jc38-x7x8-2xc8
PKSA-3r5d-mb8f-1qw9=GHSA-5vg9-5847-vvmq PKSA-mdq4-51ck-6kdq=GHSA-5vg9-5847-vvmq
PKSA-z5wt-cmw5-2sq5=GHSA-qjfw-cvjf-f4fm PKSA-58fs-7xtr-x4q5=PKSA-58fs-7xtr-x4q5
PKSA-ckwp-rt7t-c46m=GHSA-4mg9-vhxq-vm7j PKSA-xmwy-rmx5-m7h4=GHSA-r925-mgvr-h9cc
PKSA-p3rx-dfwp-73ny=PKSA-p3rx-dfwp-73ny PKSA-t5xz-td8w-f35v=GHSA-2528-jw5q-ww88"
jq -s '.[0].advisories += .[1].advisories | [.[0]]' "$FIX/packagist/advisories.json" "$FIX/packagist/identity.json" > "$TMP/identity-answer.json"
identity_misses() {  # $1=adapter program -> each "advisoryId=want" pair the program does not give, or the jq error
  local got pair
  got="$(jq -r --arg control league/commonmark --argjson asked '[]' --argjson n 1 "$1"' | .advisories[][] | "\(.aliases[0])=\(.ghsa_id)"' \
           "$TMP/identity-answer.json" 2>&1)" || { printf 'adapter failed: %s' "$got"; return 0; }
  for pair in $IDENTITY_WANT; do has_line "$got" "$pair" || printf '%s ' "$pair"; done
}
miss="$(identity_misses "$ADAPT")"
[ -z "$miss" ] && ok "identity: every frozen row gets its id by name (no-CVE rows by link, CVE rows by GitHub source, else the Packagist id)" \
  || fail "identity: rows not given their id: $miss"
identity_mutant() {  # $1=label $2=sed program
  local m; m="$(printf '%s\n' "$ADAPT" | sed "$2")"
  [ "$m" != "$ADAPT" ] || { fail "identity mutant '$1' changed nothing — it no longer isolates its rule"; return; }
  [ -n "$(identity_misses "$m")" ] && ok "control: identity mutant '$1' gives a wrong id by name ($(identity_misses "$m" | cut -c1-120))" \
    || fail "control: identity mutant '$1' still gives every id — the table does not hold the rule it names"
}
identity_mutant "link before the GitHub source on a CVE row" 's/(if .cve != null then $sg\[0\] else null end) \/\/ $lg\[0\]/$lg[0] \/\/ (if .cve != null then $sg[0] else null end)/'
identity_mutant "the CVE condition dropped" 's/(if .cve != null then $sg\[0\] else null end)/$sg[0]/'
identity_mutant "the advisoryId tier dropped" 's/ \/\/ .advisoryId;/;/'

finish
