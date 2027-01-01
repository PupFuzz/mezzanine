/* fleet-reporter/install/platform.js — the platform and seat tables, and everything a seat's shipped definitions are
 * rendered from. None reads a file, the environment or the platform it runs on. */
'use strict';

const path = require('path');

const { LABEL, CRON_BEGIN, CRON_END, CRON_COMMENT, TOKEN_FILE_NAME, SEATS, PROFILE_MARK,
  refuse } = require('./base.js');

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

const lockPath = (T) => T.P.join(T.spool, 'flusher.lock');
/* The values the Linux crontab line carries, each refused BY NAME unless every character is one cron and the
 * shell take literally: letters, digits and `_ . / : @ + -` (an allowlist; cron turns `%` into a newline and
 * the shell splits on whitespace and expands `$`, quotes and globs — review S1). */
const CRON_SAFE = /^[A-Za-z0-9_./:@+-]+$/;

module.exports = { platformTable, seatTable, publicTable, hookCommand, lightCommand, parseReporterCommand, samePath,
  isReporterCommand, isCanonicalForm, commandSeat, cronLine, cronMarks, cronBlock, launchdPlist, hookMatcher,
  renderShipping, lockPath, CRON_SAFE };
