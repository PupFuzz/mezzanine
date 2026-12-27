"""card_grammar.py — the one reader of the card-token accept grammar.

The grammar is the `CARD_RE='…'` line of the vendored mover, `bin/promote-cards-by-token`.
`bin/card-token-lint.py` and `bin/release-pr-guard.py` (R4) both read it through here, so the two
consider the same tokens and a widening upstream reaches both with the re-vendored mover. There is no
fallback copy: a line that cannot be read raises `GrammarUnreadable`, which both scripts report as
exit 2, never as a verdict about the PR.
"""
from __future__ import annotations

import re
from pathlib import Path

GRAMMAR_SOURCE = "bin/promote-cards-by-token"
GRAMMAR_CONST = "CARD_RE"

# The authority is a BASH single-quoted assignment. Bash single quotes admit no escapes, so `[^']*`
# consumes the whole literal.
_AUTHORITY_LINE_RE = re.compile(r"^" + GRAMMAR_CONST + r"='([^']*)'\s*$", re.M)

# POSIX bracket classes mean something else to Python's `re` (`[[:space:]]` is a character set of
# `[:space]`). They are refused rather than translated: a silent mistranslation of an ACCEPT grammar is
# a confidently wrong gate, so a human decides what the Python spelling should be.
POSIX_CLASS_RE = re.compile(r"\[:[a-z]+:\]")


class GrammarUnreadable(Exception):
    """The grammar could not be read. Never a verdict about a PR."""


def load_card_grammar(source: Path) -> re.Pattern:
    """The accept grammar at `source`, compiled as written and case-insensitive."""
    if not source.is_file():
        raise GrammarUnreadable(f"card grammar authority not found at {source}, and there is no "
                                f"fallback copy of it.")
    found = _AUTHORITY_LINE_RE.findall(source.read_text(encoding="utf-8"))
    if len(found) != 1:
        raise GrammarUnreadable(
            f"expected exactly one `{GRAMMAR_CONST}='…'` line in {source}, found {len(found)} — the "
            f"authority line moved, was renamed, or was duplicated. Fix the reader in "
            f"bin/card_grammar.py; do NOT hardcode the pattern.")
    pattern = found[0]
    posix = POSIX_CLASS_RE.findall(pattern)
    if posix:
        raise GrammarUnreadable(
            f"`{GRAMMAR_CONST}` in {source} uses the POSIX bracket class(es) {sorted(set(posix))}, "
            f"which Python's `re` does not read the same way. Refusing to guess a translation of an "
            f"ACCEPT grammar; decide the Python spelling deliberately.")
    try:
        return re.compile(pattern, re.I)
    except re.error as exc:
        raise GrammarUnreadable(f"`{GRAMMAR_CONST}` in {source} does not compile as a Python regex "
                                f"({exc}): {pattern!r}.") from exc
