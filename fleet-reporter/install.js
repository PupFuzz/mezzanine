#!/usr/bin/env node
/* fleet-reporter/install.js — install, re-check, upgrade or uninstall fleet-reporter on a Linux, Windows or
 * macOS seat, without root (card#12571; the design is docs/design/REPORTER-INSTALL.md, D6).
 *
 * ONE ENTRY POINT, NODE >= 18, NO DEPENDENCIES, AND THE ONLY IMPLEMENTATION. Every step is a function and a
 * subcommand, `node install.js <step>`, so the by-hand fallback `INSTALL.md` describes and the installer are
 * one code path. No bash block is run: paths come from the platform table, files and modes from `fs`,
 * owner-only on Windows from the ACL helper, digests from `crypto`, and `crontab`, `launchctl`, `ps`,
 * PowerShell and the reporter itself are spawned by argument array. `INSTALL.md`, beside this file, is the
 * reference for what each step does on each OS and why; the modules are listed under this header.
 *
 *   node install.js --token-file <path> [--site <url> --seat-id <id>] [--agent-name <n>]
 *                   [--ca-file <path>] [--no-board]      a new seat; for a seat the account holds, the ROTATION
 *   node install.js [--site <url>] [--seat-id <id>] [--no-board]
 *                                                        re-check and upgrade; refuses with no config
 *   node install.js add-site --token-file <path> [--site <url>] [--ca-file <path>] [--site-name <n>]
 *   node install.js remove-site <name> · statusline [--wrap <command>] · set-descriptors full|paths|none
 *   node install.js light-hooks on|off                   Linux: hooks that start no Node (D1 § 2.4); off by default
 *   node install.js issue-file --out <path> [--prompt]   a v1 token file, from the issue command or a prompt
 *   node install.js <step> [args]                        one step alone (STEPS below lists them)
 *   node install.js --uninstall [--seat <id>] · --paths · --render-shipping (the version guard's; reads stdin)
 *   Any of them [--claude-config-dir <dir>]: the Claude Code profile the seat is in (default $CLAUDE_CONFIG_DIR,
 *   else ~/.claude); `selftest`, `holder` and `restart` also take --seat <id>, and `selftest` --config <path>.
 *
 * Exit: 0 installed, or nothing to change · 1 refused, or a step or check failed · 2 installed, and a check
 * could not be measured. Every argument is scanned for the token shape before anything is parsed.
 *
 * REQUIRING THIS FILE RUNS NOTHING: `main` runs only under the `require.main === module` guard at the end.
 * It loads the modules in `install/` and no other file: the reporter beside it is required lazily, so the
 * render needs none. The exports are the reporter acceptance suite's and the version guard's (D6 § 3.3). */
'use strict';

/* THE MODULES, in `install/`. Each may require Node's own modules and the ones above it here, and none requires this
 * file. A checkout that lacks one fails here, before anything is written.
 *   base.js        the constants, the refusal, the output, the small readers, the checkout's reporter
 *   platform.js    the platform and seat tables, the start definitions, the hook commands, the render
 *   owner-only.js  a path held to this account alone, on each OS, and the attempt directory
 *   seats.js       the seats an account holds, their profiles, a seat's COORD_CONFIG
 *   config.js      the config writer
 *   token-file.js  the token file, and `issue-file`
 *   supervisor.js  the crontab, launchd, and the flusher: lock, stop, holder, start, restart
 *   settings.js    settings.json: the hooks, the to-do tools key, the statusLine, light hooks
 *   checks.js      the checks a run ends with
 *   uninstall.js   uninstall
 * This file holds the command line, the run sequences, and the steps only a run sequence calls. */

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const { TOKEN_SHAPE, SLUG_INSTALL, SLUG_SEAT, AGENT_NAME_RE, ARRIVAL_WAIT_S, Refusal, refuse, say, warn, step, exists,
  sha256, reporter, which, readJson, versionOf } = require('./install/base.js');
const { platformTable, seatTable, publicTable, hookCommand, lightCommand, parseReporterCommand, samePath,
  isReporterCommand, cronLine, cronBlock, launchdPlist, hookMatcher,
  renderShipping } = require('./install/platform.js');
const { aclCheck, roaming, ownerOnlyDir, permOf, attemptDir, dropAttempt } = require('./install/owner-only.js');
const { resolver, profileOf, recordedProfile, seatDirs, configSeatId, accountSeats, seatListing, usable, seatLine,
  profileChecklist } = require('./install/seats.js');
const { writeConfig, listing, configSites } = require('./install/config.js');
const { parseTokenFile, parseIssueOutput, siteKey, ingestUrlOf, readTokenFile, tokenTake, removeTokenFile,
  issueFile } = require('./install/token-file.js');
const { readCrontab, cronReplace, launchctl, guiDomain, holder, restart, cronInputs, FINISH_INSTALL,
  supervisor } = require('./install/supervisor.js');
const { refuseOtherSeat, wireHooks, withoutReporter, checkPreserved, setTodoTools, lightSwitch, hooks, todoTools,
  statusline } = require('./install/settings.js');
const { configCheck, selftest, health, arrivalBaseline, arrival, ancestry } = require('./install/checks.js');
const { uninstall } = require('./install/uninstall.js');

/* THE FILES THE `artifact` STEP INSTALLS, relative to this directory. `bin/reporter-version-guard.py` reads
 * the quoted strings between these two markers as its blob population (D6 § 3.3), so a file added here joins
 * it in the PR that adds it. A plain name is the ARTIFACT; a `*` in the last segment is FIXTURES, and the
 * names it matches are the hook set (`hooks`). Exactly one such region; the guard exits 2 otherwise. */
// reporter-version-guard: BEGIN artifact
const ARTIFACT = ['fleet-reporter.js', 'fixtures/hooks/*.json'];
// reporter-version-guard: END artifact

// ── the steps ──────────────────────────────────────────────────────────────────────────────────────────

function prereqs(ctx) {
  const T = ctx.T;
  step('prereqs');
  const v = process.versions.node;
  if (Number(v.split('.')[0]) < 18) refuse(`node ${v} is older than 18 (D1 § 2.1): NOTHING INSTALLED`);
  say(`node ${v} at ${process.execPath}`);
  // POSIX writes the hook commands with the artifact's path bare (D1 § 2.1; the form every seat holds), and they
  // are recognised by parsing that path back, so a home holding whitespace or a quote cannot be wired — refused
  // here, before anything is written (review S2), never at the hooks step after the config and the artifact.
  if (T.platform !== 'win32' && /[\s"]/.test(T.home)) refuse(`the home directory ${JSON.stringify(T.home)} holds whitespace or a quote, which the reporter's hook commands on this OS cannot carry: NOTHING INSTALLED`);
  if (T.platform === 'linux') cronInputs(ctx);
  if (T.platform === 'linux') {
    for (const t of ['flock', 'crontab']) { const w = which(t); if (!w) refuse(`${t} is not on PATH, and the Linux supervised start needs it: NOTHING INSTALLED`); say(w); }
  } else if (T.platform === 'darwin') {
    if (!which('launchctl')) refuse('launchctl is not on PATH: NOTHING INSTALLED');
    if (launchctl('print', guiDomain()).status !== 0) {
      refuse(`no gui launchd domain for this user: the reporter's macOS install supports a GUI login with Claude Code in a Terminal there; an SSH-only seat is not supported: NOTHING INSTALLED`);
    }
    say(`launchd domain ${guiDomain()}`);
  } else {
    if (roaming()) refuse('a roaming profile copies %APPDATA% to a profile server at logoff, the config and its token with it: NOTHING INSTALLED');
    say('roaming false');
  }
  // Another seat's entries in this profile, refused before the token file is taken (a missing or unreadable
  // settings.json is the backup and hooks steps' to report).
  let settings = null;
  try { settings = readJson(T.settings); } catch (e) { settings = null; }
  refuseOtherSeat(settings, T, T.settings);
}

/* Back up what the install touches into the attempt directory: settings.json (created as {} first when the
 * account has none, which is how Claude Code reads a missing file), the crontab or the plist, the artifact and
 * the config (owner-only: it holds the token). */
function backup(ctx) {
  const T = ctx.T;
  step('backup');
  const B = attemptDir(ctx);
  say('B=' + B);
  if (!exists(T.settings)) {
    fs.mkdirSync(path.dirname(T.settings), { recursive: true });
    fs.writeFileSync(T.settings, '{}\n', { mode: 0o600 });
    say('no settings.json yet: created it as {}');
  }
  fs.copyFileSync(T.settings, T.P.join(B, 'settings.json'));
  say('settings copied');
  if (T.platform === 'linux') {
    const c = readCrontab();
    fs.writeFileSync(T.P.join(B, 'crontab.txt'), c.text, { mode: 0o600 });
    say(c.none ? 'no crontab installed: the crontab backup is empty' : 'crontab copied, md5 ' + crypto.createHash('md5').update(c.text).digest('hex'));
  }
  if (T.plist && exists(T.plist)) { fs.copyFileSync(T.plist, T.P.join(B, path.basename(T.plist))); say('plist copied'); }
  if (exists(T.artifactDir)) { fs.cpSync(T.artifactDir, T.P.join(B, 'artifact'), { recursive: true, preserveTimestamps: true }); say('artifact and fixtures copied'); } else say('no artifact installed yet: nothing to copy');
  if (exists(T.config)) {
    fs.copyFileSync(T.config, T.P.join(B, 'config.json'));
    if (T.platform !== 'win32') fs.chmodSync(T.P.join(B, 'config.json'), 0o600);
    say('config copied, ' + permOf(T.platform, T.P.join(B, 'config.json')));
  } else say('no config written yet: nothing to copy');
}

/* The files ARTIFACT names, in the checkout, as [relative path, absolute path] pairs. */
function artifactFiles(dir) {
  const out = [];
  for (const rel of ARTIFACT) {
    const parts = rel.split('/');
    const last = parts.pop();
    const base = path.join(dir, ...parts);
    if (!last.includes('*')) { out.push([rel, path.join(base, last)]); continue; }
    const re = new RegExp('^' + last.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '$');
    let names = [];
    try { names = fs.readdirSync(base).filter((n) => re.test(n)).sort(); } catch (e) { names = []; }
    for (const n of names) out.push([[...parts, n].join('/'), path.join(base, n)]);
  }
  return out;
}
/* Compare the checkout's artifact and fixtures with the installed ones; install them when they differ —
 * fixtures first, the script last, every file through atomicWrite, mode 0600 in 0700 directories. */
function artifact(ctx) {
  const T = ctx.T;
  step('artifact');
  const src = artifactFiles(__dirname), dst = artifactFiles(T.artifactDir);
  const v = (f) => { try { return versionOf(f); } catch (e) { return null; } };
  say(`installed ${v(T.js) || 'none'}, this checkout ${v(path.join(__dirname, 'fleet-reporter.js'))}`);
  // A file missing on the seat (a deleted script beside its fixtures, or nothing installed yet) is a difference.
  const bytes = (f) => { try { return fs.readFileSync(f); } catch (e) { return null; } };
  const same_ = src.length === dst.length && src.every(([rel, f], i) => {
    const have = bytes(dst[i][1]);
    return dst[i][0] === rel && have !== null && fs.readFileSync(f).equals(have);
  });
  if (same_) { say('NO-OP: this seat already runs this checkout\'s artifact and fixtures'); return false; }
  if (!src.length || !src.some(([rel]) => rel === 'fleet-reporter.js')) refuse(`the checkout at ${__dirname} holds no fleet-reporter.js: NOTHING INSTALLED`);
  if (T.platform === 'win32') ownerOnlyDir('win32', T.artifactDir); else fs.mkdirSync(T.artifactDir, { recursive: true, mode: 0o700 });
  const wanted = new Set(src.map(([rel]) => rel));
  for (const [rel, f] of dst) if (!wanted.has(rel)) { fs.unlinkSync(f); say('removed ' + rel + ': the checkout no longer ships it'); }
  const order = src.filter(([rel]) => rel !== 'fleet-reporter.js').concat(src.filter(([rel]) => rel === 'fleet-reporter.js'));
  for (const [rel, f] of order) {
    const to = T.P.join(T.artifactDir, ...rel.split('/'));
    if (!reporter().atomicWrite(to, fs.readFileSync(f))) refuse(`could not write ${to} (the files before it are installed; run install.js again)`);
  }
  // THE INSTALL INSTANT, stamped after the script's rename (card#12476): the temp file's write time, which the rename
  // keeps, comes BEFORE the rename, so a flusher that began between the two read the previous script and still began
  // after that time. A whole millisecond, so `holderRuns` reads back exactly what was stamped.
  const installedAt = new Date(Date.now());
  fs.utimesSync(T.js, installedAt, installedAt);
  for (const [rel, f] of src) if (!fs.readFileSync(f).equals(fs.readFileSync(T.P.join(T.artifactDir, ...rel.split('/'))))) refuse(`${rel} reads back different from the checkout's`);
  say('sha256 ' + sha256(fs.readFileSync(T.js)) + '  ' + T.js);
  say('fixtures-match');
  if (T.platform === 'win32') { const r = aclCheck([T.artifactDir, T.js]); for (const l of r.lines) say(l); if (!r.ok) refuse('the artifact is not owner-only'); }
  ctx.changed = true;
  return true;
}
/* --agent-name against the roster the reporter reads (D1 § 3.1): $COORD_CONFIG, and on Linux the home path. */
function identity(ctx) {
  step('identity');
  const name = ctx.a.flags['agent-name'];
  if (!name) { say('no --agent-name: the seat declares none (undeclared)'); return; }
  if (!AGENT_NAME_RE.test(name)) refuse(`--agent-name [${name}] is not a protocol agent name (D1 § 3.1): NOTHING RUN`);
  const cc = resolver(ctx, true);
  const roster = cc || (ctx.T.platform === 'linux' ? path.join(ctx.T.home, '.config', 'coord', 'coordination.config.json') : '');
  if (!roster) { say('no COORD_CONFIG in the settings, and on this platform there is no home-path roster (D1 § 3.1): the name is unchecked'); return; }
  let c;
  try { c = readJson(roster); } catch (e) { refuse(`the roster at ${roster} cannot be read (${e.code || 'not JSON'}): NOTHING WRITTEN`); }
  const names = (c.roster || []).map((r) => r.name);
  for (const n of names) say(n);
  if (!names.includes(name)) refuse(`--agent-name ${name} is not a member of the roster (above): disagreed, so its desk would join no post: NOTHING WRITTEN`);
  say(`--agent-name ${name} is a member: checked`);
}

/* THE BOARD DECLARATION (card#12447; the runbook's board-identity.js as a function). The kanban API base is the
 * coordination config's `kanban.base_url` joined to `api/v3`; the credential is the store's `[kanban]
 * api_token_file` pointer — never the exported read variable. It prints no token, pointer or response body.
 * Returns { id, base } to write, or null, and whether it rewrote an existing config. */
async function boardIdentity(ctx) {
  const T = ctx.T, e = process.env;
  step('board-identity');
  const home = T.home;
  const expand = (p) => (p === '~' ? home : p.startsWith('~/') ? path.join(home, p.slice(2)) : p);
  const shown = (base) => { try { const u = new URL(base); return u.protocol + '//' + u.host; } catch (err) { return '<unparseable base>'; } };
  const cc = resolver(ctx, true) || path.join(home, '.config', 'coord', 'coordination.config.json');
  function apiBase() {
    let c;
    try { c = JSON.parse(fs.readFileSync(cc, 'utf8')); } catch (err) { return err.code === 'ENOENT' ? { none: 'no coordination config' } : { fail: 'coordination config unreadable' }; }
    const b = c && c.kanban && typeof c.kanban.base_url === 'string' ? c.kanban.base_url.trim().replace(/\/+$/, '') : '';
    if (!b) return { none: 'the coordination config names no kanban.base_url' };
    const base = /\/api\/v3$/.test(b) ? b : b + '/api/v3';
    let u = null;
    try { u = new URL(base); } catch (err) { u = null; }
    if (!u || u.protocol !== 'https:' || u.username || u.password || Buffer.byteLength(base) > 256) return { fail: 'the kanban base is not an https:// URL of at most 256 B with no userinfo' };
    return { base };
  }
  function pointer() {
    const store = e.COORD_CREDENTIALS || path.join(home, '.config', 'coord', 'credentials.ini');
    let text;
    try { text = fs.readFileSync(store, 'utf8'); } catch (err) { return err.code === 'ENOENT' ? { none: 'no coordination credential store' } : { fail: 'the credential store is unreadable' }; }
    let sec = null;
    const found = [];
    for (const raw of text.split(/\r?\n/)) {
      const l = raw.trim();
      if (!l || l[0] === '#' || l[0] === ';') continue;
      if (l[0] === '[') { const p = l.lastIndexOf(']'); sec = p > 0 ? l.slice(1, p) : ''; continue; }
      if (sec !== 'kanban') continue;
      const at = [l.indexOf('='), l.indexOf(':')].filter((x) => x > 0);
      if (!at.length) continue;
      const d = Math.min(...at);
      if (l.slice(0, d).trim().toLowerCase() === 'api_token_file' && l.slice(d + 1).trim()) found.push(l.slice(d + 1).trim());
    }
    if (found.length > 1) return { fail: 'the credential store declares [kanban] api_token_file more than once' };
    return found.length ? { file: expand(found[0]) } : { none: 'the credential store names no [kanban] api_token_file' };
  }
  function whoami(base, token) {
    return new Promise((resolve) => {
      let done = false;
      const end = (v) => { if (!done) { done = true; resolve(v); } };
      let req;
      try {
        req = require('https').get(base + '/users/current.json', { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }, timeout: 20000, agent: false }, (res) => {
          let body = '';
          res.setEncoding('utf8');
          res.on('data', (d) => { if (body.length < 65536) body += d; });
          res.on('end', () => {
            if (res.statusCode !== 200) return end({ fail: 'the board answered ' + res.statusCode });
            let id = null;
            try { const j = JSON.parse(body); id = j && j.data ? j.data.id : null; } catch (err) { id = null; }
            end(Number.isInteger(id) && id >= 1 && id <= 4294967295 ? { id } : { fail: 'the board\'s answer carries no integer data.id' });
          });
          res.on('error', () => end({ fail: 'the board\'s answer was cut off' }));
        });
      } catch (err) { return end({ fail: 'the request could not be made' }); }
      req.on('timeout', () => { req.destroy(); end({ fail: 'the board did not answer in 20 s' }); });
      req.on('error', () => end({ fail: 'the board is unreachable' }));
    });
  }
  async function resolveBoard() {
    if (ctx.a.flags['no-board']) return { none: '--no-board' };
    const a = apiBase();
    if (!a.base) return a;
    const p = pointer();
    if (!p.file) return p;
    let token;
    try { token = fs.readFileSync(p.file, 'utf8').trim(); } catch (err) { return { fail: 'the credential store\'s token file is unreadable' }; }
    if (!/^[\x21-\x7E]+$/.test(token)) return { fail: 'the credential store\'s token file holds no usable token' };
    const w = await whoami(a.base, token);
    return w.id ? { id: w.id, base: a.base } : w;
  }
  const r = await resolveBoard();
  let c = null;
  if (exists(T.config)) { try { c = readJson(T.config); } catch (err) { refuse(`cannot read ${T.config} as JSON: NOTHING WRITTEN`); } }
  const held = c && c.board_user_id !== undefined && c.board_user_id !== null ? { id: c.board_user_id, base: c.board_api_base } : null;
  if (r.id) {
    const sayIt = 'board user ' + r.id + ' on ' + shown(r.base);
    if (!c) { say(sayIt + ': the config writer takes it'); return { decl: r, rewrote: false }; }
    if (held && held.id === r.id && held.base === r.base) { say(sayIt + ': board identity: unchanged'); return { decl: r, rewrote: false }; }
    writeConfig({ mode: 'board', config: T.config, boardUser: r.id, boardBase: r.base, platform: T.platform });
    say(sayIt + ': written to ' + T.config + ' — the flusher reads it at its next start');
    return { decl: r, rewrote: true };
  }
  if (r.none) {
    if (held) {
      writeConfig({ mode: 'board', config: T.config, platform: T.platform });
      say('undeclared: this seat has no board credential (' + r.none + '): the declaration is cleared from ' + T.config);
      return { decl: null, rewrote: true };
    }
    say('undeclared: this seat has no board credential (' + r.none + '): board identity: unchanged');
    return { decl: null, rewrote: false };
  }
  say('kept: ' + r.fail + ' — ' + (held ? 'the declaration the config holds stands' : 'nothing is declared') + ': board identity: unchanged');
  return { decl: held, rewrote: false };
}

// ── which seat a run is for (plan-13117 § 8.5) ────────────────────────────────────────────────────────

/* Steps that act on no seat, or on every seat the account holds (`holder`, `restart`), run in a profile that
 * holds none. */
const SEATLESS_STEPS = ['prereqs', 'artifact', 'issue-file', 'holder', 'restart'];
/* WHICH SEAT A RUN IS FOR (plan-13117 § 8.5), as its table. Reads, and writes nothing; every refusal names what it
 * found. In order:
 *   --seat <id>, or `selftest --config <path>`: that seat of the account, wherever its profile is.
 *   --uninstall with neither: the account's one seat; on an account with several, a refusal listing them.
 *   a token file (the main install, add-site, token-take): its seat_id (a v1 file: --seat-id, else the profile's
 *     seat). A seat the account holds is that seat — its rotation, or its add-site — and the run must target the
 *     profile its hooks are in. A seat it does not hold is a NEW seat, in the target profile, which must hold no
 *     other: one profile, one seat. The ~/.claude profile's seat has the account's first paths, any other
 *     profile's the per-seat ones (§ 8.4), whether or not the account holds a seat yet.
 *   otherwise: the target profile's seat — ~/.claude's is the first seat's table, held or not. */
function resolveSeat(A, a, env) {
  const seats = accountSeats(A);
  const named = namedSeat(A, a.flags, seats);
  if (named) return named;
  const where = profileSeat(A, a.flags, env);
  const byFile = a.flags['token-file'] !== undefined && [null, 'add-site', 'token-take'].includes(a.cmd) ? tokenFileSeat(A, a, seats, where) : null;
  if (byFile) return byFile;
  if (where.first || where.held !== null) return where.table();
  if (a.cmd !== null && SEATLESS_STEPS.includes(a.cmd)) return A;
  refuse(`no seat is installed in the Claude Code profile ${where.profile}: pass --token-file <the token file> to install one there`
    + (seats.length ? `, or name a seat of this account with --seat <seat_id>:\n${seatListing(seats)}\n` : ': ') + 'NOTHING RUN');
}
/* The seat the flags name outright — --seat, `selftest --config`, or the one seat a bare --uninstall can mean — or
 * null when they name none. */
function namedSeat(A, f, seats) {
  const listing_ = () => (seats.length ? seatListing(seats) : '  (none)');
  if (f.seat !== undefined) {
    const s = seats.find((x) => x.id === f.seat);
    if (!s) refuse(`--seat ${f.seat} is not a seat of this account, whose seats are:\n${listing_()}\nNOTHING RUN`);
    return usable(s);
  }
  if (f.config !== undefined) {
    const s = seats.find((x) => x.T && samePath(A.platform, x.T.config, f.config));
    if (!s) refuse(`--config ${f.config} is no seat's config on this account, whose seats are:\n${listing_()}\nNOTHING RUN`);
    return usable(s);
  }
  if (!f.uninstall) return null;
  if (seats.length > 1) refuse(`this account holds several seats: name the one to uninstall with --seat <seat_id>:\n${listing_()}\nNOTHING REMOVED`);
  return seats.length ? usable(seats[0]) : A;
}
/* The target profile and the seat it holds: `{ profile, first, held, table }` — `first` for ~/.claude, `held` the
 * seat_id of its seat or null, `table()` that seat's table (the first seat's paths for ~/.claude, held or not). */
function profileSeat(A, f, env) {
  const profile = profileOf(A, f, env);
  const first = samePath(A.platform, profile, A.profile);
  if (first) return { profile, first, held: exists(A.config) ? configSeatId(A.config) : null, table: () => A };
  const recorded = seatDirs(A).filter((id) => { const r = recordedProfile(seatTable(A, id, '')); return r !== null && samePath(A.platform, r, profile); });
  if (recorded.length > 1) refuse(`several seat directories record the profile ${profile} (${recorded.join(', ')}), and one profile holds one seat: remove the one you did not mean: NOTHING RUN`);
  const held = recorded.length ? recorded[0] : null;
  return { profile, first, held, table: () => seatTable(A, held, profile) };
}
/* The seat a token file names, for the main install, add-site and token-take; null when it names none (a v1 file
 * with no --seat-id, in a profile holding no seat). A seat the account holds is that seat, in its own profile; one
 * it does not hold is a new seat in the target profile, which must hold no other (add-site has no new seat: it
 * falls to the profile's, whose own check names the mismatch). */
function tokenFileSeat(A, a, seats, where) {
  const f = a.flags, parsed = readTokenFile(A, f['token-file']);
  const id = parsed.version === 1 ? (f['seat-id'] || where.held) : parsed.seat_id;
  if (!id) return null;
  const s = seats.find((x) => x.id === id);
  if (s) {
    const T = usable(s);
    if (!samePath(A.platform, T.profile, where.profile)) {
      refuse(`seat ${id} is in the Claude Code profile ${T.profile}, and this run targets ${where.profile}: run it with --claude-config-dir ${T.profile}: NOTHING WRITTEN`);
    }
    return T;
  }
  if (a.cmd === 'add-site') return where.table();
  if (where.held !== null && where.held !== id) {
    refuse(`the token file is for seat ${id}, which this account does not hold, and the Claude Code profile ${where.profile} already holds seat ${where.held}: `
      + 'one Claude Code profile holds one seat — to add this seat beside it, launch its own profile and run there, or pass --claude-config-dir <that profile>: NOTHING WRITTEN');
  }
  if (where.first) return A;
  const T = seatTable(A, id, where.profile), rec = recordedProfile(T);
  if (rec !== null && !samePath(A.platform, rec, where.profile)) {
    refuse(`${T.configDir} records the profile ${rec} for seat ${id}, from a run there that did not finish: finish it from that profile, or remove ${T.configDir}: NOTHING WRITTEN`);
  }
  return T;
}

// ── the token routes: first install, rotation, add-site ────────────────────────────────────────────────

/* The seat's values: from the flags for a v1 file, else from the file (v2 or v3). A flag that disagrees with
 * the file is refused. */
function valuesFrom(ctx, parsed) {
  const f = ctx.a.flags;
  if (parsed.version === 1) {
    if (!f.site || !f['seat-id']) refuse('a v1 token file carries no site and no seat: pass --site <url> and --seat-id <id> with it: NOTHING WRITTEN');
    const url = ingestUrlOf(f.site);
    if (!/^https:\/\//.test(url) || siteKey(url) === null) refuse('--site must be an https:// URL (D1 § 3.5): NOTHING WRITTEN');
    if (!SLUG_SEAT.test(f['seat-id'])) refuse(`--seat-id ${f['seat-id']} is not a seat_id (D1 § 3.1): NOTHING WRITTEN`);
    // A further seat's directory is named for its seat_id, so a v1 file left there names its seat by the directory.
    if (ctx.T.seatId !== null && f['seat-id'] !== ctx.T.seatId) refuse(`--seat-id ${f['seat-id']} is not ${ctx.T.seatId}, the seat this profile holds: NOTHING WRITTEN`);
    return { seat: f['seat-id'], url };
  }
  if (f['seat-id'] && f['seat-id'] !== parsed.seat_id) refuse(`--seat-id ${f['seat-id']} disagrees with the token file's seat_id ${parsed.seat_id}: NOTHING WRITTEN`);
  if (f.site && siteKey(ingestUrlOf(f.site)) !== siteKey(parsed.ingest_url)) refuse('--site disagrees with the token file\'s ingest_url: NOTHING WRITTEN');
  return { seat: parsed.seat_id, url: parsed.ingest_url };
}
function caFileOf(ctx) {
  const ca = ctx.a.flags['ca-file'];
  if (ca === undefined) return undefined;
  if (!path.isAbsolute(ca)) refuse('--ca-file must be an absolute path (D1 § 3.1): NOTHING RUN');
  try { fs.accessSync(ca, fs.constants.R_OK); } catch (e) { refuse(`--ca-file ${ca} is not readable: NOTHING RUN`); }
  return ca;
}
function tokenConfig(ctx, named, values, board) {
  const T = ctx.T;
  step('token-config');
  const parsed = readTokenFile(T, named);
  let s = {};
  try { s = readJson(T.settings); } catch (e) { s = {}; }
  const cur = s.statusLine && typeof s.statusLine.command === 'string' ? s.statusLine.command : '';
  writeConfig({ config: T.config, token: parsed.token, seat: values.seat, url: values.url, spool: T.spool,
    agent: ctx.a.flags['agent-name'] || undefined, wrapped: isReporterCommand(T.platform, T.js, cur) ? undefined : (cur || undefined),
    descriptors: 'full', boardUser: board && board.decl ? board.decl.id : undefined, boardBase: board && board.decl ? board.decl.base : undefined,
    caFile: caFileOf(ctx), siteName: ctx.a.flags['site-name'], platform: T.platform });
}
/* THE ROTATION (D6 § 4.5): `--token-file` with a config present. A v1 file rotates --site-name, `default` when
 * unset; a v2 or v3 file names its site, and its seat_id must be the config's — the identity is the seat alone,
 * so a seat the console moved to another room rotates like any other (card#13117). */
function rotate(ctx) {
  const T = ctx.T, f = ctx.a.flags;
  prereqs(ctx);
  const parsed = readTokenFile(T, f['token-file']);
  const { cfg, sites } = configSites(T);
  let name;
  if (parsed.version === 1) {
    name = f['site-name'] || 'default';
    if (!sites.some((s) => s.name === name)) refuse(`${name} is not a site of this config:\n${listing({ sites })}\npass --site-name: NOTHING WRITTEN`);
  } else {
    const key = siteKey(parsed.ingest_url);
    const hits = sites.filter((s) => typeof s.ingest_url === 'string' && siteKey(s.ingest_url) === key);
    const idOk = parsed.seat_id === cfg.seat_id;
    if (hits.length !== 1 || !idOk || (f['site-name'] && f['site-name'] !== hits[0].name)) {
      refuse(`the token file is for seat ${parsed.seat_id} on ${parsed.ingest_url}, and this seat is ${cfg.seat_id} with:\n${listing({ sites })}\n`
        + (hits.length !== 1 ? 'no configured site matches the file\'s ingest_url: to add it as a new site, run install.js add-site --token-file <path>' : !idOk ? 'the identity differs: this token was issued for another seat' : `--site-name ${f['site-name']} names another site than the file's`)
        + ': NOTHING WRITTEN');
    }
    name = hits[0].name;
  }
  backup(ctx);
  const named = tokenTake(ctx, f['token-file']);
  step('token-config', 'rotation');
  writeConfig({ mode: 'set-token', config: T.config, siteName: name, token: readTokenFile(T, named).token, platform: T.platform });
  configCheck(ctx);
  removeTokenFile(named);
  restart(ctx, `revoke the old token's prefix on site ${name}'s Agent tokens page`);
  say(`install.js: the token of site ${name} is replaced. Revoke the old token's prefix on that site's Agent tokens page now.`);
  return 0;
}
function addSite(ctx) {
  const T = ctx.T, f = ctx.a.flags;
  if (!f['token-file']) refuse('add-site needs --token-file <path>: NOTHING RUN');
  if (!exists(T.config)) refuse(`no config at ${T.config}: install first, then add a site: NOTHING RUN`);
  prereqs(ctx);
  const parsed = readTokenFile(T, f['token-file']);
  const { cfg, sites } = configSites(T);
  let url;
  if (parsed.version === 1) {
    if (!f.site) refuse('a v1 token file carries no site: pass --site <url> with add-site: NOTHING WRITTEN');
    url = ingestUrlOf(f.site);
  } else {
    if (parsed.seat_id !== cfg.seat_id) refuse(`the token file is for seat ${parsed.seat_id}, and this seat is ${cfg.seat_id}: issue the token for this seat: NOTHING WRITTEN`);
    if (f.site && siteKey(ingestUrlOf(f.site)) !== siteKey(parsed.ingest_url)) refuse('--site disagrees with the token file\'s ingest_url: NOTHING WRITTEN');
    url = parsed.ingest_url;
  }
  if (sites.some((s) => typeof s.ingest_url === 'string' && siteKey(s.ingest_url) === siteKey(url))) refuse(`that site is already configured:\n${listing({ sites })}\nto replace its token, run install.js --token-file <path>: NOTHING WRITTEN`);
  let name = f['site-name'];
  if (!name) {
    name = new URL(url).hostname.toLowerCase().split('.')[0].replace(/[^a-z0-9-]/g, '-').slice(0, 32);
    if (!SLUG_INSTALL.test(name) || sites.some((s) => s.name === name)) refuse('no site name could be derived from the URL: pass --site-name <name>: NOTHING WRITTEN');
  }
  const ca = caFileOf(ctx);
  backup(ctx);
  const named = tokenTake(ctx, f['token-file']);
  step('token-config', 'add-site');
  writeConfig({ mode: 'add-site', config: T.config, siteName: name, url, token: readTokenFile(T, named).token, caFile: ca, platform: T.platform });
  configCheck(ctx);
  removeTokenFile(named);
  restart(ctx, `run install.js to check that site ${name} accepts a batch`);
  say(`install.js: site ${name} added; run install.js to check that it accepts a batch`);
  return 0;
}

// ── the main install, and the arguments ────────────────────────────────────────────────────────────────

/* The artifact is the account's, so every other seat's flusher may now run the previous build: each is checked, and
 * restarted on the installed one when it does (plan-13117 § 8.5). A seat whose flusher runs current is left be. */
function restartOtherSeats(ctx) {
  for (const other of accountSeats(ctx.A).filter((x) => x.T && x.T.config !== ctx.T.config)) {
    step('holder', 'seat ' + other.id);
    if (holder(other.T) === 'previous') { restart(Object.assign({}, ctx, { T: other.T }), FINISH_INSTALL); ctx.changed = true; }
  }
}
async function install(ctx) {
  const T = ctx.T, f = ctx.a.flags;
  const hasConfig = exists(T.config);
  if (hasConfig && f['token-file']) return rotate(ctx);
  const tokenFile = f['token-file'] || (!hasConfig && exists(T.tokenFile) ? T.tokenFile : null);
  if (!hasConfig && !tokenFile) refuse(`no config at ${T.config} yet: pass --token-file <where you saved or copied the token file from the Agent tokens page>: NOTHING RUN`);
  prereqs(ctx);
  let fresh = false, boardRewrote = false;
  if (!hasConfig) {
    step('values');
    const values = valuesFrom(ctx, readTokenFile(T, tokenFile));
    say(`seat_id ${values.seat} · ${values.url}`);
    if (T.seatId !== null) profileChecklist(T);
    backup(ctx);
    resolver(ctx);
    identity(ctx);
    const board = await boardIdentity(ctx);
    const named = tokenTake(ctx, tokenFile);
    tokenConfig(ctx, named, values, board);
    configCheck(ctx);
    removeTokenFile(named);
    ctx.changed = true;
    fresh = true;
  } else {
    const { cfg, sites } = configSites(T);
    if (f['seat-id'] && f['seat-id'] !== cfg.seat_id) refuse(`the config is for seat_id ${cfg.seat_id}, not ${f['seat-id']}: NOTHING RUN`);
    if (f.site && !sites.some((s) => typeof s.ingest_url === 'string' && siteKey(s.ingest_url) === siteKey(ingestUrlOf(f.site)))) refuse(`the config's sites do not include ${f.site}:\n${listing({ sites })}\nNOTHING RUN`);
    backup(ctx);
  }
  artifact(ctx);
  resolver(ctx);
  if (!fresh) boardRewrote = (await boardIdentity(ctx)).rewrote;
  if (boardRewrote) ctx.changed = true;
  hooks(ctx);
  todoTools(ctx);
  supervisor(ctx);
  step('holder');
  if (holder(T) === 'previous' || boardRewrote) restart(ctx, FINISH_INSTALL);
  restartOtherSeats(ctx);
  if (!fresh) configCheck(ctx);
  const st = selftest(ctx);
  const h = await health(ctx);
  const a = await arrival(ctx, ARRIVAL_WAIT_S);
  if (ctx.changed) ancestry(ctx);
  let verdict = 0;
  for (const v of [st, h, a]) { if (v === 2) { if (verdict !== 1) verdict = 2; } else if (v !== 0) verdict = 1; }
  say(`install.js: selftest rc=${st} · health rc=${h} · arrival rc=${a}`);
  if (!ctx.changed) dropAttempt(ctx);
  if (verdict === 0) say(ctx.changed ? 'install.js: INSTALLED: the server holds this build current and every site has accepted a batch; the desk is on the site\'s floor' : 'install.js: ALREADY CURRENT: nothing changed, and every check passed');
  else if (verdict === 2) say(`install.js: ${ctx.changed ? 'INSTALLED' : 'UNCHANGED'}, and NOT VERIFIED: a check above could not be measured; its lines say why`);
  else say('install.js: A CHECK FAILED (above): its lines name it, and INSTALL.md § The checks reads each code');
  if (T.platform === 'win32' && verdict !== 1) say('install.js: nothing supervises the flusher on Windows: the desk reads offline while no Claude Code session is open');
  return verdict;
}

const VALUE_FLAGS = ['token-file', 'site', 'seat-id', 'agent-name', 'ca-file', 'site-name', 'out', 'wrap', 'claude-config-dir', 'seat', 'config'];
/* The seats a step that checks or restarts flushers acts on: the one --seat names, else every seat the account
 * holds — the artifact is shared, so an upgrade from one profile can leave any of them on the previous build — or,
 * on an account with none, the run's own table, as before there were several. */
function stepSeats(c) {
  if (c.a.flags.seat !== undefined) return [c.T];
  const all = accountSeats(c.A);
  return all.length ? all.map(usable) : [c.T];
}
/* Several verdicts as one, by the exit rule: any 1 is 1, else any 2 is 2, else 0. */
const worst = (rcs) => (rcs.some((x) => x !== 0 && x !== 2) ? 1 : rcs.includes(2) ? 2 : 0);
const BOOL_FLAGS = ['no-board', 'uninstall', 'paths', 'render-shipping', 'prompt', 'help'];
/* Each step alone, the by-hand fallback (INSTALL.md § By hand). */
const STEPS = {
  prereqs: (c) => { prereqs(c); return 0; },
  backup: (c) => { backup(c); return 0; },
  artifact: (c) => { artifact(c); return 0; },
  resolver: (c) => { resolver(c); return 0; },
  identity: (c) => { identity(c); return 0; },
  'board-identity': async (c) => { await boardIdentity(c); return 0; },
  'token-take': (c) => { if (!c.a.flags['token-file']) refuse('token-take needs --token-file <path>: NOTHING RUN'); readTokenFile(c.T, c.a.flags['token-file']); tokenTake(c, c.a.flags['token-file']); return 0; },
  'token-config': async (c) => {
    if (!exists(c.T.tokenFile)) refuse(`no token file at ${c.T.tokenFile}: run token-take first: NOTHING RUN`);
    const values = valuesFrom(c, readTokenFile(c.T, c.T.tokenFile));
    tokenConfig(c, c.T.tokenFile, values, await boardIdentity(c));
    removeTokenFile(c.T.tokenFile);
    return 0;
  },
  'config-check': (c) => { configCheck(c); return 0; },
  hooks: (c) => { hooks(c); return 0; },
  'todo-tools': (c) => { todoTools(c); return 0; },
  supervisor: (c) => { supervisor(c); return 0; },
  holder: (c) => {
    const seats = stepSeats(c);
    return worst(seats.map((T) => { step('holder', seats.length > 1 ? seatLine(T) : undefined); return holder(T) === 'previous' ? 1 : 0; }));
  },
  restart: (c) => { for (const T of stepSeats(c)) restart(Object.assign({}, c, { T })); return 0; },
  // --seat or --config: that seat; with neither, on an account with several seats, every one in turn.
  selftest: (c) => {
    const seats = c.a.flags.seat === undefined && c.a.flags.config === undefined && accountSeats(c.A).length > 1 ? stepSeats(c) : [c.T];
    return worst(seats.map((T) => selftest(Object.assign({}, c, { T }))));
  },
  health: (c) => health(c),
  arrival: (c) => arrival(c, ARRIVAL_WAIT_S),
  ancestry: (c) => { ancestry(c); return 0; },
  'add-site': (c) => addSite(c),
  'remove-site': (c) => {
    const name = c.a.pos[0];
    if (!name) refuse('remove-site needs the site\'s name: NOTHING WRITTEN');
    step('remove-site');
    writeConfig({ mode: 'remove-site', config: c.T.config, siteName: name, platform: c.T.platform });
    restart(c, `revoke the prefix of site ${name}'s token on that site's Agent tokens page`);
    say(`install.js: site ${name} removed. Revoke its token's prefix on that site's Agent tokens page.`);
    return 0;
  },
  statusline: (c) => { statusline(c); return 0; },
  'set-descriptors': (c) => {
    const v = c.a.pos[0];
    if (!['full', 'paths', 'none'].includes(v)) refuse('set-descriptors takes full, paths or none: NOTHING WRITTEN');
    step('set-descriptors');
    writeConfig({ mode: 'set-descriptors', config: c.T.config, descriptors: v, platform: c.T.platform });
    restart(c);   // the running flusher holds the value it started with; the next one clears a title this value does not send
    say('descriptors = ' + v + ': the hooks and the flusher use it from now on');
    return 0;
  },
  'light-hooks': (c) => lightSwitch(c),
  'issue-file': (c) => issueFile(c),
};
function parseArgs(argv) {
  const flags = {}, pos = [];
  let cmd = null;
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x.startsWith('--')) {
      const k = x.slice(2);
      if (VALUE_FLAGS.includes(k)) { if (i + 1 >= argv.length) refuse(`${x} needs a value: NOTHING RUN`); flags[k] = argv[++i]; }
      else if (BOOL_FLAGS.includes(k)) flags[k] = true;
      else refuse(`unknown argument [${x}]; --help lists them: NOTHING RUN`);
    } else if (cmd === null && pos.length === 0 && Object.prototype.hasOwnProperty.call(STEPS, x)) cmd = x;
    else if (cmd !== null) pos.push(x);
    else refuse(`unknown argument [${x}]; --help lists them: NOTHING RUN`);
  }
  return { flags, pos, cmd };
}
async function main(argv) {
  // Before anything is parsed: an argument that is really the token (D6 § 4.4).
  if (argv.some((x) => TOKEN_SHAPE.test(x))) {
    refuse('an argument looks like a seat token, not a path: NOTHING RUN. That token is now in this shell\'s history and transcript: revoke its prefix on the Agent tokens page and issue another');
  }
  if (argv.includes('--render-shipping')) {
    if (argv.length !== 1) refuse('--render-shipping takes no other argument (its input is one JSON object on stdin): NOTHING RUN');
    let raw = '';
    for await (const d of process.stdin) raw += d;
    let input;
    try { input = JSON.parse(raw); } catch (e) { refuse('--render-shipping: stdin is not one JSON object'); }
    if (!input || typeof input !== 'object' || Array.isArray(input)) refuse('--render-shipping: stdin is not one JSON object');
    process.stdout.write(JSON.stringify(renderShipping(input), null, 2) + '\n');
    return 0;
  }
  const a = parseArgs(argv);
  if (a.flags.help) { process.stdout.write(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 29).map((l) => l.replace(/^ ?\*? ?/, '')).join('\n') + '\n'); return 0; }
  const A = platformTable(process.platform, os.homedir(), process.env);
  const T = resolveSeat(A, a, process.env);
  if (a.flags.paths) { process.stdout.write(JSON.stringify(publicTable(T), null, 2) + '\n'); return 0; }
  // `arrival`'s baseline, read before any step runs: the refusals and accepted batches already on disk are not this run's.
  const ctx = { A, T, a, attempt: null, changed: false, atStart: arrivalBaseline(T) };
  if (a.flags.uninstall) return uninstall(ctx);
  if (a.cmd) return STEPS[a.cmd](ctx);
  return install(ctx);
}

module.exports = {
  ARTIFACT, platformTable, seatTable, cronLine, cronBlock, launchdPlist, hookCommand, lightCommand, parseReporterCommand, samePath, hookMatcher,
  renderShipping, writeConfig, parseTokenFile, parseIssueOutput, siteKey, wireHooks, withoutReporter, checkPreserved,
  setTodoTools, cronReplace, readCrontab, Refusal,
};
/* The reporter's own atomicWrite, re-exported (D6 § 3.1): one primitive, reached from either file. */
Object.defineProperty(module.exports, 'atomicWrite', { enumerable: true, get: () => reporter().atomicWrite });

if (require.main === module) {
  main(process.argv.slice(2)).then((rc) => { process.exitCode = rc || 0; }, (e) => {
    if (e instanceof Refusal) { warn('install.js: ' + e.message); process.exitCode = e.exitCode; return; }
    warn('install.js: ' + (e && e.stack ? e.stack : e));
    process.exitCode = 1;
  });
}
