/* fleet-reporter/install/uninstall.js — uninstall (D6 § 3.5). */
'use strict';

const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const { TOKEN_SHAPE, TODO_KEY, SEATS, refuse, say, step, exists, reporter, readJson, same } = require('./base.js');
const { seatTable, isReporterCommand } = require('./platform.js');
const { attemptDir } = require('./owner-only.js');
const { seatDirs, accountSeats, seatListing } = require('./seats.js');
const { readCrontab, cronReplace, installCrontab, launchctl, guiDomain, lockHolder,
  stopFlusher } = require('./supervisor.js');
const { readSettings, withoutReporter, checkPreserved, writeSettings } = require('./settings.js');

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
    return `revoke prefix \`${s.token.slice(0, 12)}\` on ${host}'s Agent tokens page (site ${s.name})`;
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
  // Its config is gone by now, so the seat has no restart for a refusal to name.
  if (exists(T.js)) stopFlusher(T, ''); else say('no artifact installed: no flusher to stop');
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

module.exports = { uninstall };
