#!/usr/bin/env node
/* fleet-reporter/install.js — install, re-check, upgrade or uninstall fleet-reporter on a Linux, Windows or
 * macOS seat, without root (card#12571; the design is docs/design/REPORTER-INSTALL.md, D6).
 *
 * ONE FILE, NODE >= 18, NO DEPENDENCIES, AND THE ONLY IMPLEMENTATION. Every step is a function here and a
 * subcommand, `node install.js <step>`, so the by-hand fallback `INSTALL.md` describes and the installer are
 * one code path. No bash block is run: paths come from the platform table, files and modes from `fs`,
 * owner-only on Windows from the ACL helper below, digests from `crypto`, and `crontab`, `launchctl`, `ps`,
 * PowerShell and the reporter itself are spawned by argument array. `INSTALL.md`, beside this file, is the
 * reference for what each step does on each OS and why; this header says how the file is laid out.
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
 * REQUIRING THIS FILE RUNS NOTHING: `main` runs only under the `require.main === module` guard at the end,
 * and the reporter beside it is required lazily, so the render needs no other file. The exports are the
 * reporter acceptance suite's and the version guard's (D6 § 3.3). */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');
const crypto = require('crypto');

/* THE FILES THE `artifact` STEP INSTALLS, relative to this directory. `bin/reporter-version-guard.py` reads
 * the quoted strings between these two markers as its blob population (D6 § 3.3), so a file added here joins
 * it in the PR that adds it. A plain name is the ARTIFACT; a `*` in the last segment is FIXTURES, and the
 * names it matches are the hook set (`hooks`). Exactly one such region; the guard exits 2 otherwise. */
// reporter-version-guard: BEGIN artifact
const ARTIFACT = ['fleet-reporter.js', 'fixtures/hooks/*.json'];
// reporter-version-guard: END artifact

const TOKEN_SHAPE = /mzn_[A-Za-z0-9_-]{43}/;
const TOKEN_SHAPE_G = /mzn_[A-Za-z0-9_-]{43}/g;
const TOKEN_RE = /^mzn_[A-Za-z0-9_-]{43}$/;
/* A v1 token file: the token alone, and an optional line feed (the writer's `FILE_TOKEN`, D6 § 4.2). */
const FILE_TOKEN = /^mzn_[A-Za-z0-9_-]{43}\n?$/;
/* The issue command's token line (`mezzanine:ingest-token:issue`), the writer's `TOKEN` rule. */
const ISSUE_TOKEN_LINE = /^\s*token\s+(mzn_[A-Za-z0-9_-]{43})\s*$/;
const SLUG_INSTALL = /^[a-z0-9][a-z0-9-]{1,31}$/;
const SLUG_SEAT = /^[a-z0-9][a-z0-9-]{1,47}$/;
const AGENT_NAME_RE = /^[a-z0-9-]{1,48}$/;
const INGEST_PATH = '/api/ingest/events';
const LABEL = 'com.pupfuzz.fleet-reporter';
const CRON_BEGIN = '# BEGIN fleet-reporter-flusher';
const CRON_END = '# END fleet-reporter-flusher';
/* The comment line of every seat's block; the file it names is the redirect stub (D6 § 3.4). */
const CRON_COMMENT = '# D1 § 2.3 supervised start, no root: fleet-reporter/INSTALL-LINUX.md in PupFuzz/mezzanine. flock -n makes each start a no-op while one runs.';
const TODO_KEY = 'CLAUDE_CODE_ENABLE_TODO_TOOLS';
const TOKEN_FILE_NAME = 'mezzanine-reporter-token';
/* A seat beyond the ~/.claude profile's keeps its config and its spool in `<dir>/seats/<seat_id>/` under the
 * account's own (plan-13117 § 8.4), and records there, in PROFILE_MARK, the Claude Code profile its hooks are in:
 * the one record that ties a seat to its profile, which `uninstall --seat` and the rotation read. */
const SEATS = 'seats';
const PROFILE_MARK = 'claude-config-dir';
/* The bounded waits, each derived where `INSTALL.md` says: cron's next minute plus margin, and § 7's window. */
const RESTART_WAIT_S = 70;
const ARRIVAL_WAIT_S = 150;
const SYSTEM_SID = 'S-1-5-18';
const ADMINS_SID = 'S-1-5-32-544';

class Refusal extends Error {
  constructor(message, code) { super(message); this.exitCode = code === undefined ? 1 : code; }
}
const refuse = (m, code) => { throw new Refusal(m, code); };

/* Every line this file prints goes through `scrub`: a token-shaped string becomes `<redacted>`. Nothing here
 * prints a token on purpose; this is the boundary that keeps a child's output (the reporter's `selftest`, a
 * `crontab` error) from carrying one either. A prefix (`mzn_` and 8 characters) is not the shape. */
const scrub = (s) => String(s).replace(TOKEN_SHAPE_G, '<redacted>');
const say = (...a) => { process.stdout.write(scrub(a.join(' ')) + '\n'); };
const warn = (...a) => { process.stderr.write(scrub(a.join(' ')) + '\n'); };
/* FLEET_REPORTER_INSTALL_TRACE=1: each step heading and each spawned PowerShell or icacls call reports, on
 * stderr, the milliseconds since the run began and what it ran on (a path, never content) — the diagnostic for a
 * run that stalls where no step prints (card#12571's first windows-latest runs). Inert unless set. */
const TRACE = process.env.FLEET_REPORTER_INSTALL_TRACE === '1', T0 = Date.now();
const trace = (what) => { if (TRACE) warn(`trace +${Date.now() - T0} ms: ${what}`); };
const step = (name, note) => { trace('step ' + name); say(`── step \`${name}\`${note ? ' (' + note + ')' : ''}`); };
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const exists = (p) => { try { fs.lstatSync(p); return true; } catch (e) { return false; } };
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

/* The reporter beside this file — THE CHECKOUT'S, never the artifact already on the seat, which an upgrade is
 * replacing (D6 § 3.1). Lazy, so `--render-shipping` and a bare `require` load nothing else. */
let reporterModule = null;
const reporter = () => reporterModule || (reporterModule = require(path.join(__dirname, 'fleet-reporter.js')));

// ── the platform table ─────────────────────────────────────────────────────────────────────────────────

/* D1 § 2.1's install directory and § 3.1's config path for `platform`, under `home`, and everything the
 * install derives from them. A function of its arguments alone: it reads no `process.platform`, no
 * `process.env` and no `os.homedir()`, so the render can ask it for every platform on any one (D6 § 3.3).
 * `env` carries the two Windows folders when the caller has them (the running install passes its own
 * environment; the render passes nothing and gets the defaults under the profile). */
function platformTable(platform, home, env) {
  env = env || {};
  if (platform === 'win32') {
    const P = path.win32;
    const local = env.LOCALAPPDATA || P.join(home, 'AppData', 'Local');
    const roaming = env.APPDATA || P.join(home, 'AppData', 'Roaming');
    return derive({ platform, P, home, artifactDir: P.join(local, 'fleet-reporter'), configDir: P.join(roaming, 'fleet-reporter'),
      spool: P.join(local, 'fleet-reporter-state'), attempts: P.join(local, 'fleet-reporter-install'),
      supervisor: 'none', ownerOnly: 'acl', flock: null, plist: null });
  }
  if (platform !== 'linux' && platform !== 'darwin') refuse(`this installer supports linux, darwin and win32, not ${platform}: NOTHING RUN`);
  const P = path.posix;
  return derive({ platform, P, home, artifactDir: P.join(home, '.local', 'share', 'fleet-reporter'),
    configDir: P.join(home, '.config', 'fleet-reporter'), spool: P.join(home, '.local', 'state', 'fleet-reporter'),
    attempts: P.join(home, '.local', 'state', 'fleet-reporter-install'),
    supervisor: platform === 'linux' ? 'crontab' : 'launchd', ownerOnly: 'mode',
    flock: platform === 'linux' ? P.join(home, '.local', 'state', 'fleet-reporter-flusher.flock') : null,
    plist: platform === 'darwin' ? P.join(home, 'Library', 'LaunchAgents', LABEL + '.plist') : null });
}
function derive(t) {
  const P = t.P;
  return Object.assign(t, {
    js: P.join(t.artifactDir, 'fleet-reporter.js'), fixtures: P.join(t.artifactDir, 'fixtures', 'hooks'),
    config: P.join(t.configDir, 'config.json'), tokenFile: P.join(t.configDir, TOKEN_FILE_NAME),
    todoMark: P.join(t.configDir, 'todo-tools-set'),
    settings: P.join(t.home, '.claude', 'settings.json'), settingsLocal: P.join(t.home, '.claude', 'settings.local.json'),
    // The account's FIRST seat — the ~/.claude profile's: its hook commands name no config, its supervisor entry
    // carries no selector, and its paths are the ones above (plan-13117 § 8.4's first column).
    seatId: null, profile: P.join(t.home, '.claude'), label: LABEL, configArg: null, profileMark: null,
    seatsConfig: P.join(t.configDir, SEATS), seatsSpool: P.join(t.spool, SEATS),
  });
}
/* The table of the seat `seatId` in the Claude Code profile `profile`, on the account `A` (plan-13117 § 8.4). Every
 * per-seat path is the account's with a `seats/<seat_id>` segment, a suffix or the profile; the artifact, its
 * fixtures and the attempts directory stay the account's, shared by every seat. A function of its arguments alone,
 * like the platform table, so the render can ask it for a seat on any platform. */
function seatTable(A, seatId, profile) {
  const P = A.P;
  const configDir = P.join(A.seatsConfig, seatId);
  const config = P.join(configDir, 'config.json');
  return Object.assign({}, A, {
    // `cc` is the resolver's read of THIS seat's profile; the account table's, cached when the first seat ran, is not.
    cc: undefined,
    seatId, profile, configDir, config, configArg: config,
    tokenFile: P.join(configDir, TOKEN_FILE_NAME), todoMark: P.join(configDir, 'todo-tools-set'), profileMark: P.join(configDir, PROFILE_MARK),
    spool: P.join(A.seatsSpool, seatId),
    settings: P.join(profile, 'settings.json'), settingsLocal: P.join(profile, 'settings.local.json'),
    label: LABEL + '.' + seatId,
    flock: A.flock === null ? null : P.join(P.dirname(A.flock), `fleet-reporter-flusher.${seatId}.flock`),
    plist: A.plist === null ? null : P.join(P.dirname(A.plist), `${LABEL}.${seatId}.plist`),
  });
}
const publicTable = (T) => {
  const o = {};
  for (const k of ['platform', 'home', 'artifactDir', 'js', 'fixtures', 'configDir', 'config', 'tokenFile', 'todoMark', 'spool',
    'attempts', 'settings', 'settingsLocal', 'supervisor', 'ownerOnly', 'flock', 'plist', 'seatId', 'profile', 'label']) o[k] = T[k];
  return o;
};

// ── the start definitions and the hook commands: pure functions of their inputs ────────────────────────

/* The canonical settings command, per OS (D6 § 3.1): `node <abs path> <sub>` on POSIX; on `win32` the path in
 * FORWARD SLASHES and DOUBLE-QUOTED — what the first Windows seat's settings.json holds, and what D1 § 2.1's
 * Windows row says. `sub` is `hook <Hook>` or `statusline`. A seat beyond the account's first names its config
 * after it, `--config <path>`, spelled as the artifact's path is (D1 § 2.1's per-seat rows); `config` null is the
 * first seat, whose command names none. */
function hookCommand(platform, artifactPath, sub, config) {
  if (config) return `${hookCommand(platform, artifactPath, sub)} --config ${platform === 'win32' ? `"${config.split('\\').join('/')}"` : config}`;
  if (platform === 'win32') return `node "${artifactPath.split('\\').join('/')}" ${sub}`;
  return `node ${artifactPath} ${sub}`;
}
/* THE LIGHT STEP (D1 § 2.4, which gives each part's reason): the shell line a hook runs on a seat with light hooks. It
 * puts its payload in the tray and starts no Node process, except with no tray (today's hook runs) and once each
 * K.INBOX_ROUSE_EVERY deliveries waiting (`rouse`). `k` is the reporter's `K`; the paths are held to CRON_SAFE by the
 * caller, so the single quotes hold them. The two limits are set in a subshell, so the flusher a `rouse` starts does
 * not inherit them. A payload that is dropped or cut is still read to its end, by a `cat` nothing else starts, so its
 * writer never meets a closed pipe. SessionStart runs `deliver`, a Node process that makes the tray. */
const LIGHT_MARK = 'fleet-reporter-light';
function lightCommand(k, js, hook, config, tray) {
  const cfg = config ? ` --config '${config}'` : '';
  if (hook === 'SessionStart') return `node ${js} deliver SessionStart${config ? ' --config ' + config : ''}`;
  return `: ${LIGHT_MARK} 1; exec 2>/dev/null; D='${tray}'; [ -O "$D" ] || { node '${js}' hook ${hook}${cfg}; exit 0; }; `
    + `set -C; set -- "$D"/*; `
    + `if [ $# -ge ${k.INBOX_FILES} ] || { [ $# -ge ${k.INBOX_BYTES / k.INBOX_FILE_BYTES} ] && S=$(du -sk "$D") && [ "\${S%%[!0-9]*}" -ge ${k.INBOX_BYTES / 1024} ]; }; `
    + `then printf . >>"$D/.dropped"; cat >/dev/null; exit 0; fi; `
    + `(ulimit -c 0; ulimit -f ${k.INBOX_FILE_BYTES / 512}; exec cat >"$D/${hook}.$$") || cat >/dev/null; `
    + `[ $# -ge ${k.INBOX_ROUSE_EVERY} ] && [ $(($# % ${k.INBOX_ROUSE_EVERY})) -eq 0 ] && node '${js}' rouse${cfg}; exit 0`;
}
/* A settings command split into `node`, the quoted-or-bare path, the rest and the `--config` path (null when it
 * names none), or null; `light` when it is one a seat with light hooks holds. Recognition is by this parse, never by
 * string equality, because `path.join` on win32 yields backslashes. */
function parseReporterCommand(cmd) {
  const text = typeof cmd === 'string' ? cmd.trim() : '';
  const l = new RegExp(`^: ${LIGHT_MARK} .*?\\{ node '([^']+)' hook (\\w+)(?: --config '([^']+)')?;`).exec(text);
  if (l) return { path: l[1], sub: 'hook ' + l[2], config: l[3] === undefined ? null : l[3], light: true };
  const m = /^node\s+(?:"([^"]+)"|(\S+))\s+((?:hook|deliver)\s+(\S+)|statusline)(?:\s+--config\s+(?:"([^"]+)"|(\S+)))?\s*$/.exec(text);
  if (!m) return null;
  return { path: m[1] !== undefined ? m[1] : m[2], sub: m[4] !== undefined ? 'hook ' + m[4] : 'statusline',
    config: m[5] !== undefined ? m[5] : m[6] !== undefined ? m[6] : null, light: m[3].startsWith('deliver') };
}
/* `stop-flusher.js`'s comparison: resolved, and lower-cased on win32. */
function samePath(platform, a, b) {
  if (platform === 'win32') return path.win32.resolve(a).toLowerCase() === path.win32.resolve(b).toLowerCase();
  return path.posix.resolve(a) === path.posix.resolve(b);
}
const isReporterCommand = (platform, js, cmd, sub) => {
  const p = parseReporterCommand(cmd);
  return !!p && samePath(platform, p.path, js) && (sub === undefined || p.sub === sub);
};
const isCanonicalForm = (platform, cmd) => (platform === 'win32'
  ? /^node "[^"\\]+" (hook \S+|statusline)( --config "[^"\\]+")?$/.test(cmd) : /^node \/\S+ (hook \S+|statusline)( --config \/\S+)?$/.test(cmd));
/* Whose a reporter command is, for the seat `T`: 'this' when it names T's config (the first seat: none), 'other'
 * when it is the reporter's for another seat, null when it is not the reporter's. ONE PROFILE HOLDS ONE SEAT
 * (plan-13117 § 8.5): a profile whose settings.json carries another seat's entries is refused by its callers. */
function commandSeat(T, cmd) {
  const p = parseReporterCommand(cmd);
  if (!p || !samePath(T.platform, p.path, T.js)) return null;
  if (T.configArg === null) return p.config === null ? 'this' : 'other';
  return p.config !== null && samePath(T.platform, p.config, T.configArg) ? 'this' : 'other';
}

/* The crontab start line for `inputs` ({ coordConfig, flock, lock, node, js, config }), or null on a platform the
 * crontab does not supervise. A further seat's start selects its config first, by the environment, which is how
 * its flusher drains that seat's spool and no other's (plan-13117 § 8.4, property 1).
 *
 * THE LINE STARTS NO NODE WHILE `lock`, the seat's flusher.lock, WAS TOUCHED IN THE LAST MINUTE. A flusher a hook
 * started does not hold `flock`, so without the test cron would start a node every minute that finds the lock held
 * and exits. The minute lies inside the reporter's K.LOCK_STALE_MS, and a flusher that finds a lock younger than
 * that exits at once: the test skips only starts that would have done nothing, and a dead or hung flusher, whose
 * lock nothing touches, is replaced at the same minute as without it. An absent lock, or a `find` that fails,
 * prints nothing, so the start runs. */
function cronLine(platform, inputs) {
  if (platform !== 'linux') return null;
  const cc = inputs.coordConfig || '';
  return `[ -n "$(find ${inputs.lock} -mmin -1 2>/dev/null)" ] || `
    + `${inputs.config ? 'FLEET_REPORTER_CONFIG=' + inputs.config + ' ' : ''}${cc ? 'COORD_CONFIG=' + cc + ' ' : ''}`
    + `flock -n ${inputs.flock} ${inputs.node} ${inputs.js} flusher >/dev/null 2>&1`;
}
/* The markers of one seat's crontab block: the first seat's are the runbook's, a further seat's carry its id. */
const cronMarks = (seatId) => (seatId ? [`${CRON_BEGIN} ${seatId}`, `${CRON_END} ${seatId}`] : [CRON_BEGIN, CRON_END]);
const cronBlock = (platform, inputs) => {
  const line = cronLine(platform, inputs);
  const [begin, end] = cronMarks(inputs.seatId);
  return line === null ? null : [begin, CRON_COMMENT, `* * * * * ${line}`, `@reboot ${line}`, end];
};
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/* The user launchd agent (D6 § 3.4): `StartInterval 60`, not `KeepAlive`, which relaunches a lock loser every
 * throttle interval; `node` by the path `command -v node` gives (the stable symlink, not a Homebrew Cellar
 * realpath); `COORD_CONFIG` by `EnvironmentVariables` when the resolver finds one. A further seat's agent has its
 * own label and selects its config there too, `FLEET_REPORTER_CONFIG` (plan-13117 § 8.4); the first seat's
 * (`label` and `config` absent) is byte for byte what it was. */
function launchdPlist(inputs) {
  const vars = [];
  if (inputs.coordConfig) vars.push(['COORD_CONFIG', inputs.coordConfig]);
  if (inputs.config) vars.push(['FLEET_REPORTER_CONFIG', inputs.config]);
  const env = vars.length ? '  <key>EnvironmentVariables</key>\n  <dict>\n'
    + vars.map(([k, v]) => `    <key>${k}</key>\n    <string>${xml(v)}</string>\n`).join('') + '  </dict>\n' : '';
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n'
    + '<plist version="1.0">\n<dict>\n'
    + `  <key>Label</key>\n  <string>${inputs.label || LABEL}</string>\n`
    + `  <key>ProgramArguments</key>\n  <array>\n    <string>${xml(inputs.node)}</string>\n    <string>${xml(inputs.js)}</string>\n    <string>flusher</string>\n  </array>\n`
    + '  <key>RunAtLoad</key>\n  <true/>\n  <key>StartInterval</key>\n  <integer>60</integer>\n'
    + env
    + '  <key>StandardOutPath</key>\n  <string>/dev/null</string>\n  <key>StandardErrorPath</key>\n  <string>/dev/null</string>\n'
    + '</dict>\n</plist>\n';
}
/* One hook per fixture; matcher `*` when every captured payload carries `tool_name`, else `""`. */
const hookMatcher = (shapes) => (Array.isArray(shapes) && shapes.every((p) => p && typeof p.tool_name === 'string') ? '*' : '');

/* `--render-shipping`: what a seat installs, for EVERY platform, from one JSON object (D6 § 3.3). The input
 * keys are a CROSS-REV CONTRACT and APPEND-ONLY: unknown keys are ignored, so a head that reads a new key still
 * renders at a base that does not know it — and removing a key takes two PRs (stop reading it, then stop
 * sending it), because a base that still reads it would fail. It spawns nothing and writes nothing.
 * Each platform is rendered twice: `<platform>` for the account's first seat, and `<platform>/seat` for a further
 * seat, RENDER_SEAT in the profile `<home>/.claude-RENDER_SEAT`, so a change to either shape is a difference the
 * version guard reads. */
const RENDER_SEAT = 'second-seat';
function renderShipping(input) {
  const need = (k, type) => {
    if (typeof input[k] !== type && !(type === 'array' && Array.isArray(input[k])) && !(type === 'object' && input[k] && typeof input[k] === 'object')) {
      refuse(`--render-shipping: the input has no ${k} (${type})`);
    }
    return input[k];
  };
  const home = need('home', 'string'), winHome = need('win32_home', 'string'), node = need('node', 'string');
  const cc = typeof input.coord_config === 'string' ? input.coord_config : '';
  const names = need('fixtures', 'array').slice().sort();
  const shapes = input.fixture_shapes && typeof input.fixture_shapes === 'object' ? input.fixture_shapes : {};
  const out = {};
  for (const platform of ['linux', 'darwin', 'win32']) {
    const A = platformTable(platform, platform === 'win32' ? winHome : home, {});
    for (const T of [A, seatTable(A, RENDER_SEAT, A.P.join(A.home, '.claude-' + RENDER_SEAT))]) {
      const hooks = {};
      for (const n of names) hooks[n] = { matcher: hookMatcher(shapes[n] || []), command: hookCommand(platform, T.js, 'hook ' + n, T.configArg) };
      const r = { hooks, statusline: hookCommand(platform, T.js, 'statusline', T.configArg) };
      const inputs = { coordConfig: cc, flock: T.flock, lock: lockPath(T), node, js: T.js, config: T.configArg, seatId: T.seatId, label: T.label };
      if (platform === 'linux') r.crontab_block = cronBlock(platform, inputs).join('\n') + '\n';
      if (platform === 'darwin') r.plist = launchdPlist(inputs);
      out[T.seatId ? platform + '/seat' : platform] = r;
    }
  }
  return out;
}

// ── the token file: one parser, v1, v2 and v3 ──────────────────────────────────────────────────────────

/* THE ONE READER OF A TOKEN FILE'S BYTES (D6 § 4.2). v1 is the token alone with an optional line feed. v3 —
 * what the Seat tokens page saves since card#13117 — is exactly three `<key> <value>` lines, `token`,
 * `ingest_url` and `seat_id`; v2, saved before it, is those three and `install_id`. Each key once, in any
 * order, LF only. Anything else is refused BY NAME: a message names a line number or a key, never content.
 * A v2 file's `install_id` is held to its pattern and then DISCARDED: the identity is `seat_id` alone, so a v2
 * and a v3 file parse to the same shape, `{ version, token, ingest_url, seat_id }`, and nothing downstream can
 * compare a room. Every caller tells the forms apart by `version === 1` alone. */
const V3_KEYS = ['token', 'ingest_url', 'seat_id'];
const V2_KEYS = [...V3_KEYS, 'install_id'];
/* The `<key> <value>` lines of a v2 or v3 file as one object, each key known and given once. */
function tokenFilePairs(text) {
  const lines = (text.endsWith('\n') ? text.slice(0, -1) : text).split('\n');
  const got = {};
  lines.forEach((l, i) => {
    const m = /^([a-z_]+) (\S+)$/.exec(l);
    if (!m) refuse(`the token file's line ${i + 1} is not one "<key> <value>" pair with no other space`);
    if (!V2_KEYS.includes(m[1])) refuse(`the token file's line ${i + 1} carries a key that is not one of ${V2_KEYS.join(', ')}`);
    if (Object.prototype.hasOwnProperty.call(got, m[1])) refuse(`the token file carries ${m[1]} more than once`);
    got[m[1]] = m[2];
  });
  return got;
}
/* Every key a v3 file must carry, and each value's shape. Returns whether the file is v2. */
function checkTokenFileValues(got) {
  for (const k of V3_KEYS) if (!Object.prototype.hasOwnProperty.call(got, k)) refuse(`the token file carries no ${k} line`);
  if (!TOKEN_RE.test(got.token)) refuse('the token file\'s token is not mzn_ and 43 base64url characters');
  let u = null;
  try { u = new URL(got.ingest_url); } catch (e) { u = null; }
  if (!u || !/^https:\/\//.test(got.ingest_url) || u.username || u.password || !got.ingest_url.endsWith(INGEST_PATH)
      || Buffer.byteLength(got.ingest_url) > 256) {
    refuse(`the token file's ingest_url is not an https:// URL of at most 256 B, with no userinfo, ending ${INGEST_PATH}`);
  }
  const v2 = Object.prototype.hasOwnProperty.call(got, 'install_id');
  if (v2 && !SLUG_INSTALL.test(got.install_id)) refuse('the token file\'s install_id fails D1 § 3.1\'s ^[a-z0-9][a-z0-9-]{1,31}$');
  if (!SLUG_SEAT.test(got.seat_id)) refuse('the token file\'s seat_id fails D1 § 3.1\'s ^[a-z0-9][a-z0-9-]{1,47}$');
  return v2;
}
function parseTokenFile(bytes) {
  const text = Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes);
  if (text.includes('\r')) refuse('the token file holds a carriage return (it went through an editor or a terminal on the way)');
  if (FILE_TOKEN.test(text)) return { version: 1, token: text.replace(/\n$/, '') };
  if (text === '' || text === '\n') refuse('the token file is empty');
  const got = tokenFilePairs(text);
  const v2 = checkTokenFileValues(got);
  return { version: v2 ? 2 : 3, token: got.token, ingest_url: got.ingest_url, seat_id: got.seat_id };
}

/* The issue command's output (D6 § 3.1, `issue-file`): EXACTLY ONE line matching the token line rule; every
 * other line echoed with each token-shaped substring `<redacted>`. Zero lines, or two, refuse — the two-line
 * refusal is new with this file (the runbook's writer took the last of several). A refusal carries the echo,
 * so the caller can still show the prefix line the operator revokes by. */
function parseIssueOutput(text) {
  const echoed = [], tokens = [];
  for (const l of String(text).split('\n')) {
    const m = ISSUE_TOKEN_LINE.exec(l);
    if (m) { tokens.push(m[1]); echoed.push('  token       <written to the token file, not shown>'); } else echoed.push(l.replace(TOKEN_SHAPE_G, '<redacted>'));
  }
  if (tokens.length !== 1) {
    const r = new Refusal(tokens.length ? `the issue output holds ${tokens.length} token lines, not one: NOTHING WRITTEN` : 'no token line in the issue output: NOTHING WRITTEN');
    r.echoed = echoed;
    throw r;
  }
  return { token: tokens[0], echoed };
}

/* A site's key for matching a token file's `ingest_url` against the config's (D6 § 4.5): a bare origin gains
 * the ingest path and a trailing `/` is dropped, then the reporter's own `siteKey` (scheme and host
 * lower-cased, userinfo and a default port dropped) — one function of a site's identity, not a second. */
function siteKey(u) {
  let x;
  try { x = new URL(String(u).trim()); } catch (e) { return null; }
  x.pathname = x.pathname === '/' || x.pathname === '' ? INGEST_PATH : x.pathname.replace(/\/+$/, '');
  return reporter().siteKey(x.href);
}
/* `--site`'s value as an ingest URL: an address gains the path, as install.sh did. */
function ingestUrlOf(site) {
  const s = String(site).trim().replace(/\/+$/, '');
  return s.endsWith(INGEST_PATH) ? s : s + INGEST_PATH;
}

// ── the config writer ──────────────────────────────────────────────────────────────────────────────────

const TRANSPORT = ['ingest_url', 'token', 'ca_file', 'proxy_url'];
const SEAT_OPTS = ['seat', 'spool', 'agent', 'wrapped', 'descriptors', 'boardUser', 'boardBase'];
const WRITE_MODES = ['', 'add-site', 'set-token', 'remove-site', 'set-descriptors', 'board', 'wrapped', 'light'];

/* The options every mode is held to before the config is looked at: the mode, the path, `--ca-file`, the board pair,
 * then the descriptors. */
function checkWriteOptions(o, mode) {
  if (!WRITE_MODES.includes(mode)) refuse(`writeConfig: mode must be one of ${WRITE_MODES.filter(Boolean).join(', ')}, or none: NOTHING WRITTEN`);
  if (!o.config) refuse('writeConfig needs the config path: NOTHING WRITTEN');
  if (o.caFile !== undefined && o.caFile !== null && !path.isAbsolute(o.caFile)) refuse('--ca-file must be an absolute path (D1 § 3.1): NOTHING WRITTEN');
  if (['', 'board'].includes(mode)) checkBoardOptions(o);
  if (['', 'set-descriptors'].includes(mode) && o.descriptors !== undefined && !['full', 'paths', 'none'].includes(o.descriptors)) {
    refuse('descriptors must be full, paths or none: NOTHING WRITTEN');
  }
}
function checkBoardOptions(o) {
  if (!o.boardUser !== !o.boardBase) refuse('the board user and the board base are a pair: both or neither: NOTHING WRITTEN');
  if (o.boardUser && !(Number.isInteger(Number(o.boardUser)) && Number(o.boardUser) >= 1 && Number(o.boardUser) <= 4294967295)) {
    refuse('the board user must be a positive integer board user id: NOTHING WRITTEN');
  }
}
const siteOf = (o, name, url, token) => ({ name, ingest_url: url, token, ca_file: o.caFile || null, proxy_url: null });
function freshConfig(o) {
  for (const k of ['seat', 'url', 'spool']) if (!o[k]) refuse(`a fresh config needs ${k}: NOTHING WRITTEN`);
  if (!TOKEN_RE.test(o.token || '')) refuse('the token is not mzn_ and 43 base64url characters: NOTHING WRITTEN');
  if (exists(o.config)) refuse(`${o.config} already exists, and a fresh install writes only a config that does not: NOTHING WRITTEN`);
  return {
    seat_id: o.seat, spool_dir: o.spool,
    wrapped_statusline: o.wrapped || null, protocol_agent_name: o.agent || null,
    descriptors: o.descriptors || 'full', enabled: true,
    ...(o.boardUser ? { board_user_id: Number(o.boardUser), board_api_base: o.boardBase } : {}),
    sites: [siteOf(o, o.siteName || 'default', o.url, o.token)],
  };
}
/* A single-site file's transport keys moved into one entry of `sites`. */
function liftSingleSite(c, o) {
  if ('sites' in c) return;
  const lifted = { name: o.liftName || 'default' };
  for (const k of TRANSPORT) { lifted[k] = k in c ? c[k] : null; delete c[k]; }
  c.sites = [lifted];
}
/* Where `o.siteName` is in the file's `sites`, refused by name when it is not there. */
function siteIndex(c, o) {
  const names = c.sites.map((x) => (x && typeof x.name === 'string' ? x.name : '<unnamed>'));
  const at = names.indexOf(o.siteName);
  if (at < 0) refuse(`${o.siteName} is not a site in ${o.config}, whose sites are: ${names.join(', ')}: NOTHING WRITTEN`);
  return at;
}
/* What each mode but the fresh one changes in the config `c`, which is `sites`-form by then. */
const CHANGES = {
  'add-site': (c, o) => {
    if (!o.siteName) refuse('add-site needs a site name: NOTHING WRITTEN');
    if (!o.url) refuse('add-site needs the site\'s ingest URL: NOTHING WRITTEN');
    if (!TOKEN_RE.test(o.token || '')) refuse('the token is not mzn_ and 43 base64url characters: NOTHING WRITTEN');
    c.sites.push(siteOf(o, o.siteName, o.url, o.token));
  },
  'set-token': (c, o) => {
    for (const k of ['url', 'caFile']) if (o[k] !== undefined) refuse(`${k} is given, and set-token changes one token and nothing else: NOTHING WRITTEN`);
    if (!TOKEN_RE.test(o.token || '')) refuse('the token is not mzn_ and 43 base64url characters: NOTHING WRITTEN');
    c.sites[siteIndex(c, o)].token = o.token;
  },
  'remove-site': (c, o) => {
    const at = siteIndex(c, o);
    if (c.sites.length === 1) refuse('the last site: uninstall instead: NOTHING WRITTEN');
    c.sites.splice(at, 1);
  },
  'set-descriptors': (c, o) => {
    if (o.descriptors === undefined) refuse('set-descriptors needs full, paths or none: NOTHING WRITTEN');
    c.descriptors = o.descriptors;
  },
  board: (c, o) => {
    delete c.board_user_id; delete c.board_api_base;
    if (o.boardUser) { c.board_user_id = Number(o.boardUser); c.board_api_base = o.boardBase; }
  },
  wrapped: (c, o) => { c.wrapped_statusline = o.wrapped || null; },
  light: (c, o) => { if (o.light) c.light_hooks = true; else delete c.light_hooks; },
};
function changedConfig(o, mode) {
  if (['add-site', 'set-token', 'remove-site'].includes(mode)) {
    for (const k of SEAT_OPTS) if (o[k] !== undefined) refuse(`${k} is given, and ${mode} takes the seat's keys from the file: NOTHING WRITTEN`);
  }
  if (!exists(o.config)) refuse(`${mode} changes a config that exists, and ${o.config} does not: NOTHING WRITTEN`);
  let c;
  try { c = JSON.parse(fs.readFileSync(o.config, 'utf8')); } catch (err) { refuse(`cannot read ${o.config} as JSON (${err.code || 'not JSON'}): NOTHING WRITTEN`); }
  if (!c || typeof c !== 'object' || Array.isArray(c)) refuse(`${o.config} is not a JSON object: NOTHING WRITTEN`);
  liftSingleSite(c, o);
  if (!Array.isArray(c.sites)) refuse(`${o.config}'s sites is not an array: NOTHING WRITTEN`);
  CHANGES[mode](c, o);
  return c;
}
/* The result validated, written and reported. */
function commitConfig(o, mode, platform, c) {
  const text = JSON.stringify(c, null, 2) + '\n';
  const errs = reporter().allConfigErrors(reporter().parseConfig(text));
  if (errs.length) { for (const x of errs) warn('config error: ' + x); refuse('the result does not validate: NOTHING WRITTEN'); }
  if (mode === '') ownerOnlyDir(platform, path.dirname(o.config));
  if (!reporter().atomicWrite(o.config, text, { sync: true })) refuse(`could not write ${o.config}: NOTHING WRITTEN`);
  say(`wrote ${o.config} (${permOf(platform, o.config)})` + (['add-site', 'set-token', 'remove-site'].includes(mode) ? ', sites: ' + c.sites.map((x) => x.name).join(', ') : ''));
  if (mode === 'set-token') say('token replaced: ' + o.siteName);
  return { config: c };
}

/* THE CONFIG WRITER — the runbook's `write-config.js` as a function (D6 § 3.1). A fresh install (`mode` '')
 * writes D1 § 3.1's multi-site form with one site, and refuses a config that exists. Every other mode reads
 * the config, lifts a single-site file into `sites` under `liftName` (default `default`), changes one thing,
 * and writes the result. EVERY RESULT is validated with the checkout's `parseConfig` before it reaches the
 * disk, then written by the reporter's `atomicWrite` (a temp file beside the config, fsynced, renamed), so a
 * refused or failed write leaves the config as it was. `add-site` and `set-token` change `sites` and nothing
 * else: a seat key passed with either is refused. It prints the site names and nothing of any value. */
function writeConfig(o) {
  const mode = o.mode || '';
  const platform = o.platform || process.platform;
  checkWriteOptions(o, mode);
  const c = mode === '' ? freshConfig(o) : changedConfig(o, mode);
  return commitConfig(o, mode, platform, c);
}

// ── owner-only: mode bits on POSIX, the ACL on Windows ─────────────────────────────────────────────────

/* Windows' owner-only (card#12335's `acl-only-me.js`, carried in as functions): the owner is this account or
 * Administrators, and every ACE, explicit or inherited, is an Allow for this account, SYSTEM or Administrators.
 * Output names SIDs only, and this account's own as `<me>`. PowerShell 5.1 given a PowerShell 7 PSModulePath
 * can fail to load its own modules, so the child gets none; the script goes as -EncodedCommand, and every path
 * reaches it through the environment, never its text. */
function powershell(script, extra) {
  const env = Object.assign({}, process.env, extra || {});
  for (const k of Object.keys(env)) if (k.toUpperCase() === 'PSMODULEPATH') delete env[k];
  const enc = Buffer.from("$ErrorActionPreference = 'Stop'\n" + script, 'utf16le').toString('base64');
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const on = (extra && (extra.FR_ACL_PATH || extra.FR_PID || extra.FR_SID)) || 'this account';
  trace('powershell start, on ' + on);
  try {
    return cp.execFileSync(exe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc],
      { env, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } finally { trace('powershell end, on ' + on); }
}
let mySid = null;
const sid = () => mySid || (mySid = powershell('[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value').trim());
const who = (s) => (s === sid() ? '<me>' : s);
function aclCheck(paths) {
  const lines = [], foreign = [], foreignSids = [];
  let ok = true;
  const bad = (p, why) => { ok = false; lines.push(p + ': NOT owner-only: ' + why); };
  // The type checks first, in node; then ONE PowerShell process reads every remaining path's ACL — a PowerShell
  // start costs seconds (23 s each on windows-latest, measured by the trace, card#12571), so never one per path.
  const todo = [];
  for (const p of paths) {
    let st;
    try { st = fs.lstatSync(p); } catch (e) { bad(p, 'cannot read it (' + e.code + ')'); continue; }
    if (st.isSymbolicLink()) { bad(p, 'a symbolic link or junction'); continue; }
    if (!st.isFile() && !st.isDirectory()) { bad(p, 'neither a regular file nor a directory'); continue; }
    todo.push(p);
  }
  if (!todo.length) return { ok, lines, foreign, foreignSids };
  let out;
  try {
    out = powershell("foreach ($p in $env:FR_ACL_PATHS.Split('|')) {\n"
      + "'path ' + $p\n"
      + "'reparse ' + [bool]((Get-Item -LiteralPath $p -Force).Attributes -band [System.IO.FileAttributes]::ReparsePoint)\n"
      + '$a = Get-Acl -LiteralPath $p\n'
      + "'owner ' + $a.GetOwner([System.Security.Principal.SecurityIdentifier]).Value\n"
      + "foreach ($r in $a.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier])) { 'ace ' + $r.IdentityReference.Value + ' ' + $r.AccessControlType + ' ' + $r.IsInherited }\n"
      + '}', { FR_ACL_PATH: todo[0], FR_ACL_PATHS: todo.map((x) => path.win32.normalize(x)).join('|') });
  } catch (e) {
    for (const p of todo) bad(p, 'its ACL could not be read (PowerShell exited ' + e.status + ')');
    return { ok, lines, foreign, foreignSids };
  }
  const blocks = [];
  for (const l of out.split(/\r?\n/).filter(Boolean)) {
    if (l.startsWith('path ')) blocks.push([]); else if (blocks.length) blocks[blocks.length - 1].push(l);
  }
  todo.forEach((p, i) => {
    const rows = blocks[i] || [];
    const owner = (rows.find((l) => l.startsWith('owner ')) || 'owner ?').slice(6);
    const aces = rows.filter((l) => l.startsWith('ace ')).map((l) => l.split(' '));
    if (!rows.includes('reparse False')) { bad(p, rows.length ? 'a reparse point' : 'its ACL was not read'); return; }
    if (owner !== sid() && owner !== ADMINS_SID) { bad(p, 'owned by ' + who(owner)); return; }
    const f = aces.filter(([, s, type]) => type !== 'Allow' || ![sid(), SYSTEM_SID, ADMINS_SID].includes(s));
    if (f.length) {
      for (const [, s, type, inh] of f) { foreign.push(type + ' ' + who(s) + (inh === 'True' ? ' (inherited)' : '')); foreignSids.push(s); }
      bad(p, f.map(([, s, type, inh]) => type + ' ' + who(s) + (inh === 'True' ? ' (inherited)' : '')).join(', '));
      return;
    }
    lines.push(p + ': ACL owner-only (owner ' + who(owner) + '; ' + aces.length + ' ACEs)');
  });
  return { ok, lines, foreign, foreignSids };
}
/* Removes the directory's inherited rules and grants full control to this account, SYSTEM and Administrators,
 * inherited by everything made inside it afterwards. */
function aclPrep(dir) {
  const icacls = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'icacls.exe');
  const run = (...a) => { trace('icacls ' + a[0] + ' on ' + dir); cp.execFileSync(icacls, [path.win32.normalize(dir), ...a], { windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] }); trace('icacls done'); };
  run('/inheritance:r', '/grant:r', '*' + sid() + ':(OI)(CI)F', '*' + SYSTEM_SID + ':(OI)(CI)F', '*' + ADMINS_SID + ':(OI)(CI)F');
  // `/grant:r` replaces the grants of the SIDs it names and `/inheritance:r` drops inherited ACEs, so an EXPLICIT
  // ACE for any other SID survives both — windows-latest gives a new directory one for OWNER RIGHTS (S-1-3-4).
  // Each is removed by SID, grant and deny alike, so the directory holds the three grants above and nothing else.
  for (const s of new Set(aclCheck([dir]).foreignSids)) run('/remove', '*' + s);
}
/* Whether this account's profile roams (W1's check, card#12335): %APPDATA%, the config's home, is copied to a
 * profile server at logoff on a roaming profile. FLEET_REPORTER_INSTALL_ASSUME_ROAMING=1 forces the answer
 * `true` — the suite's seam for R-win-4; it can only make the installer refuse, never make it proceed. */
function roaming() {
  if (process.env.FLEET_REPORTER_INSTALL_ASSUME_ROAMING === '1') return true;
  const v = powershell("(Get-CimInstance Win32_UserProfile -Filter (\"SID='\" + $env:FR_SID + \"'\")).RoamingConfigured", { FR_SID: sid() }).trim();
  if (v !== 'True' && v !== 'False') refuse(`the profile's RoamingConfigured read [${v}]: NOT MEASURED, NOTHING WRITTEN`);
  return v === 'True';
}
function ownerOnlyDir(platform, dir) {
  if (platform === 'win32') {
    fs.mkdirSync(dir, { recursive: true });
    // A symbolic link or junction is refused BEFORE icacls runs, so its target is never re-ACL'd (review S5);
    // node's lstat reports a junction as a symbolic link on Windows.
    const st = fs.lstatSync(dir);
    if (st.isSymbolicLink() || !st.isDirectory()) refuse(`${dir} is a symbolic link, a junction or no directory: it is never re-ACL'd: NOTHING WRITTEN`);
    if (!aclCheck([dir]).ok) aclPrep(dir);
    const r = aclCheck([dir]);
    if (!r.ok) { for (const l of r.lines) warn(l); refuse(`${dir} could not be made owner-only: NOTHING WRITTEN`); }
    return;
  }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(dir);
  if (!st.isDirectory() || st.uid !== process.getuid()) refuse(`${dir} is not a directory this account owns: NOTHING WRITTEN`);
  if ((st.mode & 0o777) !== 0o700) fs.chmodSync(dir, 0o700);
}
function permOf(platform, f) {
  if (platform !== 'win32') return 'mode ' + (fs.statSync(f).mode & 0o777).toString(8);
  const r = aclCheck([path.dirname(f), f]);
  if (!r.ok) { for (const l of r.lines) warn(l); refuse(`${f} was written and is NOT owner-only: delete it, and treat its token as exposed`); }
  return 'ACL: owner-only';
}

// ── small readers ──────────────────────────────────────────────────────────────────────────────────────

/* `command -v <name>`: the first match on PATH (PATHEXT on Windows), or null. */
function which(name) {
  const exts = process.platform === 'win32' ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';').concat(['']) : [''];
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    if (!d) continue;
    for (const x of exts) {
      const f = path.join(d, name + x);
      try { if (fs.statSync(f).isFile()) return f; } catch (e) { /* not here */ }
    }
  }
  return null;
}
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const versionOf = (js) => { const m = /^const REPORTER_VERSION = '([^']*)';$/m.exec(fs.readFileSync(js, 'utf8')); return m ? m[1] : null; };

/* COORD_CONFIG as the seat's sessions see it: settings.json, then settings.local.json, the last that sets it
 * winning (Claude Code's settings precedence). Empty when none sets it. */
function coordConfig(T) {
  let v = '';
  for (const f of [T.settings, T.settingsLocal]) {
    let s;
    try { s = readJson(f); } catch (e) { if (e.code === 'ENOENT') continue; refuse(`cannot read ${f} as JSON: NOTHING WRITTEN`); }
    if (s && s.env && typeof s.env.COORD_CONFIG === 'string') v = s.env.COORD_CONFIG;
  }
  return v;
}

// ── the crontab (Linux) ────────────────────────────────────────────────────────────────────────────────

/* CARD#12334'S READ PREDICATE (D6 § 3.4): `crontab -l` exiting 1 with stderr matching `^no crontab for ` is
 * the EMPTY crontab; any other non-zero exit, or a 1 with other stderr, is a READ FAILURE and the caller
 * refuses — never writes. `spawnSync` reports status 1 for both, so the stderr test is the whole distinction:
 * a port that read status alone would install a crontab holding the reporter's block and nothing else. */
function readCrontab() {
  const r = cp.spawnSync('crontab', ['-l'], { encoding: 'utf8' });
  if (r.error) refuse(`crontab could not be run (${r.error.code}): NOTHING WRITTEN`);
  if (r.status === 0) return { text: r.stdout, none: false };
  if (r.status === 1 && /^no crontab for /m.test(r.stderr || '')) return { text: '', none: true };
  refuse(`crontab -l failed (exit ${r.status}${r.stderr ? ': ' + r.stderr.trim() : ''}); a crontab this step cannot read is never rewritten: NOTHING WRITTEN`);
}
/* The crontab with the seat `seatId`'s fleet-reporter-flusher blocks removed (`block` null) or replaced by `block`,
 * IN PLACE: the block takes the first old one's position, and goes last only when there was none. Every other
 * line — another seat's block included — keeps its bytes and its order, so adding, re-checking or removing one
 * seat leaves every other seat's entry byte-identical (plan-13117 § 8.4, property 2). A seat's markers are matched
 * whole, so the first seat's never match a further seat's. Refuses a crontab whose BEGIN and END markers for this
 * seat do not pair, which would otherwise take everything after an unterminated BEGIN with it. */
function cronReplace(text, block, seatId) {
  const [begin, end] = cronMarks(seatId || null);
  const lines = text === '' ? [] : text.replace(/\n$/, '').split('\n');
  const b = lines.filter((l) => l === begin).length, e = lines.filter((l) => l === end).length;
  if (b !== e) refuse(`the crontab's "${begin}" and "${end}" markers do not pair (${b}/${e}): NOTHING WRITTEN`);
  const out = [];
  let inside = false, placed = false;
  for (const l of lines) {
    if (!inside && l === begin) {
      inside = true;
      if (block && !placed) { out.push(...block); placed = true; }
      continue;
    }
    if (inside) { if (l === end) inside = false; continue; }
    out.push(l);
  }
  if (block && !placed) out.push(...block);
  return out.length ? out.join('\n') + '\n' : '';
}
function installCrontab(ctx, text) {
  const f = path.join(attemptDir(ctx), 'crontab.new');
  fs.writeFileSync(f, text, { mode: 0o600 });
  const r = cp.spawnSync('crontab', [f], { encoding: 'utf8' });
  if (r.status !== 0) refuse(`crontab refused the new crontab (exit ${r.status}${r.stderr ? ': ' + r.stderr.trim() : ''})`);
  const back = readCrontab();
  if (back.text !== text) refuse('the installed crontab reads back different from the one written: check it with crontab -l');
  say('installed: ' + crypto.createHash('md5').update(text).digest('hex'));
}

// ── launchd (macOS) ────────────────────────────────────────────────────────────────────────────────────

const launchctl = (...args) => cp.spawnSync('launchctl', args, { encoding: 'utf8' });
const guiDomain = () => `gui/${process.getuid()}`;
const launchdPid = (T) => {
  const r = launchctl('print', `${guiDomain()}/${T.label}`);
  if (r.status !== 0) return null;
  const m = /^\s*pid = (\d+)\s*$/m.exec(r.stdout || '');
  return m ? Number(m[1]) : null;
};

// ── the flusher: lock, stop, holder, start ─────────────────────────────────────────────────────────────

const lockPath = (T) => T.P.join(T.spool, 'flusher.lock');
const readLock = (T) => { try { return JSON.parse(fs.readFileSync(lockPath(T), 'utf8')); } catch (e) { return null; } };
/* Whether `pid` is a running process — a zombie (Linux state Z) is not. */
const alive = (pid) => {
  try { process.kill(pid, 0); } catch (e) { if (e.code !== 'EPERM') return false; }
  if (process.platform === 'linux') { try { return !/^\S+ \(.*\) Z /s.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch (e) { return false; } }
  return true;
};
/* When process `pid` began, in ms since the epoch, or null when nothing can be read: field 22 of /proc/<pid>/stat
 * from /proc/stat's btime on Linux; `ps -o etime=` (elapsed time, locale-free) under LC_ALL=C on macOS; the CIM
 * `CreationDate` on Windows. */
function processStartMs(T, pid) {
  try {
    if (T.platform === 'linux') {
      const ticks = reporter().procStartTicks(pid);
      if (ticks === null) return null;
      const btime = Number(/^btime (\d+)$/m.exec(fs.readFileSync('/proc/stat', 'utf8'))[1]);
      const hz = Number(cp.execFileSync('getconf', ['CLK_TCK']).toString().trim());
      const ms = (btime + ticks / hz) * 1000;
      return Number.isFinite(ms) ? ms : null;
    }
    if (T.platform === 'darwin') {
      const r = cp.spawnSync('ps', ['-o', 'etime=', '-p', String(pid)], { encoding: 'utf8', env: Object.assign({}, process.env, { LC_ALL: 'C' }) });
      const m = r.status === 0 ? /^\s*(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s*$/.exec(r.stdout) : null;
      if (!m) return null;
      const secs = (Number(m[1] || 0) * 86400) + (Number(m[2] || 0) * 3600) + (Number(m[3]) * 60) + Number(m[4]);
      return Date.now() - secs * 1000;
    }
    const out = powershell("$p = Get-CimInstance Win32_Process -Filter ('ProcessId=' + [int]$env:FR_PID)\n"
      + "if ($null -eq $p) { 'gone' } else { $p.CreationDate.ToUniversalTime().ToString('o') }", { FR_PID: String(pid) }).trim();
    const ms = out === 'gone' ? NaN : Date.parse(out);
    return Number.isFinite(ms) ? ms : null;
  } catch (e) { return null; }
}
/* How much LATER than its true start a process's start time can read, the one tolerance of the stale-lock test
 * below. The largest misread measured is 2.1 s (/proc/stat's whole-second btime against the wall clock, the
 * sandbox, card#12180 and card#12571); macOS's `etime` is whole seconds, so up to 1 s; Windows' CreationDate is
 * exact. 2.5 s covers the largest with a margin. A flusher that crashed within this window of its own start and
 * whose pid was reused at once is the one case it can misread, as live — the fail-closed direction. */
const START_SLACK_MS = 2500;
/* THE ONE TEST of whether `flusher.lock` names a running flusher, shared by every reader — the holder check, the
 * stop, the restart's wait, the Windows start's wait and the ancestry report (card#12571 review rounds 1 and 2).
 * The lock is written by the flusher itself, with its pid and its own `started_at`, so the flusher is identified
 * by TIME and never by a path's spelling: a pid reused by another process is precisely a live process that began
 * AFTER the lock's started_at (the flusher's process began before it wrote the lock). So:
 *   live   ⇔ the pid is alive AND it began no later than started_at + START_SLACK_MS;
 *   stale  ⇔ the pid is dead, OR it began after that — its flusher died and the pid is another process's, which
 *            names no flusher: nothing is signalled and nothing is refused, and the reporter's `acquireLock` takes
 *            the lock over once it is K.LOCK_STALE_MS old;
 *   unknown ⇔ the pid is alive and the lock's started_at, or the process's start, cannot be read: REFUSED, loudly,
 *            because a flusher cannot then be told from a reused pid (fail closed, never open).
 * On LINUX, a lock carrying `start_ticks` — the flusher's own /proc start in clock ticks since boot, written since
 * 0.6.0 — is judged by that instead, exactly: live ⇔ the pid's field 22 equals it. The time test reads the start as
 * btime + ticks, i.e. the wall clock now minus the process's age, so a forward wall-clock STEP larger than the
 * slack after the flusher began (an NTP step after a wrong-RTC boot, a VM restore) would read a live flusher as
 * stale; the ticks cannot move (review round 3).
 * Comparing the command line's path was the test before round 2: a hook-respawned flusher runs `__filename`, the
 * REALPATH, so under a symlinked or junctioned home a live flusher read as stale. Returns { held, live, why }. */
function lockHolder(T) {
  const held = readLock(T);
  if (!held || !Number.isInteger(held.pid)) return { held: null, live: false, why: 'no readable flusher.lock' };
  const pid = held.pid;
  const stale = (what) => ({ held, live: false, why: `flusher.lock names pid ${pid}, ${what}: the lock is stale` });
  if (!alive(pid)) return stale('which is not running');
  if (T.platform === 'linux' && held.start_ticks !== undefined) return lockHolderByTicks(T, held, stale);
  // Otherwise — macOS, Windows, and a Linux lock a pre-0.6.0 flusher wrote — the lock's started_at against the
  // process's start, within START_SLACK_MS.
  const startedAt = Date.parse(held.started_at), began = processStartMs(T, pid);
  if (!Number.isFinite(startedAt) || began === null) {
    if (!alive(pid)) return stale('which is not running');
    refuse(`flusher.lock names live pid ${pid} with ${Number.isFinite(startedAt) ? 'a process start this step cannot read' : 'no usable started_at'}, so a flusher cannot be told from a reused pid: check pid ${pid} yourself, stop it if it is the reporter's flusher, delete ${lockPath(T)}, and run again: NOTHING SENT`);
  }
  if (began > startedAt + START_SLACK_MS) return stale(`which began ${new Date(began).toISOString()}, after the lock's started_at ${held.started_at}, so it is a reused pid`);
  return { held, live: true };
}
/* Linux, a lock that carries the flusher's own start ticks: the kernel's counter on both sides, so it must match
 * EXACTLY, with no slack, and no wall-clock step can move either side. `stale` is `lockHolder`'s answer for a lock
 * that names no flusher. */
function lockHolderByTicks(T, held, stale) {
  const pid = held.pid;
  const ticks = reporter().procStartTicks(pid);
  if (!Number.isSafeInteger(held.start_ticks) || ticks === null) {
    if (!alive(pid)) return stale('which is not running');
    refuse(`flusher.lock names live pid ${pid} with ${ticks === null ? 'a /proc start this step cannot read' : 'a start_ticks that is not a whole number'}, so a flusher cannot be told from a reused pid: check pid ${pid} yourself, stop it if it is the reporter's flusher, delete ${lockPath(T)}, and run again: NOTHING SENT`);
  }
  if (ticks !== held.start_ticks) return stale(`which began at tick ${ticks} since boot, not the lock's ${held.start_ticks}, so it is a reused pid`);
  return { held, live: true };
}
/* The bound a stop waits, derived from the installed artifact's own constants (the runbook's derivation). */
function stopBoundMs(T) {
  const src = fs.readFileSync(T.js, 'utf8');
  const num = (re, what) => { const m = re.exec(src); if (!m) refuse(`cannot read ${what} from ${T.js}: no bound, NOTHING SENT`); return Number(m[1]); };
  return num(/\bFLUSH_MS:\s*(\d+)/, 'K.FLUSH_MS') + num(/\bREQUEST_MS:\s*(\d+)/, 'K.REQUEST_MS')
    * (1 + 2 * num(/for \(let round = 0; round < (\d+);/, "laneDrain's round cap"));
}
/* Stop the flusher `flusher.lock` names, by pid, only when that pid runs this artifact's `flusher`. Returns
 * the pid it stopped, or null when none ran. */
function stopFlusher(T) {
  const h = lockHolder(T);
  if (!h.live) { say(`${h.why}: no flusher to stop, nothing signalled`); return null; }
  const held = h.held, pid = held.pid;
  const bound = stopBoundMs(T);
  // On Windows process.kill terminates outright; D1 § 2.3 absorbs that (state is saved by temp file and rename).
  process.kill(pid, T.platform === 'win32' ? undefined : 'SIGTERM');
  const t0 = Date.now();
  while (alive(pid)) {
    if (Date.now() - t0 > bound) refuse(`flusher pid ${pid} still running ${bound / 1000} s after it was told to stop, past K.FLUSH_MS + K.REQUEST_MS x (1 + 2 x laneDrain rounds): NOT STOPPED`);
    sleepSync(250);
  }
  say(`flusher pid ${pid} exited ${Math.round((Date.now() - t0) / 1000)} s after ${T.platform === 'win32' ? 'it was terminated' : 'SIGTERM'}`);
  if (T.platform === 'win32') {
    const now = readLock(T);
    if (now && now.pid === pid && now.started_at === held.started_at) { fs.unlinkSync(lockPath(T)); say(`removed flusher.lock naming pid ${pid}`); }
  }
  return pid;
}
/* Whether the flusher that wrote the lock `held` runs the INSTALLED artifact (card#12476). The artifact's install
 * instant is its mtime, which `artifact` stamps AFTER the rename that installs it, as a whole millisecond.
 * A lock whose artifact writes the begin key (the reporter's exported `LOCK_BEGAN_AT_KEY`, 0.6.2 on) is judged by
 * it: the instant the holder's PROCESS BEGAN, before node read the script. Began STRICTLY after the install instant
 * ⇒ began after the rename ⇒ read the installed file: a defined order, with no tolerance. Anything else is the
 * previous build, so the restart it owes is the safe direction — a lock with no begin key under an artifact that
 * writes one included, since its writer is an older build. The lock's `started_at` is taken AFTER the read, so a
 * flusher that read the previous artifact a moment before the install, and took the lock after it, read as current
 * under it (reproduced with the read held across the install). An installed artifact that exports no key (a seat
 * rotated or restarted by this installer over an artifact before 0.6.2) is judged by `started_at`, the rule its own
 * flusher can answer. Linux's `/proc/<pid>/stat` start was the source before card#12571 and cannot order a start
 * against an artifact written a second earlier: `/proc/stat`'s `btime` is whole seconds and drifts from the wall
 * clock (0.6–2.1 s early, measured on the sandbox and on ubuntu-latest). Returns { current, beganMs, builtMs, by }. */
function holderRuns(T, held) {
  const builtMs = Math.round(fs.statSync(T.js).mtimeMs);
  let key;
  try { key = require(T.js).LOCK_BEGAN_AT_KEY; } catch (e) { key = undefined; }
  const by = typeof key === 'string' ? key : 'started_at';
  const t = Date.parse(held[by]);
  const beganMs = Number.isFinite(t) ? t : -Infinity;
  return { current: by === 'started_at' ? beganMs >= builtMs : beganMs > builtMs, beganMs, builtMs, by };
}
/* Whether the RUNNING flusher runs the installed build: 'current', 'previous' (it began before the artifact was
 * installed — the restart is owed), or 'none' (no live flusher holds the lock: its next start runs the installed
 * build, so nothing is owed). Read-only. */
function holder(T) {
  const h = lockHolder(T), held = h.held;
  if (!h.live) {
    say(`no live flusher holds the lock (${h.why}): its next start runs the installed artifact`);
    return 'none';
  }
  const r = holderRuns(T, held), at = (ms) => new Date(ms).toISOString();
  if (!r.current) {
    say(Number.isFinite(r.beganMs)
      ? `FAIL: the lock holder started ${at(r.beganMs)}, before the artifact was installed at ${at(r.builtMs)}: it runs the previous build`
      : `FAIL: the lock holder's flusher.lock carries no usable ${r.by}, which the installed artifact's flusher writes: it runs the previous build`);
    return 'previous';
  }
  say(`PASS: the lock holder runs the artifact installed at ${at(r.builtMs)} (pid ${held.pid}, started ${at(r.beganMs)})`);
  return 'current';
}
/* The Windows start (D6 § 3.4): one `node <artifact> flusher`, UNCONDITIONALLY, through the reporter's own spawn
 * (`spawnFlusher`, D1 P-7), so the installer's flusher runs in the user's home and not in the folder the installer
 * was run from, which it would otherwise hold for its whole life (card#12471). The flusher's `acquireLock` makes a
 * loser exit 0 at once, so this file holds no copy of the respawn's lock logic. Then a wait, bounded by the
 * artifact's K.LOCK_STALE_MS, for a lock naming a live pid. */
function startFlusherWin32(ctx) {
  const T = ctx.T;
  const env = Object.assign({}, process.env);
  const cc = resolver(ctx, true);
  if (cc) env.COORD_CONFIG = cc; else delete env.COORD_CONFIG;
  if (T.configArg) env.FLEET_REPORTER_CONFIG = T.configArg;
  const child = reporter().spawnFlusher(T.js, env);
  const bound = require(T.js).K.LOCK_STALE_MS, t0 = Date.now();
  for (;;) {
    const h = lockHolder(T);
    if (h.live) {
      say(h.held.pid === child.pid ? `flusher started pid ${h.held.pid}` : `flusher already running pid ${h.held.pid}`);
      return h.held.pid;
    }
    if (Date.now() - t0 > bound) refuse(`NO FLUSHER: no lock naming a live flusher of this artifact ${Math.round(bound / 1000)} s after the start`);
    sleepSync(250);
  }
}
/* Stop the running flusher and have the OS's start run the installed build, then check it does (U6). */
function restart(ctx) {
  const T = ctx.T;
  step('restart', 'stops the flusher, then waits for its next start on the installed build');
  const old = stopFlusher(T);
  if (T.platform === 'darwin') {
    const r = launchctl('kickstart', '-k', `${guiDomain()}/${T.label}`);
    if (r.status !== 0) refuse(`launchctl kickstart -k ${guiDomain()}/${T.label} failed (exit ${r.status})`);
    say(`launchctl kickstart -k ${guiDomain()}/${T.label}`);
  } else if (T.platform === 'win32') {
    startFlusherWin32(ctx);
  }
  const waitS = T.platform === 'linux' ? RESTART_WAIT_S : Math.ceil(reporter().K.LOCK_STALE_MS / 1000);
  const t0 = Date.now();
  // A start that began before the stop — a hook's, or cron's minute, launched before the artifact was replaced
  // and not yet holding the lock when the stop looked — takes the lock afterwards running the PREVIOUS build. So
  // the wait is for a holder on the installed build, and an older one found in the window is stopped again.
  for (;;) {
    const h = lockHolder(T), l = h.held;
    if (h.live && l.pid !== old) {
      if (holderRuns(T, l).current) break;
      say(`pid ${l.pid} took the lock running the previous build (it started before the artifact was installed): stopping it too`);
      stopFlusher(T);
      if (T.platform === 'darwin') launchctl('kickstart', '-k', `${guiDomain()}/${T.label}`);
      else if (T.platform === 'win32') startFlusherWin32(ctx);
    }
    if (Date.now() - t0 > waitS * 1000) refuse(`no flusher on the installed build holds the lock ${waitS} s after the stop: run install.js again`);
    sleepSync(500);
  }
  if (holder(T) !== 'current') refuse('the flusher does not yet run the new build (above): run install.js again');
  ctx.changed = true;
}

// ── settings.json: the hooks, the to-do tools key, the statusLine ──────────────────────────────────────

/* The hook set, derived from the INSTALLED artifact's fixtures: one hook per file (D1 § 2.1). `PermissionRequest` is not
 * in it: while a hook is registered for it, Claude Code asks for permission on a seat set to run without prompts. */
function hookSet(T) {
  let names;
  try { names = fs.readdirSync(T.fixtures).filter((f) => f.endsWith('.json')).sort(); } catch (e) { refuse(`no fixtures at ${T.fixtures}: install the artifact first: NOTHING WRITTEN`); }
  return names.map((f) => ({ hook: f.slice(0, -5), matcher: hookMatcher(readJson(path.join(T.fixtures, f)).shapes) }));
}
function readSettings(T) {
  let s;
  try { s = readJson(T.settings); } catch (e) { refuse(`cannot read ${T.settings} as JSON (${e.code || 'not JSON'}): NOTHING WRITTEN`); }
  // Claude Code's settings file is one JSON object; an array, a string, a number or `null` is not one to merge into.
  if (!s || typeof s !== 'object' || Array.isArray(s)) refuse(`${T.settings} is not a JSON object (it holds ${Array.isArray(s) ? 'an array' : s === null ? 'null' : typeof s}): NOTHING WRITTEN`);
  return s;
}
/* ONE PROFILE HOLDS ONE SEAT (plan-13117 § 8.5). A reporter command for ANOTHER seat anywhere in a profile's
 * settings — a hook, or the statusLine, which a settings.json copied from the first profile carries — reports this
 * profile's sessions as that seat, so it is refused by name. `seat` is `{ platform, js, configArg }`. */
function refuseOtherSeat(settings, seat, file) {
  const found = commandsIn(settings).filter(([, cmd]) => commandSeat(seat, cmd) === 'other').map(([where, cmd]) => {
    const p = parseReporterCommand(cmd);
    return `${where} runs the reporter for ${p.config === null ? 'the account\'s first seat (no --config)' : 'the seat whose config is ' + p.config}`;
  });
  if (found.length) {
    refuse(`${file}: ${found.join('; ')}: one Claude Code profile holds one seat — remove those entries from this profile's settings.json `
      + '(a settings.json copied from another profile carries them), or install into another profile with --claude-config-dir: NOTHING WRITTEN');
  }
}
/* Every command a parsed settings.json runs, as [where, command]: each hook entry's, then the statusLine's. A key
 * of the wrong shape holds none here; the steps that write it name it. */
function commandsIn(settings) {
  const out = [];
  const hooksOf = settings && settings.hooks && typeof settings.hooks === 'object' && !Array.isArray(settings.hooks) ? settings.hooks : {};
  for (const h of Object.keys(hooksOf)) {
    for (const e of Array.isArray(hooksOf[h]) ? hooksOf[h] : []) {
      for (const x of (e && Array.isArray(e.hooks) ? e.hooks : [])) if (x) out.push([`its ${h} hook`, x.command]);
    }
  }
  if (settings && settings.statusLine && typeof settings.statusLine === 'object') out.push(['its statusLine', settings.statusLine.command]);
  return out;
}
/* Wire the reporter's hooks into `settings` (a parsed settings.json), appended after the user's own entries in
 * each list; every other key is held. An existing reporter entry is RECOGNISED BY PARSING; one written in a
 * non-canonical form (a backslash path on win32) is rewritten to the canonical form, a second reporter entry for
 * the same hook is removed, and so is every reporter entry for a hook outside `set`, which an earlier version
 * wired — so the result is written only when an entry changed. `config` is the
 * seat's `--config` path, null for the account's first seat; a reporter entry anywhere in the file for ANOTHER
 * seat is refused by name, before anything is changed: one profile holds one seat (plan-13117 § 8.5). `light` gives
 * a hook's light command on a seat with light hooks, and is absent on every other; an entry of the other kind is
 * rewritten to the seat's. */
function wireHooks(settings, platform, js, set, config, light) {
  const s = JSON.parse(JSON.stringify(settings));
  if (s.hooks !== undefined && (s.hooks === null || typeof s.hooks !== 'object' || Array.isArray(s.hooks))) refuse('hooks in settings.json is not an object: NOTHING WRITTEN');
  s.hooks = s.hooks || {};
  const seat = { platform, js, configArg: config || null };
  refuseOtherSeat(s, seat, 'settings.json');
  const added = [], changed = [];
  for (const entry of set) wireOneHook(s, seat, entry, light, added, changed);
  dropUnusedHooks(s, set, platform, js, changed);
  return { settings: s, added, changed };
}
/* One hook of the set wired in `s`: its reporter entry kept, rewritten or added, and a second one removed. What it
 * did goes on `added` or `changed`. */
function wireOneHook(s, seat, { hook, matcher }, light, added, changed) {
  const { platform, js } = seat;
  const canonical = light ? light(hook) : hookCommand(platform, js, 'hook ' + hook, seat.configArg);
  const settled = (cmd) => (light ? cmd === canonical : !parseReporterCommand(cmd).light && isCanonicalForm(platform, cmd));
  if (s.hooks[hook] !== undefined && !Array.isArray(s.hooks[hook])) refuse(`hooks.${hook} in settings.json is not an array: NOTHING WRITTEN`);
  const list = (s.hooks[hook] = s.hooks[hook] || []);
  let found = false;
  const emptied = new Set();
  for (const e of list) {
    if (!e || !Array.isArray(e.hooks)) continue;
    const had = e.hooks.length;
    e.hooks = e.hooks.filter((x) => {
      if (!x || !isReporterCommand(platform, js, x.command, 'hook ' + hook)) return true;
      if (found) { changed.push(hook + ' (a second entry removed)'); return false; }
      found = true;
      if (!settled(x.command)) { x.command = canonical; changed.push(hook + (light ? ' (light)' : ' (rewritten in the canonical form)')); }
      return true;
    });
    if (had && !e.hooks.length) emptied.add(e);
  }
  s.hooks[hook] = list.filter((e) => !emptied.has(e));
  if (!found) { s.hooks[hook].push({ matcher, hooks: [{ type: 'command', command: canonical }] }); added.push(hook); }
}
/* The reporter's entries for a hook outside `set` taken out of `s`. */
function dropUnusedHooks(s, set, platform, js, changed) {
  for (const hook of Object.keys(s.hooks)) {
    if (set.some((x) => x.hook === hook) || !Array.isArray(s.hooks[hook])) continue;
    const kept = entriesWithoutReporter(s.hooks[hook], platform, js);
    if (same(kept, s.hooks[hook])) continue;
    if (kept.length) s.hooks[hook] = kept; else delete s.hooks[hook];
    changed.push(hook + ' (removed: the reporter does not use this hook)');
  }
}
/* One hook's list with every reporter command taken out, and every entry that held only those. */
function entriesWithoutReporter(list, platform, js) {
  return list.map((e) => {
    if (!e || !Array.isArray(e.hooks)) return e;
    const kept = e.hooks.filter((x) => !(x && isReporterCommand(platform, js, x.command)));
    return kept.length === e.hooks.length ? e : (kept.length ? Object.assign({}, e, { hooks: kept }) : null);
  }).filter((e) => e !== null);
}
/* `settings` with every reporter command (this artifact's, by the parsed comparison) taken out, and every entry
 * and hook list that held only those — what must be equal before and after any reporter change. */
function withoutReporter(settings, platform, js) {
  const s = JSON.parse(JSON.stringify(settings));
  if (!s.hooks || typeof s.hooks !== 'object') return s;
  for (const h of Object.keys(s.hooks)) {
    if (!Array.isArray(s.hooks[h])) continue;
    s.hooks[h] = entriesWithoutReporter(s.hooks[h], platform, js);
    if (!s.hooks[h].length) delete s.hooks[h];
  }
  if (s.hooks && !Object.keys(s.hooks).length) delete s.hooks;
  return s;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/* `before` and `after` without the reporter's entries and without the keys `may` names. */
function strippedForCompare(before, after, platform, js, may) {
  const a = withoutReporter(before, platform, js), b = withoutReporter(after, platform, js);
  if (may.statusLine !== undefined) { delete a.statusLine; delete b.statusLine; }
  if (may.todo) {
    for (const x of [a, b]) if (x.env && typeof x.env === 'object') { delete x.env[TODO_KEY]; if (!Object.keys(x.env).length) delete x.env; }
  }
  return [a, b];
}
/* This one and the next three each add to `bad` what they find wrong in `after`: a key `may` names changed to
 * something the step does not write, or a reporter command in another form. */
function statusLineChange(before, after, platform, js, may, bad) {
  if (may.statusLine !== undefined && after.statusLine && !same(after.statusLine, before.statusLine)) {
    const c = after.statusLine.command;
    if (!(isReporterCommand(platform, js, c, 'statusline') || c === may.statusLine)) bad.push('statusLine changed to something other than the reporter or the wrapped command');
  }
}
const todoKeyOf = (settings) => (settings.env && Object.prototype.hasOwnProperty.call(settings.env, TODO_KEY) ? settings.env[TODO_KEY] : undefined);
function todoSetChange(before, after, bad) {
  const had = before.env && Object.prototype.hasOwnProperty.call(before.env, TODO_KEY);
  const now = todoKeyOf(after);
  if (had ? now !== before.env[TODO_KEY] : now !== '1') bad.push(`env.${TODO_KEY} may only be ADDED, as "1": a value already there is the user's`);
}
function todoRemoveChange(before, after, bad) {
  const now = todoKeyOf(after);
  if (now !== undefined && now !== (before.env || {})[TODO_KEY]) bad.push(`env.${TODO_KEY} may only be removed`);
}
function canonicalChange(after, platform, js, bad) {
  for (const h of Object.keys(after.hooks || {})) {
    for (const e of after.hooks[h] || []) for (const x of (e && e.hooks) || []) {
      if (x && isReporterCommand(platform, js, x.command) && !parseReporterCommand(x.command).light && !isCanonicalForm(platform, x.command)) bad.push(`hook ${h}: a reporter entry is not in the canonical form`);
    }
  }
}
/* THE PRESERVED-KEYS COMPARISON (`check-preserved.js`, as a function): with the reporter's own entries taken
 * out of both, the two files are equal, apart from the keys the step names in `may` — `statusLine` (only to
 * the reporter's command, or back to the wrapped one) and `env.CLAUDE_CODE_ENABLE_TODO_TOOLS`. Every reporter
 * command left in `after` is in the canonical form, or is a light one, which `wireHooks` writes whole. */
function checkPreserved(before, after, platform, js, may) {
  may = may || {};
  const bad = [];
  const [a, b] = strippedForCompare(before, after, platform, js, may);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[k], b[k])) bad.push(k === 'hooks' ? 'an existing hook entry was removed, reordered or rewritten' : `top-level key ${k} changed`);
  statusLineChange(before, after, platform, js, may, bad);
  if (may.todo === 'set') todoSetChange(before, after, bad);
  if (may.todo === 'remove') todoRemoveChange(before, after, bad);
  canonicalChange(after, platform, js, bad);
  if (bad.length) refuse('NOT PRESERVED:\n  ' + bad.join('\n  ') + '\nNOTHING WRITTEN');
}
/* settings.json through the reporter's atomicWrite, beside `realpath`'s answer, so a symlinked file stays a
 * symlink and its target gets the bytes; its mode is kept. */
function writeSettings(T, obj) {
  const real = fs.realpathSync(T.settings);
  if (!reporter().atomicWrite(real, JSON.stringify(obj, null, 2) + '\n', { keepMode: true })) refuse(`could not write ${real}: NOTHING WRITTEN`);
  return real;
}
function setTodoTools(settings, file) {
  const t = JSON.parse(JSON.stringify(settings));
  if (t.env !== undefined && (t.env === null || typeof t.env !== 'object' || Array.isArray(t.env))) refuse(`env in ${file} is not an object: NOTHING WRITTEN`);
  if (t.env && Object.prototype.hasOwnProperty.call(t.env, TODO_KEY)) return { settings: t, state: t.env[TODO_KEY] === '1' ? 'already' : 'kept' };
  t.env = Object.assign({}, t.env || {}, { [TODO_KEY]: '1' });
  return { settings: t, state: 'set' };
}

// ── the attempt directory ──────────────────────────────────────────────────────────────────────────────

/* `<state>/fleet-reporter-install/<UTC stamp>/`, owner-only, made once per invocation when a step first needs
 * it. A suffix keeps two runs inside one second apart. */
function attemptDir(ctx) {
  if (ctx.attempt) return ctx.attempt;
  const T = ctx.T;
  fs.mkdirSync(T.attempts, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  for (let i = 0; ; i++) {
    const d = T.P.join(T.attempts, stamp + (i ? '-' + i : ''));
    try { fs.mkdirSync(d, { mode: 0o700 }); ctx.attempt = d; break; } catch (e) { if (e.code !== 'EEXIST' || i > 50) throw e; }
  }
  if (T.platform === 'win32') ownerOnlyDir('win32', ctx.attempt); else {
    const st = fs.lstatSync(ctx.attempt);
    if (st.uid !== process.getuid() || (st.mode & 0o777) !== 0o700) refuse(`${ctx.attempt} is not a new 0700 directory of this account's: NOTHING COPIED`);
  }
  return ctx.attempt;
}
function dropAttempt(ctx) {
  if (!ctx.attempt) return;
  fs.rmSync(ctx.attempt, { recursive: true, force: true });
  say('nothing changed, so this run\'s attempt directory is removed');
  ctx.attempt = null;
}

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

/* COORD_CONFIG for the run's seat, read once per seat: its profile's settings files are what its sessions see. */
function resolver(ctx, quiet) {
  const T = ctx.T;
  if (T.cc === undefined) {
    T.cc = coordConfig(T);
    if (!quiet) { step('resolver'); say(T.cc ? 'COORD_CONFIG ' + T.cc : 'COORD_CONFIG: no settings file sets it'); }
  }
  return T.cc;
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

// ── the take rule (D6 § 4.3) ───────────────────────────────────────────────────────────────────────────

/* The file at `p` must be a regular file this account owns, not a symlink — checked before any read. */
function guardTokenFile(T, p) {
  let st;
  try { st = fs.lstatSync(p); } catch (e) { refuse(`cannot read the token file ${p} (${e.code}): NOTHING WRITTEN`); }
  if (st.isSymbolicLink()) refuse(`the token file ${p} is a symbolic link: give the file itself: NOTHING WRITTEN`);
  if (!st.isFile()) refuse(`the token file ${p} is not a regular file: NOTHING WRITTEN`);
  if (T.platform !== 'win32') {
    if (st.uid !== process.getuid()) refuse(`the token file ${p} is not owned by this account: NOTHING WRITTEN`);
    return st;
  }
  // Windows has no uid: the owner is the ACL's, this account or Administrators, as owner-only reads it.
  let owner;
  try { owner = powershell('(Get-Acl -LiteralPath $env:FR_ACL_PATH).GetOwner([System.Security.Principal.SecurityIdentifier]).Value', { FR_ACL_PATH: path.win32.normalize(p) }).trim(); }
  catch (e) { refuse(`cannot read the token file ${p}'s owner (PowerShell exited ${e.status}): NOTHING WRITTEN`); }
  if (owner !== sid() && owner !== ADMINS_SID) refuse(`the token file ${p} is not owned by this account: NOTHING WRITTEN`);
  return st;
}
/* Read and parse the token file in place (the pre-read: nothing is written until it parses). macOS's
 * privacy-protected folders answer a terminal's read with EPERM. */
function readTokenFile(T, p) {
  guardTokenFile(T, p);
  let bytes;
  try { bytes = fs.readFileSync(p); } catch (e) {
    if (T.platform === 'darwin' && e.code === 'EPERM') refuse('macOS refused the read: allow the terminal access to this folder, or put the file in your home folder, and run again: NOTHING WRITTEN');
    refuse(`cannot read the token file ${p} (${e.code}): NOTHING WRITTEN`);
  }
  try { return parseTokenFile(bytes); } catch (e) {
    if (e instanceof Refusal) refuse(`${e.message}: NOTHING WRITTEN. Treat the token as exposed: revoke its prefix on the Seat tokens page and issue another`);
    throw e;
  }
}
/* Local accounts in group `gid` other than this one, from /etc/group and /etc/passwd; null when unreadable. */
function groupMembers(gid) {
  try {
    const me = os.userInfo().username, out = new Set();
    for (const l of fs.readFileSync('/etc/passwd', 'utf8').split('\n')) { const f = l.split(':'); if (f.length > 3 && Number(f[3]) === gid && f[0] !== me) out.add(f[0]); }
    for (const l of fs.readFileSync('/etc/group', 'utf8').split('\n')) { const f = l.split(':'); if (f.length > 3 && Number(f[2]) === gid) for (const u of f[3].split(',')) if (u && u !== me) out.add(u); }
    return [...out].sort();
  } catch (e) { return null; }
}
/* Whether the file at `p` could be read through its group bit, and through its other bit. */
function posixReach(p, st) {
  const chain = [];
  for (let d = path.dirname(path.resolve(p)); ; d = path.dirname(d)) { chain.push(fs.statSync(d)); if (d === path.dirname(d)) break; }
  // A group member traverses an ancestor through its group bit or its other bit, whichever applies to it, so
  // either counts: the comparison errs toward the warning.
  const groupReach = (st.mode & 0o040) && chain.every((d) => d.mode & 0o011);
  const otherReach = (st.mode & 0o004) && chain.every((d) => d.mode & 0o001);
  return { groupReach, otherReach };
}
/* The other accounts here that can log in, or null when they are not enumerable. */
function loginAccounts() {
  try { return fs.readFileSync('/etc/passwd', 'utf8').split('\n').map((l) => l.split(':')).filter((f) => f.length > 6 && Number(f[2]) >= 1000 && f[0] !== os.userInfo().username && !/nologin|false$/.test(f[6])).map((f) => f[0]); } catch (e) { return null; }
}
/* Who other than this account could have read the file: per principal, over the file and its directory chain
 * (POSIX: the file's read bit and every ancestor's traverse bit for group and for other); on Windows the
 * file's foreign ACEs. Returns null when nobody could. */
function reachability(T, p, st) {
  if (T.platform === 'win32') {
    const r = aclCheck([p]);
    return r.ok ? null : { principals: 'foreign ACEs: ' + (r.foreign.join(', ') || r.lines.join('; ')) };
  }
  const { groupReach, otherReach } = posixReach(p, st);
  if (!groupReach && !otherReach) return null;
  const parts = [];
  if (groupReach) { const m = groupMembers(st.gid); parts.push('group: ' + (m === null ? 'its members are not enumerable here' : m.length ? m.join(', ') : 'none')); } else parts.push('group: none');
  if (otherReach) {
    const others = loginAccounts();
    parts.push('other: ' + (others === null ? 'any account on this machine (not enumerable here)' : others.length ? others.join(', ') : 'none found'));
  } else parts.push('other: none');
  return { principals: parts.join('; ') };
}
const SYNC_ROOTS = [/[/\\]Library[/\\]Mobile Documents[/\\]/i, /[/\\]OneDrive[^/\\]*[/\\]/i, /[/\\]Dropbox[/\\]/i, /[/\\]Google Drive[/\\]/i, /[/\\]iCloud ?Drive[/\\]/i];
/* TOKEN-TAKE: the config directory owner-only, the file moved into it as `mezzanine-reporter-token` (nothing
 * moves when it is already there), 0600 on POSIX, the directory's ACL on Windows (a copy, so it inherits; the
 * source removed after the check). A file some other principal could have read is TAKEN, WITH ONE WARNING (the
 * operator's ruling, Q4). Returns the named path. */
function tokenTake(ctx, p) {
  const T = ctx.T;
  step('token-take');
  const st = guardTokenFile(T, p);
  const reach = reachability(T, p, st);
  if (reach) {
    // The copy's age, never its mtime, which a copy keeps. A birth time AFTER the mtime is a copy's own; one at
    // or before it may be the platform's clamp — APFS moves a file's birth time back to an earlier mtime set on
    // it, as a copy that keeps the mtime does (measured on macos-latest, card#12571) — so then the change time,
    // which that same act sets to now. A file written once at creation has all three about equal.
    const born = st.birthtimeMs > st.mtimeMs ? st.birthtimeMs : st.ctimeMs;
    say(`token-take: WARNING: ${p}, in ${path.dirname(path.resolve(p))}, could be read by other local accounts for ${Math.max(0, Math.round((Date.now() - born) / 1000))} s (${reach.principals}); revoke this prefix on the Seat tokens page and issue again if you are unsure`);
  }
  if (SYNC_ROOTS.some((re) => re.test(path.resolve(p)))) say(`token-take: WARNING: ${p} looks like it is in a synced folder (a heuristic, by its path); a sync client may have copied it, which this installer cannot see: revoke this prefix and issue again if you are unsure`);
  ownerOnlyDir(T.platform, T.configDir);
  recordProfile(T);
  const dest = T.tokenFile;
  const already = exists(dest) && samePath(T.platform, fs.realpathSync(p), fs.realpathSync(dest));
  if (!already) {
    // With no config, a run with no --token-file takes that file up; with one (a rotation or add-site), such a
    // run is a re-check that never reads it, so the way forward is to delete it (review N2).
    if (exists(dest)) {
      refuse(exists(T.config)
        ? `a token file is already at ${dest}, left by an earlier run that did not finish: delete it, then run this command again: NOTHING WRITTEN`
        : `a token file is already at ${dest}, from an earlier run: run install.js with no --token-file to use it, or delete it: NOTHING WRITTEN`);
    }
    if (T.platform === 'win32') {
      // A NEW file, written `wx`, so its ACL is the directory's inherited one and nothing of the source's.
      fs.writeFileSync(dest, fs.readFileSync(p), { flag: 'wx' });
      const r = aclCheck([T.configDir, dest]);
      if (!r.ok) { for (const l of r.lines) warn(l); refuse(`the copy at ${dest} is not owner-only: delete it, and treat its token as exposed`); }
      fs.unlinkSync(p);
    } else {
      try { fs.renameSync(p, dest); } catch (e) {
        if (e.code !== 'EXDEV') throw e;
        fs.copyFileSync(p, dest, fs.constants.COPYFILE_EXCL);
        fs.unlinkSync(p);
      }
    }
  }
  if (T.platform !== 'win32') fs.chmodSync(dest, 0o600);
  say(already ? `the token file is already at ${dest}: nothing moved (${permOf(T.platform, dest)})` : `taken into ${dest} (${permOf(T.platform, dest)})`);
  return dest;
}
/* A further seat's record of its profile, PROFILE_MARK, written into its config directory with the first file
 * that directory holds, so a run that stops after it can be resumed from that profile (`resolveSeat`). */
function recordProfile(T) {
  if (T.profileMark === null) return;
  if (recordedProfile(T) === T.profile) return;
  fs.writeFileSync(T.profileMark, T.profile + '\n', { mode: 0o600 });
  say(`seat ${T.seatId} is in the Claude Code profile ${T.profile}: recorded in ${T.profileMark}`);
}
/* Remove the named token file once the config holding it is verified: overwritten with zeros, synced and
 * unlinked. Snapshots, backups and sync history keep what an unlink does not reach, so the line says so. */
function removeTokenFile(p) {
  try {
    const n = fs.statSync(p).size, fd = fs.openSync(p, 'r+');
    try { fs.writeSync(fd, Buffer.alloc(n)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  } catch (e) { /* the overwrite is best-effort; the unlink below is the removal */ }
  fs.unlinkSync(p);
  say('token file unlinked; overwrite best-effort: ' + p);
}

// ── the checks ─────────────────────────────────────────────────────────────────────────────────────────

function configCheck(ctx) {
  const T = ctx.T;
  step('config-check');
  if (T.platform === 'win32') { const r = aclCheck([T.configDir, T.config]); for (const l of r.lines) say(l); if (!r.ok) refuse('the config is not owner-only'); } else {
    say((fs.statSync(T.configDir).mode & 0o777).toString(8) + ' ' + T.configDir);
    say((fs.statSync(T.config).mode & 0o777).toString(8) + ' ' + T.config);
  }
  let c;
  try { c = readJson(T.config); } catch (e) { refuse(`cannot read ${T.config} as JSON`); }
  const u = (x) => { try { const w = new URL(x); if (w.username || w.password) { w.username = 'USER'; w.password = ''; return w.href.replace('USER@', '<userinfo>@'); } } catch (e) { /* not a URL */ } return x; };
  const show = (p, o) => {
    for (const [k, v] of Object.entries(o)) {
      if (k === 'sites' && Array.isArray(v)) { v.forEach((x, i) => show('sites[' + ((x && x.name) || i) + '].', x || {})); continue; }
      say(p + k, k === 'token' ? '<' + (TOKEN_RE.test(v) ? 'well-formed' : 'MALFORMED') + '>' : JSON.stringify(typeof v === 'string' && /_url$/.test(k) ? u(v) : v));
    }
  };
  show('', c);
  const errs = reporter().allConfigErrors(reporter().loadConfig(T.config));
  if (errs.length) { for (const x of errs) warn('config error: ' + x); refuse('the config does not validate'); }
}

/* The seat a step acts for, and where it is wired: the operator's check of how an agent must be launched to report
 * as this seat (plan-13117 § 8.3), since the server cannot see the launch. */
function seatLine(T) {
  const id = T.seatId === null ? configSeatId(T.config) : T.seatId;
  return `seat ${id === null ? '<no readable config>' : id} · config ${T.config} · profile ${T.profile}`
    + (T.seatId === null ? ' (the account\'s first seat)' : '');
}
function selftest(ctx) {
  const T = ctx.T;
  step('selftest', 'probes each site');
  say(seatLine(T));
  const env = Object.assign({}, process.env);
  const cc = resolver(ctx, true);
  if (cc) env.COORD_CONFIG = cc; else delete env.COORD_CONFIG;
  const r = cp.spawnSync(process.execPath, [T.js, 'selftest', ...(T.configArg ? ['--config', T.configArg] : [])], { encoding: 'utf8', env, timeout: 120000 });
  if (r.stdout) say(r.stdout.trimEnd());
  if (r.stderr) warn(r.stderr.trimEnd());
  const rc = r.status === null ? 1 : r.status;
  say('selftest rc=' + rc);
  return rc;
}

async function health(ctx) {
  const T = ctx.T;
  step('health');
  const want = versionOf(T.js);
  if (!want) { say('no installed REPORTER_VERSION was read: NOT MEASURED'); say('health rc=2'); return 2; }
  const { sites } = require(T.js).loadConfig(T.config);
  if (!sites.length) { say('the config holds no site: NOT MEASURED, the selftest step names why'); say('health rc=2'); return 2; }
  let behind = false, unmeasured = false;
  const one = (s) => new Promise((done) => {
    let said = false;
    const sayIt = (m, rc) => { if (said) return; said = true; if (rc === 1) behind = true; if (rc === 2) unmeasured = true; say((s.name || 'sites[' + s.index + ']') + ': ' + m); done(); };
    if (s.errors.length) return sayIt('the site has a config error: NOT MEASURED, the selftest step names it', 2);
    if (s.proxy_url !== null) return sayIt('the site routes through proxy_url, which this check does not: NOT MEASURED', 2);
    const u = new URL(s.ingest_url);
    u.pathname = u.pathname.replace(/\/events$/, '/health');
    const req = require('https').get(u, { headers: { Authorization: 'Bearer ' + s.token, Accept: 'application/json' }, ca: s.ca_file === null ? undefined : fs.readFileSync(s.ca_file), timeout: 15000, agent: false }, (r) => {
      let b = '';
      r.setEncoding('utf8');
      r.on('data', (d) => { b += d; });
      r.on('end', () => {
        let j = null;
        try { j = JSON.parse(b); } catch (e) { /* not JSON: an outage page, or something in front of the ingest */ }
        const cur = r.statusCode === 200 && j && typeof j.current_reporter_version === 'string' ? j.current_reporter_version : null;
        if (cur === null) return sayIt('HTTP ' + r.statusCode + (j && typeof j.error === 'string' ? ' ' + j.error : '') + ' with no current_reporter_version: NOT MEASURED', 2);
        sayIt('installed ' + want + ', server current ' + cur + (cur === want ? ': current' : ': NOT CURRENT'), cur === want ? 0 : 1);
      });
    });
    req.on('timeout', () => req.destroy(new Error('no answer within 15 s')));
    req.on('error', (e) => sayIt('no answer (' + (e.code || e.message) + '): NOT MEASURED', 2));
  });
  for (const s of sites) await one(s);
  const rc = behind ? 1 : unmeasured ? 2 : 0;
  say('health rc=' + rc);
  return rc;
}

/* What `arrival` judges against, read in `main` before any step runs (card#12514): the spool as it was when this
 * run began, so nothing written before the run is judged as this run's. Both spools a run can judge are read: the
 * platform table's, and the config's when it names another. Two members, each keyed by path:
 *
 *   rejected — the lines of every REJECTED.<site>.txt. The flusher is that file's only writer, and it only
 *     APPENDS a line per refusal, except that past K.REJECTED_TXT_CAP it keeps the file's newer half — which drops
 *     lines and adds none it did not just append. So a line absent from the baseline was written during the run,
 *     and a refusal from before the run, kept in the file as the user's record, is never judged as this run's.
 *     Taken by content, never by the lines' timestamps against the clock: a wall-clock step back during the run
 *     would date a new refusal before the run's start and pass it, the fail-open direction, as the lock test reads
 *     the kernel's ticks rather than the wall clock (D6 § 3.1, review round 3).
 *   accepted — state.json's `batches_ok` per site, the count of accepted batches, which only rises while a site's
 *     entry lives and restarts from nothing when the flusher replaces the entry or mints a new state (D1 § 3.1
 *     rule 1, § 11.4). `{ sites }`, a missing state.json reading as every site at 0 (the state the flusher will
 *     mint), or `{ unknown }` naming why a state.json that exists could not be read. */
function arrivalBaseline(T) {
  const rejected = new Map(), accepted = new Map();
  for (const d of new Set([T.spool, reporter().loadConfig(T.config).spool])) {
    if (!d) continue;
    let names;
    try { names = fs.readdirSync(d); } catch (e) { names = []; }
    for (const n of names) {
      if (!/^REJECTED\..+\.txt$/.test(n)) continue;
      try { rejected.set(path.join(d, n), new Set(fs.readFileSync(path.join(d, n), 'utf8').split('\n'))); } catch (e) { /* gone since the listing */ }
    }
    const sp = path.join(d, 'state.json');
    let st;
    try { st = readJson(sp); } catch (e) {
      accepted.set(sp, e.code === 'ENOENT' ? { sites: {} } : { unknown: `state.json could not be read at the run's start (${e.code || 'not JSON'})` });
      continue;
    }
    const count = (o) => (o && o.counters && Number.isFinite(o.counters.batches_ok) ? o.counters.batches_ok : 0);
    const sites = {};
    if (st && st.sites && typeof st.sites === 'object') for (const [k, v] of Object.entries(st.sites)) sites[k] = count(v);
    accepted.set(sp, { sites });
  }
  return { rejected, accepted };
}
/* The lines of `file` this run saw written — every non-empty line not in the run's baseline — and how many it
 * holds from before the run. */
function rejectedSince(baseline, file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return { fresh: [], held: 0 }; }
  const before = baseline.get(file) || new Set(), lines = text.split('\n').filter((l) => l !== '');
  const fresh = lines.filter((l) => !before.has(l));
  return { fresh, held: lines.length - fresh.length };
}
/* What a refusal line says, for the run's output: the marker's timestamp, status and code (fleet-reporter.js's
 * `markerLine`), never its body. */
const refusalSummary = (l) => {
  const m = /^(\S+) .*?\b(status=\S+) (code=\S+)/.exec(l);
  return m ? `${m[1]} ${m[2]} ${m[3]}` : 'a line in no marker shape';
};

/* A site's accepted batches in the state `st`, 0 when it has no entry there. */
function acceptedCount(st, s) {
  const e = st && st.sites && s.name && Object.prototype.hasOwnProperty.call(st.sites, s.name) ? st.sites[s.name] : null;
  return (e && e.counters && e.counters.batches_ok) || 0;
}
/* A batch accepted DURING the run: `batches_ok` above its value at the start, or below it but not zero — the
 * flusher replaced the site's entry during the run and counted again from nothing, so every batch it now
 * counts came after the start. Equal is not judged arrived: a replaced entry that has counted exactly the
 * old total cannot be told from an entry that counted nothing, and the next heartbeat (K.HEARTBEAT_MS)
 * settles it inside the wait. A baseline that could not be read is named, and the total judged alone. */
function arrivedSince(base, s, ok) {
  const b = base.sites ? (base.sites[s.name] || 0) : null;
  const arrived = b === null ? ok > 0 : ok > b || (ok > 0 && ok < b);
  const counted = b === null ? `${base.unknown}, so a batch accepted before the run counts too` : `batches_ok ${b} at the run's start, ${ok} now`;
  return { arrived, counted };
}
/* One site judged against the run's baseline: its output line, and `refused`, `arrived` or `waiting`. */
function siteArrival(ctx, spool, st, base, s) {
  const name = s.name || 'sites[' + s.index + ']';
  const ok = acceptedCount(st, s);
  const file = 'REJECTED.' + s.name + '.txt';
  const rej = s.name ? rejectedSince(ctx.atStart.rejected, path.join(spool, file)) : { fresh: [], held: 0 };
  const earlier = rej.held ? ` (${file} holds ${rej.held} refusal line(s) from before this run, not judged)` : '';
  const { arrived, counted } = arrivedSince(base, s, ok);
  if (rej.fresh.length) {
    return { verdict: 'refused', line: `${name}: a batch was REFUSED during this run, the latest ${refusalSummary(rej.fresh[rej.fresh.length - 1])}; ${file} in ${spool} holds every refusal` + earlier };
  }
  if (arrived) return { verdict: 'arrived', line: `${name}: a batch accepted during this run (${counted}): events arrive` + earlier };
  return { verdict: 'waiting', line: `${name}: no batch accepted during this run (${counted}): NOT ARRIVED` + earlier };
}
async function arrival(ctx, waitS) {
  const T = ctx.T;
  step('arrival', `waits up to ${waitS} s for each site to accept a batch`);
  const { spool, sites } = require(T.js).loadConfig(T.config);
  if (!spool || !sites.length) { say('the config names no spool or no site: NOT MEASURED, the selftest step names why'); say('arrival rc=2'); return 2; }
  const t0 = Date.now();
  const sp = path.join(spool, 'state.json');
  const state = () => { try { return readJson(sp); } catch (e) { return null; } };
  const base = ctx.atStart.accepted.get(sp) || { unknown: `the run's start read no state.json at ${sp}` };
  for (;;) {
    const st = state(), lines = [];
    let waiting = 0, refused = 0;
    for (const s of sites) {
      const r = siteArrival(ctx, spool, st, base, s);
      lines.push(r.line);
      if (r.verdict === 'refused') refused += 1;
      if (r.verdict === 'waiting') waiting += 1;
    }
    if (!refused && waiting && Date.now() - t0 < waitS * 1000) { await new Promise((r) => setTimeout(r, 2000)); continue; }
    for (const l of lines) say(l);
    const rc = refused ? 1 : waiting ? 2 : 0;
    say('arrival rc=' + rc);
    return rc;
  }
}

/* Who started the lock holder — INFORMATIONAL, as before: reported, never judged (a hook's flusher holds the
 * same lock). Linux: the chain, `flock` and `cron` among its parents; macOS: `launchctl print`'s pid equal to
 * the lock's (a hook-started flusher is reparented to pid 1 too, so "parent is launchd" could not fail);
 * Windows: the holder is live, fresh and started after the artifact. */
function ancestry(ctx) {
  const T = ctx.T;
  step('ancestry', 'informational');
  /* Its non-PASS outcome reads UNVERIFIED, never FAIL: the step is not judged, and a verdict word that reads as
   * failure on a line nothing judges was read as a failed install (card#12571 follow-up). */
  const unverified = (m) => say(`UNVERIFIED: ${m} (informational; the install's verdict does not read it)`);
  const h = lockHolder(T), held = h.held;
  if (!h.live) { unverified(`no live flusher holds the lock (${h.why})`); return; }
  if (T.platform === 'linux') cronAncestry(T, held, unverified);
  else if (T.platform === 'darwin') launchdAncestry(T, held, unverified);
  else flusherAgeLine(T, held);
}
function cronAncestry(T, held, unverified) {
  const chain = [];
  for (let p = held.pid; p > 1;) {
    let stat, cmd;
    try { stat = fs.readFileSync('/proc/' + p + '/stat', 'utf8'); cmd = fs.readFileSync('/proc/' + p + '/cmdline', 'utf8').split('\0').join(' ').trim(); } catch (e) { break; }
    const r = stat.lastIndexOf(')');
    chain.push({ p, comm: stat.slice(stat.indexOf('(') + 1, r), cmd });
    p = Number(stat.slice(r + 2).split(' ')[1]);
  }
  for (const c of chain) say(String(c.p).padStart(8) + '  ' + c.comm.padEnd(8) + ' ' + c.cmd.slice(0, 150));
  const flock = chain[1] && chain[1].comm === 'flock' && chain[1].cmd.includes(T.js);
  const cron = chain.some((c) => /^cron$/i.test(c.comm));
  if (flock && cron) say('PASS: the lock holder was started by cron through flock');
  else unverified(`the lock holder's parents include ${flock ? 'flock' : 'no flock'} and ${cron ? 'cron' : 'no cron'}: a flusher cron did not start holds the lock (a hook's, or one run by hand), so cron's line is NOT verified`);
}
function launchdAncestry(T, held, unverified) {
  const lp = launchdPid(T);
  if (lp === held.pid) say(`PASS: launchctl reports pid ${lp} = flusher.lock`);
  else unverified(`launchctl reports ${lp === null ? 'no pid' : 'pid ' + lp}, and flusher.lock names pid ${held.pid}: a flusher launchd did not start holds the lock (a hook's, or one run by hand), so launchd's job is NOT verified`);
}
function flusherAgeLine(T, held) {
  const age = Date.now() - fs.statSync(lockPath(T)).mtimeMs;
  const fresh = age < require(T.js).K.LOCK_STALE_MS;
  const r = holderRuns(T, held);
  say(`pid ${held.pid} is running; the lock was renewed ${Math.round(age / 1000)} s ago${fresh ? '' : ', past K.LOCK_STALE_MS'}; it started ${Number.isFinite(r.beganMs) ? new Date(r.beganMs).toISOString() : `with no usable ${r.by}`}, ${r.current ? 'after' : 'BEFORE'} the artifact`);
}

// ── the steps that write settings.json ─────────────────────────────────────────────────────────────────

/* The light command of each hook for the run's seat, or null when the seat's config does not ask for light hooks. A
 * seat that asks and cannot have them (its `/run/user/<uid>` is gone, say) gets the ordinary hooks, and the reason
 * is printed; `light-hooks on` itself refuses instead. */
function lightHooks(T) {
  let cfg = null;
  try { cfg = readJson(T.config); } catch (e) { /* the config-check step reports it */ }
  if (!cfg || cfg.light_hooks !== true) return null;
  const why = lightRefusal(T, cfg);
  if (why !== null) { say(`light hooks are on in the config and cannot be wired: ${why}: the ordinary hooks are`); return null; }
  const tray = reporter().inboxDir(cfg.seat_id);
  return (hook) => lightCommand(reporter().K, T.js, hook, T.configArg, tray);
}
/* Why this seat cannot have light hooks, or null. The last test runs the command itself, under this machine's `sh`
 * with an empty payload, on a temporary tray and with a `node` that does nothing first on PATH: an exit code of 2
 * from a hook blocks the tool call it fires for, so the command is seen to exit 0 and print nothing before any session
 * runs it. */
function lightRefusal(T, cfg) {
  if (T.platform !== 'linux') return `they need a tray in memory, which only Linux has (this is ${T.platform})`;
  const why = reporter().inboxRefusal();
  if (why !== null) return why;
  const tray = reporter().inboxDir(cfg.seat_id);
  if (tray === null) return 'the config\'s seat_id is not one';
  for (const v of [T.js, T.configArg, tray]) if (v && !CRON_SAFE.test(v)) return `${JSON.stringify(v)} holds a character the hook command cannot carry`;
  if (versionOf(T.js) !== reporter().REPORTER_VERSION) return `the installed artifact is ${versionOf(T.js)} and this checkout is ${reporter().REPORTER_VERSION}: run install.js first`;
  const dry = fs.mkdtempSync(path.join(os.tmpdir(), 'fleet-reporter-light-'));
  try {
    const stub = path.join(dry, 'bin'), box = path.join(dry, 'tray');
    fs.mkdirSync(stub); fs.mkdirSync(box);
    fs.writeFileSync(path.join(stub, 'node'), '#!/bin/sh\nexit 0\n', { mode: 0o700 });
    const r = cp.spawnSync('sh', ['-c', lightCommand(reporter().K, T.js, 'Stop', T.configArg, box)], { input: '', encoding: 'utf8',
      env: Object.assign({}, process.env, { PATH: stub + path.delimiter + process.env.PATH }) });
    const left = fs.readdirSync(box);
    if (r.status !== 0 || r.stdout || r.stderr || left.length !== 1) return `this machine's sh ran the hook command with exit ${r.status}, ${left.length} file(s) delivered: ${r.stdout}${r.stderr}`;
  } finally { fs.rmSync(dry, { recursive: true, force: true }); }
  return null;
}
/* THE SWITCH. On: everything that can refuse, then the config, then a flusher that has read it and made the tray,
 * and only then the hooks, so no hook delivers to a flusher that would not look. Off: the config, whose change the
 * running flusher reads at its next pass, drains the tray and removes it; then the hooks. */
function lightSwitch(ctx) {
  const T = ctx.T, on = ctx.a.pos[0] === 'on';
  if (!on && ctx.a.pos[0] !== 'off') refuse('light-hooks takes on or off: NOTHING WRITTEN');
  step('light-hooks', on ? 'on' : 'off');
  if (!exists(T.config)) refuse(`no config at ${T.config}: install first: NOTHING WRITTEN`);
  if (on) { const why = lightRefusal(T, readJson(T.config)); if (why !== null) refuse(`this seat cannot have light hooks: ${why}: NOTHING WRITTEN`); }
  readSettings(T);
  writeConfig({ mode: 'light', config: T.config, light: on, platform: T.platform });
  if (on) restart(ctx);
  hooks(ctx);
  say(on ? `light hooks are on: each action waits in ${reporter().inboxDir(readJson(T.config).seat_id)} until the flusher reads it`
    : 'light hooks are off: the flusher drains the tray and removes it at its next pass');
  return 0;
}

function hooks(ctx) {
  const T = ctx.T;
  step('hooks');
  const set = hookSet(T);
  say('hook set, from ' + T.fixtures + ': ' + set.map((h) => h.hook + (h.matcher === '*' ? '(*)' : '')).join(' '));
  const before = readSettings(T);
  const w = wireHooks(before, T.platform, T.js, set, T.configArg, lightHooks(T));
  checkPreserved(before, w.settings, T.platform, T.js);
  if (!w.added.length && !w.changed.length) { say('already wired: nothing applied'); return; }
  const real = writeSettings(T, w.settings);
  say(`applied to ${real}; added: ${w.added.join(', ') || 'nothing'}${w.changed.length ? '; changed: ' + w.changed.join(', ') : ''}`);
  ctx.changed = true;
}

function todoTools(ctx) {
  const T = ctx.T;
  step('todo-tools');
  const before = readSettings(T);
  const t = setTodoTools(before, T.settings);
  if (t.state === 'already') { say(`${TODO_KEY}=1: already set: unchanged`); return; }
  if (t.state === 'kept') { say(`${TODO_KEY}=${JSON.stringify(before.env[TODO_KEY])}: kept — a value an operator chose is not overwritten: unchanged`); return; }
  checkPreserved(before, t.settings, T.platform, T.js, { todo: 'set' });
  const real = writeSettings(T, t.settings);
  if ((readJson(real).env || {})[TODO_KEY] !== '1') refuse(`read-back of ${real} does not hold the key: NOT APPLIED`);
  fs.writeFileSync(T.todoMark, new Date().toISOString() + '\n', { mode: 0o600 });
  say(`${TODO_KEY}=1: set in ${real} — the to-do tools reach every session on this account from its next start`);
  ctx.changed = true;
}

/* Step 4 (b)'s wrap: statusLine points at the reporter, which passes the prior command through. Refused on
 * win32, where nothing measured it (W4), and refused when the live statusLine is neither the reporter nor the
 * prior command, so the config's `wrapped_statusline` and the live file cannot disagree. */
function statusline(ctx) {
  const T = ctx.T;
  step('statusline');
  if (T.platform === 'win32') refuse('the statusLine wrap is not applied on Windows: nothing measured it there (W4): NOTHING WRITTEN');
  if (!exists(T.config)) refuse(`no config at ${T.config}: install first: NOTHING WRITTEN`);
  const s = readSettings(T), cfg = readJson(T.config);
  const sl = hookCommand(T.platform, T.js, 'statusline', T.configArg);
  const current = s.statusLine && s.statusLine.command ? s.statusLine.command : '';
  const prior = ctx.a.flags.wrap !== undefined ? ctx.a.flags.wrap : (cfg.wrapped_statusline || '');
  refuseOtherSeat(s, T, T.settings);
  if (isReporterCommand(T.platform, T.js, current, 'statusline')) { say('statusLine already wraps the reporter: unchanged'); return; }
  if (current !== prior) refuse(`statusLine is [${current}], not the prior command [${prior}]: NOTHING WRITTEN`);
  if ((cfg.wrapped_statusline || '') !== prior) writeConfig({ mode: 'wrapped', config: T.config, wrapped: prior || null, platform: T.platform });
  const after = JSON.parse(JSON.stringify(s));
  after.statusLine = Object.assign({}, s.statusLine, { type: 'command', command: sl });
  checkPreserved(s, after, T.platform, T.js, { statusLine: prior });
  const real = writeSettings(T, after);
  say(`statusLine: wrapped in ${real} (was: ${current || 'none'})`);
}

// ── the supervisor ─────────────────────────────────────────────────────────────────────────────────────

function nodeForCron() {
  const w = which('node');
  return w ? fs.realpathSync(w) : process.execPath;
}
/* The values the Linux crontab line carries, each refused BY NAME unless every character is one cron and the
 * shell take literally: letters, digits and `_ . / : @ + -` (an allowlist; cron turns `%` into a newline and
 * the shell splits on whitespace and expands `$`, quotes and globs — review S1). */
const CRON_SAFE = /^[A-Za-z0-9_./:@+-]+$/;
function cronInputs(ctx) {
  const T = ctx.T;
  const inputs = { coordConfig: T.cc !== undefined ? T.cc : coordConfig(T), flock: T.flock, lock: lockPath(T), node: nodeForCron(), js: T.js,
    config: T.configArg, seatId: T.seatId };
  for (const [name, v] of [['COORD_CONFIG', inputs.coordConfig], ['the flock file', inputs.flock], ['flusher.lock', inputs.lock], ['node', inputs.node], ['the artifact', inputs.js],
    ['the seat\'s config', inputs.config]]) {
    if (v && !CRON_SAFE.test(v)) refuse(`${name} ${JSON.stringify(v)} holds a character the crontab line cannot carry (only letters, digits and _ . / : @ + - are written there): NOTHING INSTALLED`);
  }
  return inputs;
}
function supervisor(ctx) {
  const T = ctx.T;
  step('supervisor', T.supervisor);
  const cc = resolver(ctx, true);
  if (T.platform === 'linux') {
    const inputs = cronInputs(ctx);
    const before = readCrontab();
    const next = cronReplace(before.text, cronBlock('linux', inputs), T.seatId);
    if (next === before.text) { say('crontab already current: nothing written, nothing restarted'); return; }
    installCrontab(ctx, next);
    say('crontab: installed');
    stopFlusher(T);
    ctx.changed = true;
    return;
  }
  if (T.platform === 'darwin') {
    const staged = launchdPlist({ coordConfig: cc, node: which('node') || process.execPath, js: T.js, config: T.configArg, label: T.label });
    const onDisk = exists(T.plist) ? fs.readFileSync(T.plist, 'utf8') : null;
    const svc = `${guiDomain()}/${T.label}`;
    const loaded = launchctl('print', svc).status === 0;
    if (loaded && onDisk === staged) { say('launchd agent already current: nothing written, nothing called'); return; }
    const write = () => {
      fs.mkdirSync(path.dirname(T.plist), { recursive: true, mode: 0o700 });
      if (!reporter().atomicWrite(T.plist, staged)) refuse(`could not write ${T.plist}: NOTHING WRITTEN`);
      fs.chmodSync(T.plist, 0o600);
    };
    if (loaded) {
      const r = launchctl('bootout', svc);
      if (r.status !== 0) refuse(`launchctl bootout ${svc} failed (exit ${r.status})`);
      say(`launchd agent booted out of ${guiDomain()}: its plist differs from the staged one`);
      write();
    } else if (onDisk !== staged) write();
    const b = launchctl('bootstrap', guiDomain(), T.plist);
    if (b.status !== 0) refuse(`launchctl bootstrap ${guiDomain()} ${T.plist} failed (exit ${b.status}${b.stderr ? ': ' + b.stderr.trim() : ''})`);
    say(`launchd agent bootstrapped in ${guiDomain()}`);
    ctx.changed = true;
    return;
  }
  startFlusherWin32(ctx);
}

// ── uninstall (D6 § 3.5) ───────────────────────────────────────────────────────────────────────────────

/* Every file under the attempts root whose CONTENT carries the token shape — a config backup, a token file,
 * under any name — or, given `tokens`, carries one of those. */
function secretFiles(root, tokens) {
  const out = [];
  const walk = (d) => {
    let es;
    try { es = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const e of es) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.isFile()) {
        try {
          const text = fs.readFileSync(f, 'latin1');
          if (tokens ? tokens.some((t) => text.includes(t)) : TOKEN_SHAPE.test(text)) out.push(f);
        } catch (err) { /* unreadable: not ours to judge */ }
      }
    }
  };
  walk(root);
  return out;
}
/* `dir` removed, except its entry `keep`: the first seat's config and spool directories hold every further seat's,
 * under `seats/`, which the first seat's uninstall never takes (plan-13117 § 8.5). */
function removeExcept(dir, keep) {
  if (!exists(dir)) { say('no ' + dir + ': nothing to remove'); return; }
  for (const n of fs.readdirSync(dir)) if (n !== keep) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
  if (fs.readdirSync(dir).length) say(`removed ${dir}'s files; its ${keep}/ directory is left, holding no seat's config`);
  else { fs.rmdirSync(dir); say('removed ' + dir); }
}
/* Every other seat on the account, which an uninstall of `T` must leave as it is. The first seat's directories hold
 * theirs, so it is uninstalled last (plan-13117 § 8.5): refused before anything is read or removed, as it is beside a
 * seat directory with no config — an add that stopped after its token file was taken, which may still hold it. */
function otherSeats(ctx, T) {
  const others = accountSeats(ctx.A).filter((x) => x.T === null || x.T.config !== T.config);
  if (T.seatId !== null) return others;
  if (others.length) {
    refuse(`the account's first seat holds every other seat's directories under ${T.seatsConfig} and ${T.seatsSpool}, so it is uninstalled `
      + `last: uninstall these first, each with --uninstall --seat <seat_id>:\n${seatListing(others)}\nNOTHING REMOVED`);
  }
  const unfinished = seatDirs(ctx.A).map((id) => seatTable(ctx.A, id, '').configDir);
  if (unfinished.length) {
    refuse(`${unfinished.join(', ')} ${unfinished.length === 1 ? 'is an install' : 'are installs'} of a further seat that did not finish, `
      + 'and may hold its token file: finish it from its profile, or delete the directory, then uninstall this seat: NOTHING REMOVED');
  }
  return others;
}
/* A seat's own directory removed: a further seat's whole, the first seat's all but its `seats/`. */
function removeSeatDir(T, dir) {
  if (T.seatId === null) removeExcept(dir, SEATS);
  else if (exists(dir)) { fs.rmSync(dir, { recursive: true, force: true }); say('removed ' + dir); } else say('no ' + dir + ': nothing to remove');
}
/* The seat's config, its sites that hold a token, and a revoke line for each. */
function revokeList(T) {
  let cfg = null;
  try { cfg = readJson(T.config); } catch (e) { cfg = null; }
  const sites = cfg ? reporter().loadConfig(T.config).sites.filter((s) => typeof s.token === 'string') : [];
  const prefixes = sites.map((s) => {
    let host = '<unparseable URL>';
    try { host = new URL(s.ingest_url).host; } catch (e) { /* named so */ }
    return `revoke prefix \`${s.token.slice(0, 12)}\` on ${host}'s Seat tokens page (site ${s.name})`;
  });
  return { cfg, sites, prefixes };
}
/* The two reads that can refuse, made while nothing has been removed: an unreadable crontab, and a lock that cannot be
 * judged (a live pid with no usable started_at), which would otherwise refuse at the stop, after the hooks and the
 * config are gone. */
function refuseBeforeRemoving(T) {
  if (T.platform === 'linux') readCrontab();
  lockHolder(T);
}
/* What the uninstall undoes, copied into this run's attempt directory, which it returns. */
function backupForUninstall(ctx) {
  const T = ctx.T;
  const B = attemptDir(ctx);
  if (exists(T.settings)) fs.copyFileSync(T.settings, T.P.join(B, 'settings.json'));
  if (T.platform === 'linux') fs.writeFileSync(T.P.join(B, 'crontab.txt'), readCrontab().text, { mode: 0o600 });
  if (T.plist && exists(T.plist)) fs.copyFileSync(T.plist, T.P.join(B, path.basename(T.plist)));
  return B;
}
/* The statusLine in `after`: removed, or set back to the command the reporter wrapped. Another program's is held. */
function unwrapStatusLine(T, cfg, before, after, note) {
  if (before.statusLine && isReporterCommand(T.platform, T.js, before.statusLine.command, 'statusline')) {
    const wrapped = cfg && typeof cfg.wrapped_statusline === 'string' ? cfg.wrapped_statusline : null;
    if (wrapped === null) { delete after.statusLine; note.push('statusLine removed'); } else { after.statusLine = Object.assign({}, before.statusLine, { command: wrapped }); note.push('statusLine set back to the wrapped command'); }
  } else if (before.statusLine !== undefined) after.statusLine = before.statusLine;
}
/* The to-do tools key taken out of `after` only where this install set it and it still holds what was set. */
function dropTodoKey(T, after, note) {
  if (exists(T.todoMark) && after.env && after.env[TODO_KEY] === '1') {
    delete after.env[TODO_KEY];
    if (!Object.keys(after.env).length) delete after.env;
    note.push(`${TODO_KEY} removed`);
  } else if (exists(T.todoMark)) note.push(`${TODO_KEY}: no longer "1": left`);
  else note.push(`${TODO_KEY}: this install did not set it: left`);
}
function unwireSettings(T, cfg) {
  if (!exists(T.settings)) return;
  const before = readSettings(T);
  const after = withoutReporter(before, T.platform, T.js);
  const note = [];
  unwrapStatusLine(T, cfg, before, after, note);
  dropTodoKey(T, after, note);
  checkPreserved(before, after, T.platform, T.js, { statusLine: cfg && cfg.wrapped_statusline ? cfg.wrapped_statusline : true, todo: 'remove' });
  if (same(before, after)) say('no reporter entry in settings.json: nothing changed');
  else { const real = writeSettings(T, after); say(`the reporter's entries removed from ${real}; ${note.join('; ')}`); }
}
function removeCronBlock(ctx) {
  const T = ctx.T;
  const now = readCrontab();
  const next = cronReplace(now.text, null, T.seatId);
  if (next === now.text) say(now.none ? 'no crontab installed: nothing to remove' : 'the crontab holds no fleet-reporter-flusher block: nothing to remove');
  else if (next === '') {
    const r = cp.spawnSync('crontab', ['-r'], { encoding: 'utf8' });
    if (r.status !== 0) refuse(`crontab -r failed (exit ${r.status})`);
    say('the crontab held the reporter\'s block alone: crontab removed');
  } else { installCrontab(ctx, next); say('the fleet-reporter-flusher block removed from the crontab'); }
  if (exists(T.flock)) { fs.unlinkSync(T.flock); say('removed ' + T.flock); }
}
function removeLaunchdAgent(T) {
  const r = launchctl('bootout', `${guiDomain()}/${T.label}`);
  say(r.status === 0 ? `launchd agent booted out of ${guiDomain()}` : 'the launchd agent was not loaded');
  if (exists(T.plist)) { fs.unlinkSync(T.plist); say('removed ' + T.plist); }
}
function removeSupervisor(ctx) {
  const T = ctx.T;
  if (T.platform === 'linux') removeCronBlock(ctx);
  else if (T.platform === 'darwin') removeLaunchdAgent(T);
  else say('Windows has no supervisor: nothing to remove');
}
/* The flusher stopped, then what it wrote; the artifact only when no seat of `others` is left to run it. */
function removeFlusherAndSpool(T, cfg, others) {
  if (exists(T.js)) stopFlusher(T); else say('no artifact installed: no flusher to stop');
  // What waits in the tray is not redacted, so it goes whether or not the seat still has light hooks.
  const tray = cfg ? reporter().inboxDir(cfg.seat_id) : null;
  if (tray !== null && exists(tray)) { fs.rmSync(tray, { recursive: true, force: true }); say('removed ' + tray); }
  removeSeatDir(T, T.spool);
  // The artifact is every seat's hooks' target: it goes with the account's last seat and no earlier.
  if (others.length) say(`the artifact at ${T.artifactDir} is kept: ${others.length === 1 ? 'another seat runs' : 'other seats run'} it`);
  else if (exists(T.artifactDir)) { fs.rmSync(T.artifactDir, { recursive: true, force: true }); say('removed ' + T.artifactDir); }
}
/* The attempt directories are the account's: with other seats left, only the files holding this seat's tokens go. */
function removeSecretBackups(T, sites, others) {
  for (const f of secretFiles(T.attempts, others.length ? sites.map((x) => x.token) : null)) { fs.rmSync(f, { force: true }); say('removed ' + f + ' (it held a token)'); }
}
function uninstall(ctx) {
  const T = ctx.T;
  const others = otherSeats(ctx, T);
  const { cfg, sites, prefixes } = revokeList(T);
  refuseBeforeRemoving(T);
  // The revoke list FIRST, before anything is removed: the config that holds the prefixes goes in the next steps,
  // so a run that fails after that would otherwise leave the operator nothing to revoke by.
  step('uninstall: the prefixes to revoke');
  if (!prefixes.length) say('no configured site was read: no prefix to revoke');
  for (const l of prefixes) say(l);
  const B = backupForUninstall(ctx);

  step('uninstall: hooks');
  unwireSettings(T, cfg);

  step('uninstall: config');
  removeSeatDir(T, T.configDir);

  step('uninstall: supervisor', T.supervisor);
  removeSupervisor(ctx);

  step('uninstall: flusher');
  removeFlusherAndSpool(T, cfg, others);

  step('uninstall: attempt directories');
  removeSecretBackups(T, sites, others);
  say(`kept this run's backups of what it undid: ${B}`);
  say('install.js: UNINSTALLED. Revoking each prefix listed at the start of this run is the operator\'s act, on that site.');
  return 0;
}

// ── the seats of an account (plan-13117 § 8.2–8.5) ─────────────────────────────────────────────────────

/* The Claude Code profile a run targets: --claude-config-dir, else CLAUDE_CONFIG_DIR — set in a session Claude Code
 * started under a profile of its own — else ~/.claude. */
function profileOf(A, flags, env) {
  const v = flags['claude-config-dir'] !== undefined ? flags['claude-config-dir'] : env.CLAUDE_CONFIG_DIR;
  return v === undefined || v === '' ? A.profile : A.P.resolve(v);
}
/* The profile a further seat's PROFILE_MARK records, or null. */
function recordedProfile(T) {
  try { return fs.readFileSync(T.profileMark, 'utf8').trim() || null; } catch (e) { return null; }
}
/* The names of the seat directories under `seats/`: each a seat_id, a slug and so a path segment on every OS. */
function seatDirs(A) {
  let es;
  try { es = fs.readdirSync(A.seatsConfig, { withFileTypes: true }); } catch (e) { return []; }
  return es.filter((e) => e.isDirectory() && SLUG_SEAT.test(e.name)).map((e) => e.name).sort();
}
const configSeatId = (f) => { try { const c = readJson(f); return c && typeof c.seat_id === 'string' ? c.seat_id : null; } catch (e) { return null; } };
/* THE SEATS THE ACCOUNT HOLDS — one per config on it: the first seat's `config.json`, then each
 * `seats/<seat_id>/config.json` — each `{ id, T }`, T null for a further seat whose profile record is missing,
 * which a run cannot act on until the record is put back. */
function accountSeats(A) {
  const out = exists(A.config) ? [{ id: configSeatId(A.config), T: A }] : [];
  for (const id of seatDirs(A)) {
    const bare = seatTable(A, id, '');
    if (!exists(bare.config)) continue;
    const prof = recordedProfile(bare);
    out.push({ id, T: prof ? seatTable(A, id, prof) : null, mark: bare.profileMark });
  }
  return out;
}
const seatListing = (seats) => seats.map((s) => `  seat ${s.id || '<config unreadable>'}: ${s.T ? s.T.config + ', profile ' + s.T.profile : 'no profile recorded at ' + s.mark}`).join('\n');
function usable(s) {
  if (!s.T) refuse(`seat ${s.id} has a config and no record of its Claude Code profile at ${s.mark}: write that profile's directory into it, one line, and run again: NOTHING RUN`);
  return s.T;
}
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
/* What a NEW seat's profile holds of what Claude Code needs there and the installer does not provide (plan-13117
 * § 8.3's table), as a checklist: a profile may be deliberately bare, so nothing here refuses. */
function profileChecklist(T) {
  step('profile', 'what this Claude Code profile holds; the installer provides its hooks and nothing else');
  const P = T.P, has = (rel) => exists(P.join(T.profile, rel));
  const rows = [
    ['settings.json', 'permissions, env.COORD_CONFIG, the model: copy the first profile\'s, less its hooks and its statusLine'],
    ['.credentials.json', T.platform === 'darwin' ? 'the login: on macOS in the Keychain, which this check cannot read; launch `CLAUDE_CONFIG_DIR=<dir> claude` once and sign in'
      : 'the login: launch `CLAUDE_CONFIG_DIR=<dir> claude` once and sign in, or set CLAUDE_CODE_OAUTH_TOKEN'],
    ['CLAUDE.md', 'the user-level instructions: copy or link the first profile\'s'],
    ['agents', 'subagent definitions: copy or link the first profile\'s'],
    ['skills', 'skills: copy or link the first profile\'s'],
    ['plugins', 'plugins: install each under this profile'],
    ['.claude.json', 'MCP servers and trust decisions: written by Claude Code\'s first launch under this profile; add each MCP server again'],
  ];
  for (const [rel, what] of rows) say(`${has(rel) ? 'present' : 'ABSENT '}  ${P.join(T.profile, rel)} — ${what}`);
  say(`launch this seat's agent with CLAUDE_CONFIG_DIR=${T.profile}: a session started under another profile reports as that profile's seat`);
}

// ── the token routes: first install, rotation, add-site, issue-file ────────────────────────────────────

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
/* The config's sites, keyed for matching, for the rotation's and add-site's refusals with a listing. */
const listing = (cfg) => cfg.sites.map((s) => `  site ${s.name}: ${s.ingest_url}`).join('\n');
function configSites(T) {
  const r = reporter().loadConfig(T.config);
  if (!r.config) refuse(`cannot read ${T.config}: ${r.errors.join('; ')}`);
  return { cfg: r.config, sites: r.sites };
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
  restart(ctx);
  say(`install.js: the token of site ${name} is replaced. Revoke the old token's prefix on that site's Seat tokens page now.`);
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
  restart(ctx);
  say(`install.js: site ${name} added; run install.js to check that it accepts a batch`);
  return 0;
}
/* ISSUE-FILE: a v1 token file for a seat with no browser download. Without --prompt the issue command's output
 * comes on stdin; a stdin that is a TERMINAL is refused, so a token is never typed into an echoing terminal
 * (claimed on POSIX; on win32 under mintty a terminal can read as a pipe, which is unmeasured). --prompt reads
 * a bare token (FILE_TOKEN's form) from /dev/tty with echo off and restores the terminal on every exit path;
 * it is Linux and macOS only. The file is written 0600, `wx`, one line; the prefix alone is printed. */
async function issueFile(ctx) {
  const T = ctx.T, out = ctx.a.flags.out;
  step('issue-file');
  if (!out) refuse('issue-file needs --out <path>: NOTHING WRITTEN');
  if (exists(out)) refuse(`${out} already exists: NOTHING WRITTEN`);
  let token;
  if (ctx.a.flags.prompt) {
    if (T.platform === 'win32') refuse('issue-file --prompt reads /dev/tty, which Windows does not have: issue the token on the Seat tokens page and save the file instead: NOTHING WRITTEN');
    token = await promptToken();
  } else {
    if (process.stdin.isTTY) refuse('the input is a terminal: pipe the issue command in, or use --prompt: NOTHING WRITTEN');
    let raw = '';
    for await (const d of process.stdin) raw += d;
    let r;
    try { r = parseIssueOutput(raw); } catch (e) { if (e.echoed) say(e.echoed.join('\n')); throw e; }
    say(r.echoed.join('\n'));
    token = r.token;
  }
  try {
    const fd = fs.openSync(out, 'wx', 0o600);
    try { fs.writeSync(fd, token + '\n'); } finally { fs.closeSync(fd); }
  } catch (e) { refuse(`could not write ${out} (${e.code}): NOTHING WRITTEN`); }
  say(`wrote ${out} (${T.platform === 'win32' ? 'ACL inherited' : 'mode ' + (fs.statSync(out).mode & 0o777).toString(8)}), prefix ${token.slice(0, 12)}`);
  return 0;
}
function promptToken() {
  let fd;
  try { fd = fs.openSync('/dev/tty', 'r+'); } catch (e) { refuse('there is no terminal to read the token from: run issue-file --prompt in a terminal of your own: NOTHING WRITTEN'); }
  const tty = require('tty');
  const input = new tty.ReadStream(fd);
  const restore = () => { try { input.setRawMode(false); } catch (e) { /* already restored */ } };
  fs.writeSync(fd, 'Paste the token from the Seat tokens page (it is not shown), then press Enter: ');
  input.setRawMode(true);
  const onSig = () => { restore(); try { fs.writeSync(fd, '\n'); } catch (e) { /* gone */ } process.exit(130); };
  process.once('SIGINT', onSig);
  process.once('SIGTERM', onSig);
  return new Promise((resolve, reject) => {
    let buf = '';
    const done = (err, v) => {
      input.removeAllListeners('data');
      restore();
      process.removeListener('SIGINT', onSig);
      process.removeListener('SIGTERM', onSig);
      try { fs.writeSync(fd, '\n'); } catch (e) { /* gone */ }
      input.destroy();
      if (err) reject(err); else resolve(v);
    };
    input.on('data', (d) => {
      try {
        for (const ch of d.toString('utf8')) {
          if (ch === '\u0003') return done(new Refusal('interrupted: NOTHING WRITTEN', 130));
          if (ch === '\r' || ch === '\n') {
            if (!FILE_TOKEN.test(buf)) return done(new Refusal('what was pasted is not one mzn_ token: NOTHING WRITTEN'));
            return done(null, buf);
          }
          if (ch === '\u007f' || ch === '\b') buf = buf.slice(0, -1); else buf += ch;
        }
      } catch (e) { done(e); }
    });
  });
}

// ── the main install, and the arguments ────────────────────────────────────────────────────────────────

/* The artifact is the account's, so every other seat's flusher may now run the previous build: each is checked, and
 * restarted on the installed one when it does (plan-13117 § 8.5). A seat whose flusher runs current is left be. */
function restartOtherSeats(ctx) {
  for (const other of accountSeats(ctx.A).filter((x) => x.T && x.T.config !== ctx.T.config)) {
    step('holder', 'seat ' + other.id);
    if (holder(other.T) === 'previous') { restart(Object.assign({}, ctx, { T: other.T })); ctx.changed = true; }
  }
}
async function install(ctx) {
  const T = ctx.T, f = ctx.a.flags;
  const hasConfig = exists(T.config);
  if (hasConfig && f['token-file']) return rotate(ctx);
  const tokenFile = f['token-file'] || (!hasConfig && exists(T.tokenFile) ? T.tokenFile : null);
  if (!hasConfig && !tokenFile) refuse(`no config at ${T.config} yet: pass --token-file <where you saved or copied the token file from the Seat tokens page>: NOTHING RUN`);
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
  if (holder(T) === 'previous' || boardRewrote) restart(ctx);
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
    restart(c);
    say(`install.js: site ${name} removed. Revoke its token's prefix on that site's Seat tokens page.`);
    return 0;
  },
  statusline: (c) => { statusline(c); return 0; },
  'set-descriptors': (c) => {
    const v = c.a.pos[0];
    if (!['full', 'paths', 'none'].includes(v)) refuse('set-descriptors takes full, paths or none: NOTHING WRITTEN');
    step('set-descriptors');
    writeConfig({ mode: 'set-descriptors', config: c.T.config, descriptors: v, platform: c.T.platform });
    say('descriptors = ' + v + ': every hook reads the config when it fires, so nothing restarts');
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
    refuse('an argument looks like a seat token, not a path: NOTHING RUN. That token is now in this shell\'s history and transcript: revoke its prefix on the Seat tokens page and issue another');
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
