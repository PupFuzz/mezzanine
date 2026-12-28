/* fleet-reporter/install/checks.js — the checks a run ends with. */
'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const { TOKEN_RE, refuse, say, warn, step, reporter, readJson, versionOf } = require('./base.js');
const { lockPath } = require('./platform.js');
const { aclCheck } = require('./owner-only.js');
const { resolver, seatLine } = require('./seats.js');
const { launchdPid, lockHolder, holderRuns } = require('./supervisor.js');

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

module.exports = { configCheck, selftest, health, arrivalBaseline, arrival, ancestry };
