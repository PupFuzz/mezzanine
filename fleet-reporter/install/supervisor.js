/* fleet-reporter/install/supervisor.js — the supervised start on each OS and the flusher it starts: the crontab,
 * launchd, the lock, stop, holder, start and restart. */
'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');

const { RESTART_WAIT_S, Refusal, refuse, say, step, sleepSync, exists, reporter, which } = require('./base.js');
const { cronMarks, cronBlock, launchdPlist, lockPath, CRON_SAFE } = require('./platform.js');
const { powershell, attemptDir } = require('./owner-only.js');
const { coordConfig, resolver } = require('./seats.js');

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

// ── the flusher: lock, stop, holder, start ────────────────────────────────────────────────────────────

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
 *            names no flusher: nothing is signalled and nothing is refused, and the stop and the Windows start
 *            remove the lock (`removeDeadLock`);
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
/* Remove the `flusher.lock` of a flusher that no longer runs, `held` being what it says. A flusher that is killed or
 * crashes leaves its lock, and one younger than K.LOCK_STALE_MS turns every new start away, whoever makes it. Read again
 * first: a start that has taken the lock since keeps it. */
function removeDeadLock(T, held) {
  const now = readLock(T);
  if (!held || !now || now.pid !== held.pid || now.started_at !== held.started_at) return;
  fs.rmSync(lockPath(T), { force: true });
  say(`removed flusher.lock naming pid ${held.pid}`);
}
/* Stop the flusher `flusher.lock` names, by pid, only when that pid runs this artifact's `flusher`. Returns
 * the pid it stopped, or null when none ran. `retry` ends the refusal of a flusher that did not stop: the command that
 * tries again. */
function stopFlusher(T, retry = ': run install.js restart to try again') {
  const h = lockHolder(T);
  if (!h.live) { say(`${h.why}: no flusher to stop, nothing signalled`); removeDeadLock(T, h.held); return null; }
  const held = h.held, pid = held.pid;
  const bound = stopBoundMs(T);
  // On Windows process.kill terminates outright; D1 § 2.3 absorbs that (state is saved by temp file and rename).
  process.kill(pid, T.platform === 'win32' ? undefined : 'SIGTERM');
  const t0 = Date.now();
  while (alive(pid)) {
    if (Date.now() - t0 > bound) refuse(`flusher pid ${pid} still running ${bound / 1000} s after it was told to stop, past K.FLUSH_MS + K.REQUEST_MS x (1 + 2 x laneDrain rounds): NOT STOPPED${retry}`);
    sleepSync(250);
  }
  say(`flusher pid ${pid} exited ${Math.round((Date.now() - t0) / 1000)} s after ${T.platform === 'win32' ? 'it was terminated' : 'SIGTERM'}`);
  removeDeadLock(T, held);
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
 * loser exit 0 at once, so this file holds no copy of the respawn's lock logic. The lock of a flusher
 * that no longer runs is removed first, since nothing makes a second start. Then a wait, bounded by the artifact's
 * K.LOCK_STALE_MS, for a lock naming a live pid. */
function startFlusherWin32(ctx) {
  const T = ctx.T;
  const env = Object.assign({}, process.env);
  const cc = resolver(ctx, true);
  if (cc) env.COORD_CONFIG = cc; else delete env.COORD_CONFIG;
  if (T.configArg) env.FLEET_REPORTER_CONFIG = T.configArg;
  const left = lockHolder(T);
  if (!left.live) removeDeadLock(T, left.held);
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
/* What a plain `install.js` run that ends at a restart or a stop still owes: every step after it. */
const FINISH_INSTALL = 'run install.js again to finish the install';
/* Stop the running flusher and have the OS's start run the installed build, then check it does (U6). A caller
 * that changes the config writes it before it restarts, so a refusal here, a timeout included, leaves the new value
 * in place: the message says so, in words that stay true for a caller that changed nothing. `owed` is what the user
 * must still do once the restart succeeds: a refusal ends the caller before its closing line, and a later run of
 * install.js prints no such line, so the message carries it. */
function restart(ctx, owed) {
  try { restartFlusher(ctx); } catch (e) {
    if (e instanceof Refusal) e.message += '. Any setting changed before this restart is already saved' + (owed ? `. Once the restart succeeds, ${owed}` : '');
    throw e;
  }
}
function restartFlusher(ctx) {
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

// ── the supervisor ─────────────────────────────────────────────────────────────────────────────────────

function nodeForCron() {
  const w = which('node');
  return w ? fs.realpathSync(w) : process.execPath;
}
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
    // A later run finds the crontab current and stops nothing here, so the flusher needs its own restart first.
    stopFlusher(T, `: run install.js restart to try again. Once the restart succeeds, ${FINISH_INSTALL}`);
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

module.exports = { readCrontab, cronReplace, installCrontab, launchctl, guiDomain, launchdPid, lockHolder, stopFlusher,
  holderRuns, holder, restart, FINISH_INSTALL, cronInputs, supervisor };
