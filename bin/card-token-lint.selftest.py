#!/usr/bin/env python3
"""card-token-lint.selftest.py — `.release-pr.json`'s copy of the card grammar IS the mover's.

`release-pr-body`, the fleet helper that generates a release PR's body, finds a release's shipped cards
with `card_token_regex` from `.release-pr.json`. It reads JSON and cannot read the bash of
`bin/promote-cards-by-token`, which owns the grammar, so the key is a copy. A copy that is absent or
narrower leaves shipped cards out of the release body with no error, so the two are compared here.
"""
import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent

mover = re.search(r"^CARD_RE='(.*)'$", (REPO / "bin/promote-cards-by-token").read_text(encoding="utf-8"), re.M)
if mover is None:
    sys.exit("card-token-lint.selftest: FAIL — bin/promote-cards-by-token has no CARD_RE line to compare with")
declared = json.loads((REPO / ".release-pr.json").read_text(encoding="utf-8")).get("card_token_regex")
if declared != mover.group(1):
    sys.exit("card-token-lint.selftest: FAIL — .release-pr.json's card_token_regex is "
             f"{declared!r}, the mover's CARD_RE is {mover.group(1)!r}")
print("card-token-lint.selftest: ok — .release-pr.json's card_token_regex is the mover's CARD_RE")
