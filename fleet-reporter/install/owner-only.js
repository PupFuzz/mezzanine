/* fleet-reporter/install/owner-only.js — a directory or a file held to this account alone, on each OS, and the run's
 * attempt directory, which is one. */
'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const { SYSTEM_SID, ADMINS_SID, refuse, say, warn, trace } = require('./base.js');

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

module.exports = { powershell, sid, aclCheck, roaming, ownerOnlyDir, permOf, attemptDir, dropAttempt };
