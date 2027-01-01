/* fleet-reporter/install/base.js — the installer's constants, its refusal, its output, its small readers and the
 * checkout's reporter. It requires no other module of the installer. */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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

/* Every line the installer prints goes through `scrub`: a token-shaped string becomes `<redacted>`. Nothing here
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

/* The reporter beside `install.js` — THE CHECKOUT'S, never the artifact already on the seat, which an upgrade is
 * replacing (D6 § 3.1). Lazy, so `--render-shipping` and a bare `require` load nothing else. */
let reporterModule = null;
const reporter = () => reporterModule || (reporterModule = require(path.join(__dirname, '..', 'fleet-reporter.js')));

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
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

module.exports = { TOKEN_SHAPE, TOKEN_SHAPE_G, TOKEN_RE, FILE_TOKEN, ISSUE_TOKEN_LINE, SLUG_INSTALL, SLUG_SEAT,
  AGENT_NAME_RE, INGEST_PATH, LABEL, CRON_BEGIN, CRON_END, CRON_COMMENT, TODO_KEY, TOKEN_FILE_NAME, SEATS, PROFILE_MARK,
  RESTART_WAIT_S, ARRIVAL_WAIT_S, SYSTEM_SID, ADMINS_SID, Refusal, refuse, say, warn, trace, step, sleepSync, exists,
  sha256, reporter, which, readJson, versionOf, same };
