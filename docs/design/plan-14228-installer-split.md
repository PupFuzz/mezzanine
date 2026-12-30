# card#14228 — plan: split the reporter installer into modules behind `install.js`

**What this file is.** The build plan for splitting `fleet-reporter/install.js` into modules, with no change
to what a seat or a caller sees. It owns the module boundaries, the order of the work and the proof that
behaviour held. It owns no rule: the installer's contract is `docs/design/REPORTER-INSTALL.md` (D6), and
[§ 8](#8-the-amended-text) holds the exact text this build changes there. When the build lands this file is
history.

Every line number below is `fleet-reporter/install.js` at `bcfb0f81` unless a path is given.

## 1. The problem

`install.js` is one file of every step of the install, and it is too long to review a change to in one pass:
`wc -l fleet-reporter/install.js`. The two worst functions are `writeConfig` (`:399-477`, eight modes in one
body) and `uninstall` (`:1888-1971`, every removal in one body). The measure the repository gates on is the
quality ratchet's, and it can be re-printed (the three pins are in `.github/workflows/quality-ratchet.yml`'s
install step; `$T` is any empty scratch directory):

```
python3 -I -m pip install --no-deps --require-hashes --target "$T/pylib" -r "$T/requirements.txt"
python3 -I -S -c "import sys; sys.path[:0]=['$T/pylib']; from lizard_core.cli import main; sys.exit(main())" \
  --csv fleet-reporter/install.js | awk -F, '$2 > 15 || $1 > 80 { print $1, $2, $8 }'
```

At `bcfb0f81` it prints twelve functions over the complexity limit of 15 and none over the length limit of 80
(columns: code lines, complexity, name): `parseTokenFile` 21, `writeConfig` 70, `lockHolder` 16, `wireHooks`
23, `checkPreserved` 40, `artifact` 16, `pointer` (inside `boardIdentity`) 16, `reachability` 17, `arrival`
30, `ancestry` 18, `uninstall` 43, `install` 31. A function nested in another is its own row, and its
branches are not counted in the outer one.

## 2. What the source says about the four constraints

### 2.1 D6 § 3.1's one-file contract

`docs/design/REPORTER-INSTALL.md:37` (*"One file, Node ≥ 18, no dependencies"*) and `:112` (*"**Shape.** One
file; its parts are functions"*) state it; `install.js:5`, `fleet-reporter/INSTALL.md:5` and
`fleet-reporter/README.md:40` repeat it. D6's operator rulings (§ 10) do not mention it:
`grep -n -i 'one file' docs/design/REPORTER-INSTALL.md` prints those two lines only. What D6 argued for was one
*implementation* (no bash copy of any step, `:41-48`), and the split keeps that. [§ 8](#8-the-amended-text) is
the amendment.

### 2.2 `--render-shipping` must load on its own

Two callers run a copy of `install.js` with nothing beside it.

- **`bin/reporter-version-guard.py`, `render()` (`:148-173`).** It writes the text of `install.js` at a
  revision into an empty temporary directory as `install.js` (`:159-161`) and runs `node install.js
  --render-shipping` there with `HOME` a temporary directory and `PATH` an empty one (`:162-163`). It does
  this for the head and for the merge base (`:223-224`). A non-zero exit is exit 2, *could not measure*
  (`:164-165`). The workflow checks out the PR's head and runs the head's copy of the guard
  (`.github/workflows/reporter-version.yml:43-56`), so one PR can change the guard and the installer together.
- **`fleet-reporter/fleet-reporter.selftest.py`, `writer_path()` (`:6925-6934`).** It writes `install.js`
  (or a planted copy of its text) into a temporary directory beside a copy of `fleet-reporter.js` and
  `fixtures/`, and the suite drives `writeConfig` through it.

So "on its own" means: **the directory holds `install.js` and no other installer file, and no
`fleet-reporter.js`.** Today that works for three invocations and no other, measured with a lone copy and an
empty `HOME`: `--render-shipping`, `--help` and `--paths` run; `issue-file` and a bare run fail with `Cannot
find module …/fleet-reporter.js`, because `main` reads the arrival baseline through the reporter before any
step (`:2458`, `:1550`).

A split makes `install.js` require its modules, so the lone copy cannot work. The plan changes the two
callers to write the installer's whole file set ([§ 6](#6-the-version-guard), [§ 7](#7-files-outside-the-installer)).
The property that survives, and that the guard keeps checking, is **the render needs the installer's own files
and nothing else**: not the reporter, not a fixture, no spawned program.

### 2.3 The version guard's markers

The guard reads two things by text (`bin/reporter-version-guard.py:82-85`):

| Marker | Read from | After the split |
|---|---|---|
| `// reporter-version-guard: BEGIN artifact` and `END artifact`, exactly one of each (`:123-132`) | `fleet-reporter/install.js` (`:75`, `:178`) | **`fleet-reporter/install.js`**, unchanged at `:43-45`, with `ARTIFACT` between them |
| `const REPORTER_VERSION = '…';` (`:84`) | `fleet-reporter/fleet-reporter.js` | unchanged; this build does not touch that file |
| `public const CURRENT_REPORTER_VERSION = '…';` (`:85`) | `server/app/Ingest/SchemaVersions.php:63` | unchanged |

`ARTIFACT` stays in `install.js` with the `artifact` step and `artifactFiles`, its only readers, so the
guard's region read needs no change. `server/tests/Unit/Ingest/CurrentReporterVersionIsPinnedToTheArtifactTest.php`
reads the reporter and the PHP constant, not the installer.

### 2.4 How the installer reaches a seat

**By a git checkout, and by nothing else.** Searched: `git grep -n -I -i -E 'curl|wget|raw\.githubusercontent|git
clone|git pull|git -C|download|archive'` over `README.md`, `fleet-reporter/*.md`, `docs/VERSIONING.md`, the
token page's view and the controllers; and `git grep -n -I -E 'install\.js|fleet-reporter/'` over `server/app`,
`server/routes`, `server/resources`, `server/config` and `bin/deploy.sh`.

- A new seat clones the repository: `README.md:50-51`, `fleet-reporter/AGENT-INSTALL.md:33`.
- An upgrade pulls it: `README.md:55`, `fleet-reporter/AGENT-INSTALL.md:109`, `fleet-reporter/INSTALL.md:637`.
- The server serves no installer file. The Seat tokens page prints the command and three repository paths
  (`server/tests/Feature/Admin/SeatTokenSaveFileTest.php:147-151`), and its download is the token file.
- The `artifact` step copies `fleet-reporter.js` and `fixtures/hooks/*.json` to the seat (`:44`, `:1156-1189`).
  `install.js` is never installed there (`fleet-reporter/README.md:15`).
- No document tells anyone to fetch one file. `.gitattributes` holds no `export-ignore`.

A clone and a pull deliver every tracked file, so `install/` arrives with `install.js`. No route exists in
which a seat holds `install.js` alone; the only lone copies are the two test callers of § 2.2.

### 2.5 A fifth constraint the card does not name: the quality ratchet

`.github/workflows/quality-ratchet.yml:11-18`: *"a function moved or copied into another file is added code
too, so an over-limit function has to be split when it is moved."* It is red for a function every line of
which the PR adds and whose complexity is over 15 or whose length is over 80; red for a new file over 800 code
lines, or whose comments are over 0.40 of its comment and code lines; red for a new copy of 10 lines and 100
tokens. It has no override (`:50-54`). It pairs renames, but `install.js` stays, so every module is a new file
and every function in one is added code.

So a function in § 1's list either stays in `install.js` untouched, or is split before it moves. That
decides the plan's shape more than anything on the card.

## 3. The shape, and what was rejected

**Chosen.** Ten modules in `fleet-reporter/install/`, required by `install.js`, which stays the one entry
point and the one file any caller names. The work lands as two changes:

- **Change A — split the nine functions that must move, in place.** `install.js` only. Each becomes a short
  function that calls named steps ([§ 5](#5-the-functions-that-are-broken-down)). No file is added, no test or
  guard changes, and every text anchor a suite plants on keeps its bytes.
- **Change B — move.** Functions go to the modules with their bodies unchanged. One line of code changes
  ([§ 4.3](#43-the-one-line-that-changes-in-the-move)). The guard, the two suites' copy helpers, the plants'
  file names and the documents change here.

Two changes because git shows a moved function as wholly added: in one PR a reviewer cannot tell a function
that moved from one that moved and changed. Apart, change A is read as nine local diffs, and change B is
checked by a command ([§ 9.3](#93-change-b-the-move-is-a-move)). One PR also passes the ratchet; it is the
review that it costs. Under the card convention change A's title ends `[no-close]`.

**Rejected: keep the render inside `install.js` and leave the guard alone.** The render needs
`platformTable`, `seatTable`, `hookCommand`, `cronBlock`, `launchdPlist`, `lockPath` and `refuse`
(`:287-312`). The settings, supervisor and uninstall modules need the same functions. With those in
`install.js`, a module must require `install.js` (a cycle), or be handed them as arguments at every call, or
hold a second copy. Each is worse than a guard that writes one directory more.

**Rejected: flat files beside `install.js` (`install-settings.js`, …).** It would keep `__dirname` meaning the
checkout in every file. It costs a name pattern in the guard and in every copy helper instead of one
directory, and ten more files in a directory whose README lists each file.

**Rejected: split and move all twelve functions.** `install`, `artifact` and `boardIdentity` are called only
by the run sequences in `install.js`. Moving them forces a rewrite of each and no module needs them.

## 4. The modules

A module may require Node's own modules and the modules above it in this table. It never requires
`install.js`, so there is no cycle. Each exports every top-level name another file uses and nothing else.
`install.js` requires all ten at its top, by destructuring, so no call site's text changes and a checkout
missing a module fails at load, before anything is written.

| File in `fleet-reporter/install/` | Holds | Functions and constants that move there | May require |
|---|---|---|---|
| `base.js` | the constants, the refusal, the output, the small readers, the checkout's reporter | `TOKEN_SHAPE`, `TOKEN_SHAPE_G`, `TOKEN_RE`, `FILE_TOKEN`, `ISSUE_TOKEN_LINE`, `SLUG_INSTALL`, `SLUG_SEAT`, `AGENT_NAME_RE`, `INGEST_PATH`, `LABEL`, `CRON_BEGIN`, `CRON_END`, `CRON_COMMENT`, `TODO_KEY`, `TOKEN_FILE_NAME`, `SEATS`, `PROFILE_MARK`, `RESTART_WAIT_S`, `ARRIVAL_WAIT_S`, `SYSTEM_SID`, `ADMINS_SID`, `Refusal`, `refuse`, `scrub`, `say`, `warn`, `TRACE`, `T0`, `trace`, `step`, `sleepSync`, `exists`, `sha256`, `reporter`, `which`, `readJson`, `versionOf`, `same` | Node only; `../fleet-reporter.js`, lazily |
| `platform.js` | the platform and seat tables and everything a seat's shipped definitions are rendered from; pure functions | `platformTable`, `derive`, `seatTable`, `publicTable`, `hookCommand`, `LIGHT_MARK`, `lightCommand`, `parseReporterCommand`, `samePath`, `isReporterCommand`, `isCanonicalForm`, `commandSeat`, `cronLine`, `cronMarks`, `cronBlock`, `xml`, `launchdPlist`, `hookMatcher`, `RENDER_SEAT`, `renderShipping`, `lockPath`, `CRON_SAFE` | `base` |
| `owner-only.js` | owner-only on each OS, and the attempt directory | `powershell`, `sid`, `who`, `aclCheck`, `aclPrep`, `roaming`, `ownerOnlyDir`, `permOf`, `attemptDir`, `dropAttempt` | `base` |
| `seats.js` | the seats an account holds on disk, and a seat's `COORD_CONFIG` | `coordConfig`, `resolver`, `profileOf`, `recordedProfile`, `recordProfile`, `seatDirs`, `configSeatId`, `accountSeats`, `seatListing`, `usable`, `seatLine`, `profileChecklist` | `base`, `platform` |
| `config.js` | the config writer | `TRANSPORT`, `SEAT_OPTS`, `WRITE_MODES`, `writeConfig` and its steps, `listing`, `configSites` | `base`, `owner-only` |
| `token-file.js` | the token file: parse, guard, read, take, remove, and `issue-file` | `V3_KEYS`, `V2_KEYS`, `parseTokenFile` and its steps, `parseIssueOutput`, `siteKey`, `ingestUrlOf`, `guardTokenFile`, `readTokenFile`, `groupMembers`, `reachability` and its steps, `SYNC_ROOTS`, `tokenTake`, `removeTokenFile`, `issueFile`, `promptToken` | `base`, `platform`, `owner-only`, `seats` |
| `supervisor.js` | the supervised start and the flusher it starts: crontab, launchd, the lock, stop, holder, start, restart | `readCrontab`, `cronReplace`, `installCrontab`, `launchctl`, `guiDomain`, `launchdPid`, `readLock`, `alive`, `processStartMs`, `START_SLACK_MS`, `lockHolder` and its step, `stopBoundMs`, `stopFlusher`, `holderRuns`, `holder`, `startFlusherWin32`, `restart`, `nodeForCron`, `cronInputs`, `supervisor` | `base`, `platform`, `owner-only`, `seats` |
| `settings.js` | `settings.json`: the hooks, the to-do key, the statusLine, light hooks | `hookSet`, `readSettings`, `refuseOtherSeat`, `commandsIn`, `wireHooks` and its steps, `entriesWithoutReporter`, `withoutReporter`, `checkPreserved` and its steps, `writeSettings`, `setTodoTools`, `lightHooks`, `lightRefusal`, `lightSwitch`, `hooks`, `todoTools`, `statusline` | `base`, `platform`, `config`, `supervisor` |
| `checks.js` | the checks a run ends with | `configCheck`, `selftest`, `health`, `arrivalBaseline`, `rejectedSince`, `refusalSummary`, `arrival` and its steps, `ancestry` and its steps | `base`, `platform`, `owner-only`, `seats`, `supervisor` |
| `uninstall.js` | uninstall | `secretFiles`, `removeExcept`, `otherSeats`, `removeSeatDir`, `uninstall` and its steps | `base`, `platform`, `owner-only`, `seats`, `supervisor`, `settings` |

The crontab and launchd calls sit with the flusher in one module because each needs the other: `restart`
calls `launchctl` (`:866`), and the `supervisor` step calls `stopFlusher` and `startFlusherWin32` (`:1805`,
`:1832`). Two modules there would be a cycle.

Measured on the unsplit text with the ratchet's own `cloc`, each module's lines taken by range: the largest
is `supervisor.js` at 245 code lines, the highest comment ratio is `platform.js` at 0.30, and no clone of
5 lines and 50 tokens exists in `install.js` or between it and `fleet-reporter.js` (jscpd 5.4.3 over the two
files: 0 clones), so a move cannot bring an old copy into added lines. The builder measures the real files
([§ 9.1](#91-the-ratchet-before-pushing)).

### 4.1 What stays in `install.js`

The command line, the run sequences, and the steps only a run sequence calls. About 520 code lines by the
same measure.

- the header and the usage text, which `--help` prints from the file's own lines 2 to 29 (`:2453`);
- `ARTIFACT` between the guard's two markers, `artifactFiles` and the `artifact` step;
- `prereqs`, `backup`, `identity`, `boardIdentity`;
- which seat a run is for: `SEATLESS_STEPS`, `resolveSeat`, `namedSeat`, `profileSeat`, `tokenFileSeat`. They
  read the flags and the token file, so they sit above `token-file.js`, which `seats.js` cannot;
- the token routes: `valuesFrom`, `caFileOf`, `tokenConfig`, `rotate`, `addSite`;
- `restartOtherSeats`, `install`;
- `VALUE_FLAGS`, `BOOL_FLAGS`, `stepSeats`, `worst`, `STEPS`, `parseArgs`, `main`;
- `module.exports`, the same names as today (`:2464-2470`), each taken from the module that now holds it, and
  the `require.main === module` guard.

`install` (31), `artifact` (16) and `pointer` (16) stay over the limit, untouched. The ratchet reports an
untouched function nowhere and a touched one as a warning. They are named here so nobody reads the split as
having cleared them.

### 4.2 Why `require('install.js')` still runs nothing

Each module's top level is declarations. The values computed at load today stay the only ones: `TRACE` and
`T0` (`:90`). `reporter()` (`:99-100`) and `sid()` (`:498-499`) stay lazy, so a `require` of `install.js` loads
`install/` and still not `fleet-reporter.js`.

### 4.3 The one line that changes in the move

`reporter()` requires the reporter beside `install.js` by `__dirname` (`:100`). In `install/base.js` that
directory is `install/`, so the line becomes `require(path.join(__dirname, '..', 'fleet-reporter.js'))`. The
three other uses of `__dirname` are in `artifact` (`:1159`, `:1161`, `:1169`) and `__filename` is in `main`
(`:2453`); both stay in `install.js` and keep their meaning.

## 5. The functions that are broken down

Rules for every one: a refusal keeps its text and its place in the order of refusals; a printed line keeps its
text and order; nothing is read or written in a different order; a step takes what it needs as arguments and
shares no new module-level state. Every step must come out at complexity 15 or under and 80 lines or under by
§ 1's command. The estimates below are by hand, and a step that measures over is split again the same way.

### 5.1 `writeConfig` (`:399-477`)

```
function writeConfig(o) {
  const mode = o.mode || '';
  const platform = o.platform || process.platform;
  checkWriteOptions(o, mode);
  const c = mode === '' ? freshConfig(o) : changedConfig(o, mode);
  return commitConfig(o, mode, platform, c);
}
```

| Step | Lines it takes | What it does |
|---|---|---|
| `checkWriteOptions(o, mode)` | `:402-404`, `:411-413` | the mode, the config path and `--ca-file`; then `checkBoardOptions`; then `descriptors`. That is today's order |
| `checkBoardOptions(o, mode)` | `:405-410` | the board pair and the board user id, for modes `''` and `board` |
| `siteOf(o, name, url, token)` | `:414` | the closure, with `o` as an argument |
| `freshConfig(o)` | `:417-426` | the three refusals of a fresh write, then the object |
| `changedConfig(o, mode)` | `:428-433`, `:439`, the dispatch | the seat-key refusal, the read, `liftSingleSite`, the `sites` array check, then `CHANGES[mode](c, o)` |
| `liftSingleSite(c, o)` | `:434-438` | lifts a single-site file into `sites` |
| `siteIndex(c, o)` | `:440`, `:449-450`, `:453-454` | the site names, and the *is not a site* refusal `set-token` and `remove-site` share |
| `CHANGES`, one function per mode | `:441-467` | `add-site`, `set-token`, `remove-site`, `set-descriptors`, `board`, `wrapped`, `light`; each body is its branch, unchanged |
| `commitConfig(o, mode, platform, c)` | `:469-476` | validate, the owner-only directory for mode `''`, the atomic write, the printed lines, the return |

`set-token` refuses `url` and `caFile` and a malformed token (`:447-448`) before it looks the site up
(`:449-450`); its function keeps that order, so `siteIndex` is called third. Two lines must keep their bytes,
indentation included, because `fleet-reporter.selftest.py` plants on them (`:8276`, `:8308`): the
`for (const k of TRANSPORT) { … }` line of `:436`, and the `if (!reporter().atomicWrite(o.config, text, { sync:
true })) refuse(…)` line of `:473`, which therefore sits at the top level of `commitConfig` with the names `o`
and `text`.

### 5.2 `uninstall` (`:1888-1971`)

The body keeps its sequence and its `step(…)` headings; each stretch becomes a named step.

| Step | Lines it takes | What it does |
|---|---|---|
| `otherSeats(ctx, T)` | exists, `:1869-1882` | unchanged, still first |
| `revokeList(T)` | `:1893-1900` | reads the config; returns `{ cfg, sites, prefixes }` |
| `refuseBeforeRemoving(T)` | `:1901-1904` | on Linux the crontab read, then `lockHolder(T)`: the two refusals that must come before anything is removed |
| in `uninstall` | `:1907-1909` | the heading and the revoke list, printed before anything is removed |
| `backupForUninstall(ctx)` | `:1910-1913` | the attempt directory and the three copies; returns `B` |
| `unwireSettings(T, cfg)` | `:1915-1933` | the hooks stretch, with two steps of its own |
| `unwrapStatusLine(T, cfg, before, after, note)` | `:1920-1923` | the statusLine removed or set back |
| `dropTodoKey(T, after, note)` | `:1924-1929` | the to-do key removed or left, with its three notes |
| in `uninstall` | `:1935-1936` | `step('uninstall: config')` and `removeSeatDir(T, T.configDir);` |
| `removeSupervisor(ctx)` | `:1938-1953` | calls `removeCronBlock(ctx)` (`:1940-1948`) on Linux, `removeLaunchdAgent(T)` (`:1950-1952`) on macOS, else the Windows line |
| `removeFlusherAndSpool(T, cfg, others)` | `:1955-1963` | the stop, the tray, the spool, and the artifact kept or removed |
| `removeSecretBackups(T, sites, others)` | `:1967` | the attempt directories' token-bearing files |
| in `uninstall` | `:1965`, `:1968-1970` | the heading, the two closing lines, `return 0` |

Two lines must keep their bytes because `install.selftest.py` plants on them (`:2108`, `:2114`, `:2167`):
the `removeSeatDir(T, T.configDir);` line, indented two spaces, at the top level of `uninstall`; and the line
that opens ``if (others.length) say(`the artifact at``, indented two spaces, at the top level of
`removeFlusherAndSpool`.

**Safe in the same change as the others: yes.** Every stretch already reads only `T`, `cfg`, `sites`,
`others` and `ctx`, and the only value one stretch hands the next is `note`, inside the hooks stretch. The
property that matters is the order of removal with the refusable reads first (`:1891-1904`), and the
orchestrator keeps it line for line.

### 5.3 The other seven

| Function | Steps | Note |
|---|---|---|
| `parseTokenFile` (`:325-351`) | `tokenFilePairs(text)` (`:330-338`, returns `got`); `checkTokenFileValues(got)` (`:340-349`, returns whether the file is v2) | refusal order kept: carriage return, v1, empty, each line, a missing key, token, `ingest_url`, `install_id`, `seat_id` |
| `lockHolder` (`:741-767`) | `lockHolderByTicks(T, held, stale)` (`:750-756`) | the Linux `start_ticks` branch; `stale` is passed, since both use it |
| `wireHooks` (`:944-981`) | `wireOneHook(s, seat, entry, light, added, changed)` (`:952-971`); `dropUnusedHooks(s, set, platform, js, changed)` (`:973-979`) | `added` and `changed` are the arrays both push to, in today's order |
| `checkPreserved` (`:1008-1036`) | `strippedForCompare` (`:1011-1015`); `statusLineChange` (`:1017-1020`); `todoSetChange` (`:1021-1025`); `todoRemoveChange` (`:1026-1029`); `canonicalChange` (`:1030-1034`) | each pushes to `bad`; called in today's order, so the refusal's lines keep theirs |
| `reachability` (`:1363-1383`) | `posixReach(p, st)` (`:1368-1373`, returns the two flags); `loginAccounts()` (`:1378-1379`) | |
| `arrival` (`:1587-1626`) | `acceptedCount(st, s)` (`:1601-1602`); `arrivedSince(base, s, ok)` (`:1611-1613`); `siteArrival(ctx, spool, st, base, s)` (`:1600-1618`, returns the line and one of `refused`, `arrived`, `waiting`) | the wait loop, the lines' order and the verdict stay in `arrival` |
| `ancestry` (`:1632-1664`) | `cronAncestry(T, held, unverified)` (`:1641-1653`); `launchdAncestry(T, held, unverified)` (`:1655-1657`); `flusherAgeLine(T, held)` (`:1659-1662`) | |

## 6. The version guard

`bin/reporter-version-guard.py`, in change B. `render()` writes the installer's whole file set at the
revision, not `install.js` alone:

- the set at a revision is `fleet-reporter/install.js` and every `fleet-reporter/install/*.js` blob there,
  read from `blobs()` (`:109-115`), each written at its own relative path under the temporary directory;
- at a revision with no `install/` the set is `install.js`, so the merge base of change B and every earlier
  release render as they do today;
- the region read (`:123-132`) still takes `install.js`'s text; the run, the environment, the timeout, the
  *wrote into its HOME* check and every exit code are unchanged.

This widens what the guard gives the render to read. It loosens no judgement: the comparison, the population
and each finding are as they were.

It is seen to fail before it is trusted (D6 § 7: no suite runs the guard's cases; whoever changes it shows
them by hand). On the change B branch:

1. With the guard as it is at `bcfb0f81`: exit 2, naming `Cannot find module`. That is the failure the change
   removes.
2. With the change: `NOT APPLICABLE: this PR changes nothing a reporter update ships`. This is also the proof
   that the crontab block, the plist and every hook command are byte-equal for all three platforms.
3. With the change and ` -mmin -1` removed from `cronLine` in `install/platform.js` on a scratch commit: exit
   1 naming `supervisor`. The guard reads the modules (R-all-14).
4. With the change and a `require` of `../fleet-reporter.js` planted at the top of `install/platform.js`:
   exit 2. The render still needs nothing but the installer's files.

**The condition across the hop.** `install.js` declares that the render needs `install.js` and `install/*.js`
only; the guard checks it by running the render where nothing else exists. Neither side can see a module
placed outside `install/`: the guard would exit 2 on it, which is loud.

## 7. Files outside the installer

All in change B unless marked. The population is `git grep -n -I 'install\.js' -- . ':!fleet-reporter/install.js'
':!docs/changelog' ':!docs/CHANGELOG.md'`, read hit by hit.

| File | What names the installer's insides | Change |
|---|---|---|
| `bin/reporter-version-guard.py` | `render()` | § 6, and its docstring's *THE POPULATION* paragraph: the render runs over `install.js` and `install/*.js` |
| `fleet-reporter/fleet-reporter.selftest.py` | `WRITER_SRC` reads `install.js` and plants on `writeConfig`'s text (`:6899`, `:8276-8278`, `:8308-8310`) | `WRITER_SRC` reads `install/config.js` |
| the same | `writer_path()` writes `install.js` alone (`:6925-6934`) | it copies `install.js` and `install/`, and writes the planted text over `install/config.js` |
| the same | `_STOP_RE` reads `stopBoundMs`'s pattern from `install.js` (`:10746`) | reads `install/supervisor.js` |
| the same | `INSTALL_JS` and `INSTALLER` required or run (`:5089`, `:6898`, `:9059`, `:10505`) | none: they use the exports and the command line |
| `fleet-reporter/install.selftest.py` | `planted_copy()` copies the whole directory (`:549-560`), so `install/` goes with it | none in the helper |
| the same | plants named `"install.js"`: `narrowed-bound` (`:1141`), `rw1` (`:1606`), `held-read-red` (`:1964`) | file name `install/supervisor.js` |
| the same | `cron-no-lock-test`, `cron-any-lock` (`:1316-1322`), `seat-cc-red` (`:2164`) | read and plant `install/platform.js` |
| the same | `r21` (`:1509-1510`) plants `cp.spawnSync('crontab', ['-l'])` into `renderShipping` | file name `install/platform.js`, and the planted text becomes `require('child_process').spawnSync('crontab', ['-l'])`: `platform.js` imports no `child_process`, and a bare `cp` would fail before the exec the RED looks for |
| the same | `r22` (`:1591`) | file name `install/token-file.js` |
| the same | `first-last-red` (`:2113-2114`), `artifact-last-red` (`:2167`) | file name `install/uninstall.js` |
| the same | `copied-profile-red` (`:2155`) plants in `prereqs` | none: `prereqs` stays in `install.js` |
| the same | R-all-26's `bound_of` reads `function stopBoundMs` from the path it is given (`:1116-1121`) | give it `install/supervisor.js` |
| `fleet-reporter/light-hook.selftest.py:184` | requires `install.js` for `lightCommand` | none |
| `tools/design/seat-token-file.selftest.mjs:40` | requires `install.js` for `parseTokenFile` | none |
| `server/tests/Feature/Admin/SeatTokenSaveFileTest.php:147-151` | asserts the command and three paths the page prints | none |
| `.github/workflows/fleet-reporter.yml` | `paths: fleet-reporter/**` | none: it covers `install/` |
| `.github/workflows/design-doc-verifiers.yml`, `reporter-version.yml` | no path filter | none |
| `.github/workflows/quality-ratchet.yml` | measures; holds no baseline file and no list of paths for this code | **never edited.** § 9.1 is how the build passes it |
| `fleet-reporter/fleet-reporter.js` | comments naming `install.js`'s `lockHolder` and `holderRuns` (`:3928`, `:3942`) | **not in this build**: § 10 |
| D6, `fleet-reporter/INSTALL.md`, `fleet-reporter/README.md` | the one-file sentences | § 8 |
| `docs/VERSIONING.md:292`, `fleet-reporter/UPDATES.md:20-21` | *`install.js`'s `artifact` region*, *`install.js --render-shipping`* | none: both stay true |

A plant whose text is absent raises (`install.selftest.py:557-558`; the `assert` at
`fleet-reporter.selftest.py:8277`, `:8309`), so a plant left pointing at `install.js` after the move fails the
suite. It cannot pass as a RED.

## 8. The amended text

Each is a diff to the owning document, landed in change B. The reason for all of them: the installer's
functions now live in `install.js` and ten modules (card#14228), and *one file* was never the property D6
argued for; one implementation was.

**D6 `:37`.** *"One file, Node ≥ 18, no dependencies; it does every step in node on all three OSes"* becomes:

> One implementation behind one entry point, Node ≥ 18, no dependencies (⭐ card#14228: `install.js` and the
> modules it requires from `fleet-reporter/install/`, [§ 3.1](#31-fleet-reporterinstalljs)); it does every
> step in node on all three OSes

**D6 § 3.1 `:112-113`.** The *Shape* sentence becomes:

> **Shape.** One implementation behind one entry point; its parts are functions, not blocks, and each step is
> also a subcommand so the by-hand fallback and the installer are the same code.
>
> ⭐ **The functions live in `install.js` and in the modules it requires from `fleet-reporter/install/`**
> (card#14228). The first build held them in one file, which grew past what one review could hold. Where a
> function is read changed, and nothing a seat or a caller sees: the command line, the steps, the lines
> printed, the exit codes and what `require('install.js')` exports are the same. `install.js`'s header lists
> the modules and is the one place that does. Three rules stand where *one file* stood:
>
> 1. **`install.js` is the only entry point.** Every caller runs it or requires it. A module is named by a
>    test only to plant an edit in its text.
> 2. **No dependencies, and no cycle.** A module requires Node's own modules and modules of `install/`; none
>    requires `install.js`. `install.js` requires every module when it loads, so a checkout that lacks one
>    fails before anything is written.
> 3. **The installer runs from a checkout**, which a clone and a pull deliver whole: `install.js` and
>    `install/`, and beside them `fleet-reporter.js` and `fixtures/` for every invocation but
>    `--render-shipping`, `--help` and `--paths`. No file of the installer is installed on the seat.

**D6 § 3.1, the `exports` row (`:121`).** Its last clause becomes:

> **`main` runs only under a `require.main === module` guard**, so a `require` of the file runs nothing: it
> loads the modules of `install/`, whose top levels are declarations, and not the reporter beside it

**D6 § 3.3, a rule added after *The render has no side effects* (`:218-221`).**

> - **The render needs the installer's own files and no other** (⭐ card#14228): `install.js` and
>   `install/*.js`. The guard writes those, from the revision it is judging, into an empty directory and runs
>   the render there, so a render that came to need the reporter, a fixture or any other file is exit 2. At a
>   revision from before the modules the set is `install.js` alone.

**`install.js`'s header.** Lines 5 to 10 and 28 to 30 keep their line count, because `--help` prints the
file's lines 2 to 29 (`:2453`). The module list goes in a second comment under `'use strict'`, out of that
window.

```
 * ONE ENTRY POINT, NODE >= 18, NO DEPENDENCIES, AND THE ONLY IMPLEMENTATION. Every step is a function and a
 * subcommand, `node install.js <step>`, so the by-hand fallback `INSTALL.md` describes and the installer are
 * one code path. No bash block is run: paths come from the platform table, files and modes from `fs`,
 * owner-only on Windows from the ACL helper, digests from `crypto`, and `crontab`, `launchctl`, `ps`,
 * PowerShell and the reporter itself are spawned by argument array. `INSTALL.md`, beside this file, is the
 * reference for what each step does on each OS and why; the modules are listed under this header.
```

```
 * REQUIRING THIS FILE RUNS NOTHING: `main` runs only under the `require.main === module` guard at the end.
 * It loads the modules in `install/` and no other file: the reporter beside it is required lazily, so the
 * render needs none. The exports are the reporter acceptance suite's and the version guard's (D6 § 3.3). */
```

This is the build's one change a user can see: `node install.js --help` prints the reworded sentences.

**`fleet-reporter/INSTALL.md:5-6`.** *"It is one node file and the only implementation: every step below is a
function of it and a subcommand"* becomes *"It is the one entry point of the only implementation, `install.js`
and the modules it requires from `install/`: every step below is a function of it and a subcommand"*.

**`fleet-reporter/INSTALL.md` § What the version guard reads (`:816-820`).** After *"its docstring owns the
rules."* add: *"It runs the render over `install.js` and `install/*.js` alone, in an empty directory, so the
render can need no other file."*

**`fleet-reporter/README.md:15`.** The row's first cell becomes `` `install.js`, `install/`, `INSTALL.md`,
`AGENT-INSTALL.md` `` and *"the one node installer"* becomes *"the one node installer (its entry point and the
modules it requires)"*. **`:40`**: *"one node file"* becomes *"one node program"*.

## 9. Proving behaviour did not change

### 9.1 The ratchet, before pushing

For each change, § 1's command over `fleet-reporter/install.js fleet-reporter/install/*.js` prints no
function that the change adds. For change B, the ratchet's `cloc` (2.10) `--by-file` over the new files shows
each at 800 code lines or under and a comment ratio of 0.40 or under. Nothing in the workflow is edited, and
no function is left over the limit by being moved.

### 9.2 The suites that cover the installer

| Suite | What it holds for this build | Run time |
|---|---|---|
| `python3 fleet-reporter/install.selftest.py` | every RED of D6 § 7 the suite owns, on Linux, Windows and macOS in CI: install, second run, upgrade, rotation, sites, uninstall, several seats, the render | not recorded in the repository; its CI jobs allow 45 minutes |
| `python3 fleet-reporter/fleet-reporter.selftest.py` | `writeConfig` through every refusal (AT-28 Case P), `cronLine` under `sh` (AT-27 case F), each subcommand's fail-stop (§ 24) | 23 minutes on the sandbox host (`fleet-reporter/README.md:125`) |
| `python3 fleet-reporter/light-hook.selftest.py` | `lightCommand`'s line under two shells | not recorded |
| `node tools/design/seat-token-file.selftest.mjs` | the page's saved file through `parseTokenFile` | seconds |
| `python3 bin/reporter-version-guard.py --base-rev=origin/dev` | the rendered crontab block, plist and hook commands, all platforms, base against head | seconds |

The Windows and macOS legs of the install suite run only in CI. A Windows-only or macOS-only branch is not
exercised on the build host.

### 9.3 Change B: the move is a move

```
git show <change A's head>:fleet-reporter/install.js | grep -v '^\s*$' | sort > before
cat fleet-reporter/install.js fleet-reporter/install/*.js | grep -v '^\s*$' | sort > after
diff before after
```

Lines only in `after` are `'use strict';`, `require` lines, `module.exports` lines, each module's header
comment, and the reworded header of § 8. Lines only in `before` are the header lines § 8 replaces, the
section rules that named a part of the old file, the old `module.exports`, and the `reporter()` line of
§ 4.3. Any other line is an edit, and is undone or explained in the review.

### 9.4 A name a module forgot to import

A split adds one failure a single file cannot have: a function that uses a name its module does not import
throws `ReferenceError` only when that line runs, and many installer lines run on one OS or one refusal that
no suite on the build host reaches. Proved once, for change B, with a pinned ESLint in a scratch directory,
its one rule `no-undef`, `sourceType: 'commonjs'`, and the globals `require`, `module`, `process`,
`__dirname`, `__filename`, `Buffer`, `setTimeout`, `URL`, `Atomics`, `SharedArrayBuffer`, `Int32Array`: no
finding over `install.js` and `install/*.js`. The check was seen to work while this plan was written: the
unsplit file gives no finding, and `settings.js`'s lines alone with no imports give one per missing name.

### 9.5 Change A: the added check

The suites assert properties. They do not hold every printed line of every refusal, and change A rewrites
nine functions. So change A is compared with its base over the same inputs, by a throwaway script that is not
committed, its result in the commit body:

- **The exported functions.** `require` the base `install.js` (from `git show`, in a directory with the
  reporter and fixtures) and the head's. For each input, both must return the same value or throw a `Refusal`
  with the same message, and leave the same bytes on disk.
  `writeConfig`: every mode over a fresh path, an existing multi-site config, a single-site config to lift,
  and one input for each refusal of `:402-466`. `parseTokenFile`: v1, v2, v3 and one input for each refusal of
  `:327-349`. `wireHooks`, `checkPreserved`, `withoutReporter`: settings with a foreign hook, a second
  reporter entry, a backslash-form entry on `win32`, another seat's entry, a hook outside the set, a light
  entry; and for `checkPreserved`, one input for each line it can add to `bad`.
- **`--uninstall`, by command.** Run base and head over copies of the same fake `HOME` with a stub `crontab`
  on `PATH`, and compare the exit code, the output with the attempt directory's stamp masked, and a list of
  every path, mode and sha256 left. Homes: a first seat with a foreign hook, a wrapped statusLine, the to-do
  mark and a foreign crontab line; the same with the to-do key changed by the user; a crontab holding the
  block alone; no `settings.json`; no config; a further seat; two seats with the first named (the refusal);
  a seat directory with no config (the refusal).

`lockHolder`, `reachability`, `arrival` and `ancestry` read live processes, `/etc/passwd` and a running
flusher; the install suite drives them (R-all-4, R-all-7, R-all-23, R-all-24, R-lin-1) and no differential is
added for them.

## 10. Version

**Not a reporter version bump.** `REPORTER_VERSION` moves with a change to what an update ships: the files in
`ARTIFACT` and the render's output (`docs/VERSIONING.md:291-296`). `install.js` is not in `ARTIFACT`
(`:44`) and is never installed on a seat; the render's output must come out equal, and § 6 step 2 is the guard
saying so. So `REPORTER_VERSION`, `SchemaVersions::CURRENT_REPORTER_VERSION` and the `UPDATES.md` ledger are
untouched, and no seat is asked to update. If the guard prints anything but `NOT APPLICABLE`, the build
changed what ships: that is a defect in the build, not a reason to bump.

**The changelog note** is `docs/changelog.d/14228.md`, one line, with change B (change A adds none: it carries
`[no-close]` and names nothing an installer sees):

```
- **card#14228** — **The reporter's installer is easier to change safely: the same command, the same steps, the same result on a seat.** `fleet-reporter/install.js` now reads its functions from modules in `fleet-reporter/install/`, which a clone or a pull brings with it. Nothing is installed differently and no seat needs an update.
```

## 11. The three document fixes

**(a) `fleet-reporter/INSTALL.md:765` — fold in, with change B.** The sentence is true from a profile of its
own and false from `~/.claude`. `resolveSeat` returns the first seat's table for `~/.claude` whether or not
it holds a seat (`:2030`, `:2058`), so the run reaches `install()`'s refusal (`:2304`), which lists nothing.
Reproduced on a fake account whose one seat is in another profile: from `~/.claude`, *"no config at … yet:
pass --token-file …: NOTHING RUN"*; from a third profile, *"no seat is installed in the Claude Code profile
…"* and the listing. Fix the document, not the behaviour: `~/.claude` is where a first install starts, and its
message is the right one there. The sentence becomes:

> A run from a profile that holds no seat refuses unless `--seat` names one: from a profile of its own it
> lists the account's seats, and from `~/.claude`, whose seat is the account's first whether or not it is
> installed, it names `--token-file`, as on an account with no seat.

**(b) `fleet-reporter/UPDATES.md:45`, the `0.5.0` row — fold in, with change B.** `install.sh` is gone
(the `0.11.4` row says so). A seat crossing `0.5.0` today applies the row with the current installer. Three
replacements in the row, nothing else: *"re-run `fleet-reporter/install.sh` from a checkout of this version.
Its `board-identity` block (Step 2)"* becomes *"run `node fleet-reporter/install.js` (at this version the
installer was `install.sh`, which `0.11.4` removed). Its `board-identity` step"*; *"its `todo-tools` block
(Step 4 (c))"* becomes *"its `todo-tools` step"* and *"so Step 8 removes only a key it added"* becomes *"so
`--uninstall` removes only a key it added"*; *"`install.sh` runs both"* becomes *"The installer runs both"*.
The guard reads a ledger row only on a PR that moves the version, so the edit needs no bump.

**(c) `fleet-reporter/fleet-reporter.js:76` — do not fold in.** The comment is inexact as described:
`grep -n 'INBOX_FILE_BYTES\|INBOX_ROUSE_EVERY' fleet-reporter/fleet-reporter.js` prints the two definitions
(`:151-152`) and no use; the readers are `lightCommand` (`install.js:192-195`) and `light-hook.selftest.py`.
But that file is the artifact. One changed byte in it makes the guard require a `REPORTER_VERSION` bump, the
server constant and a ledger row (`bin/reporter-version-guard.py:236-244`), and the server then badges every
seat `update_required` until it reinstalls, for a comment. Carry it with the next change that bumps the
reporter for a reason of its own, together with the two comments of § 7 that say `install.js`'s `lockHolder`
and `holderRuns`. The wording for then: *"Every number the reporter uses, and two its installer writes into
the light hook's shell line (`INBOX_FILE_BYTES`, `INBOX_ROUSE_EVERY`), from § 14 and the section that derives
it"*.

## 12. What could prove this wrong, and what is not defended

| Hazard | The check that catches it |
|---|---|
| a step of § 5 changes a refusal's text or order | § 9.5's differential; AT-28 Case P; R-all-2, R-all-9, R-all-10 |
| a plant's anchor is reworded by a split | the plant raises: the suite fails, it does not pass |
| a module uses a name it does not import | § 9.4, once. **Nothing checks it on later edits**: a later edit that drops an import fails only where its line runs. A standing check needs a pinned tool in CI, as the ratchet has; it is not part of this build |
| the render comes to need a file outside the installer | § 6 step 4; R-all-21 under strace |
| a step of § 5 measures over the limit | § 9.1, before pushing; the ratchet in CI |
| two modules come to require each other | Node hands the second a half-built export; the name is `undefined` at its first call. § 4's *may require* column is the rule, and the three suites load every module |

Not defended, on purpose:

- **A checkout with `install.js` and no `install/`.** Reached only by copying the one file by hand, which no
  document describes. It fails at load with `Cannot find module`, exit 1, before anything is written. Today
  the same copy fails one step later on the missing reporter.
- **A pull while an install runs.** Node read every module when the run began.

## 13. Not verified

- The install suite's and the light-hook suite's run times: no figure is recorded in the repository and
  neither suite was run for this plan.
- The complexity of each step of § 5: estimated by hand from the code. § 1's command decides.
- That jscpd's `--baseline-from-ref` reads moved, unchanged code as not new. The measurement taken is that
  there is no clone to misread (§ 4); the ratchet was not run end to end over a trial branch.
- The guard change of § 6 and every edit of § 7: designed from the source, not built.
- Windows and macOS: read from the source only.

## 14. Decisions

Nothing here needs the product owner. Two things are the dispatching seat's to confirm, each with this plan's
recommendation:

1. **Two changes or one.** Recommended: two (§ 3).
2. **Fix (c).** Recommended: leave it for the next reporter bump (§ 11). Folding it in turns this build into
   a reporter update, at the next version free when it is built (`0.11.5` is card#16008's), with a ledger row
   and an update on every seat.

## 15. Amendments from the design review

Both decisions of § 14 are taken as recommended: two changes, and fix (c) waits for the next reporter bump.
The review found nothing that blocks. These points bind the build and override the sections they name.

1. **Change A carries its own changelog note** (overrides § 10). `bin/release-pr-guard.py` rule R4 wants a note
   in `docs/changelog.d/` for any card the head branch or title names, and `[no-close]` is no exemption. Change
   A adds `docs/changelog.d/14228.md`; change B extends it.
2. **Imports are checked against exports** (adds to § 9.4, change B). Destructuring a name the other module does
   not export yields `undefined` and passes `no-undef`; a missing constant such as `RESTART_WAIT_S` then makes a
   bound `NaN` and a wait endless. The build adds a check that every name destructured from a module in
   `install/` is an own key of that module's exports, and sees it fail once on a dropped export.
3. **Change A runs `no-undef` too** (adds to § 9.4, § 5.3). `lockHolderByTicks` uses `pid` on the lines it
   takes; it reads it from `held.pid` or takes it as an argument. Change A adds one suite case with a malformed
   `start_ticks`, the refusal no suite reaches today.
4. **Three documents name a location the move changes** (adds to § 7, change B): `docs/design/EVENT-SCHEMA.md`
   `grep -n 'const WRITE_MODES' fleet-reporter/install.js` (prints nothing after the move) and its `lightCommand`
   mention, and `fleet-reporter/INSTALL.md` on `START_SLACK_MS`.
5. **The move is compared by declaration, as well as by sorted line** (adds to § 9.3, change B). Sorting hides a
   line that landed in the wrong function. The build compares each moved top-level declaration's text, keyed by
   name, before and after.
6. **Two names § 4 did not place:** `reporterModule` goes to `base.js`, `mySid` to `owner-only.js`.
