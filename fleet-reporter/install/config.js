/* fleet-reporter/install/config.js — the config writer, and the reader of a config's sites. */
'use strict';

const fs = require('fs');
const path = require('path');

const { TOKEN_RE, refuse, say, warn, exists, reporter } = require('./base.js');
const { ownerOnlyDir, permOf } = require('./owner-only.js');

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
/* The config's sites, keyed for matching, for the rotation's and add-site's refusals with a listing. */
const listing = (cfg) => cfg.sites.map((s) => `  site ${s.name}: ${s.ingest_url}`).join('\n');
function configSites(T) {
  const r = reporter().loadConfig(T.config);
  if (!r.config) refuse(`cannot read ${T.config}: ${r.errors.join('; ')}`);
  return { cfg: r.config, sites: r.sites };
}

module.exports = { writeConfig, listing, configSites };
