#!/usr/bin/env python3
"""Hold `verify-floor.py`'s copy of the floor's obstacle rule to the module that owns it.

`verify-floor.py`'s G-scenery leg 4 cannot import `server/public/js/floor/map-tiles.js`'s `obstaclesOf()`, so it restates
the rule in Python. Over the shipped default map, leg 4's status line (the restroom door's facing, its threshold and the
number of blocking rects it searched) must equal `walk-probe.mjs`'s `restroom` answer, which reads the module itself.

A second run of leg 4, with a side door's own rect left among its blocking rects, must read differently: a comparison that
cannot see that difference could not see the copy drift. `verify-floor.py`'s own verdict is not judged here.

Needs `node`. Exit 0: the copy equals the module. Exit 1: it does not, or one side gave no reading.
"""

import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
VERIFIER = ROOT / "tools" / "design" / "verify-floor.py"
LEG4 = re.compile(r"G-scenery leg 4 [^\n]*?faces `(\w+)` and has its threshold at \(([\d.]+), ([\d.]+)\), open at `clear` for "
                  r"the seat's body over (\d+) blocking rects")
DROP_DOOR = "blocking = [b for b in blocking if b != (x, y, w_t, h_t)]"
# Runs the source on stdin as if it were the file named in argv[1], so the verifier reads this checkout and imports
# the modules beside it.
RUN_AS = "import os, sys; sys.path[0] = os.path.dirname(sys.argv[1]); exec(compile(sys.stdin.read(), sys.argv[1], 'exec'), {'__name__': '__main__', '__file__': sys.argv[1]})"


def leg4_reading(source):
    out = subprocess.run([sys.executable, "-c", RUN_AS, str(VERIFIER)], input=source, capture_output=True, text=True).stdout
    m = LEG4.search(out)
    return None if m is None else (m.group(1), (float(m.group(2)), float(m.group(3))), int(m.group(4)))


def module_reading():
    proc = subprocess.run(["node", str(ROOT / "server/tests/Feature/Floor/walk-probe.mjs"), str(ROOT / "server/public/js/wire")],
                          input='{"mode": "restroom"}', capture_output=True, text=True)
    if proc.returncode != 0:
        sys.exit(f"walk-probe.mjs's `restroom` mode failed, so there is no module answer:\n{proc.stderr[-2000:]}")
    answer = json.loads(proc.stdout)
    if len(answer["placed"]) != 1 or answer["placed"][0]["threshold"] is None:
        sys.exit(f"walk-probe.mjs places {len(answer['placed'])} door(s) on the shipped default, or none with a threshold, so "
                 f"there is nothing to compare")
    door = answer["placed"][0]
    return door["facing"], (float(door["threshold"]["x"]), float(door["threshold"]["y"])), answer["obstacles"]


source = VERIFIER.read_text(encoding="utf-8")
if source.count(DROP_DOOR) != 1:
    sys.exit(f"verify-floor.py holds {source.count(DROP_DOOR)} copies of the line `{DROP_DOOR}`, and this check needs one")

module, copy, kept = module_reading(), leg4_reading(source), leg4_reading(source.replace(DROP_DOOR, "pass"))
if copy != module:
    sys.exit(f"DRIFT: verify-floor.py's G-scenery leg 4 reads {copy} where walk-probe.mjs, over map-tiles.js's obstaclesOf(), "
             f"reads {module}")
if kept == module:
    sys.exit("with a side door's own rect left among leg 4's blocking rects its reading still equals the module's, so this "
             "check cannot see the copy drift")
print(f"OK — leg 4 reads {copy}, the module's own; with the side door's rect kept it reads {kept}")
