/* fleet-reporter/install/token-file.js — the token file: parse, guard, read, take, remove, and `issue-file`, which
 * makes one. */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const { TOKEN_SHAPE_G, TOKEN_RE, FILE_TOKEN, ISSUE_TOKEN_LINE, SLUG_INSTALL, SLUG_SEAT, INGEST_PATH, ADMINS_SID,
  Refusal, refuse, say, warn, step, exists, reporter } = require('./base.js');
const { samePath } = require('./platform.js');
const { powershell, sid, aclCheck, ownerOnlyDir, permOf } = require('./owner-only.js');
const { recordProfile } = require('./seats.js');

// ── the token file: one parser, v1, v2 and v3 ──────────────────────────────────────────────────────────

/* THE ONE READER OF A TOKEN FILE'S BYTES (D6 § 4.2). v1 is the token alone with an optional line feed. v3 —
 * what the Agent tokens page saves since card#13117 — is exactly three `<key> <value>` lines, `token`,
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
 * refusal is new with the installer (the runbook's writer took the last of several). A refusal carries the echo,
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
    if (e instanceof Refusal) refuse(`${e.message}: NOTHING WRITTEN. Treat the token as exposed: revoke its prefix on the Agent tokens page and issue another`);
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
    say(`token-take: WARNING: ${p}, in ${path.dirname(path.resolve(p))}, could be read by other local accounts for ${Math.max(0, Math.round((Date.now() - born) / 1000))} s (${reach.principals}); revoke this prefix on the Agent tokens page and issue again if you are unsure`);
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

// ── issue-file ────────────────────────────────────────────────────────────────────────────────────────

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
    if (T.platform === 'win32') refuse('issue-file --prompt reads /dev/tty, which Windows does not have: issue the token on the Agent tokens page and save the file instead: NOTHING WRITTEN');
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
  fs.writeSync(fd, 'Paste the token from the Agent tokens page (it is not shown), then press Enter: ');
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

module.exports = { parseTokenFile, parseIssueOutput, siteKey, ingestUrlOf, readTokenFile, tokenTake, removeTokenFile,
  issueFile };
