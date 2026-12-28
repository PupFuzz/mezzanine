/* fleet-reporter/install/seats.js — the seats an account holds on disk (plan-13117 § 8.2–8.5), the Claude Code profile
 * each is in, and a seat's COORD_CONFIG. */
'use strict';

const fs = require('fs');

const { SLUG_SEAT, refuse, say, step, exists, readJson } = require('./base.js');
const { seatTable } = require('./platform.js');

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

/* COORD_CONFIG for the run's seat, read once per seat: its profile's settings files are what its sessions see. */
function resolver(ctx, quiet) {
  const T = ctx.T;
  if (T.cc === undefined) {
    T.cc = coordConfig(T);
    if (!quiet) { step('resolver'); say(T.cc ? 'COORD_CONFIG ' + T.cc : 'COORD_CONFIG: no settings file sets it'); }
  }
  return T.cc;
}
/* A further seat's record of its profile, PROFILE_MARK, written into its config directory with the first file
 * that directory holds, so a run that stops after it can be resumed from that profile (`resolveSeat`). */
function recordProfile(T) {
  if (T.profileMark === null) return;
  if (recordedProfile(T) === T.profile) return;
  fs.writeFileSync(T.profileMark, T.profile + '\n', { mode: 0o600 });
  say(`seat ${T.seatId} is in the Claude Code profile ${T.profile}: recorded in ${T.profileMark}`);
}

/* The seat a step acts for, and where it is wired: the operator's check of how an agent must be launched to report
 * as this seat (plan-13117 § 8.3), since the server cannot see the launch. */
function seatLine(T) {
  const id = T.seatId === null ? configSeatId(T.config) : T.seatId;
  return `seat ${id === null ? '<no readable config>' : id} · config ${T.config} · profile ${T.profile}`
    + (T.seatId === null ? ' (the account\'s first seat)' : '');
}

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

module.exports = { coordConfig, resolver, profileOf, recordedProfile, recordProfile, seatDirs, configSeatId,
  accountSeats, seatListing, usable, seatLine, profileChecklist };
