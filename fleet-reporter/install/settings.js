/* fleet-reporter/install/settings.js — settings.json: the hooks, the to-do tools key, the statusLine and light hooks. */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');

const { TODO_KEY, refuse, say, step, exists, reporter, readJson, versionOf, same } = require('./base.js');
const { hookCommand, lightCommand, parseReporterCommand, isReporterCommand, isCanonicalForm, commandSeat, hookMatcher,
  CRON_SAFE } = require('./platform.js');
const { writeConfig } = require('./config.js');
const { restart } = require('./supervisor.js');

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
/* `before` and `after` without the reporter's entries and without the keys `may` names. */
function strippedForCompare(before, after, platform, js, may) {
  const a = withoutReporter(before, platform, js), b = withoutReporter(after, platform, js);
  if (may.statusLine !== undefined) { delete a.statusLine; delete b.statusLine; }
  if (may.todo) {
    for (const x of [a, b]) if (x.env && typeof x.env === 'object') { delete x.env[TODO_KEY]; if (!Object.keys(x.env).length) delete x.env; }
  }
  return [a, b];
}
/* `statusLineChange`, `todoSetChange`, `todoRemoveChange` and `canonicalChange` each add to `bad` what they find wrong
 * in `after`: a key `may` names changed to something the step does not write, or a reporter command in another form. */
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

module.exports = { readSettings, refuseOtherSeat, wireHooks, withoutReporter, checkPreserved, writeSettings,
  setTodoTools, lightSwitch, hooks, todoTools, statusline };
