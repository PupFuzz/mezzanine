#!/usr/bin/env node
'use strict';
/*
 * fleet-reporter.js — the Mezzanine seat telemetry producer.
 *
 * ONE FILE, NO DEPENDENCIES, NODE >= 18. Built to `docs/design/EVENT-SCHEMA.md` (D1), which is
 * the wire contract and the authority for every number, field and enum below. Where this file
 * cites a section (§ 6.5, § 8.3, …) it is citing D1; the citation is a pointer, never a second
 * copy of the rule. Where D1 was silent and a choice had to be made, the comment says
 * "D1-SILENT" and states the choice and why — those are the lines a reviewer should read first.
 *
 * SIX SUBCOMMANDS (§ 2.1):
 *   node fleet-reporter.js hook <HookName>   one-shot: read stdin, append, exit 0
 *   node fleet-reporter.js statusline        one-shot: sample context, pass the status line through
 *   node fleet-reporter.js flusher           long-lived, one per seat: a lane per site (§ 3.1) — its cursor,
 *                                            its one persisted request, its heartbeat
 *   node fleet-reporter.js selftest          one-shot: the § 6.14 checks this build implements
 *   node fleet-reporter.js deliver <HookName>   one-shot, on a seat with light hooks (§ 2.4): make the tray and put
 *                                            stdin in it; without a tray, the `hook` subcommand
 *   node fleet-reporter.js rouse             one-shot, on a seat with light hooks: replace a dead or frozen flusher
 *
 * THE SIX RULES THAT PROTECT THE SEAT (§ 2.2) ARE THE POINT OF THIS FILE, not a feature of it.
 * A hook that blocks, prints, or exits non-zero damages the agent it is watching:
 *   P-1 always exit 0        — every entry point is wrapped; `process.exit(0)` in a `finally`.
 *                              exit 2 is the harness's BLOCK signal: a PreToolUse exiting 2
 *                              kills the tool call outright and feeds our stderr to the model.
 *   P-2 no stdout from hook  — hook stdout is harness control input, and on SessionStart /
 *                              UserPromptSubmit it is injected into the MODEL'S CONTEXT.
 *   P-3 no network in hook   — a WAN round-trip inside a hook taxes every tool call on the seat.
 *   P-4 sync appends only    — every write is a `writeSync` on a descriptor opened 'a'; no
 *                              `await` between the first write and the exit.
 *   P-5 p99 < 250 ms         — measured by the acceptance suite, worst case = a 64-call reap.
 *   P-6 never print a token  — see `redactSecrets()`; the config token never reaches any stream.
 *   P-7 detached respawn     — `{detached, stdio:'ignore', windowsHide, cwd: os.homedir()}` + `unref()`.
 *
 * WINDOWS IS A FIRST-CLASS TARGET beside Linux and macOS, and `install.js` installs on all three. Consequences that
 * are easy to lose in review: LF is written explicitly and `os.EOL` is never used, so fixtures
 * are byte-identical on both platforms; no file is ever renamed over a path another process may
 * hold open; bucket filenames come from the clock so rotation needs no rename at all; every
 * spawn passes `windowsHide` so a respawn never flashes a console window on the seat.
 *
 * READ THE SPOOL AS APPEND-ONLY, ALWAYS. Claude Code runs tool calls in parallel, so several
 * hook processes are alive at once. Nothing here ever read-modify-writes a file another process
 * may be writing — that pattern is a lost-update generator, and a lost `open` record is not a
 * lost statistic: it is a call the reporter can no longer close, a seat that renders `working`
 * for fifteen minutes after it went idle (§ 8.2).
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

/* THE HOOK PATH LOADS NO NETWORK MODULE, AND THAT IS P-3 MADE STRUCTURAL RATHER THAN OBSERVED.
 * `https`, `zlib` and `child_process` are required LAZILY, inside the functions that use them,
 * for two reasons and both are load-bearing:
 *   1. MEASURED on this machine: `node -e ''` costs 197 ms, and adding
 *      require('https')+require('zlib')+require('child_process') costs 67 ms more — 27 % of
 *      P-5's whole 250 ms budget, spent on every hook fire, for modules a hook must never use.
 *      The reporter's own work, by contrast, measured ~13 ms.
 *   2. P-3 says "the hook subcommand contains no HTTP client call". A rule like that is only as
 *      good as the next edit. With the client absent from the module graph of a hook process,
 *      a hook that tried to POST would have to require it first — which is a visible, greppable
 *      act rather than an innocent-looking call to something already in scope. */
const lazy = (name) => require(name);

/* THE ARTIFACT'S OWN VERSION LINE, independent of the repository's `VERSION` and of `SCHEMA_VERSION`
 * (docs/VERSIONING.md § The reporter's own version owns how it is sized). It moves in the same PR as any
 * change to a file a reporter update ships, and `bin/reporter-version-guard.py` fails a PR that changes
 * one without moving it, so two different builds never report the same version. Each version's row in
 * `fleet-reporter/UPDATES.md` says what an upgrading seat must apply. */
const REPORTER_VERSION = '0.11.17';
const SCHEMA_VERSION = 1;

/* ── Every number this file uses, from § 14 and the section that derives it ──────────────────────────────── */
const K = {
  EVENT_CAP: 4096,               // § 4.4 one serialized event
  DESCRIPTOR_CAP: 200,           // § 7.4
  TITLE_CAP: 120,                // § 7.4
  SANITIZE_MAX: 4096,            // § 7.3 the characters of one value the redactor reads
  BATCH_EVENTS: 200,             // § 4.4
  BATCH_BYTES: 262144,           // § 4.4 256 KiB
  SPOOL_BYTES: 33554432,         // § 11.3 32 MiB
  RESIDENCY_MS: 8 * 86400000,    // § 11.3 8 days
  FLUSH_MS: 10000,               // § 9.1 — the seat pass and each lane's timer pass; for a spooled line, the
                                 // backstop behind the spool watch
  WAKE_LINGER_MS: 100,           // § 11.5 — a wake waits this long, so one hook's several lines travel together
  WAKE_GAP_MS: 2000,             // § 11.5 — a wake-driven drain starts no sooner than this after that lane's
                                 // previous one, or after a timer pass that sent spooled lines. It bounds what a
                                 // busy agent's reporting costs its host, and a seat's requests under § 12.3's limit
  WAKE_MISSED_AFTER_MS: 2000,    // § 11.5 — the age past which an unannounced line counts `flush_wake_missed`
  HEARTBEAT_MS: 60000,           // § 9.1
  SUBAGENT_IDLE_MS: 60000,       // § 14 *Subagent idle threshold* — a bound subagent with no call open under
                                 // it and no hook from it for this long is reported `idle` (§ 6.15); held equal to § 14's cell
                                 // by the selftest
  BACKOFF_BASE_MS: 2000,         // § 11.5
  BACKOFF_MAX_MS: 120000,        // § 11.5
  RETRY_AFTER_CAP_S: 600,        // § 11.5
  REQUEST_MS: 15000,             // § 3.5 total request deadline
  HEALTH_MS: 600000,             // § 6.14 names it — the flusher's health-probe cadence while its last
                                 // probe measured both network checks; otherwise it re-probes on
                                 // HEARTBEAT_MS (flusherMain). § 14 has no row for this figure
  CONNECT_MS: 5000,              // § 3.5 connect deadline
  GZIP_MIN: 8192,                // § 3.5
  LOCK_STALE_MS: 90000,          // § 2.3 1.5 heartbeat intervals
  OPEN_CALLS: 64,                // § 8.2
  TOMBSTONES: 64,                // § 8.2
  SESSIONS: 16,                  // § 8.2
  TOMBSTONE_MS: 900000,          // § 8.2 15 min, == the ordinary orphan timeout
  CLEAR_PAIR_MS: 30000,          // § 8.4 the window inside which SessionStart(clear) pairs with the one
                                 // unpaired clear-ended session; ~12x the largest measured gap
  CLEAR_GAP_MS: 5000,            // § 8.4 2x the largest measured SessionEnd(clear)->SessionStart(clear) gap
                                 // (2.49 s, 2.1.296): SessionEnd(clear)'s window for an unpaired clear-started
                                 // session, and the age past which any pairing counts `clear_pair_late`
  COMPACTION_MS: 600000,         // § 6.10 10 min
  SILENCE_MS: 5400000,           // § 6.2 90 min
  SAMPLE_STALE_MS: 300000,       // § 6.9 300 s
  SAMPLE_TTL_MS: 86400000,       // § 11.1 24 h
  INDEX_FOLD_MAX: 8388608,       // § 8.2 8 MiB
  COUNTERS_CAP: 1536,            // § 6.14 1.5 KiB
  BADGE_WINDOW_MS: 86400000,     // § 9.3 24 h — a member is raised while a counter that raises it
                                 // rose within this window
  BUCKET_GRACE_MS: 5000,         // § 11.1 20x the P-5 hook budget
  WRITE_LOCK_WAIT_MS: 100,       // § 11.2 the most a writer waits for the seat write lock: 40% of P-5
  WRITE_LOCK_STALE_MS: 1000,     // § 11.2 4x P-5 — a live holder's section is far inside it
  WRITE_LOCK_POLL_MS: 1,         // § 11.2
  WRAPPED_STATUSLINE_MS: 1000,   // § 6.11
  STATUSLINE_CADENCE_MS: 60000,  // § 6.11
  STATUSLINE_BUCKET_PCT: 5,      // § 6.11
  Q_CORRUPT_CAP: 262144,         // § 11.1 256 KiB
  Q_REJECTED_CAP: 1048576,       // § 11.1 1 MiB
  REJECTED_TXT_CAP: 65536,       // § 11.1 64 KiB
  LOG_DAY_CAP: 1048576,          // § 11.1 1 MiB/day
  LOG_RETAIN_DAYS: 2,            // § 11.1
  CONSOLE_TAIL_BYTES: 1048576,   // § 6.3 1 MiB — the most of a transcript's tail one hook reads
  CONSOLE_CHUNK_BYTES: 65536,    // § 6.3 the step that walk takes back from the end
  SITES_MAX: 4,                  // § 3.1 / § 14 "Sites per seat" — Chosen: 2x the two deployment targets,
                                 // checked against § 3.5's uplink (10.4 s of a 15 s deadline at 4)
  SITE_EVENTS_PER_HOUR: 20000,   // § 12.3 / § 11.5 — the server's per-seat event limit, PINNED here to pace
                                 // a drain; the acceptance suite holds it equal to RateLimiter::EVENTS_LIMIT
  SEND_WINDOW_MS: 3615000,       // § 11.5 / § 14 — Derived: the server's 3,600 s window + one 15 s request deadline
  HEARTBEAT_HEADROOM: 120,       // § 11.5 / § 14 — Chosen: 2x the 60 heartbeats an hour holds
  TODO_MAP_ENTRIES: 64,          // § 14 *Entries per session map* — the open-call cap reused; an LRU
                                 // that evicts, so it bounds memory and never refuses (§ 6.16)
  TODO_RETAINED_SESSIONS: 32,    // § 14 *Retained session maps* — twice SESSIONS; past it the
                                 // least-recently-touched CLOSED session's to-do state is dropped (§ 6.16)
  BOARD_USER_MAX: 4294967295,    // § 14 *`board_user_id` bound* — D2 § 6.4's INT UNSIGNED
  INBOX_FILES: 512,              // § 2.4 — with this many deliveries waiting, the light step drops its own
  INBOX_BYTES: 33554432,         // § 2.4 32 MiB — with this much waiting, the light step drops its own
  INBOX_FILE_BYTES: 4194304,     // § 2.4 4 MiB — the most of one payload the light step writes
  INBOX_ROUSE_EVERY: 64,         // § 2.4 — each time this many more are waiting, the light step starts one `rouse`
  INBOX_PARTIAL_MS: 30000,       // § 2.4 — how long an incomplete delivery is left for its writer to finish
  INBOX_BATCH: 32,               // § 2.4 — deliveries interpreted between two renewals of the flusher's lock
};

/* ── Harness-sourced enum value sets (§ 6.0). ─────────────────────────────────────────────────
 * These are transcriptions of another product's declarations, so they are not trusted: `selftest`'s
 * `harness_payload_keys` check fails on a vendored fixture that carries a value outside its set, and
 * D1's own § 6.0 binds them to the installed binary. An unrecognised value is COERCED to the
 * field's unknown member and counted; it never reaches the wire (§ 6.0 rule 4), because the
 * ingest validates these sets and one unannounced harness value would otherwise turn into a
 * 422, a rejected 200-event batch, and a permanent quarantine.                               */
const ENUM = {
  session_start_source: ['startup', 'resume', 'clear', 'compact', 'fork'],
  session_end_reason: ['clear', 'resume', 'logout', 'prompt_input_exit', 'other'],
  precompact_trigger: ['manual', 'auto'],
  stopfailure_error: ['rate_limit', 'overloaded', 'server_error', 'authentication_failed',
    'billing_error', 'invalid_request', 'model_not_found', 'max_output_tokens',
    'oauth_org_not_allowed', 'account_on_hold', 'unknown'],
};

/* § 6.12's lookup table — this reporter's one home for the notification_type value set. A type
 * with a row here produces `notification_kind`; every other declared member is a real
 * notification that is NOT a request for human attention, and emitting for it would put the
 * desk into a false `blocked` — the exact mirror of the false-idle defect D1 exists to prevent.
 * `idle_prompt` is the member that LOOKS like a wait on a human and is not: the harness fires it
 * about a minute after Claude finishes responding when nobody has typed since, so it is a timer on
 * human ABSENCE, and the seats it fires on are exactly the ones that just finished a turn cleanly
 * and are available for work. Emitting for it would render every such seat `blocked` from a minute
 * after it went quiet until its next event (D2 § 4.3 rule 1). It is in the suppressed list below,
 * which is the same set as § 6.12's no-emit row. The suppression is never silent:
 * `notification_not_attention.<type>` counts each one, and membership of that list is what keeps a
 * type the gate DECIDED against from also being counted as one this reporter has never seen. */
const NOTIFICATION_KIND = {
  permission_prompt: 'permission_required',
  worker_permission_prompt: 'permission_required',
  agent_needs_input: 'input_awaited',
  elicitation_dialog: 'elicitation',
  elicitation_url_dialog: 'elicitation',
};
const NOTIFICATION_NOT_ATTENTION = ['idle_prompt', 'auth_success', 'agent_completed',
  'elicitation_complete', 'elicitation_response', 'push_notification', 'computer_use_enter',
  'computer_use_exit', 'quota_auto_resume_fired', 'quota_auto_resume_disabled',
  'quota_auto_resume_stale'];

/* § 6.3 — how each prompt the HARNESS submits opens, by kind; a person's opens with none of them. The hook's
 * payload names no submitter, so these tags, which the harness writes for a program to read, are the one thing
 * that tells the two apart. The list is closed, and `harnessPromptKind` is its only reader. A scheduled task's
 * prompt carries no tag, so it cannot be listed and reads as a person's (§ 6.13). */
const HARNESS_PROMPT_OPENINGS = {
  helper_report: '<task-notification>',
  channel_event: '<channel source=',
  helper_handback: '<agent-message from=',
  session_message: '<cross-session-message from=',
};
function harnessPromptKind(prompt) {
  if (prompt === null) return null;
  for (const kind of Object.keys(HARNESS_PROMPT_OPENINGS)) if (prompt.startsWith(HARNESS_PROMPT_OPENINGS[kind])) return kind;
  return null;
}

/* § 6.13 — the `session.start` sources that can follow a killed harness, at which the server ends every request
 * the seat had open before it (`Projector::RESTART_SOURCES`) and this reporter forgets the same ones. */
const RESTART_SOURCES = ['startup', 'resume', 'fork'];

/* § 9.3's degradation members, in that section's order — the array's bound IS this list's
 * length (§ 9.3: "Twelve members, and the array's bound is twelve"). Each maps to the counters
 * that raise it; a member is present when ANY of them ROSE within K.BADGE_WINDOW_MS of that
 * heartbeat (`windowedCounters` selects them, `buildDegraded` maps them). */
const DEGRADED = [
  // `spool_append_failed.<tree>` is a LOSSY raiser and not an informational one: an append that
  // fails discards the record it carried — an event, a counter delta, an index entry — which is
  // precisely what § 9.3 defines `lossy` to mean. It raises no NEW member, so § 9.3's "twelve
  // members, and the array's bound is twelve" is untouched.
  ['lossy', ['spool_dropped_events', 'spool_corrupt_lines', 'events_rejected_dropped', 'oversize_event_dropped', /^spool_append_failed\./,
    'inbox_dropped', 'inbox_unreadable', 'inbox_failed', 'inbox_lost']],
  ['batches_rejected', ['batches_rejected']],
  ['harness_contract_moved', ['hook_name_mismatch', 'payload_key_missing.is_interrupt', /^payload_key_missing\./]],
  ['reporter_behind', [/^enum_value_unknown\./]],
  ['value_clamped', [/^value_clamped\./]],
  ['counters_omitted', ['data_truncated.reporter.heartbeat.counters']],
  ['index_overflow', ['open_call_index_overflow', 'open_session_index_overflow', 'index_fold_truncated']],
  ['invalid_tool_name', ['invalid_tool_name']],
  ['bad_session_id', ['bad_session_id']],
  ['config_invalid', ['config_invalid']],
  ['statusline_degraded', ['wrapped_statusline_failures']],
  ['epoch_reset', ['state_reset']],
];

/* § 9.4's predicates. Every classifying predicate reports BOTH branch counts, because the
 * incident this design is written around (§ 3.4) was a predicate that went silently constant
 * and stayed wrong for 30 days. Adding a predicate without adding it here is a review-blocking
 * defect there; `selftest`'s `predicate_discrimination` check asserts the set is complete. */
const PREDICATES = ['descriptor_allowlisted', 'clear_reap_by_session_end', 'agent_scope_subagent',
  'bash_description_present', 'prompt_from_harness'];

/* The `selftest` checks § 6.14's member table declares — the same set the subcommand runs and
 * the heartbeat reports, so the two cannot drift apart. */
const SELFTEST_CHECKS = ['config_readable', 'tls_verify', 'schema_version_accepted', 'token_accepted',
  'sanitizer_fixtures', 'predicate_discrimination', 'harness_payload_keys',
  'protocol_agent_name_in_roster', 'rt_name_ok'];
/* The checks that are a fact about ONE SITE (§ 6.14): each lane measures its own, and the
 * one-shot subcommand reports a block per site and aggregates these four into `checks`. */
const SITE_CHECKS = ['config_readable', 'tls_verify', 'schema_version_accepted', 'token_accepted'];
const NETWORK_CHECKS = ['tls_verify', 'schema_version_accepted', 'token_accepted'];

/* § 9.3's PER-SITE delivery set: kept in each site's `state.json` entry under these names.
 * A heartbeat carries, for each, that site's total plus the seat-level total of the same name. */
const PER_SITE_COUNTERS = ['events_sent', 'batches_ok', 'batches_retried', 'batches_rejected',
  'events_rejected_dropped', 'oversize_event_dropped', 'spool_dropped_events',
  'quarantine_rejected_dropped', 'config_invalid', 'auth_refused'];

/* Always-present delivery counters — serialized FIRST under § 6.14's reduction rule, so a seat
 * with too many kinds of trouble to fit 1.5 KiB still reports the ones delivery depends on. */
const ALWAYS_COUNTERS = ['events_emitted', 'events_sent', 'spool_dropped_events',
  'spool_corrupt_lines', 'batches_ok', 'batches_retried', 'batches_rejected',
  'events_rejected_dropped'];

/* ── Clock ────────────────────────────────────────────────────────────────────────────────────
 * D1-MANDATED INJECTION: AT-16's third case drives an 8x200 run across a simulated UTC hour
 * boundary, which requires "the reporter takes its clock from an injectable source in tests"
 * (§ AT-16). FLEET_REPORTER_NOW_MS is that source. It shifts time only; it gates nothing, and
 * no identity, transport or emission decision reads it (§ 3.4 rule 1).                        */
const CLOCK_OFFSET = (() => {
  const v = process.env.FLEET_REPORTER_NOW_MS;
  if (!v) return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n - Date.now() : 0;
})();
const now = () => Date.now() + CLOCK_OFFSET;

/* rfc3339_ms — always three fractional digits, always UTC, always Z (§ 6.0). */
const rfc3339 = (ms) => new Date(ms).toISOString();

/* ULID: 48-bit ms timestamp + 80 random bits, Crockford base32, lexicographically sortable by
 * mint time (§ 6.0). Generated inline from crypto.randomBytes — a dependency for 26 characters
 * would be a supply-chain surface on every agent machine (§ 2.1). */
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function ulid(atMs) {
  let t = Math.floor(atMs === undefined ? now() : atMs);
  let head = '';
  for (let i = 0; i < 10; i++) { head = CROCKFORD[t % 32] + head; t = Math.floor(t / 32); }
  const rnd = crypto.randomBytes(10); // 80 bits -> exactly 16 base32 characters
  let bits = 0, n = 0, tail = '';
  for (const b of rnd) {
    bits = (bits << 8) | b; n += 8;
    while (n >= 5) { n -= 5; tail += CROCKFORD[(bits >> n) & 31]; bits &= (1 << n) - 1; }
  }
  return head + tail;
}

const utcBucket = (ms) => rfc3339(ms).slice(0, 13).replace(/[-T]/g, ''); // YYYYMMDDHH
const utcDay = (ms) => rfc3339(ms).slice(0, 10).replace(/-/g, '');       // YYYYMMDD
const bucketEndMs = (b) => Date.UTC(+b.slice(0, 4), +b.slice(4, 6) - 1, +b.slice(6, 8), +b.slice(8, 10)) + 3600000;
const bytes = (s) => Buffer.byteLength(s, 'utf8');

/* ── Config (§ 3.1) ──────────────────────────────────────────────────────────────────────────
 * The config file is the ONLY source of the reporter's identity. Identity is never inferred
 * from hostname, cwd, username, process tree, or any harness variable — § 3.4 is written about
 * a seat-detection predicate keyed on an undocumented harness env var that went silently
 * constant and left two consumers dark for 30 days.
 *
 * THE CONFIG PATH (§ 2.1, § 3.1). Two selectors name WHICH FILE to read and nothing else, in this
 * order: `--config <path>` after the subcommand's own arguments (`hook <HookName> --config <path>`,
 * `statusline --config <path>`, `selftest --config <path>`), then FLEET_REPORTER_CONFIG, then the
 * per-OS default. No identity value comes from either, so § 3.4 rule 1 is untouched: the identity
 * is still file-resident, and a path that cannot be read is a loud `config_readable` failure —
 * never a fall-back to the next selector, which would report as another seat.
 *
 * The argv selector exists for a seat beyond an account's first (§ 2.1's per-seat rows): its hook
 * command names its own config, and Windows runs that command with no inline environment
 * assignment. `argv[2]` stays the hook name; the flag is a suffix the contract leaves free. The
 * environment selector stays for the supervisor's start and for a hook's respawn, which hands its
 * flusher the path it was itself given (`maybeRespawnFlusher`). */
function configPath() {
  const rest = process.argv.slice(['hook', 'deliver'].includes(process.argv[2]) ? 4 : 3);
  if (rest[0] === '--config') return rest.length > 1 ? rest[1] : '';
  if (process.env.FLEET_REPORTER_CONFIG) return process.env.FLEET_REPORTER_CONFIG;
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
      'fleet-reporter', 'config.json');
  }
  return path.join(os.homedir(), '.config', 'fleet-reporter', 'config.json');
}

const SLUG_INSTALL = /^[a-z0-9][a-z0-9-]{1,31}$/;
const SLUG_SEAT = /^[a-z0-9][a-z0-9-]{1,47}$/;
const TOKEN_RE = /^mzn_[A-Za-z0-9_-]{43}$/;
/* § 3.1's `protocol_agent_name`: the `slug` vocabulary of § 6.0 (lowercase `[a-z0-9-]`, so a
 * character is a byte) and the 48 B bound § 6.14's row states as a figure because the ingest refuses
 * a heartbeat over it (§ 12.1 step 10). The acceptance suite re-reads that figure out of § 6.14 and
 * drives a name at it and one byte past it, so this literal cannot drift from the row unseen. */
const AGENT_NAME_RE = /^[a-z0-9-]{1,48}$/;
/* Whether `new URL` parses `s`: the parser every request runs on `ingest_url` and `proxy_url`, so a
 * value that passes the config check is one the request can use. */
function parsesAsUrl(s) {
  try { new URL(s); return true; } catch (e) { return false; }
}

/* § 3.1's four TRANSPORT keys: the single-site form carries them at the top level, the multi-site form
 * inside each element of `sites`, and a file carries exactly one of the two. */
const TRANSPORT_KEYS = ['ingest_url', 'token', 'ca_file', 'proxy_url'];

/* § 3.1's SITE KEY, and the one function of it: `new URL(u)` with its userinfo cleared, read
 * back as `href`, so a host in capitals, a `:443` written out or left implicit, and a userinfo that differs
 * or is absent all key one server. It has exactly two uses — the uniqueness rule in `loadConfig` and the
 * hash `state.json` binds a site's entry to (`siteEntry`) — and nowhere else. Returns null for a URL that
 * does not parse, which `validateSite` has already refused by field name. */
function siteKey(u) {
  try { const x = new URL(u); x.username = ''; x.password = ''; return x.href; } catch (e) { return null; }
}
const sha256hex = (s) => crypto.createHash('sha256').update(s).digest('hex');
/* THE SEAT'S IDENTITY. The identity is `seat_id`; `install_id` is OPTIONAL — the installer writes none, and a
 * config that carries one keeps sending it (D1 § 3.1). `seatIdentity` is what goes on the wire for `src` (a
 * config, a persisted request or a spooled event): `install_id` exactly when `src` has one, ahead of `seat_id`.
 * `identityPair` is the string the two hashes cover — `install_id|seat_id`, `install_id` empty when absent — so
 * a seat that carries one keeps the `identity_sha256` its saved state is bound to, and its `config_fingerprint`.
 * These two, `parseConfig`'s pattern check and `readableRequest`'s shape check
 * are the only reads of the key in this file; `fleet-reporter.selftest.py` § 30 reds on any other. */
const seatIdentity = (src) => (src.install_id === undefined
  ? { seat_id: src.seat_id } : { install_id: src.install_id, seat_id: src.seat_id });
const identityPair = (cfg) => `${cfg.install_id === undefined ? '' : cfg.install_id}|${cfg.seat_id}`;
/* What a site's entry is bound to (§ 3.1, *State per site*): the hash of the site key — never the URL,
 * whose userinfo is a secret — and the hash of the seat's identity pair. */
const urlBinding = (site) => { const k = siteKey(site.ingest_url); return k === null ? null : sha256hex(k); };
const identityBinding = (cfg) => sha256hex(identityPair(cfg));

/* ONE SITE'S TRANSPORT RULES (§ 3.1's top-level rows, run per site — the same code under either form, so
 * the two cannot disagree about what a valid URL, token, CA file or proxy is). `label` is the scope every
 * error names: `sites[<name>].` or, for an element with no valid name, `sites[<index>].`. Returns the
 * errors and the one a running flusher re-checks (`caError`). */
function validateSite(site, label) {
  const errors = [];
  const str = (k) => (typeof site[k] === 'string' ? site[k] : null);
  const url = str('ingest_url') || '';
  // § 3.5: an http:// ingest_url is REFUSED at install and at runtime. Fail closed, loudly, on
  // the client's own surface — the bearer token rides the header and cleartext broadcasts it.
  // The prefix alone is not § 3.1's "absolute https:// URL": `https://` and `https://ingest example.org/`
  // pass it, and every request then fails to parse the URL it names. The URL errors name
  // the field and never echo the value: a URL that does not parse is one `registerConfigSecrets` could
  // not take a password out of, so the value would reach `selftest`'s output and the log unredacted.
  if (!/^https:\/\//.test(url)) errors.push(`${label}ingest_url must be an absolute https:// URL (§ 3.5 — http is refused, not downgraded)`);
  else if (!parsesAsUrl(url)) errors.push(`${label}ingest_url is not a parseable URL (§ 3.1)`);
  else if (bytes(url) > 256) errors.push(`${label}ingest_url exceeds 256 B`);
  if (!TOKEN_RE.test(str('token') || '')) errors.push(`${label}token must be mzn_ + 43 base64url characters`);
  for (const k of ['ca_file', 'proxy_url']) {
    if (site[k] !== undefined && site[k] !== null && typeof site[k] !== 'string') errors.push(`${label}${k} must be a string or null`);
  }
  // Only `null` or an absent key means no proxy. The empty string read as unset would send direct
  // around the proxy a network may require; a value that does not parse would fail every request as a
  // retryable proxy error, so the seat would retry forever and deliver nothing; and a value with no
  // `http://` or `https://` scheme (`proxy.corp:3128` parses, as the scheme `proxy.corp:`) names no proxy host.
  if (typeof site.proxy_url === 'string' && !(/^https?:\/\//.test(site.proxy_url) && parsesAsUrl(site.proxy_url))) {
    errors.push(`${label}proxy_url must be an absolute http:// or https:// URL, or null (§ 3.1)`);
  }
  // § 3.5: a `ca_file` that is not an absolute path (the empty string included), or that the seat
  // cannot read, is REFUSED at install and at runtime, like an http:// ingest_url — never replaced by
  // the default trust store.
  const ca = typeof site.ca_file === 'string' ? readCaFile(site).error : null;
  const caError = ca ? `${label}${ca}` : null;
  if (caError) errors.push(caError);
  return { errors, caError };
}

/* Returns {config, errors[], spool, sites[]}. `errors` holds the SEAT-SCOPED errors only, and each of
 * `sites` carries its own (§ 3.1, *What the reporter enforces, and the scope of every error*): a seat
 * error means nothing is sent to any site, a site error means that site's lane sends nothing and every
 * other site is unaffected. `sites` is the configured sites NORMALISED — the single-site form is read as
 * one site named `default`, so nothing downstream ever asks which form a file was in — each
 * `{ name, ingest_url, token, ca_file, proxy_url, errors, caError }`.
 * `spool` is the ONE answer to "where may this process write":
 * the absolute `spool_dir`, or null when the config names none a process can use — absent, empty or
 * relative — and then nothing writes anything. Every writer takes it from here, never from
 * `config.spool_dir`. NEVER throws: a hook with an unreadable config still exits 0 and
 * still writes nothing to stdout (P-1, P-2). A config error is loud on the seat's OWN surface
 * (the log, `config_invalid`, `selftest`) — never on the agent's. */
function loadConfig(p) {
  let raw;
  try { raw = fs.readFileSync(p, 'utf8'); }
  catch (e) { return { config: null, errors: [`config unreadable at ${p}: ${e.code || e.message}`], spool: null, sites: [] }; }
  return parseConfig(raw);
}

/* `loadConfig`'s rules over a config's TEXT, so the installer validates the bytes it is about to write
 * with the same rules before they reach the disk (`install/config.js`'s `writeConfig`). */
function parseConfig(raw) {
  const errors = [];
  let c;
  try { c = JSON.parse(raw); }
  catch (e) { return { config: null, errors: [`config is not valid JSON: ${e.message}`], spool: null, sites: [] }; }
  if (!c || typeof c !== 'object' || Array.isArray(c)) return { config: null, errors: ['config is not a JSON object'], spool: null, sites: [] };
  const str = (k) => (typeof c[k] === 'string' ? c[k] : null);
  // `install_id` is optional (`seatIdentity`); a config that carries it is held to its pattern.
  if (Object.prototype.hasOwnProperty.call(c, 'install_id') && !SLUG_INSTALL.test(str('install_id') || '')) {
    errors.push('install_id, when present, fails ^[a-z0-9][a-z0-9-]{1,31}$');
  }
  if (!SLUG_SEAT.test(str('seat_id') || '')) errors.push('seat_id fails ^[a-z0-9][a-z0-9-]{1,47}$');
  // A relative `spool_dir` resolves against the process's working directory, which a hook inherits from
  // the agent's project directory: hooks in two projects spool into two directories, the flusher reads
  // neither, and the files land in the agent's project, where they can be committed. So it is
  // a config error, and `spool` below is null for it exactly as for an absent one.
  const spool = str('spool_dir') && path.isAbsolute(c.spool_dir) ? c.spool_dir : null;
  if (spool === null) errors.push('spool_dir must be an absolute path (§ 3.1)');
  if (typeof c.enabled !== 'boolean') errors.push('enabled must be a boolean');
  if (c.wrapped_statusline !== undefined && c.wrapped_statusline !== null && typeof c.wrapped_statusline !== 'string') {
    errors.push('wrapped_statusline must be a string or null');
  }
  if (c.descriptors !== undefined && !DESCRIPTOR_MODES.includes(c.descriptors)) {
    errors.push('descriptors must be "full", "paths" or "none" (absent means "full")');
  }

  /* THE FORM (§ 3.1). "Present" means a member of the top-level object, whatever its value:
   * `"ca_file": null` beside `sites` is both forms present, because the writer removes all four keys when
   * it lifts a file, so a file that still carries one was half-migrated by hand, and the error that names
   * the key is the one that fixes it. */
  const sites = [];
  const top = TRANSPORT_KEYS.filter((k) => Object.prototype.hasOwnProperty.call(c, k));
  if (Object.prototype.hasOwnProperty.call(c, 'sites')) {
    for (const k of top) errors.push(`top-level ${k} is present beside sites — remove it (§ 3.1: a file holds one form)`);
    if (!Array.isArray(c.sites) || c.sites.length < 1 || c.sites.length > K.SITES_MAX) {
      errors.push(`sites must be an array of 1…${K.SITES_MAX} site objects (§ 3.1)`);
    } else {
      c.sites.forEach((el, i) => {
        if (!el || typeof el !== 'object' || Array.isArray(el)) { errors.push(`sites[${i}] is not an object (§ 3.1)`); return; }
        const named = typeof el.name === 'string' && SLUG_INSTALL.test(el.name);
        const label = named ? `sites[${el.name}].` : `sites[${i}].`;
        const site = { name: named ? el.name : null, index: i, label, ingest_url: el.ingest_url, token: el.token,
          ca_file: el.ca_file === undefined ? null : el.ca_file, proxy_url: el.proxy_url === undefined ? null : el.proxy_url };
        const v = validateSite(el, label);
        site.errors = v.errors; site.caError = v.caError;
        if (!named) site.errors.unshift(`${label}name fails ^[a-z0-9][a-z0-9-]{1,31}$ (§ 3.1)`);
        sites.push(site);
      });
    }
  } else if (top.length === 0) {
    errors.push('neither form is present: the config carries no ingest_url/token and no sites (§ 3.1)');
  } else {
    // The single-site form, read as ONE SITE NAMED `default` — not migrated, never rewritten here.
    const site = { name: 'default', index: 0, label: '', ingest_url: c.ingest_url, token: c.token,
      ca_file: c.ca_file === undefined ? null : c.ca_file, proxy_url: c.proxy_url === undefined ? null : c.proxy_url };
    const v = validateSite(c, '');
    site.errors = v.errors; site.caError = v.caError;
    sites.push(site);
  }
  /* The two uniqueness rules, each naming BOTH sites that share the value and neither value: a name, and
   * a site key — two URLs for one server are one site (§ 3.1). */
  for (let i = 0; i < sites.length; i++) {
    for (let j = i + 1; j < sites.length; j++) {
      const a = sites[i], b = sites[j];
      if (a.name !== null && a.name === b.name) {
        const why = `name is shared by sites[${a.index}] and sites[${b.index}] — a name keys one site (§ 3.1)`;
        a.errors.push(`${a.label}${why}`); b.errors.push(`${b.label}${why}`);
      }
      const ka = typeof a.ingest_url === 'string' ? siteKey(a.ingest_url) : null;
      if (ka !== null && ka === (typeof b.ingest_url === 'string' ? siteKey(b.ingest_url) : null)) {
        a.errors.push(`${a.label}ingest_url names the same server as sites[${b.index}] — one server is one site (§ 3.1)`);
        b.errors.push(`${b.label}ingest_url names the same server as sites[${a.index}] — one server is one site (§ 3.1)`);
      }
    }
  }
  // `protocol_agent_name` is deliberately NOT validated here: a malformed one declares nothing, and
  // the seat keeps sending (`declaredName` below, § 3.1's state table).
  return { config: c, errors, spool, sites };
}

/* Every error this read produced, the seat's and every site's, each already naming its scope. */
const allConfigErrors = (r) => r.errors.concat(...r.sites.map((s) => s.errors));

/* THE ONE READ OF `ca_file`: the config check above and every request (`ingestRequest`)
 * both go through here, so the two cannot disagree about what "readable" means. `ca` REPLACES the
 * default trust store (§ 3.5), so a `ca_file` that cannot be read has no safe fallback: sending with
 * the default store would widen the seat's trust from the one file it pins to every publicly trusted
 * CA. The error names the path and the errno. Only `null` or an absent key leaves `ca_file` unset (no
 * `ca`, the default store). A string that is not an absolute path is the same config error, the empty
 * string included (§ 3.1 types the field "absolute path or `null`"): "" would otherwise read as unset and
 * widen the trust the same way, and a relative path would be read against the process's working
 * directory, which a flusher inherits from whatever starts it: the agent's project directory through the
 * hook that forks it, the account's home directory through the crontab entry that supervises it. */
function readCaFile(config) {
  const f = config.ca_file;
  if (f === null || f === undefined) return { ca: null, error: null };
  if (!path.isAbsolute(f)) return { ca: null, error: `ca_file must be an absolute path or null (§ 3.1), not ${JSON.stringify(f)}` };
  try { return { ca: fs.readFileSync(f), error: null }; }
  catch (e) { return { ca: null, error: `ca_file unreadable at ${f}: ${e.code || e.message}` }; }
}

/* ── The declared protocol agent name, and its roster check (§ 3.1) ─────────────────────────
 * A DECLARATION, NEVER AN IDENTITY: nothing here reaches the token binding, `config_fingerprint`
 * or anything seeding a character, and a seat that declares nothing is `undeclared` — never a
 * name synthesized from `seat_id`, which would forge the join's weaker end out of its stronger one.
 *
 * RESOLVED AT FLUSHER START AND ON `selftest`, NEVER PER FLUSH AND NEVER IN A HOOK. Its one caller
 * is `runSelftestChecks`, which only the flusher (once, before its loop) and the `selftest`
 * subcommand run. A roster read is a file read of another product's config, and a hook has no
 * budget for it (P-5).
 *
 * A MALFORMED NAME — PRESENT, but not a string, not a slug, or over § 6.14's bound — DECLARES
 * NOTHING, AND THE SEAT KEEPS REPORTING (§ 3.1's state table). It is not a config error:
 * `config_invalid` means the flusher spools and sends nothing (§ 9.3), and a typo in an optional
 * label must not silence a seat whose identity and ingest are fine. So it resolves as `undeclared`,
 * and the heartbeat never carries a value the ingest would refuse — one over-bound name would cost
 * its whole 200-event batch (§ 12.4). What says it is wrong is `protocol_agent_name_in_roster`,
 * which FAILS, with the value named in the `selftest` subcommand's `detail` and nowhere else: not on
 * the wire, and not in the seat's log. `key` is the config key: `roundtable_agent_name` is read by the same rule. */
function declaredName(cfg, key) {
  const v = cfg[key];
  return typeof v === 'string' && AGENT_NAME_RE.test(v) ? v : null;
}

/* The malformed declaration as `selftest`'s detail shows it, or null when the key is absent, null or
 * valid. A string is shown verbatim (the subcommand's output is redacted like every other); any other
 * JSON value by its type alone, e.g. `<number>`. */
function malformedName(cfg, key) {
  const v = cfg[key];
  if (v === undefined || v === null || declaredName(cfg, key) !== null) return null;
  return typeof v === 'string' ? v : `<${Array.isArray(v) ? 'array' : typeof v}>`;
}

/* § 3.1's resolution order. `$COORD_CONFIG` SET IS THE WHOLE ANSWER — an empty value included, since
 * a set-but-empty variable names no roster the coordination framework could use either, and falling
 * through to the home path would check against a list nothing else on the box reads. The home path
 * is Linux only: § 3.1 sources no other platform's. */
function rosterSite() {
  if (process.env.COORD_CONFIG !== undefined) return { path: process.env.COORD_CONFIG, via: '$COORD_CONFIG' };
  if (process.platform !== 'linux') return { path: null, via: null };
  let home;
  try { home = os.homedir(); } catch (e) { return { path: null, via: null, error: 'no home directory' }; }
  return { path: path.join(home, '.config', 'coord', 'coordination.config.json'), via: 'home' };
}

/* The roster's members, or null when NO ROSTER IS READABLE — a missing file, an unreadable
 * one, invalid JSON, or a document with no `roster` array all map to § 3.1's `unchecked`. D1 names
 * the roster and not its member key: `roster[].name` is the coordination framework's own spelling
 * (its orientation templates: "`COORD_AGENT` … must match a `roster[].name`"), and
 * `install.js`'s `identity` step lists a roster the same way. `roles` is each named
 * entry's `role` member as the file holds it (`undefined` when the entry has none), index-aligned
 * with `names`; `roleOf` below is the only reader of it. Never throws. */
function readRosterNames(file) {
  let doc;
  try { doc = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { return { names: null, roles: null, error: e.code || 'not valid JSON' }; }
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.roster)) return { names: null, roles: null, error: 'no roster[] array' };
  const named = doc.roster.filter((r) => r && typeof r.name === 'string');
  return { names: named.map((r) => r.name), roles: named.map((r) => r.role), error: null };
}

/* § 3.1's relayed ROLE: `roster[].role` of the ONE roster entry the declared name
 * selects, carried verbatim and never interpreted — this reporter knows no role by name. Called only
 * on a `checked` declaration, so `name` is a member of `names`. It relays `null`, with the reason in
 * `selftest`'s `detail.roster_role`, when the name matches MORE THAN ONE entry (a duplicate name
 * selects nothing, rather than whichever entry happens to come first) or when the entry's `role` is
 * absent or is not a slug by the name's own pattern and bound (`AGENT_NAME_RE`) — the same rule a
 * malformed declared name gets, so the heartbeat never carries a value the ingest would refuse. */
function roleOf(roster, name) {
  const at = roster.names.flatMap((n, i) => (n === name ? [i] : []));
  if (at.length !== 1) return { role: null, detail: `ambiguous: ${at.length} entries named ${name}` };
  const v = roster.roles[at[0]];
  if (v === undefined || v === null) return { role: null, detail: 'no role: the entry carries none' };
  if (typeof v === 'string' && AGENT_NAME_RE.test(v)) return { role: v, detail: v };
  return { role: null, detail: `not a slug: ${typeof v === 'string' ? JSON.stringify(v) : `<${Array.isArray(v) ? 'array' : typeof v}>`}` };
}

/* One row of § 3.1's state table, and its § 9.3 counter. The counter is counted once per resolution:
 * in the flusher that is one count per flusher START, and like every counter it accumulates across
 * restarts in state.json, so the heartbeat's value is the number of starts that found the state; in
 * the `selftest` subcommand nothing flushes the counters, so it costs no count on the seat. */
function resolveDeclaration(cfg) {
  const name = declaredName(cfg, 'protocol_agent_name');
  if (name === null) return { name: null, check: 'undeclared', role: null, roster_role: null, roster: null, via: null, error: null, malformed: malformedName(cfg, 'protocol_agent_name') };
  const site = rosterSite();
  const roster = site.path === null ? { names: null, error: site.error || 'no roster site on this platform' } : readRosterNames(site.path);
  if (roster.names === null) {
    count('protocol_agent_name_unchecked');
    return { name, check: 'unchecked', role: null, roster_role: null, roster: site.path, via: site.via, error: roster.error, malformed: null };
  }
  if (roster.names.includes(name)) {
    const r = roleOf(roster, name);
    return { name, check: 'checked', role: r.role, roster_role: r.detail, roster: site.path, via: site.via, error: null, malformed: null };
  }
  count('protocol_agent_name_disagreed');
  return { name, check: 'disagreed', role: null, roster_role: null, roster: site.path, via: site.via, error: null, roster_names: roster.names, malformed: null };
}

/* A readable config's `cross_project.identity`, or null and why it is not there. */
function readCrossProjectIdentity(file) {
  let doc;
  try { doc = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { return { identity: null, error: e.code || 'not valid JSON' }; }
  const cp = doc && typeof doc === 'object' ? doc.cross_project : undefined;
  if (!cp || typeof cp !== 'object') return { identity: null, error: 'no cross_project block' };
  if (typeof cp.identity !== 'string') return { identity: null, error: 'no cross_project.identity' };
  return { identity: cp.identity, error: null };
}

/* ── The declared ROUNDTABLE name, and its check (§ 3.1's *`roundtable_agent_name`*) ─────
 * The same declaration as the protocol agent name above, one key over: the identity this seat posts
 * under on the fleet's cross-install coordination repository. The same four states, the same bound and
 * the same malformed-declares-nothing rule, checked against a DIFFERENT key of the SAME config — that
 * config's `cross_project.identity`, read through `rosterSite()`'s one resolution order. Resolved with
 * the protocol name, at flusher start and on `selftest`, never per flush.
 *
 * `unchecked` when no config is readable, or the readable one carries no `cross_project` block (or
 * one with no string `identity`): this box knows of no roundtable to compare against, which is not a
 * disagreement. Never throws. */
function resolveRoundtable(cfg) {
  const name = declaredName(cfg, 'roundtable_agent_name');
  // Present and not a valid declaration: it declares nothing, the seat keeps reporting, and `rt_name_ok`
  // fails with the value named in the subcommand's detail and nowhere else — the protocol name's rule.
  if (name === null) return { name: null, check: 'undeclared', malformed: malformedName(cfg, 'roundtable_agent_name') };
  const site = rosterSite();
  const read = site.path === null ? { identity: null } : readCrossProjectIdentity(site.path);
  if (read.identity === null) {
    count('roundtable_agent_name_unchecked');
    return { name, check: 'unchecked', malformed: null, config: site.path, read_error: read.error ?? null };
  }
  if (read.identity === name) return { name, check: 'checked', malformed: null, config: site.path, identity: read.identity };
  count('roundtable_agent_name_disagreed');
  return { name, check: 'disagreed', malformed: null, config: site.path, identity: read.identity };
}

/* ── The seat's BOARD identity (§ 3.1's *`board_user_id` and `board_api_base`*) ──────────
 * A DECLARATION the installer wrote from the board's own `GET /users/current.json` answer, and nothing
 * the reporter checks against the board: the state set is two members (declared, or not), and a
 * malformed pair declares nothing exactly as a malformed `protocol_agent_name` does — it is NOT a config
 * error, so `config_readable` passes and the seat keeps sending. Like the protocol name it is not an
 * identity: no token binding, no `config_fingerprint`, no character seed reads it.
 *
 * `board_api_base` NEVER RIDES THE WIRE. The heartbeat carries its 16-hex fingerprint over the base
 * NORMALIZED — scheme and host lowercased, a default port (`443`) removed, every trailing `/` removed,
 * nothing else touched — so a consuming site compares its own `BOARD_API_BASE` under the same rule
 * (`docs/design/BOARD-TASK.md § 4.4`). A base carrying userinfo is malformed here, so no strip of one
 * is needed or written. Resolved at flusher start and on `selftest`, never in a hook. */
function normalizedBoardBase(base) {
  const u = new URL(base);   // `boardDeclaration`, the one route here, has parsed this string
  // `URL` already lowercases the scheme and the host and drops a default port from `host`.
  const rest = base.slice(base.indexOf('//') + 2).replace(/^[^/?#]*/, '');
  return `${u.protocol}//${u.host}${rest}`.replace(/\/+$/, '');
}
const boardFingerprint = (base) => sha256hex(normalizedBoardBase(base)).slice(0, 16);

/* Returns { user_id, fingerprint, malformed } — `malformed` names the offending KEY (never a value) or is
 * null. Both present and well-formed ⇒ declared; neither (absent or null) ⇒ undeclared; anything else ⇒
 * malformed, which heartbeats as undeclared. */
function boardDeclaration(cfg) {
  const has = (k) => cfg[k] !== undefined && cfg[k] !== null;
  const none = { user_id: null, fingerprint: null, malformed: null };
  if (!has('board_user_id') && !has('board_api_base')) return none;
  const id = cfg.board_user_id, base = cfg.board_api_base;
  const bad = (k) => Object.assign({}, none, { malformed: k });
  if (!has('board_user_id')) return bad('board_user_id');
  if (!has('board_api_base')) return bad('board_api_base');
  if (!Number.isInteger(id) || id < 1 || id > K.BOARD_USER_MAX) return bad('board_user_id');
  let u = null;
  if (typeof base === 'string' && /^https:\/\//.test(base) && bytes(base) <= 256) { try { u = new URL(base); } catch (e) { u = null; } }
  if (!u || u.username !== '' || u.password !== '' || /@/.test(base.slice(8).split(/[/?#]/, 1)[0])) return bad('board_api_base');
  return { user_id: id, fingerprint: boardFingerprint(base), malformed: null };
}

/* The board declaration as `selftest`'s detail shows it: the declared id, the base's SCHEME AND HOST
 * only (§ 3.1: never the value beyond them), and the malformed key. Counted once per resolution, like
 * the protocol name's counters. */
function resolveBoard(cfg) {
  const d = boardDeclaration(cfg);
  if (d.malformed !== null) count('board_declaration_malformed');
  const shown = typeof cfg.board_api_base === 'string' ? schemeAndHost(cfg.board_api_base) : null;
  return Object.assign(d, { base_shown: d.malformed === null ? shown : null });
}

/* ── P-6: a secret VALUE must never reach an output stream, a log, a traceback or an argv ────
 * The control is that the token is never PASSED to a writer — but "never passed" is a property
 * of every call site, and one future call site is all it takes. So the log writer redacts at
 * the sink as well: the config token by value, and anything carrying a known credential prefix
 * (rule 3's set) by shape, which also covers a token pasted into an error body by a server.
 * The acceptance suite plants a token into a log call and asserts this catches it — a control
 * whose silence means nothing unless it has been seen to speak. */
let SECRET_VALUES = [];
function registerSecret(v) { if (typeof v === 'string' && v.length >= 8 && !SECRET_VALUES.includes(v)) SECRET_VALUES.push(v); }

/* EVERY SECRET THE CONFIG HOLDS, not just the one with a recognisable shape.
 *
 * The two legs of `redactSecrets` are not redundant and this is the case that separates them.
 * `CRED_PREFIX_RE` recognises credentials by SHAPE, and a shape list is permanently one format
 * behind — it does not match a bare 32-character hex string, which is exactly what a proxy
 * password or a harness token looks like. For those, the KNOWN-VALUE leg is the only guard.
 *
 * A `proxy_url` is `https://user:password@host:port` and the password is an arbitrary string
 * with no prefix; § 3.1 types the key as a URL and constrains nothing inside it. It is a
 * credential this process holds in memory, so by canon #20's test — can a secret VALUE reach an
 * output stream, a log, or a traceback — it is registered here rather than enumerated at each
 * sink, because the next sink has not been written yet. */
/* UNDER EITHER FORM, AND FOR EVERY SITE (§ 3.1): the top-level keys a single-site file
 * carries and every element of `sites` a multi-site file carries, read from the raw file rather than from
 * `loadConfig`'s normalised list, so an element that failed validation still has its secrets registered
 * before anything names it in a line. Reading the top level alone would register nothing under the
 * multi-site form, and a site's proxy password could reach the marker's copy of a server body unredacted.
 * Each part is registered as written in the file (percent-encoded), as decoded, and — for `proxy_url` — as
 * the `Proxy-Authorization` value `proxyAuthorization` builds from it, so every spelling of the credential
 * this process holds is one the sink redacts, from `registerSecret`'s 8-character floor up. */
function registerConfigSecrets(cfg) {
  if (!cfg || typeof cfg !== 'object') return;
  const holders = [cfg].concat(Array.isArray(cfg.sites) ? cfg.sites.filter((x) => x && typeof x === 'object') : []);
  for (const h of holders) {
    registerSecret(h.token);
    for (const key of ['proxy_url', 'ingest_url']) {
      const raw = h[key];
      if (typeof raw !== 'string') continue;
      let u;
      try { u = new URL(raw); } catch (e) { continue; /* not a parseable URL: `loadConfig` refuses it by field name and never echoes the value */ }
      for (const part of [u.password, u.username]) {
        if (!part) continue;
        registerSecret(part);
        registerSecret(userinfoBytes(part).toString('utf8'));
      }
      const auth = key === 'proxy_url' ? proxyAuthorization(u) : null;
      if (auth) registerSecret(auth.slice('Basic '.length));
    }
  }
}

/* A URL USERINFO PART, PERCENT-DECODED TO THE BYTES IT NAMES. `new URL` keeps `username` and
 * `password` percent-encoded, and the credential is the bytes they encode, so `p%40ss` is the password
 * `p@ss`. A `%` that is not followed by two hex digits is kept as written, as curl reads one: the value
 * still names one credential, where `decodeURIComponent` would throw on it and leave the secret unregistered. */
const isHexByte = (c) => (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x46) || (c >= 0x61 && c <= 0x66);
function userinfoBytes(part) {
  const b = Buffer.from(part, 'utf8');
  const out = [];
  for (let i = 0; i < b.length; i++) {
    if (b[i] === 0x25 && i + 2 < b.length && isHexByte(b[i + 1]) && isHexByte(b[i + 2])) {
      out.push(parseInt(String.fromCharCode(b[i + 1], b[i + 2]), 16)); i += 2;
    } else out.push(b[i]);
  }
  return Buffer.from(out);
}

/* THE PROXY'S CREDENTIAL, FROM `proxy_url`'S USERINFO, AND THE ONE PLACE IT IS BUILT: the
 * `Proxy-Authorization: Basic` value `ingestRequest` sends on its CONNECT, or null when the URL carries no
 * userinfo (then no header is sent). RFC 7617: base64 of `user:password`, each part the bytes its
 * percent-encoding names. `registerConfigSecrets` registers the value it returns, so the header value is a
 * redacted secret too. */
function proxyAuthorization(u) {
  if (!u.username && !u.password) return null;
  return 'Basic ' + Buffer.concat([userinfoBytes(u.username), Buffer.from(':'), userinfoBytes(u.password)]).toString('base64');
}
/* § 7.3 RULE 3's SHAPE LIST, and the ONE copy of it: the sanitizer runs this regex as rule 3 and the
 * log sink below runs it as `redactSecrets`' shape leg, so a prefix added for one is added for both.
 * A JWT is a shape with a known prefix too — a base64url `{"…` header and payload, `eyJ` each — and
 * `credentials()` joins it to the list. Three prefixes carry a tighter
 * body than the shared `[A-Za-z0-9_-]{8,}`, because the bare prefix is also ordinary text: `npm_`
 * takes only an unbroken alphanumeric body, so the `npm_config_*` environment names stay; `SG.` needs
 * SendGrid's two dotted parts; and PyPI's is matched with the base64 of `pypi.org` every token starts
 * with, so a `pypi-server` package name stays. */
const CRED_PREFIX_RE = /\b(?:(?:gh[pousr]_|github_pat_|sk-|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|xox[abposr]-|AKIA|ASIA|glpat-|AIza|hv[sb]\.|ya29\.|dop_v1_|shpat_|pypi-AgEIcHlwaS5vcmc|mzn_|mzr_)[A-Za-z0-9_-]{8,}|npm_[A-Za-z0-9]{30,}|SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,})/g;
/* The JWT alternative. The optional part is what makes it one: `credentials()` skips a match without it. */
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}(\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*)?/g;
/* Rule 3's matches, leftmost first over the two patterns. A run that opens like a JWT and is not one is passed
 * once: `eyJ-eyJ-eyJ-…` holds a start every four characters, and each would read the run to its end. */
function credentials() {
  const jwt = matcher((s, from) => {
    JWT_RE.lastIndex = from;
    let m; while ((m = JWT_RE.exec(s)) !== null && !m[1]);
    return m;
  });
  const next = [CRED_PREFIX_RE, jwt].map((re) => ({ re, m: undefined }));
  return matcher((s, from) => {
    for (const n of next) if (n.m === undefined || (n.m && n.m.index < from)) { n.re.lastIndex = from; n.m = n.re.exec(s); }
    const [a, b] = next.map((n) => n.m);
    return a && (!b || a.index <= b.index) ? a : b;
  });
}
function redactSecrets(s) {
  let out = String(s);
  for (const v of SECRET_VALUES) if (v) out = out.split(v).join('‹redacted:token›');
  return applyRule({ s: out, locks: [] }, credentials(), () => mark('', '‹redacted:token›', '')).s;
}

/* ── Append-only filesystem primitives (§ 11.1) ──────────────────────────────────────────────
 * ONE DISCIPLINE FOR ALL FOUR TREES: hour-bucketed filenames instead of rotation, one O_APPEND
 * writeSync of one LF-terminated line per record, and nobody ever rewriting a file another
 * process may be writing. A rename-based rotation races with concurrent appenders and fails
 * outright on Windows when the file is open; deriving the name from the clock removes the
 * operation entirely.
 *
 * THE BUCKET NAME IS DERIVED IMMEDIATELY BEFORE THE WRITE, never at process entry (§ 11.1). A
 * hook that starts at 13:59:59.900 and computes its bucket at entry writes to bucket 13 after
 * the hour rolled, and the flusher's next pass is <= 10 s away: read-to-EOF, unlink, line lost.
 * Both halves of the fix are needed — this one, and the 5 s grace on the deletion side.       */
function ensureDir(d) { try { fs.mkdirSync(d, { recursive: true, mode: 0o700 }); } catch (e) { /* EEXIST or a read-only tree: the open below then fails and `appendLine` counts it as spool_append_failed.<tree> */ } }

/* Write what is left of `w.buf` past `w.off`. `writeSync` returns how many bytes it wrote, which on a disk that is
 * filling is part of the buffer; `off` keeps that count through a throw, so a caller can go on where the write stopped. */
function writeRest(fd, w) {
  while (w.off < w.buf.length) w.off += fs.writeSync(fd, w.buf, w.off);
}

/* One line, one writeSync unless the disk takes it in parts, LF always (never os.EOL — identical
 * bytes on both platforms keeps fixtures identical). Returns true on success; a failed append is never fatal to the seat.
 *
 * THE DESCRIPTOR IS CACHED PER PATH, AND ONLY IN A ONE-SHOT PROCESS. Measured on this machine:
 * a session-boundary reap at the 64-open-call cap performs ~130 appends, and an open+close per
 * line cost ~0.7 ms each — ~90 ms of the P-5 budget spent on syscalls the design never asked
 * for. § 11.2 requires "one fs.writeSync of one LF-terminated buffer on a descriptor opened
 * 'a'"; it does not require a FRESH descriptor per line, and reusing one preserves the
 * atomicity property exactly, because O_APPEND is a property of each write and not of the open.
 *
 * The cache is OFF in the flusher, deliberately. A one-shot process lives under 250 ms, and the
 * 5 s deletion grace (§ 11.1) means no bucket it holds open can be unlinked under it. The
 * flusher is long-lived AND is the process that deletes buckets: a cached descriptor to a
 * bucket it later unlinks would write to an orphaned inode — events lost with no counter
 * incremented, which is the one loss shape § 0 item 9 forbids outright. */
let FD_CACHE = null;   // a Map only in the one-shot `hook`, `deliver` and `statusline` (`main`); null everywhere else

/* THE PRIMITIVE COUNTS ITS OWN FAILURE, because its call-sites cannot be relied on to (§ 0
 * item 9: bounded, COUNTED loss — "nothing is discarded uncounted", § 11.4). A caller may discard
 * the boolean, and without the count an EISDIR on the current bucket would give a seat that spools
 * nothing, raises no counter, and goes on heartbeating healthily. Counting in the primitive rather
 * than at each caller is what makes a writer added later inherit the guarantee.
 *
 * `tree` NAMES THE SUBTREE, and it is a parameter rather than something derived from `file`
 * because the events tree IS the spool root — its basename is a user-chosen directory name, so
 * deriving the key from the path would put a slice of an operator's filesystem layout into a
 * counter name that rides the heartbeat to the wire (§ 1's non-goal). It is a fixed vocabulary
 * of five literals, not data.
 *
 * ONE RETRY, UNCACHED, ON A CACHED-DESCRIPTOR ERROR. The cache is an optimisation; a write
 * error on a descriptor this process opened earlier says nothing about whether a FRESH open
 * would fail. Dropping the entry and returning false would spend one
 * event on every transient error while the next append through the reopened path succeeds.
 * The retry writes only the bytes the first descriptor did not take: the whole line again would
 * land behind its own first part, on one line that parses as neither.
 *
 * A LINE THE DISK TOOK IN PART AND NEVER FINISHED fails the append and stays in the file with no LF.
 * The next line written there joins it, and the flusher quarantines the two as one damaged line
 * (`spool_corrupt_lines`, § 11.4): two records lost, one counted here and one there. */
function appendLine(file, line, tree) {
  const w = { buf: Buffer.from(line + '\n', 'utf8'), off: 0 };
  let retried = false;
  if (FD_CACHE) {
    try {
      let fd = FD_CACHE.get(file);
      if (fd === undefined) { ensureDir(path.dirname(file)); fd = fs.openSync(file, 'a'); FD_CACHE.set(file, fd); }
      writeRest(fd, w);
      return true;
    } catch (e) {
      const stale = FD_CACHE.get(file);
      FD_CACHE.delete(file);
      if (stale !== undefined) { try { fs.closeSync(stale); } catch (e2) { /* already gone */ } }
      retried = true;
      // fall through to the uncached open+write below rather than losing the line
    }
  }
  let fd = -1;
  try {
    ensureDir(path.dirname(file));
    fd = fs.openSync(file, 'a');
    writeRest(fd, w);
    /* COUNTED ON SUCCESS ONLY, and that is the whole meaning of the counter: it says a cached
     * descriptor went bad and the reopen SAVED the line. Counting it at the point of the cached
     * failure instead would raise it on the EISDIR path too, where the reopen fails as well and
     * the line is lost — a "recovered, no loss" counter that fires on a loss. The two counters
     * are mutually exclusive per call, so a loss-accounting sum over § 9.3 cannot double-count. */
    if (retried) count(`spool_append_retried.${tree}`);
    return true;
  } catch (e) { count(`spool_append_failed.${tree}`); return false; }
  finally { if (fd >= 0) { try { fs.closeSync(fd); } catch (e) { /* nothing left to do */ } } }
}

/* Append respecting a byte cap with stated at-cap behaviour (§ 11.1) — a cap without one is an
 * unstated default. Returns false when the cap refused the write, so the caller counts it. */
function appendCapped(file, line, cap, tree) {
  let size = 0;
  try { size = fs.statSync(file).size; } catch (e) { /* no file yet, or unreadable: the append decides */ }
  if (size >= cap) return false;
  return appendLine(file, line, tree);
}

/* THE ONE TEMP-AND-RENAME WRITE, the reporter's and the installer's (`install.js` requires it from this
 * file rather than keeping a second one: D6 § 3.1). It returns `true` when the target holds
 * `text`, and `false` on any failure, with the temp file removed and the target as it was — so every
 * caller checks the result; it never throws.
 *
 * `text` is a string (written as UTF-8) or a Buffer.
 *
 * `sync` is for the writes whose loss to a power cut costs something: the pre-send save of a site's
 * request (§ 3.1, *One request per site*), the one `state.json` write whose loss puts seqs on a wire the
 * restarted seat cannot see, and the installer's config. It opens the temp file `wx` (the plain path
 * uses `writeFileSync` with mode 0600, which a unique name makes safe enough for every other write),
 * fsyncs it before the rename and the directory after it where the platform can open a directory
 * (Linux); where it cannot, the file alone is synced and the write goes on (§ 15 row 54).
 *
 * `keepMode` applies the target's existing mode to the temp file before the rename, so a file the user
 * keeps at 0644 (their `settings.json`) stays 0644; with no target yet the mode is 0600.
 *
 * On `win32` the rename is retried a bounded number of times on `EPERM`/`EBUSY`, which an antivirus
 * scanner or a search indexer holding the target open raises: without the retry one such hold loses that
 * pass's `state.json` save. The retries total `RENAME_RETRY_MS`'s sum, under half a second. */
const RENAME_RETRY_MS = [10, 25, 50, 100, 200];
function renameOver(tmp, file) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, file); return; } catch (e) {
      if (process.platform !== 'win32' || (e.code !== 'EPERM' && e.code !== 'EBUSY') || i >= RENAME_RETRY_MS.length) throw e;
      sleepSync(RENAME_RETRY_MS[i]);
    }
  }
}
function atomicWrite(file, text, opts) {
  // .tmp + rename with a UNIQUE temp name (§ 11.1): one fixed temp name is a lost-update
  // generator the moment two processes race, which is exactly what § 8.2 keeps out of the index.
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const sync = !!(opts && opts.sync);
  let mode = 0o600;
  if (opts && opts.keepMode) {
    try { mode = fs.statSync(file).mode & 0o7777; } catch (e) { /* no target yet: the new file is 0600 */ }
  }
  try {
    ensureDir(path.dirname(file));
    if (sync) {
      const fd = fs.openSync(tmp, 'wx', 0o600);
      try {
        writeRest(fd, { buf: Buffer.isBuffer(text) ? text : Buffer.from(text, 'utf8'), off: 0 });
        fs.fsyncSync(fd);
      } finally { fs.closeSync(fd); }
    } else {
      fs.writeFileSync(tmp, text, { encoding: 'utf8', mode: 0o600 });
    }
    if (mode !== 0o600) fs.chmodSync(tmp, mode);
    renameOver(tmp, file); // atomic-replace on both platforms
    if (sync) {
      let dfd = -1;
      try { dfd = fs.openSync(path.dirname(file), 'r'); fs.fsyncSync(dfd); }
      catch (e) { /* no directory to sync on this platform: the file alone was synced */ }
      finally { if (dfd >= 0) { try { fs.closeSync(dfd); } catch (e) { /* nothing left to do */ } } }
    }
    return true;
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (e2) { /* the temp file is already gone */ }
    return false;
  }
}

/* ── Process-local counters and predicate branches, flushed as ONE delta line at exit ─────────
 * These are computed in hook and statusLine processes the flusher never shares memory with
 * (§ 11.1). Writing them into state.json would create exactly the lost-update defect § 8.2
 * keeps out of the call index; without them the heartbeat's `counters` and `predicates` are
 * unbuildable, and § 9.4's alarm — the structural backstop of the whole design — is something
 * an implementer could not construct.                                                        */
const C = Object.create(null);   // counter deltas for THIS process
const P = Object.create(null);   // predicate branch deltas for THIS process
const CS = Object.create(null);  // PER-SITE counter deltas for THIS process: {site name: {counter: n}} (§ 11.1's `s`)
const FOLDED_UNSAVED = { c: Object.create(null), p: Object.create(null), s: Object.create(null) };   // the flusher's folds not yet saved: see foldLocalCounters

/* A DIAGNOSTIC MUST NOT MOVE AN OPERATIONAL COUNTER. `selftest` runs § 7.5's descriptor fixtures
 * through the real sanitizer, and the flusher runs `selftest` at startup — so without this the
 * fixtures' own redactions would be folded into the seat's `sanitizer_redactions` on every
 * flusher start. That is a fleet-visible number rendered on the floor, and a
 * self-check that inflated it would make it a wrong number that no operator could account for. */
let COUNTING_SUSPENDED = false;
/* THE ONE PRIMITIVE EVERY PROCESS COUNTS THROUGH (§ 3.1, § 9.3). A delta given a `site`
 * is a fact about that site alone and lands in the sink line's `s` member under its name, which the
 * flusher folds into that site's `state.json` entry; a delta given none lands in `c` and is the seat's.
 * There is no second route by which a site-scoped fact reaches a seat-wide total, which is what keeps a
 * site `b` error off site `a`'s heartbeat. */
function count(name, n, site) {
  if (COUNTING_SUSPENDED) return;
  const d = n === undefined ? 1 : n;
  if (site === undefined || site === null) { C[name] = (C[name] || 0) + d; return; }
  const m = CS[site] || (CS[site] = Object.create(null));
  m[name] = (m[name] || 0) + d;
}
function predicate(name, branch) {
  if (COUNTING_SUSPENDED) return;
  if (!P[name]) P[name] = { true: 0, false: 0 };
  P[name][branch ? 'true' : 'false'] += 1;
}

/* THE ONE APPEND WHOSE FAILURE CANNOT BE REPORTED BY A COUNTER, and the boundary of what § 0
 * item 9 can promise. `appendLine` raises `spool_append_failed.counters` on its way out, but
 * `C` was serialized one line above, so that increment lands in a process about to exit and
 * reaches no sink. The seat log is the only surface left, and it is a different tree — an
 * ENOSPC takes both, a counters-tree-only fault (mode, EISDIR, a full quota on a separate
 * mount) leaves the log. That is why the log line is written here rather than assumed
 * redundant: it is the only trace this class of loss can leave. */
function flushCounters(spoolDir, role, atMs) {
  // No spool, no sink: a relative path joined here would land in the working directory.
  if (!spoolDir) return;
  if (!Object.keys(C).length && !Object.keys(P).length && !Object.keys(CS).length) return;
  const t = atMs === undefined ? now() : atMs;
  // `s` only when a site counted something: a line without it is one from a process that counted
  // nothing per site (§ 11.1).
  const rec = { t: rfc3339(t), p: role, c: C, k: P };
  if (Object.keys(CS).length) rec.s = CS;
  const line = JSON.stringify(rec);
  // § 11.1 — the bucket is derived immediately before the write, from the clock, never from a
  // timestamp captured at process entry. See the primitive's header.
  if (!appendLine(path.join(spoolDir, 'counters', `${utcBucket(now())}.jsonl`), line, 'counters')) {
    logLine(spoolDir, role, `counter sink append FAILED — ${Object.keys(C).length} counter(s) and ${Object.keys(P).length} predicate(s) lost: ${line}`);
  }
}

/* The seat's own diagnostic log — local, never shipped (§ 1: "The reporter's own log stays
 * local. It is a diagnostic for the seat's owner, not a stream.").
 *
 * RETURNS the append's outcome, and the CALLER of last resort does nothing further with it on
 * purpose: a failed log write has exactly one surface left, and `appendLine` has already used
 * it (`spool_append_failed.log`). Writing a log line about a failed log line is the recursion
 * this comment exists instead of. The value is returned rather than dropped so the next caller
 * to have somewhere to put it is not re-deriving that from scratch. */
function logLine(spoolDir, role, msg) {
  if (!spoolDir) return false;
  const t = now();
  const line = redactSecrets(`${rfc3339(t)} [${role}] ${msg}`);
  return appendCapped(path.join(spoolDir, 'log', `${utcDay(t)}.log`), line, K.LOG_DAY_CAP, 'log');
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * SANITIZATION, AT THE REPORTER (§ 7)
 *
 * D-06 is binding and the reason is a property, not a preference: A SECRET THAT IS NEVER SENT
 * CANNOT BE LEAKED BY THE SERVER. If this lived at the ingest, every secret in every seat's
 * tool arguments would cross the WAN and land in a request log, an APM trace or a stack trace
 * before any rule ran.
 *
 * TWO LAYERS, AND THE FIRST ONE IS THE REAL CONTROL. Layer 1 is an allowlist: a descriptor is
 * built ONLY from an explicitly allowlisted input key of an explicitly allowlisted tool, so a
 * tool nobody anticipated — every `mcp__*` tool, whose input schema is defined by a third-party
 * server — contributes no descriptor at all. Layer 2 redacts the allowlisted text, because
 * `curl -H "Authorization: Bearer sk-…"` is an allowlisted Bash command.
 *
 * THE LOCKING RULE (§ 7.2). Once a rule replaces a span with a `‹…›` marker, later rules do not
 * match inside or across it; a candidate overlapping a locked span is DISCARDED. Without it the
 * output depends on rule interaction order in ways nobody can predict and the fixtures below
 * would not be deterministic. It is load-bearing in fixtures 1, 3, 9 and 11, where it is the
 * only reason a credential keyword next to an already-redacted value does not redact the marker.
 *
 * ORDER IS PART OF THE CONTRACT (§ 7.3), not an implementation detail: rule 6 runs before rule 7
 * because a filesystem path is a long run of [A-Za-z0-9/] and would otherwise be eaten whole by
 * the blob rule before it could be shortened to something a human can read.
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

/* EVERY PASS BELOW READS THE TEXT IN TIME PROPORTIONAL TO ITS LENGTH, because a hook runs them while the agent
 * waits. A pattern that opens with a repeated class is tried again from every character of a long run and reads
 * to the run's end each time, so such a pattern starts only where a run starts: a later start in the same run ends
 * at the same place and can match only if the first one does. A rule whose pattern cannot say that is a `matcher`:
 * `lastIndex` and `exec`, as a sticky RegExp has them, over a function from (text, position) to the next match. */
function matcher(find) {
  return { lastIndex: 0, exec(s) {
    const m = find(s, this.lastIndex);
    if (m && m.open === undefined) this.lastIndex = m.index + m[0].length;
    return m;
  } };
}

/* THE WINDOW. Only the first `K.SANITIZE_MAX` characters are read, back to the last whitespace, and nothing after
 * them is sent. No secret shows because of the cut:
 *   - a match with no whitespace in it is wholly before the cut or wholly after it;
 *   - a match that can hold whitespace and needs its far end to be one — a quoted value, a `${V:-…}` default, a
 *     terminal title sequence — is reported as `open` when the text ends inside it, and `applyRule` cuts the text
 *     again before it. Without the second cut its value would read as words.
 * So under a cut the text is what the rules make of the whole input, only shorter, or it ends in a marker. */
function windowOf(s) {
  if (s.length <= K.SANITIZE_MAX) return { s, locks: [], cut: false };
  return Object.assign(cutAtSpace(s.slice(0, K.SANITIZE_MAX + 1), []), { cut: true });
}
function cutAtSpace(s, locks) {
  let i = s.length - 1;
  while (i > 0 && !/\s/.test(s[i])) i--;
  return { s: s.slice(0, Math.max(i, 0)), locks: locks.filter((L) => L[1] <= i) };
}

/* A pattern whose far end may be missing: `isOpen(m)` says the text ended first. That is no match, and nothing
 * after it is either, unless the window made the end. */
function closing(re, isOpen, cut) {
  return matcher((s, from) => {
    re.lastIndex = from;
    const m = re.exec(s);
    if (!m || !isOpen(m)) return m;
    return cut ? { open: m.index } : null;
  });
}

/* Rules 4b and 4c's value: a quoted string taken whole, else one word. `open` when the window ends in the quote. */
const VALUE_RE = /"[^"]*"|'[^']*'|\S+/y;
function valueAt(s, at, cut) {
  if (cut && (s[at] === '"' || s[at] === "'") && s.indexOf(s[at], at + 1) < 0) return { open: at };
  VALUE_RE.lastIndex = at;
  return { end: at + VALUE_RE.exec(s)[0].length };
}
function valueMatch(s, start, at, cut) {
  const v = valueAt(s, at, cut);
  return v.open === undefined ? { index: start, 0: s.slice(start, v.end), 1: s.slice(start, at) } : v;
}

/* Rule 4b, one run of name characters at a time. A separator can follow only the END of a run, so the run is judged
 * once: `m[1]` is the name and its separator, and the match goes on to the end of the value. A name may start where
 * the run does or after a dot in it, and the earliest start that is one wins. */
const NAME_RUN_RE = /(?<![A-Za-z0-9_.-])[A-Za-z0-9_.-]+(?=[\s:=])/g;
const NAME_PART_RE = /pass|pwd|pw|secret|token|key|auth|credential|cookie/i;
const KEYWORD_RE = /^(?:-{1,2}|[A-Za-z0-9]{0,24}[_-])?(?:pass(?:word)?|secret|token|api[_-]?key|auth|bearer|credential)$/i;
const HEADER_NAME_RE = /^(?:(?:proxy-)?authorization|(?:set-)?cookie)$/i;
const HEADER_SEP_RE = /\s*:/y;
const KEYWORD_SEP_RE = /(?:\s*[:=]\s*|\s+)(?=\S)/y;
const FLAG_SEP_RE = /(?:\s*=\s*|\s+)(?=\S)/y;
const ASSIGN_SEP_RE = /\s*[:=]\s*(?=\S)/y;
/* The separator `name` may use, matched at `end`; null where it is no credential's name or none follows it. */
function nameSeparator(s, name, end, wholeRun) {
  const passes = (sep) => { sep.lastIndex = end; return sep.test(s); };
  if (name.length <= 40 && KEYWORD_RE.test(name) && passes(KEYWORD_SEP_RE)) return KEYWORD_SEP_RE;
  const hasPart = NAME_PART_RE.test(name);
  if (hasPart && name[0] === '-' && passes(FLAG_SEP_RE)) return FLAG_SEP_RE;
  return hasPart && wholeRun && passes(ASSIGN_SEP_RE) ? ASSIGN_SEP_RE : null;
}
/* The match in one run, from the earliest start that is a name, or null. After a dot, a bare keyword can only be
 * the last part, and the first part opening with a dash is the flag. */
function namedSecretInRun(s, r, cut) {
  const run = r[0], end = r.index + run.length;
  HEADER_SEP_RE.lastIndex = end;
  if (HEADER_NAME_RE.test(run) && HEADER_SEP_RE.test(s)) return null;   // rule 4a's
  const starts = run.includes('.') ? [0, run.lastIndexOf('.') + 1, run.indexOf('.-') + 1].sort((a, b) => a - b) : [0];
  for (const at of starts) {
    const sep = nameSeparator(s, run.slice(at), end, at === 0);
    if (sep) return valueMatch(s, r.index + at, sep.lastIndex, cut);
  }
  return null;
}
function namedSecrets(cut) {
  return matcher((s, from) => {
    NAME_RUN_RE.lastIndex = from;
    let r, m = null;
    while (m === null && (r = NAME_RUN_RE.exec(s)) !== null) m = namedSecretInRun(s, r, cut);
    return m;
  });
}

/* Rule 4c's assignments: every `name=` and its value. */
const ASSIGNMENT_RE = /(?<![\w.-])[A-Za-z0-9_.-]+=(?=\S)/g;
function assignments(cut) {
  return matcher((s, from) => {
    ASSIGNMENT_RE.lastIndex = from;
    const m = ASSIGNMENT_RE.exec(s);
    return m && valueMatch(s, m.index, m.index + m[0].length, cut);
  });
}

/* Rule 4d. `m[1]` is the quoted key, its separator and the value's opening quote; `m[2]` is that quote again. */
const QUOTED_KEY_RE = /(\\?["'])([A-Za-z0-9_.-]+)\1\s*:\s*/g;
const QUOTED_VALUE_RE = /(\\?["'])(?:(?!\1)[^\r\n])*(\1|$)|[^\s,}\]"'\\]+/y;
function quotedKeys(cut) {
  return matcher((s, from) => {
    QUOTED_KEY_RE.lastIndex = from;
    let k; while ((k = QUOTED_KEY_RE.exec(s)) !== null) {
      const at = QUOTED_KEY_RE.lastIndex;
      QUOTED_KEY_RE.lastIndex = k.index + 1;
      if (!NAME_PART_RE.test(k[2])) continue;
      QUOTED_VALUE_RE.lastIndex = at;
      const v = QUOTED_VALUE_RE.exec(s);
      if (!v) continue;
      const quote = v[1] || '';
      if (quote && !v[2]) { if (cut) return { open: at }; continue; }
      return { index: k.index, 0: k[0] + v[0], 1: k[0] + quote, 2: quote };
    }
    return null;
  });
}

/* Rule 8, from the start of a run or from where the last match ended, which can be inside one (`a@b.c+d@e.f`). */
const EMAIL_RE = /(?<![\w.+-])[\w.+-]+@[\w-]+\.[\w.-]+/g;
const EMAIL_HERE_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/y;
const emails = () => matcher((s, from) => {
  EMAIL_HERE_RE.lastIndex = EMAIL_RE.lastIndex = from;
  return EMAIL_HERE_RE.exec(s) || EMAIL_RE.exec(s);
});

/* Rule 6a: a home folder's path, up to the user name and the one separator that may follow it. The name leaves the
 * text wherever the path ends.
 *
 * A NAME ends at white space, a quote, a separator or shell punctuation: `:` and `;` are a path list's, `,` and `}` a
 * brace list's, `=` a prefix map's, `#` a sed delimiter. Everything else is taken with it: a character taken too many
 * costs a little sense, and one taken too few leaves half a name. A bracketed choice (`{jane,bob}`, `(jane|bob)`) is
 * taken whole or as far as its first separator, a quoted name whole, and an apostrophe before a letter is part of a
 * name (`O'Brien`). `‹` ends a name, so a marker right after one does not discard the match (§ 7.2). */
const QUOTES = '"\'`';
const NAME_CHAR = String.raw`[^\s/\\${QUOTES};&|()<>{}:,=#!\u2039]`;
const NAME_CHOICE = String.raw`[{(][^\s/\\{}()\u2039]*(?:[})]|(?=[\s/\\]|$))`;
const NAME_QUOTED = String.raw`[${QUOTES}][^\s/\\${QUOTES};&|<>:,\u2039]+[${QUOTES}]`;
const USER_NAME = String.raw`(?:${NAME_QUOTED}|(?![$*?])(?:${NAME_CHAR}|'(?=\w)|${NAME_CHOICE})+)`;
/* A variable, a glob or a `<user>` placeholder names nobody, so it is taken only before a separator. It may not end
 * on the punctuation a list's next path starts after. */
const UNNAMED = String.raw`[$*?<][^\s/${QUOTES}]*(?<![:;,&|=<(])`;
/* `/`, or `\/` as sed and JSON escape it. */
const SLASH = String.raw`\\*/`;
/* A `/home` or `/Users` BELOW ANOTHER FOLDER is a backup's or a container's, or a project's own `home` folder: after a
 * character of a path segment, a name with a file extension is a file and stays. */
const AT_ROOT = String.raw`(?<![\w.~@+*)}\]%\\])`;
const NOT_A_FILE = String.raw`(?!${NAME_CHAR}*\.\w)`;
const USERS = '[Uu][Ss][Ee][Rr][Ss]';
/* WHERE A HOME PATH STARTS AT ITS ROOT, up to the user name. */
// Under a drive letter, which says the path is Windows', so `users` counts in any letter case.
const DRIVE_HOMES = String.raw`[A-Za-z]:\\+${USERS}[\\/]+`;
// The same under a drive before `/` (`C:/`) or a mounted one (`/mnt/c`, `/cygdrive/c`, `/c`), which stays.
const MOUNT = String.raw`/(?:mnt/|cygdrive/)?[A-Za-z]`;
const MOUNTED_HOMES = String.raw`(?<=(?<![A-Za-z0-9])[A-Za-z]:|${AT_ROOT}${MOUNT})/${USERS}/+`;
const POSIX_HOMES = String.raw`\\?/(?:home|Users)${SLASH}/*`;
const HOME_DIR_RE = new RegExp([
  String.raw`${DRIVE_HOMES}${USER_NAME}[\\/]*`,
  String.raw`[A-Za-z]:\\Users\\${UNNAMED}\\`,
  String.raw`${MOUNTED_HOMES}${USER_NAME}/?`,
  String.raw`${AT_ROOT}${POSIX_HOMES}${USER_NAME}(?:${SLASH})?`,
  String.raw`${POSIX_HOMES}(?:${USER_NAME}${SLASH}|${NOT_A_FILE}${USER_NAME})`,
  String.raw`/(?:home|Users)/${UNNAMED}/`,
].join('|'), 'g');
const shortHome = (m) => ({ text: /[\\/]$/.test(m[0]) ? '~/' : '~', lock: null });
/* A whole path that IS somebody's home folder. It is one path and not a command's text, so its last segment is the
 * name whatever it holds, a space included. */
const OTHER_HOME_RE = new RegExp(
  String.raw`^(?:${DRIVE_HOMES}|(?:[A-Za-z]:|${MOUNT})${MOUNTED_HOMES}|${POSIX_HOMES})[^\\/]+[\\/]*$`);

/* Apply one rule across the string, carrying locked spans forward. `build(match)` returns
 * {text, lock:[relStart,relEnd]|null}. A candidate overlapping a lock is skipped, not retried.
 * Locks are in text order and never overlap, so one index walks them beside the matches. */
function applyRule(st, re, build) {
  const src = st.s;
  let out = '';
  const locks = [];
  let last = 0, fired = 0, next = 0, m;
  const carryTo = (end) => {
    const shift = out.length - last;
    for (; next < st.locks.length && st.locks[next][1] <= end; next++) locks.push([st.locks[next][0] + shift, st.locks[next][1] + shift]);
    out += src.slice(last, end);
  };
  re.lastIndex = 0;
  while ((m = re.exec(src)) !== null) {
    if (m.open !== undefined) {
      carryTo(m.open);
      return Object.assign(cutAtSpace(out, locks), { fired });
    }
    const ms = m.index, me = ms + m[0].length;
    if (me === ms) { re.lastIndex = ms + 1; continue; }
    carryTo(ms);
    last = ms;
    if (next < st.locks.length && st.locks[next][0] < me) continue;   // § 7.2 — discarded, not re-tried shorter
    const b = build(m);
    const base = out.length;
    out += b.text;
    if (b.lock) locks.push([base + b.lock[0], base + b.lock[1]]);
    last = me;
    // A rule that MATCHED but changed nothing has not fired. Rule 6b matches every path token
    // and shortens only those over 4 segments; rule 9 matches every dotted quad and redacts
    // only the valid ones. Counting those as fired would make the trace column AT-2 asserts
    // against § 7.5 report rules that did nothing — which is a false trace, not a nicety.
    if (b.text !== m[0]) fired += 1;
  }
  carryTo(src.length);
  return { s: out, locks, fired };
}

/* A marker plus the offsets of its own span, so the caller can lock exactly the replacement. */
function mark(prefix, marker, suffix) {
  return { text: prefix + marker + suffix, lock: [prefix.length, prefix.length + marker.length] };
}

const IPV4_RE = /\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g;
/* § 7.3 rule 9's host-name test, outside a URL. A host name and a file name are both dotted
 * words, and the last label is the only thing that tells them apart, so the TLD set is CURATED:
 * the common generic and country TLDs plus the private ones (`internal`, `local`, `lan`, `corp`…),
 * MINUS every TLD that is also a common file extension or code member (`.sh`, `.py`, `.md`, `.pl`,
 * `.so`, `.cc`, `.rs`, `.in`, `.am`, `.ml`, `.pm`, `.ps`, `.mk`, `.zip`, `.mov`, `.app`, `.info`,
 * `.name`, `.int`), so `setup.py`, `README.md`, `logger.info` and `this.app` stay as they are.
 * A host under an excluded or unlisted TLD, or with one label (`db1`), passes outside a URL: that
 * is the stated gap, and § 7.5 fixture 33 pins the side of it that keeps file names readable. */
const HOST_TLDS = 'com|net|org|edu|gov|mil|io|co|ai|dev|cloud|tech|online|site|xyz|me|tv|us|uk|ca|au|nz|de|fr|nl|be|ch|at|eu|es|it|se|no|dk|fi|ie|pt|cz|jp|cn|kr|tw|hk|sg|ru|br|mx|za|internal|local|localdomain|lan|corp|intranet|private|test';
const HOST_NAME_RE = new RegExp(`(?<![\\w.@-])(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\\.)+(?:${HOST_TLDS})(?![\\w-]|\\.[A-Za-z0-9])`, 'gi');

/* § 7.4 — truncate to `cap` bytes of UTF-8 without ever splitting a multi-byte character: cut
 * at the last character boundary at or before byte cap-3 and append '…' (U+2026, 3 bytes). A text the
 * caller has already `shortened` gets the '…' at any length. */
function truncateBytes(s, cap, shortened = false) {
  const buf = Buffer.from(s, 'utf8');
  if (buf.length <= cap && !shortened) return { text: s, truncated: false };
  let end = Math.min(cap - 3, buf.length);
  while (end > 0 && (buf[end] & 0xC0) === 0x80) end--;  // walk back over continuation bytes
  return { text: buf.slice(0, end).toString('utf8') + '…', truncated: true };
}

/* Rule 6's path shortening. D1-SILENT on the separator to REJOIN with on Windows: the doc
 * mandates the literal output `~/…/design/EVENT-SCHEMA.md` (so a home-rooted token joins with
 * '/') and names `X:` as a root prefix in its own right (so a drive-rooted token joins with
 * '\'). Those two literal statements are the rule implemented here; nothing else in D1
 * constrains it, and no fixture exercises a Windows path. Reported as a D1 gap. */
function shortenPathToken(tok) {
  let root, rest, sep;
  if (/^~[/\\]/.test(tok)) { root = '~'; rest = tok.slice(1); sep = '/'; }
  else if (/^\.[/\\]/.test(tok)) { root = '.'; rest = tok.slice(1); sep = '/'; }
  else if (/^[A-Za-z]:\\/.test(tok)) { root = tok.slice(0, 2); rest = tok.slice(2); sep = '\\'; }
  else if (tok[0] === '/') { root = ''; rest = tok; sep = '/'; }
  else return null;
  const segs = rest.split(/[/\\]/).filter((x) => x.length);
  if (segs.length <= 4) return null;   // "> 4 segments" — 4 is untouched
  return `${root}${sep}…${sep}${segs.slice(-2).join(sep)}`;
}

/*
 * sanitize(text) -> { text, truncated, rules }
 *
 * `rules` is the ordered list of numbered § 7.3 rules that actually fired. It is not
 * diagnostics: AT-2's consistency check asserts it equals the "Rules that fire" column of each
 * § 7.5 fixture, so a fixture whose documented trace and actual trace disagree fails EVEN IF
 * its output string matches.
 */
function sanitize(input, cap) {
  let st = windowOf(String(input == null ? '' : input));
  const rules = [];
  let redactions = 0;   // SPANS replaced by rules 1-9, not rules fired: AT-16 asserts an exact
  const run = (n, re, build) => {   // total over a fixture with a known number of spans.
    const r = applyRule(st, re, build);
    st = { s: r.s, locks: r.locks, cut: st.cut };
    if (r.fired) { if (!rules.includes(n)) rules.push(n); if (n <= 9) redactions += r.fired; }
  };

  // 1 — URL userinfo.
  run(1, /(?<!\w)(\w+:\/\/)[^/\s:@]+:[^/\s@]+@/g, (m) => mark(m[1], '‹redacted›', '@'));

  // 2 — env-expansion DEFAULTS. `${VAR:-fallback}` prints the fallback when VAR is unset, and
  // the fallback is exactly where a hard-coded credential hides.
  // The variable NAME is kept — it carries no value and is useful context — and the
  // operator is kept VERBATIM, so `${V:=x}` is never relabelled as `${V:-…}`.
  run(2, closing(/\$\{(\w+):([-=?+])[^}]*(\}?)/g, (m) => !m[3], st.cut), (m) => mark(`\${${m[1]}:${m[2]}`, '‹redacted›', '}'));

  // 3 — known-prefix credentials, JWTs included (`credentials()` is the one copy of the list).
  run(3, credentials(), () => mark('', '‹redacted:token›', ''));

  // 4 — credential KEYWORD + its value. Name and separator are kept verbatim so the descriptor
  // still says what was being done; only the value is replaced. Three passes, one rule:
  //
  // 4a — HTTP credential headers. The value of `Authorization:`, `Proxy-Authorization:`, `Cookie:`
  // and `Set-Cookie:` is everything to the next quote or the end of the line, because a header
  // value has spaces in it (`Basic dXNl…`, `sid=…; theme=…`) and 4b's one-token value would leave
  // the credential after the scheme. A known scheme word is kept. Runs after rule 3, so fixture 1's
  // header, whose value holds a locked token, is discarded here and stays `Bearer ‹redacted:token›`.
  run(4, /\b((?:proxy-)?authorization\s*:\s*(?:(?:basic|bearer|token|digest|negotiate|ntlm)\s+)?|(?:set-)?cookie\s*:\s*)([^"'\r\n]+)/gi,
    (m) => mark(m[1], '‹redacted›', ''));
  // 4b — any assignment or flag whose NAME CONTAINS a credential keyword, wherever in the name it
  // stands (`PGPASSWORD=`, `MYSQL_PWD=`, `SECRET_KEY=`, `--db-pass`). Three shapes, each with the
  // separators it may use:
  //   · the bare keyword words (`password hunter2`, `token: x`, `DB_PASSWORD=x`) — `=`, `:` or
  //     whitespace, so `--password hunter2` is read as argv;
  //   · a FLAG whose name contains a keyword (`--api-token`, `--db-pass`, `-storepass`) — `=` or
  //     whitespace;
  //   · an ASSIGNMENT whose name contains a keyword (`PGPASSWORD=`, `X-Api-Key:`) — `=` or `:` only,
  //     because a name merely containing `key` or `pass` followed by a space is prose, not argv.
  // The header names 4a owns are excluded, or this pass would redact a scheme word and leave the
  // credential after it. A quoted value is taken whole. The name parts include `pw` (`MY_PW=`,
  // `--pw`), which no flag or assignment shape reaches in an ordinary word (`upward` is prose).
  run(4, namedSecrets(st.cut), (m) => mark(m[1], '‹redacted›', ''));
  // 4d — a QUOTED KEY: a JSON or Python-dict body (`{"password":"x"}`, `{'token': 'x'}`), where the
  // closing quote of the name stands between it and the separator, so 4b never sees `name:`. The
  // key's quote (optionally backslash-escaped, as inside a double-quoted shell string) must close the
  // name; the value is a quoted string — its quotes kept, its content replaced — or a bare token.
  run(4, quotedKeys(st.cut), (m) => mark(m[1], '‹redacted›', m[2]));
  // 4c — a secrets-store WRITE, whose credential sits under a name the writer chose: in
  // `vault write secret/x value=hunter2` nothing in `value` says it is secret, the command does.
  // Every `name=` argument after `vault write` / `vault kv put|patch` has its value replaced. The
  // command is found first and the assignments matched after it, rather than with a lookbehind
  // back to the command: a variable-length lookbehind rescans the line at every position, which
  // measured 1.6 s on a 16 KB line.
  const vault = /\bvault\s+(?:write|kv\s+(?:put|patch))\s/i.exec(st.s);
  if (vault) {
    run(4, assignments(st.cut),
      (m) => (m.index > vault.index ? mark(m[1], '‹redacted›', '') : { text: m[0], lock: null }));
  }

  // 5 — credential FLAGS, glued or separated. Fixtures 9-11 are the credential-on-argv shapes
  // rule 4 alone does not cover.
  // The false positives are deliberate and correct: `git push -u origin main` loses `origin`,
  // and a leaked credential is unrecoverable the moment it is written to a log.
  run(5, /(?<![\w-])(--(?:user|password|token|secret)(?:\s*[:=]\s*|\s+)|-[up]\s*(?:[:=]\s*)?)(\S+)/gi,
    (m) => mark(m[1], '‹redacted›', ''));

  // 6a — home folders. This is a PII rule as much as a length rule: an absolute path carries the OS username, which
  // § 1 excludes from the wire outright.
  run(6, HOME_DIR_RE, shortHome);
  // 6b — long paths. Runs BEFORE rule 7 (§ 7.3), or the blob rule eats the path whole.
  run(6, /(^|[\s"'`])((?:~[/\\]|\.[/\\]|\/|[A-Za-z]:\\)[^\s"'`]*)/g, (m) => {
    const short = shortenPathToken(m[2]);
    return { text: short === null ? m[0] : m[1] + short, lock: null };
  });

  // 7 — long opaque blobs. `\b` anchors the run to its first alphanumeric, which is what makes
  // fixture 13's stated 37-character run `opt/verylongdirectoryname/application` the match and
  // leaves the leading '/' in the output. STATED GAP (§ 7.3): the first two patterns' classes
  // exclude '-' and '_', so a base64URL secret is split into runs under 32 and survives them; 7c
  // below takes such a run when it mixes upper case, lower case and digits, and a one-case or
  // digitless one still survives — rule 3's prefixes and rules 4-5's keyword/flag shapes are the
  // backstop for the ones that matter.
  run(7, /\b[A-Za-z0-9+/]{32,}={0,2}/g, () => mark('', '‹redacted:blob›', ''));
  run(7, /\b[0-9a-f]{24,}\b/g, () => mark('', '‹redacted:blob›', ''));
  // 7c — a long base64url run (the class the two above exclude, `-` and `_` included) that mixes
  // upper case, lower case AND digits. The mix is the entropy test: a hyphenated identifier or a
  // branch name is one case, and a generated token is all three.
  run(7, /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{32,}(?![A-Za-z0-9_-])/g, (m) => (/[A-Z]/.test(m[0]) && /[a-z]/.test(m[0]) && /[0-9]/.test(m[0])
    ? mark('', '‹redacted:blob›', '') : { text: m[0], lock: null }));

  // 8 — email addresses.
  run(8, emails(), () => mark('', '‹redacted:email›', ''));

  // 9 — network addresses: IPv4 literals, then host names (§ 1: no IP addresses, no hostnames).
  // IPv4: valid octets only (so a four-part version string that is not a valid dotted quad
  // survives; one that is, does not, and that false positive is the correct trade).
  run(9, IPV4_RE, (m) => {
    for (let i = 1; i <= 4; i++) if (+m[i] > 255) return { text: m[0], lock: null };
    return mark('', '‹redacted:ip›', '');
  });
  // IPv6, three shapes: a bracketed literal (`[2001:db8::1]`, `[::1]`, brackets kept); a bare full
  // form of eight groups; and a bare compressed form with `::` and at least three groups, so
  // `std::vector`, `a::b` and a `12:30:45` time are not addresses. A bare compressed address of two
  // groups (`fe80::1`) passes: the stated gap. Each match starts only where no hex, `:` or `.`
  // precedes it, so the scan stays linear.
  run(9, /\[(?=[0-9A-Fa-f.]*:)[0-9A-Fa-f:.]*\]|(?<![\w:.])(?:[0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}(?![\w:])|(?<![\w:.])(?:[0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{1,4}){0,6})?::(?:[0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{1,4}){0,6})?(?![\w:])/g, (m) => {
    if (m[0][0] === '[') return mark('[', '‹redacted:ip›', ']');
    if (m[0].includes('::') && m[0].split(/:+/).filter(Boolean).length < 3) return { text: m[0], lock: null };
    return mark('', '‹redacted:ip›', '');
  });
  // 9b — the host of a URL, whatever its shape (`http://buildbox:8080`), and the host after rule
  // 1's userinfo marker. A user with no password (`postgres://root@dbhost`) is not rule 1's, so it
  // is matched here and KEPT, and the name after its `@` is the host replaced. The user part
  // excludes the marker characters, so a URL whose userinfo rule 1 already locked falls through to
  // the `›@` alternative instead of being discarded whole. The lookbehinds are fixed-length, so the
  // scan stays linear.
  run(9, /(?<=[A-Za-z0-9+.-]:\/\/)(?:([^\/\s@:'"\u2039\u203a]+)@)?([A-Za-z0-9_-](?:[A-Za-z0-9_.-]*[A-Za-z0-9_-])?)|(?<=\u203a@)[A-Za-z0-9_-](?:[A-Za-z0-9_.-]*[A-Za-z0-9_-])?/g,
    (m) => mark(m[1] ? `${m[1]}@` : '', '‹redacted:host›', ''));
  // 9c — a dotted name ending in a top-level domain from HOST_TLDS, wherever it stands
  // (`ssh db01.internal.example.com`). A match starts only at the head of a dotted run and may
  // not be followed by another label, so `example.com.conf` and `README.md` are not hosts.
  run(9, HOST_NAME_RE, () => mark('', '‹redacted:host›', ''));

  // 10 — ANSI escape sequences, removed ENTIRELY. Not cosmetic: a descriptor is written to a
  // local log, a quarantine file and an operator's terminal, and an ESC sequence that survives
  // into any of them is a terminal-control injection. Stripping only the ESC byte (which rule
  // 11 alone would do) leaves the visible garbage `[31m` in the label.
  run(10, closing(/\x1b\[[0-9;]*[A-Za-z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\|($))/g, (m) => m[1] !== undefined, st.cut), () => ({ text: '', lock: null }));

  // 11 — control characters, including newline, tab and any surviving ESC.
  run(11, /[\x00-\x1F\x7F]/g, () => ({ text: ' ', lock: null }));

  // 12 — whitespace collapse, then trim.
  const collapsed = st.s.replace(/ {2,}/g, ' ').trim();
  if (collapsed !== st.s) { st = { s: collapsed, locks: [], cut: st.cut }; if (!rules.includes(12)) rules.push(12); }

  // 13 — encoding repair: lone surrogates become U+FFFD, so the output is always valid UTF-8.
  const repaired = st.s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '�');
  if (repaired !== st.s) { st = { s: repaired, locks: [], cut: st.cut }; if (!rules.includes(13)) rules.push(13); }

  // 14 — truncate.
  const t = truncateBytes(st.s, cap, st.cut);
  if (t.truncated && !rules.includes(14)) rules.push(14);
  return { text: t.text, truncated: t.truncated, rules, redactions };
}

/* ── Layer 1: the descriptor allowlist (§ 7.1) ───────────────────────────────────────────────
 * A tool not in this table contributes NO descriptor; its tool_name still transits, so the
 * floor still shows that something ran. MCP tools are handled by construction rather than by a
 * rule: an unknown tool has no allowlisted key, therefore no descriptor. AT-2 fixture 8 is the
 * proof — an unknown tool with an input named `password` yields `descriptor == null`.        */
const ALLOWLIST = {
  Bash: (ti) => firstLine(ti.command),
  Read: (ti) => ti.file_path,
  Write: (ti) => ti.file_path,
  Edit: (ti) => ti.file_path,
  Glob: (ti) => ti.pattern,
  Grep: (ti) => ti.pattern,
  Agent: (ti) => ti.description,
  Task: (ti) => ti.description,
  WebFetch: (ti) => schemeAndHost(ti.url),
  WebSearch: (ti) => ti.query,
  TodoWrite: () => '',            // rendered as the bare tool name — a label, no argument
  // § 7.1: the to-do's in-progress item reaches the wire ONCE, as § 6.16's `todo.progress`
  // title, never a second time as a descriptor — the monitor keeps showing that the tool ran.
  TaskCreate: () => '',
  TaskUpdate: () => '',
  TaskList: () => '',
};
const firstLine = (s) => (typeof s === 'string' ? s.split(/\r?\n/, 1)[0] : null);

/* § 3.1's `descriptors` key: how much of layer 1's allowlist a seat sends. `full` is the table
 * above; `paths` keeps only the tools whose descriptor is a file path or a path glob; `none` sends
 * no descriptor. Only `full` sends the free text a model wrote about a call — `tool.start.purpose` and
 * `subagent.spawn.title` — so under `none` the wire carries tool names and timing only.
 * ABSENT means `full`. ANY OTHER VALUE is a config error, so the flusher sends nothing at all
 * (`config_invalid`, § 9.3), and the hooks meanwhile build what `none` builds: the key exists to
 * send less, so the events spooled under a typo (`"path"`) carry nothing more once it is fixed. */
const DESCRIPTOR_MODES = ['full', 'paths', 'none'];
const PATH_DESCRIPTOR_TOOLS = ['Read', 'Write', 'Edit', 'Glob'];
function descriptorMode(cfg) {
  if (!cfg || cfg.descriptors === undefined) return 'full';
  return DESCRIPTOR_MODES.includes(cfg.descriptors) ? cfg.descriptors : 'none';
}
/* D1-SILENT: an unparseable WebFetch url. Minimization decides it — no descriptor rather than
 * a raw url through the redactor, since scheme+host is the whole allowlisted surface. */
function schemeAndHost(u) {
  if (typeof u !== 'string') return null;
  const m = /^([A-Za-z][A-Za-z0-9+.-]*:\/\/[^/\s?#]+)/.exec(u);
  return m ? m[1] : null;
}

/* Returns {descriptor, truncated, allowlisted}. `allowlisted` drives § 9.4's
 * `descriptor_allowlisted` predicate, whose constant-false branch means the allowlist no
 * longer matches any tool name the harness sends. It is computed BEFORE `mode` is applied, so a
 * seat on `descriptors: "none"` still reports the allowlist matching rather than tripping that
 * alarm with a constant-false branch it chose. */
function buildDescriptor(toolName, toolInput, mode = 'full') {
  const fn = ALLOWLIST[toolName];
  if (!fn) return { descriptor: null, truncated: false, allowlisted: false, rules: [] };
  if (mode !== 'full' && !(mode === 'paths' && PATH_DESCRIPTOR_TOOLS.includes(toolName))) {
    return { descriptor: null, truncated: false, allowlisted: true, rules: [], redactions: 0 };
  }
  let value = null;
  try { value = fn(toolInput && typeof toolInput === 'object' ? toolInput : {}); }
  catch (e) { value = null; }
  if (value === null || value === undefined) return { descriptor: null, truncated: false, allowlisted: true, rules: [], redactions: 0 };
  if (value === '') return { descriptor: toolName, truncated: false, allowlisted: true, rules: [], redactions: 0 };
  const r = sanitize(`${toolName}: ${value}`, K.DESCRIPTOR_CAP);
  countSanitizer(r);
  return { descriptor: r.text, truncated: r.truncated, allowlisted: true, rules: r.rules, redactions: r.redactions };
}

/* § 6.5's `purpose`: what a `Bash` call is for, from the one key that says so. It is free text a model wrote,
 * so only `full` sends it, and what `sanitize` does not recognise in it leaves the seat: a host name with no
 * dot, a person's, company's or project's name, a password in plain prose (§ 7.3). A blank one is `null`. */
function buildPurpose(toolName, toolInput, mode = 'full') {
  const raw = toolName === 'Bash' && mode === 'full' ? toolInput.description : null;
  if (typeof raw !== 'string') return { purpose: null, truncated: false, rules: [] };
  const r = sanitize(raw, K.TITLE_CAP);
  countSanitizer(r);
  return { purpose: r.text || null, truncated: r.truncated, rules: r.rules };
}

function countSanitizer(r) {
  if (r.redactions) count('sanitizer_redactions', r.redactions);
  if (r.truncated) count('sanitizer_truncations');
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * THE CALL INDEX — an append-only journal (§ 8.2)
 *
 * THE INDEX IS NEVER READ-MODIFY-WRITTEN BY A HOOK. Claude Code runs tool calls in parallel, so
 * several hook processes are alive at once, and a shared JSON file rewritten by each of them
 * (.tmp + rename, one fixed temp name, no lock) is a lost-update generator: two hooks read the
 * same state, each writes back its own mutation, one open call disappears. THE CONSEQUENCE IS
 * NOT A LOST STATISTIC — the reporter can no longer close a call it has forgotten, the server
 * holds it open to the orphan timeout, and a perfectly healthy seat renders `working` for
 * fifteen minutes after it went idle. So the index is structured the way the spool is: one
 * O_APPEND writeSync per record, one folder (the flusher) compacting.
 *
 * D1-SILENT, AND NAMED AS SUCH: § 8.2's record table declares open / close / bind / tombstone / the
 * attention records, and its snapshot carries `entries[]` and `tombstones[]`.
 * Four facts D1 requires elsewhere have no record to carry them, so four are added here. All
 * are REPORTER-INTERNAL — none reaches the wire, so none costs a schema version:
 *   · session_open / session_close  — § 8.2's 16-session cap with eviction-and-reap, § 8.4's
 *     /clear pairing, § 6.14's `open_sessions`, and § 6.2's `duration_ms` / `turns` all read a
 *     live-session set D1 says the reporter "already holds". § 8.2's table lists both, with the
 *     `source` / `end_reason` they carry, and two record kinds beside them: `carry` and `pair`
 *     (§ 8.3, § 8.4).
 *   · turn_open / turn_close        — § 6.4's `duration_ms` and § 6.2's `turns`.
 *   · compaction_open / compaction_close — § 6.10's two-signal close and the flusher's 10 min
 *     timeout need a compaction to be open across processes.
 *   · `prompt_id` on `open` and `outcome` on `close` — § 6.4 counts `tool_calls` and
 *     `failed_calls` over the calls sharing a turn's `prompt_id`, which neither record carries.
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

const indexDir = (spool) => path.join(spool, 'index');

/* The record's `at` is the section's clock (`withSeatWriter`); the bucket is where the line is placed, so it is
 * read from the seat's clock at the write (§ 11.1). */
function journal(ctx, rec) {
  const t = now();
  rec.at = rfc3339(ctx.now());
  return appendLine(path.join(indexDir(ctx.spool), `${utcBucket(t)}.jsonl`), JSON.stringify(rec), 'index');
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * THE TO-DO TIER, REPORTER SIDE (§ 6.16)
 *
 * NO LIST IS KEPT. The harness's to-do list is two tool families (§ 6.0's fact table), and a list
 * rebuilt from their incremental calls can desynchronise from the harness's own. So
 * the reporter keeps, per session, a small LRU map of task TEXTS and decides the title from the one call
 * that moved it: the first `in_progress` entry of a `TodoWrite` list, or the newest `TaskUpdate` to
 * `in_progress`. The hooks only APPEND (§ 8.2 forbids a hook reading the map to emit); the flusher folds
 * the records and emits at most ONE `todo.progress` per section, derived LAST (`emitTodo`).
 *
 * THE REPORTER IS THE ONE WRITER OF THE TITLE'S LIFE: the server clears its slot on nothing of its own,
 * so every boundary that ends a session's contribution — `SessionEnd`, a `/clear`, the flusher's
 * `inferred_silence`, the hook-side cap eviction — clears that session's `contributing` bit here, and the
 * SEAT's answer (the most recently moved non-null title over the contributing sessions) is re-emitted.
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

const TODO_TOOLS = ['TodoWrite', 'TaskCreate', 'TaskUpdate'];
const TODO_ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;

function emptyTodo() {
  return { sessions: new Map(), last_emitted: undefined, trigger: null };
}

/* One session's to-do state, created on first need. `touched_at` orders the RETAINED closed sessions. */
function todoSession(ix, sid, at) {
  let t = ix.todo.sessions.get(sid);
  if (!t) {
    t = { map: new Map(), titled_id: null, title: null, title_truncated: false, title_at: null,
      contributing: false, closed_by_inference: false, touched_at: at || null };
    ix.todo.sessions.set(sid, t);
  }
  if (at) t.touched_at = at;
  return t;
}

/* The map's one writer: a touch moves the id to the newest end, and a touch past the cap EVICTS the
 * least-recently-touched entry — it never refuses: a map that refused would leave a session full of completed
 * tasks dark for the rest of its life. */
function todoMapSet(ix, t, id, text, truncated) {
  t.map.delete(id);
  t.map.set(id, { text, truncated: !!truncated });
  while (t.map.size > K.TODO_MAP_ENTRIES) {
    t.map.delete(t.map.keys().next().value);
    if (ix.counting) count('todo_map_evicted');
  }
}

/* A record that MOVES the session's title: sets it, dates it by the record's own `at`, and makes the
 * session contribute. */
function todoTitle(ix, t, sid, toolName, title, truncated, titledId, at) {
  t.title = title; t.title_truncated = title === null ? false : !!truncated; t.titled_id = titledId;
  t.title_at = at || t.title_at; t.contributing = true;
  ix.todo.trigger = { session_id: sid, tool_name: toolName };
}

function applyTodoRecord(ix, r) {
  const sid = r.session_id;
  if (typeof sid !== 'string') return;
  const t = todoSession(ix, sid, r.at);
  switch (r.k) {
    case 'todo_list':
      // `TodoWrite` carries the whole list, so its one record is the whole answer.
      todoTitle(ix, t, sid, 'TodoWrite', r.entry ? r.entry.text : null, r.entry ? r.entry.truncated : false, null, r.at);
      break;
    case 'todo_create':
      if (typeof r.text === 'string') todoMapSet(ix, t, r.id, r.text, r.truncated);
      break;
    case 'todo_update': {
      // An id the map does not hold is EXPECTED — a list kept across a resume, a compaction or a reporter
      // upgrade, or an evicted entry — so it is its own informational counter and never a
      // `payload_key_missing.<key>`, whose rise raises `harness_contract_moved`.
      if (!t.map.has(r.id) && ix.counting) count('todo_task_unknown');
      if (typeof r.text === 'string') todoMapSet(ix, t, r.id, r.text, r.truncated);
      const entry = t.map.get(r.id) || null;
      if (r.status === 'in_progress') {
        // An id this reporter holds no text for titles `null`: the previous step's text over a step it
        // cannot name would be a title about the wrong task.
        todoTitle(ix, t, sid, 'TaskUpdate', entry ? entry.text : null, entry ? entry.truncated : false, r.id, r.at);
      } else if ((r.status === 'completed' || r.status === 'deleted') && t.titled_id === r.id) {
        todoTitle(ix, t, sid, 'TaskUpdate', null, false, null, r.at);
      }
      break;
    }
    case 'todo_end':
      if (t.contributing) ix.todo.trigger = { session_id: sid, tool_name: r.tool_name === 'SessionStart' ? 'SessionStart' : 'SessionEnd' };
      t.contributing = false;
      break;
    default: break;
  }
}

/* EVERY `session_close` clears the bit — a `SessionEnd`, a `/clear`, the flusher's `inferred_silence`, the
 * hook-side cap eviction — and records whether the close was the reporter's own guess, because the
 * index's 15-minute `sessionsClosed` tombstone is pruned before a quiet session's next hook may arrive. */
function todoSessionClosed(ix, sid, endReason, at) {
  const t = ix.todo.sessions.get(sid);
  if (!t) return;
  if (t.contributing) ix.todo.trigger = { session_id: sid, tool_name: 'SessionEnd' };
  t.contributing = false;
  t.closed_by_inference = endReason === 'inferred_silence';
  if (at) t.touched_at = at;
}

/* A `session_open` restores the contribution in exactly two cases: a `resume` (the case a server-side
 * lifecycle could not see), and the first hook of a session the flusher closed BY INFERENCE — the one late
 * hook that restores, since the close it undoes was the reporter's own guess. Any other late hook (after a
 * seat-sent `SessionEnd`) reopens the index session and restores nothing. */
function todoSessionOpened(ix, r) {
  const t = ix.todo.sessions.get(r.session_id);
  if (!t) return;
  if (r.source === 'resume' || t.closed_by_inference) {
    t.contributing = true; t.closed_by_inference = false;
    ix.todo.trigger = { session_id: r.session_id, tool_name: 'SessionStart' };
  }
  if (r.at) t.touched_at = r.at;
}

/* § 14's *Retained session maps*: past the count the least-recently-touched CLOSED session's state is
 * dropped — never an open session's, which § 8.2's own session cap bounds. */
function capTodo(ix) {
  const ts = ix.todo.sessions;
  while (ts.size > K.TODO_RETAINED_SESSIONS) {
    let victim = null;
    for (const [sid, t] of ts) {
      if (ix.sessions.has(sid)) continue;
      if (victim === null || Date.parse(t.touched_at || 0) < Date.parse(ts.get(victim).touched_at || 0)) victim = sid;
    }
    if (victim === null) break;
    ts.delete(victim);
  }
}

/* THE SEAT'S ANSWER: the most recently moved non-null title among the CONTRIBUTING sessions, or null.
 * Under `descriptors` `"paths"` or `"none"` the answer IS null and no retained state is read. */
function todoAnswer(ix, mode) {
  if (mode !== 'full') return { title: null, title_truncated: false };
  let best = null;
  for (const t of ix.todo.sessions.values()) {
    if (!t.contributing || t.title === null) continue;
    if (!best || Date.parse(t.title_at || 0) > Date.parse(best.title_at || 0)) best = t;
  }
  return best ? { title: best.title, title_truncated: best.title_truncated } : { title: null, title_truncated: false };
}

/* The newest session the index holds, open or closed — the re-sync's `session_id` — or null. */
function newestSession(ix) {
  let best = null, bestAt = -Infinity;
  const see = (sid, at) => { const v = Date.parse(at || 0); if (v >= bestAt) { best = sid; bestAt = v; } };
  for (const [sid, t] of ix.todo.sessions) see(sid, t.touched_at);
  for (const [sid, c] of ix.sessionsClosed) see(sid, c.closed_at);
  for (const [sid, x] of ix.sessions) see(sid, x.last_active || x.opened_at);
  return best;
}

/* Hook side: one record per main-agent close, its text sanitised by the FULL § 7.3 pass and cut to the
 * title bound BEFORE it is appended (`todoText`) — raw to-do text is the free text this tier exists to
 * bound, and the journal is a file on the seat. Under `descriptors` `"paths"` or `"none"` nothing is
 * appended at all. The line is measured with `Buffer.byteLength` as an ASSERTION: one entry and one task
 * per record put it under the 4 KiB journal line by construction, so the branch never runs. */
function appendTodo(ctx, ix, rec) {
  if (descriptorMode(ctx.config) !== 'full') return;
  if (bytes(JSON.stringify(Object.assign({ at: rfc3339(now()) }, rec))) > K.EVENT_CAP) { count('oversize_event_dropped'); return; }
  journal(ctx, rec);
}

/* `text` is `activeForm` when the payload carries one, else the imperative (`content` / `subject`) — a
 * rule over two documented fields with different roles, decided from the one payload in hand. */
function todoText(activeForm, imperative) {
  const raw = typeof activeForm === 'string' && activeForm !== '' ? activeForm
    : (typeof imperative === 'string' && imperative !== '' ? imperative : null);
  if (raw === null) return null;
  const r = sanitize(raw, K.TITLE_CAP);
  countSanitizer(r);
  return { text: r.text, truncated: r.truncated };
}

const todoId = (v) => {
  const id = typeof v === 'number' && Number.isInteger(v) ? String(v) : v;
  return typeof id === 'string' && TODO_ID_RE.test(id) ? id : null;
};

/* The one hook-side reader of a to-do close (§ 6.0's to-do row names every key it reads). What it cannot
 * read at all — `todos` that is not an array, a `TaskCreate` close with no task id — is a
 * `payload_key_missing.<key>`; everything else is an ordinary record. */
function todoFromClose(ctx, ix, sid, payload) {
  const toolName = payload.tool_name;
  if (!TODO_TOOLS.includes(toolName) || !sid) return;
  const ti = payload.tool_input && typeof payload.tool_input === 'object' ? payload.tool_input : {};
  if (toolName === 'TodoWrite') {
    if (!Array.isArray(ti.todos)) { count('payload_key_missing.tool_input.todos'); return; }
    const first = ti.todos.find((x) => x && typeof x === 'object' && x.status === 'in_progress');
    const entry = first ? todoText(first.activeForm, first.content) : null;
    appendTodo(ctx, ix, { k: 'todo_list', session_id: sid, tool_name: toolName, entry });
    return;
  }
  if (toolName === 'TaskCreate') {
    const tr = payload.tool_response && typeof payload.tool_response === 'object' ? payload.tool_response : {};
    const id = todoId(tr.task && typeof tr.task === 'object' ? tr.task.id : undefined);
    if (id === null) { count('payload_key_missing.tool_response.task.id'); return; }
    const tx = todoText(ti.activeForm, ti.subject);
    appendTodo(ctx, ix, { k: 'todo_create', session_id: sid, tool_name: toolName, id, text: tx ? tx.text : null, truncated: tx ? tx.truncated : false });
    return;
  }
  const id = todoId(ti.taskId);
  if (id === null) { count('payload_key_missing.tool_input.taskId'); return; }
  const rec = { k: 'todo_update', session_id: sid, tool_name: toolName, id };
  if (typeof ti.status === 'string') rec.status = ti.status;
  const tx = todoText(ti.activeForm, ti.subject);
  if (tx) { rec.text = tx.text; rec.truncated = tx.truncated; }
  appendTodo(ctx, ix, rec);
}

/* THE FLUSHER'S ONE EMIT PER SECTION, DERIVED LAST (§ 6.16). Every event a section emits shares its
 * stamp, and the server guards the slot on that stamp with an equal stamp losing, so two titles in one
 * section would land the first and drop the second. `resync` is the start's unconditional emit, owed
 * until it is sent. Returns whether an event reached the spool: the caller discharges the re-sync, and
 * `last_emitted` moves, only after a successful append — moving it first would mark a title as sent that
 * no site will receive. */
function emitTodo(ctx, ix, resync) {
  const ans = todoAnswer(ix, descriptorMode(ctx.config));
  const changed = ix.todo.last_emitted === undefined || ix.todo.last_emitted !== ans.title;
  if (!resync && !changed) return false;
  const trig = ix.todo.trigger;
  // A change carries the triggering record's session — on a start's first fold too, where it is still a
  // change — and a pure re-sync the newest session the index holds.
  const sid = changed && trig ? trig.session_id : newestSession(ix);
  if (sid === null) return false;   // a todo.progress carries a session (§ 4.3): nothing to emit it under yet
  /* D1-SILENT: the RE-SYNC's `tool_name` is the tool of the record that last moved the answer
   * as the snapshot retains it, and `SessionStart` when none is retained — the boundary name for "the
   * reporter began reading this seat". A change's is always that record's. */
  const toolName = trig ? trig.tool_name : 'SessionStart';
  const ev = ctx.emit('todo.progress', sid, { title: ans.title, title_truncated: ans.title_truncated, tool_name: toolName });
  if (ev === null) return false;
  ix.todo.last_emitted = ans.title;
  return true;
}

function emptyIndex() {
  return {
    calls: new Map(), tombstones: new Map(), sessions: new Map(),
    turns: new Map(), attention: new Map(), compactions: new Map(),
    // A session TOMBSTONE, for the same reason a call has one: /clear announces itself twice
    // (§ 8.4) and the second signal must be able to tell "already reaped by my twin" from
    // "never seen", which are different events on the wire. Retained for the same 15 min.
    sessionsClosed: new Map(),
    // § 6.15 — the per-child instant the idle rule reads, KEPT by the fold rather than
    // derived: an ordinary `close` deletes its entry, so a child's records alone empty at every closed
    // call. One entry per bound open dispatch; `capIndex` sweeps the rest.
    agents: new Map(),
    // § 8.5's revival store: a dispatch its SubagentStop closed, by the child's
    // `agent_id`, so a SubagentStart that revives it can open a new dispatch carrying its title. Bounded
    // by COUNT (K.TOMBSTONES, oldest evicted, newest wins), never by a clock — nothing in the harness
    // bounds how long after a stop a message may revive the subagent.
    revivable: new Map(),
    // § 6.16's to-do state: per session, the LRU map of task texts, the titled id and title
    // kept OUTSIDE it, and the `contributing` / `closed_by_inference` bits; beside them `last_emitted`
    // (ABSENT = nothing sent yet) and the record that last moved the seat's answer (`trigger`).
    todo: emptyTodo(),
    // Whether this fold COUNTS the to-do counters: only the flusher's seat-pass fold, which applies each
    // record once (the snapshot it then writes moves past it); a hook's fold re-applies what it has not.
    counting: false,
    bucket: null, offset: 0, corrupt: 0, truncated: false, evicted: [],
  };
}

function applyIndexRecord(ix, r, nowMs) {
  const touch = (sid) => { const s = ix.sessions.get(sid); if (s) s.last_active = r.at || s.last_active; };
  // § 6.15 — every record carrying a subagent's id is a hook from that subagent (or its binding),
  // and moves the child's `last_at` to the record's own `at`.
  const seen = (agentId) => { if (agentId && r.at) ix.agents.set(agentId, { last_at: r.at }); };
  // The dispatch an entry served is gone: its child's instant goes with it (the map's bound).
  const served = (e) => { if (e.is_dispatch && e.child_agent_id) ix.agents.delete(e.child_agent_id); };
  switch (r.k) {
    case 'session_open': {
      // § 8.4 — `source` is written only by SessionStart(source=clear), and it may land on a session
      // an earlier hook already registered (a carried subagent's call, a killed call's close). It
      // marks that session; nothing here ever clears `paired_from`, so a duplicate record folded
      // after the pairing cannot make a paired session pairable again.
      const s = ix.sessions.get(r.session_id);
      if (!s) {
        ix.sessions.set(r.session_id, {
          session_id: r.session_id, opened_at: r.at, last_active: r.at, turns: 0, aborted_calls: 0,
          start_source: r.source || null, paired_from: null, clear_tally: null,
        });
      } else if (r.source === 'clear') s.start_source = r.source;
      todoSessionOpened(ix, r);
      break;
    }
    case 'session_close': {
      // A clear-started session that closes unpaired can never be paired now.
      const s = ix.sessions.get(r.session_id);
      if (s) tallyUnpairedClear(ix, CLEAR_HALF.start, s, nowMs, true);
      ix.sessions.delete(r.session_id); ix.turns.delete(r.session_id);
      ix.sessionsClosed.set(r.session_id, { closed_at: r.at, end_reason: r.end_reason || null, paired_to: null, clear_tally: null });
      todoSessionClosed(ix, r.session_id, r.end_reason || null, r.at);
      break;
    }
    case 'clear_ambiguous':
      // The halves an ambiguous pick saw, which `clear_pair_ambiguous` counted (pairClear).
      // Marks for the tally alone: no pairing predicate reads `clear_tally`.
      for (const sid of r.closed || []) { const c = ix.sessionsClosed.get(sid); if (c && !c.clear_tally) c.clear_tally = 'ambiguous'; }
      for (const sid of r.open || []) { const o = ix.sessions.get(sid); if (o && !o.clear_tally) o.clear_tally = 'ambiguous'; }
      break;
    case 'todo_list': case 'todo_create': case 'todo_update': case 'todo_end':
      applyTodoRecord(ix, r);
      break;
    case 'carry': {
      // § 8.3 — a call a /clear left open. Applied only while the entry still belongs to
      // the session the carry names: the fold runs outside the write lock, so a `carry` can be folded
      // after the `pair` that already re-keyed its entry, and must not re-flag it.
      // `crossed_clear` stays when the `pair` record takes `carried_from` away: once the entry is
      // re-keyed, it is all that tells `failureOutcome` the call crossed a session boundary.
      const e = ix.calls.get(r.call_id);
      if (e && e.session_id === r.from_session_id) { e.carried_from = r.from_session_id; e.crossed_clear = true; }
      break;
    }
    case 'pair': {
      // § 8.4 — ONE record per /clear, written by the second of its two signals. Its apply re-keys
      // whatever carries from the old session exist at this point in the journal: a carried call a
      // SubagentStop already closed is simply not there.
      const c = ix.sessionsClosed.get(r.old_session_id); if (c) c.paired_to = r.new_session_id;
      const s = ix.sessions.get(r.new_session_id); if (s) s.paired_from = r.old_session_id;
      for (const e of ix.calls.values()) {
        if (e.carried_from === r.old_session_id) { e.session_id = r.new_session_id; delete e.carried_from; }
      }
      break;
    }
    case 'turn_open':
      ix.turns.set(r.session_id, { prompt_id: r.prompt_id || null, started_at: r.at, tool_calls: 0, failed_calls: 0 });
      { const s = ix.sessions.get(r.session_id); if (s) s.turns += 1; }
      touch(r.session_id); break;
    case 'turn_close': ix.turns.delete(r.session_id); touch(r.session_id); break;
    case 'open': {
      const entry = {
        call_id: r.call_id, session_id: r.session_id, tool_name: r.tool_name,
        harness_call_ref: r.harness_call_ref || null, started_at: r.at,
        is_dispatch: !!r.is_dispatch, agent_scope_id: r.agent_scope_id || null,
        child_agent_id: r.child_agent_id || null, prompt_id: r.prompt_id || null,
      };
      // § 8.5 — a dispatch keeps its own title and type, so a revival can re-send them
      // and the SubagentStart tie-break can read the type. Reporter-internal; no wire field.
      if (r.is_dispatch) {
        entry.title = typeof r.title === 'string' ? r.title : null;
        entry.title_truncated = !!r.title_truncated;
        entry.subagent_type = typeof r.subagent_type === 'string' ? r.subagent_type : null;
      }
      ix.calls.set(r.call_id, entry);
      seen(entry.agent_scope_id);
      // An `open` carrying `child_agent_id` is a SYNTHESIZED revival (no harness-driven open binds at
      // open): the stopped dispatch it stands in for leaves the store.
      if (entry.child_agent_id) { seen(entry.child_agent_id); ix.revivable.delete(entry.child_agent_id); }
      const turn = ix.turns.get(r.session_id);
      if (turn && turn.prompt_id === (r.prompt_id || null)) turn.tool_calls += 1;
      touch(r.session_id);
      break;
    }
    case 'close': {
      const e = ix.calls.get(r.call_id);
      if (e) {
        const turn = ix.turns.get(e.session_id);
        if (turn && turn.prompt_id === e.prompt_id && r.outcome === 'failed') turn.failed_calls += 1;
        seen(e.agent_scope_id);
        served(e);
        // § 8.5 — a dispatch its SubagentStop closed may be revived under the same
        // agent_id: keep what the revival re-sends. Delete-then-set makes the newest stop win the
        // eviction order as well as the value.
        if (r.close_source === 'subagent_stop_hook' && e.is_dispatch && e.child_agent_id) {
          ix.revivable.delete(e.child_agent_id);
          ix.revivable.set(e.child_agent_id, { title: e.title || null, title_truncated: !!e.title_truncated, subagent_type: e.subagent_type || null });
        }
        ix.calls.delete(r.call_id);
        touch(e.session_id);
        // § 8.5 — a dispatch call closed by its SubagentStop keeps its harness reference for the
        // tombstone window, so the dispatch call's OWN close, when it is the second of the two
        // signals, matches it exactly and is absorbed. Without it that close would match nothing
        // and send a phantom synthesized `Agent` pair. Not an abort: `closed_by` is what
        // tells the PostToolUse handler this entry was closed `completed` by the other signal.
        if (r.close_source === 'subagent_stop_hook' && e.harness_call_ref) {
          ix.tombstones.set(r.call_id, Object.assign({}, e, { closed_at: r.at, closed_by: 'subagent_stop_hook' }));
        }
      }
      break;
    }
    case 'bind': { const e = ix.calls.get(r.call_id); if (e) e.child_agent_id = r.child_agent_id; seen(r.child_agent_id); break; }
    // § 6.15 — the subagent's state as this reporter last put it on the wire. Rides the
    // call's own entry, so a /clear carry keeps it with the call and a restarted flusher re-emits nothing.
    case 'activity': { const e = ix.calls.get(r.call_id); if (e) e.activity = r.state; break; }
    case 'tombstone': {
      const e = ix.calls.get(r.call_id);
      // A reaped entry does not vanish: it keeps its original call_id for 15 min so a late
      // close still finds it (§ 8.2). Without this the server's late-completion override —
      // the instrument that reports a reap was too eager — could never fire.
      ix.tombstones.set(r.call_id, Object.assign({}, e || {}, { call_id: r.call_id, closed_at: r.at }));
      if (e) { seen(e.agent_scope_id); served(e); const s = ix.sessions.get(e.session_id); if (s) s.aborted_calls += 1; ix.calls.delete(r.call_id); }
      break;
    }
    case 'attention_open':
      // `waits` is null on a record a reporter before 0.11.5 wrote: which agents could be asking is not known.
      ix.attention.set(r.session_id, {
        request_id: r.request_id, session_id: r.session_id, opened_at: r.at, call_id: r.call_id || null,
        waits: r.waits || null, ran: false,
      });
      break;
    case 'attention_join': case 'attention_drop': {
      const a = [...ix.attention.values()].find((x) => x.request_id === r.request_id);
      if (a && a.waits) (r.k === 'attention_join' ? joinWaits : dropWaits)(ix, a, r);
      break;
    }
    case 'attention_close':
      for (const [sid, a] of ix.attention) if (a.request_id === r.request_id) ix.attention.delete(sid);
      break;
    case 'compaction_open': ix.compactions.set(r.session_id, { session_id: r.session_id, started_at: r.at }); break;
    case 'compaction_close': ix.compactions.delete(r.session_id); break;
    default: break;   // an unknown record kind is ignored, never a throw
  }
}

/* The subagents whose dispatch the index holds open and bound, by `agent_id`, in whatever session. */
function boundHelpers(ix) {
  const bound = new Set();
  for (const e of ix.calls.values()) if (e.is_dispatch && e.child_agent_id) bound.add(e.child_agent_id);
  return bound;
}

/* Caps, applied after the fold so every reader sees the same bounded view. § 6.14's
 * `open_calls` 0..64, `open_sessions` 0..16 bounds are ENFORCED here, not asserted: the
 * seventeenth tracked session would otherwise make every heartbeat a 422 invalid_event —
 * the liveness backstop going permanently dark for that seat. */
function capIndex(ix, nowMs) {
  while (ix.calls.size > K.OPEN_CALLS) { ix.calls.delete(ix.calls.keys().next().value); count('open_call_index_overflow'); }
  for (const [id, tb] of ix.tombstones) {
    if (nowMs - Date.parse(tb.closed_at || 0) > K.TOMBSTONE_MS) ix.tombstones.delete(id);
  }
  while (ix.tombstones.size > K.TOMBSTONES) { ix.tombstones.delete(ix.tombstones.keys().next().value); count('open_call_index_overflow'); }
  // Each /clear half whose window has closed unpaired is counted, before the tombstone
  // that holds it can age out (K.TOMBSTONE_MS is far past either window).
  for (const c of ix.sessionsClosed.values()) tallyUnpairedClear(ix, CLEAR_HALF.end, c, nowMs, false);
  for (const s of ix.sessions.values()) tallyUnpairedClear(ix, CLEAR_HALF.start, s, nowMs, false);
  for (const [sid, c] of ix.sessionsClosed) if (nowMs - Date.parse(c.closed_at || 0) > K.TOMBSTONE_MS) ix.sessionsClosed.delete(sid);
  // § 6.15 — `agents` holds an instant only for a child some open dispatch is bound to, so its size is
  // at most the open-call index's own bound and nothing in it ages by a clock.
  const bound = boundHelpers(ix);
  for (const id of [...ix.agents.keys()]) if (!bound.has(id)) ix.agents.delete(id);
  while (ix.revivable.size > K.TOMBSTONES) ix.revivable.delete(ix.revivable.keys().next().value);
  capTodo(ix);
  while (ix.sessions.size > K.SESSIONS) {
    // Eviction is by LEAST-RECENT ACTIVITY, not oldest-opened: a long-lived session that is
    // still emitting is the one worth keeping (§ 8.2).
    let victim = null;
    for (const [sid, s] of ix.sessions) if (!victim || Date.parse(s.last_active || 0) < Date.parse(ix.sessions.get(victim).last_active || 0)) victim = sid;
    count('open_session_index_overflow');
    tallyUnpairedClear(ix, CLEAR_HALF.start, ix.sessions.get(victim), nowMs, true);
    // The eviction is REPORTED, not performed here: the fold cannot emit, and an evicted
    // session owes a full session boundary on the wire (§ 8.2). The caller reaps it.
    ix.evicted.push(victim);
    ix.sessions.delete(victim); ix.turns.delete(victim);
  }
}

const BUCKET_RE = /^\d{10}\.jsonl$/;
function listBuckets(dir) {
  try {
    return fs.readdirSync(dir).filter((f) => BUCKET_RE.test(f)).sort();
  } catch (e) { return []; }
}

/* THE COMPLETE LINES OF AN APPEND-ONLY FILE FROM BYTE `from`, and the byte offset just past the last of
 * them — the one reader behind the index-journal fold, the counter-sink fold, the spool's pending lines and
 * its lag (§ 11.4). Trailing bytes with no final LF are a write in progress and are NOT consumed: `end` stops
 * before them, so the next read starts at the head of that line and reads it once it is complete.
 * `end` is `from` when nothing new is complete. `buf` is every byte read, those trailing bytes included.
 * `lines` is the decoded text of all of them at once, which is what a fold wants; `walk` gives one line at a
 * time, undecoded, with its own `start` and `end` in the file, for a caller that may stop at any line.
 * EVERY OFFSET IS FOUND IN THE BYTES, never in the decoded string: a string index counts UTF-16 code units,
 * and a byte that is not UTF-8 decodes to a three-byte replacement character, so an offset taken there lands
 * the cursor inside a line. Throws when the file cannot be opened or read; the caller decides what that
 * costs. */
function readCompleteLines(file, from) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const start = Math.min(from, size);
    const all = Buffer.alloc(size - start);
    const buf = all.subarray(0, all.length ? fs.readSync(fd, all, 0, all.length, start) : 0);
    const cut = buf.lastIndexOf(0x0A) + 1;
    return {
      end: start + cut, buf,
      get lines() { return cut ? buf.toString('utf8', 0, cut - 1).split('\n') : []; },
      * walk() {
        for (let at = 0, nl; at < cut; at = nl + 1) {
          nl = buf.indexOf(0x0A, at);
          yield { bytes: buf.subarray(at, nl), start: start + at, end: start + nl + 1 };
        }
      },
    };
  } finally { fs.closeSync(fd); }
}

/* Fold: snapshot.json, then the snapshot's own bucket from byte `offset`, then every later
 * bucket in full. Appends only ever grow a file, so a byte offset is stable (§ 8.2). */
function foldIndex(spool, nowMs, opts = {}) {
  const ix = emptyIndex();
  ix.counting = !!opts.counting;
  const dir = indexDir(spool);
  let snapBucket = null, snapOffset = 0;
  try {
    const snap = JSON.parse(fs.readFileSync(path.join(dir, 'snapshot.json'), 'utf8'));
    snapBucket = snap.bucket || null; snapOffset = snap.offset || 0;
    for (const e of snap.entries || []) ix.calls.set(e.call_id, e);
    for (const t of snap.tombstones || []) ix.tombstones.set(t.call_id, t);
    // An entry from a snapshot that predates `clear_tally` carries no key at all (this build
    // writes `null`), and loads as already decided: whether an ambiguous pick saw it was never recorded, so
    // counting it now could count an ambiguous half as unpaired.
    const tally = (x) => (Object.prototype.hasOwnProperty.call(x, 'clear_tally') ? x.clear_tally : 'pre_upgrade');
    for (const s of snap.sessions || []) ix.sessions.set(s.session_id, Object.assign(s, { clear_tally: tally(s) }));
    // A snapshot an older flusher wrote has no end_reason / paired_to: such a tombstone loads as
    // never pairable, and expires in K.TOMBSTONE_MS.
    for (const c of snap.sessions_closed || []) {
      ix.sessionsClosed.set(c.session_id, { closed_at: c.closed_at, end_reason: c.end_reason || null, paired_to: c.paired_to || null, clear_tally: tally(c) });
    }
    for (const t of snap.turns || []) ix.turns.set(t.session_id, t);
    for (const a of snap.attention || []) ix.attention.set(a.session_id, a);
    for (const c of snap.compactions || []) ix.compactions.set(c.session_id, c);
    // A snapshot an older flusher wrote has neither: a child bound before the upgrade has
    // no instant until its next hook, and is judged by nothing until then (it stays `working`).
    for (const a of snap.agents || []) ix.agents.set(a.agent_id, { last_at: a.last_at });
    for (const v of snap.revivable || []) ix.revivable.set(v.agent_id, { title: v.title || null, title_truncated: !!v.title_truncated, subagent_type: v.subagent_type || null });
    // A snapshot an older flusher wrote has no `todo`: the state starts empty, and its
    // `last_emitted` ABSENT, so the first derived answer emits.
    if (snap.todo && typeof snap.todo === 'object') ix.todo = loadTodo(snap.todo);
  } catch (e) {
    // A missing snapshot is the ordinary first-run state; an unparseable one costs history,
    // never the exit code (AT-3 drives exactly this case and asserts exit 0).
    snapBucket = null; snapOffset = 0;
  }

  const all = listBuckets(dir);
  let pending = all.filter((f) => !snapBucket || f.slice(0, 10) >= snapBucket);
  let unfolded = 0;
  for (const f of pending) {
    try { unfolded += fs.statSync(path.join(dir, f)).size; } catch (e) { /* vanished mid-list */ }
  }
  if (unfolded > K.INDEX_FOLD_MAX) {
    // § 8.2's pathological tail: bounded, counted and visible — not a silent read-time
    // fallback. ~9 days of a busy seat with no flusher at all.
    pending = pending.slice(-1);
    ix.truncated = true;
    count('index_fold_truncated');
  }

  for (const f of pending) {
    const b = f.slice(0, 10);
    let read;
    try { read = readCompleteLines(path.join(dir, f), (b === snapBucket && !ix.truncated) ? snapOffset : 0); }
    catch (e) { continue; }
    // Trailing bytes with no final LF are a write in progress: NOT consumed (§ 11.4) — `end` stops
    // before them, so when this bucket is the last one folded the next fold reads that line once it is
    // complete. The cursor names ONE bucket: a partial line in a bucket a LATER bucket
    // follows is stepped past with the bucket, and is not held here.
    ix.bucket = b; ix.offset = read.end;
    for (const line of read.lines) {
      if (!line) continue;
      let r;
      try { r = JSON.parse(line); } catch (e) { ix.corrupt += 1; continue; }
      try { applyIndexRecord(ix, r, nowMs); } catch (e) { ix.corrupt += 1; }
    }
  }
  if (ix.corrupt) count('spool_corrupt_lines', ix.corrupt);
  capIndex(ix, nowMs);
  return ix;
}

/* § 8.2's match for a harness close. A close that carries a call reference is matched to the open call that
 * holds it, else to the tombstone that holds it, else to nothing: its call was reaped and the tombstone has
 * gone, a cap dropped it, or its start was never seen, and whatever is still open is another call. Only a
 * close that carries no reference is matched by a guess, the only open call or the newest of its tool,
 * because it does not say which call it is. */
function matchClose(ix, toolName, harnessRef) {
  if (harnessRef) {
    for (const e of ix.calls.values()) if (e.harness_call_ref && e.harness_call_ref === harnessRef) return { entry: e, match: 'harness_ref', tombstone: false };
    for (const t of ix.tombstones.values()) if (t.harness_call_ref && t.harness_call_ref === harnessRef) return { entry: t, match: 'tombstone_ref', tombstone: true };
    count('close_ref_unheld');
    return { entry: null, match: 'synthesized', tombstone: false };
  }
  const open = [...ix.calls.values()];
  if (open.length === 1) return { entry: open[0], match: 'sole_open', tombstone: false };
  const same = open.filter((e) => e.tool_name === toolName);
  if (same.length) return { entry: same[same.length - 1], match: 'lifo_tool_name', tombstone: false };
  return { entry: null, match: 'synthesized', tombstone: false };
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * EVENTS AND THE SPOOL LINE (§ 4, § 11.2)
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

const SESSION_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;
const TOOL_NAME_RE = /^[A-Za-z0-9_.-]{1,64}$/;

/* § 6.6's kill signature, LEG 2 — "`error` reports exit 137". The harness's wording is "Exit code 137"
 * (MEASURED at 2.1.245). Where the text BEGINS with that report, the reported code decides and nothing
 * after it is read: a call that crossed a /clear is subject to this leg until it ends, so a test
 * failure whose output names `a.test.js:137` would otherwise read as a kill. Where the text begins any
 * other way, a standalone 137 anywhere in it counts: a match pinned to the harness's exact phrasing
 * alone would stop firing silently the day that phrasing moved, and a `/clear` kill would close `failed`. */
const EXIT_REPORT_RE = /^\s*Exit code (\d+)/;
const EXIT_137_RE = /(?:^|\D)137(?:\D|$)/;
function reportsExit137(error) {
  if (typeof error !== 'string') return false;
  const report = EXIT_REPORT_RE.exec(error);
  return report ? report[1] === '137' : EXIT_137_RE.test(error);
}

/* § 3.2 — session_id is taken VERBATIM and never parsed, normalised or interpreted. A value
 * failing the pattern becomes null and is counted; the event is still emitted, because an event
 * with an unknown session is worth more than no event. */
function validSessionId(v) {
  if (typeof v === 'string' && SESSION_ID_RE.test(v)) return v;
  if (v === undefined || v === null) { count('payload_key_missing.session_id'); return null; }
  count('bad_session_id');
  return null;
}

/* § 6.0 rule 4 — an unrecognised value in a closed-enum field is coerced to that field's
 * unknown member and counted. THE RAW VALUE NEVER REACHES THE WIRE. This is not tidiness: the
 * ingest validates exactly these sets, so one new harness value passed through verbatim makes
 * its event invalid, § 12.4 rejects all 200 events in its batch, and § 11.5's poison-pill rule
 * quarantines them permanently — an unannounced harness change would DELETE a seat's telemetry
 * rather than mislabel one field. */
function coerceEnum(value, set, unknownMember, wireField) {
  if (set.includes(value)) return value;
  count(`enum_value_unknown.${wireField}`);
  return unknownMember;
}

/* § 6.0 rule 5 — a numeric value outside its stated bound is CLAMPED, emitted and counted. A
 * clamp is a mislabelled field; a rejection is 200 deleted events. */
function clampInt(v, lo, hi, wireField) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const n = Math.round(v);
  if (n < lo || n > hi) { count(`value_clamped.${wireField}`); return Math.min(hi, Math.max(lo, n)); }
  return n;
}

/* ── THE SEAT WRITE LOCK (§ 11.2) ─────────────────────────────────────────────────
 * ONE SEAT'S SPOOL ORDER AND ITS event_time ORDER ARE THE SAME ORDER, and this lock is what makes
 * them so. Every writer of the events tree — a hook, a statusLine render, the flusher's reaps
 * and its inferred close — reads the clock its events carry only while holding
 * it, and appends those events before letting it go. A writer that read its clock any earlier — a
 * hook at ENTRY, before config load, stdin and the index fold; the flusher at the start of a pass
 * that then awaits the network — could append in the opposite order to another writer's clock.
 * O_APPEND makes each LINE atomic; it orders nothing across a clock read.
 *
 * A HOOK HOLDS IT FROM ITS FIRST EMIT TO THE END OF ITS SECTION; THE FLUSHER FROM BEFORE ITS
 * INDEX FOLD. `withSeatWriter` below says why the two differ and what each costs.
 *
 * BOUNDED AND COUNTED, NEVER BLOCKING THE SEAT (P-1, P-5). An exclusive create, a poll, and a
 * wait capped at K.WRITE_LOCK_WAIT_MS; past the cap the writer proceeds unlocked and counts
 * `write_lock_timeout`, because a lost ordering guarantee is a smaller harm than a hook that
 * holds up the harness. A holder whose pid is gone, or whose lock is older than
 * K.WRITE_LOCK_STALE_MS, is broken and counted `write_lock_broken` — a hook the harness kills
 * mid-section never wakes to release. The ages are WALL time, not `now()`: FLEET_REPORTER_NOW_MS
 * shifts the seat's clock for tests, and a lock's age is a duration on the filesystem's clock. */
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; }
  catch (e) { return e.code !== 'ESRCH'; }   // EPERM: alive, another user's
}

function breakStaleWriteLock(lock) {
  let body, st;
  try { body = fs.readFileSync(lock, 'utf8'); st = fs.statSync(lock); } catch (e) { return e.code === 'ENOENT'; }
  const pid = Number(body);
  const dead = Number.isInteger(pid) && pid > 0 && !pidAlive(pid);
  if (!dead && Date.now() - st.mtimeMs < K.WRITE_LOCK_STALE_MS) return false;
  try {
    // Unlink only the lock that was judged: a breaker that read a dead holder must not remove the
    // lock a faster breaker has since created in its place.
    if (fs.readFileSync(lock, 'utf8') !== body || fs.statSync(lock).mtimeMs !== st.mtimeMs) return false;
    fs.unlinkSync(lock);
  } catch (e) { return false; }
  count('write_lock_broken');
  return true;
}

/* Create a lock file holding `body`, which names this process, or throw. A lock whose body could not be written names
 * no holder, and every other process that wants it waits it out until it is old enough to break: it is removed,
 * unless `keepUnwritten` says that wait is wanted. The seat write lock and `flusher.lock` are both made here. */
function createLock(lock, body, keepUnwritten = false) {
  const fd = fs.openSync(lock, 'wx');
  try {
    try { writeRest(fd, { buf: Buffer.from(body, 'utf8'), off: 0 }); } finally { fs.closeSync(fd); }
  } catch (e) {
    if (!keepUnwritten) fs.rmSync(lock, { force: true });
    throw e;
  }
}

function acquireWriteLock(spool) {
  const lock = path.join(spool, 'write.lock');
  const deadline = Date.now() + K.WRITE_LOCK_WAIT_MS;
  let madeDir = false;
  for (;;) {
    try {
      createLock(lock, String(process.pid));
      return true;
    } catch (e) {
      // A spool not yet created is a seat's first write, and `appendLine` would create it: so
      // does this, once, rather than letting that first section append unlocked.
      if (e.code === 'ENOENT' && !madeDir) { madeDir = true; ensureDir(spool); continue; }
      // Any other error but contention (a read-only spool, a full disk) is one the appends that follow meet
      // too, and `appendLine` counts those; waiting here would only add latency to them.
      if (e.code !== 'EEXIST') return false;
    }
    if (breakStaleWriteLock(lock)) continue;
    if (Date.now() >= deadline) { count('write_lock_timeout'); return false; }
    sleepSync(K.WRITE_LOCK_POLL_MS);
  }
}

function releaseWriteLock(spool) {
  const lock = path.join(spool, 'write.lock');
  try { if (fs.readFileSync(lock, 'utf8') === String(process.pid)) fs.unlinkSync(lock); }
  catch (e) { /* broken under us as stale: the breaker counted it */ }
}

/* A SECTION, and the ONLY way to obtain an emitter: `fn(ctx, atMs)` gets `ctx.emit` and the
 * section's DECISION clock `atMs` — the one its durations, ids and ceilings are computed with.
 * There is no emitter outside a section, so a writer added later inherits the ordering instead
 * of re-opening it.
 *
 * THE LOCK IS TAKEN AT THE SECTION'S FIRST EMIT, NOT AT ITS START, and the events carry the
 * clock read the moment it is taken. Held from the section's start it costs ten times the wait,
 * measured: a hook's index fold and payload work are ~90 % of such a hold and its appends
 * ~10 % (median 20.9 ms against 2.0 ms on a host at load average ~21), and the hold is what every
 * concurrent hook of the seat waits on. Taken at the first emit, the guarantee is the same —
 * no writer reads its stamp between another writer's stamp and that writer's last append — for a
 * tenth of the wait. A section that never emits (most statusLine renders) never takes it.
 *
 * `ctx.take()` takes it early, and returns the stamp: the flusher calls it BEFORE its index fold,
 * so its inferred close (§ 6.2) decides against every hook section that emitted before it, and
 * its stamp is then its decision clock as well.
 *
 * `clock` IS THE SECTION'S ONE CLOCK: the events, the journal records (`journal`), the index entries and `atMs`
 * all read it, as `ctx.now`. It is the seat's clock, except for a delivery read from the tray, whose section runs
 * at the instant the delivery was made (`drainOne`). Two reads stay on the seat's clock in every section: the
 * bucket a line is placed in, and a lock's age. */
function withSeatWriter(config, spool, fn, clock = now) {
  let held = false, stamp = null;
  const take = () => {
    if (stamp === null) { held = acquireWriteLock(spool); stamp = clock(); lastStamp = Math.max(lastStamp, stamp); }
    return stamp;
  };
  try { return fn({ config, spool, emit: makeEmitter(config, spool, take), take, now: clock }, clock()); }
  finally { if (held) releaseWriteLock(spool); }
}
/* The latest instant this process has stamped on an event. A delivery older than it is stamped at it
 * (`drainOne`), so what one flusher writes never goes back in time. */
let lastStamp = 0;

/* `event_time` is the section's stamp (`withSeatWriter`), read under the seat write lock — never
 * a clock the caller passes in, which would let one seat's spool order and event_time order part.
 * Every event of one section carries the one stamp. */
function makeEmitter(cfg, spool, take) {
  return function emit(kind, sessionId, data) {
    const t = take();
    const ev = {
      event_id: ulid(t), schema_version: SCHEMA_VERSION, kind, event_time: rfc3339(t),
      ...seatIdentity(cfg), session_id: sessionId, data,
    };
    // § 4.4 — an event over the 4 KiB cap is truncated at data.descriptor and flagged
    // `oversize: true`. `oversize` is ABSENT on an ordinary event (§ 4.3), never `false`.
    let line = JSON.stringify({ v: SCHEMA_VERSION, t: rfc3339(t), e: ev });
    if (bytes(line) > K.EVENT_CAP && typeof data.descriptor === 'string') {
      let d = data.descriptor;
      while (d.length > 1 && bytes(line) > K.EVENT_CAP) {
        d = truncateBytes(d, Math.max(4, Math.floor(bytes(d) / 2))).text;
        ev.data = Object.assign({}, data, { descriptor: d, descriptor_truncated: true });
        ev.oversize = true;
        line = JSON.stringify({ v: SCHEMA_VERSION, t: rfc3339(t), e: ev });
      }
    }
    /* § 11.1 — THE BUCKET IS DERIVED HERE, from the clock, not from `t`. `t` is the event's
     * SEMANTIC time and belongs in `event_time`; the bucket is a PLACEMENT decision and has to
     * reflect the moment of the write, because the flusher's deletion grace is measured against
     * the wall clock. A hook that entered at 13:59:59.900 and emits at 14:00:00.050 must land
     * in bucket 14: writing it into bucket 13 puts a fresh line behind a cursor the flusher may
     * already have passed. The failure is COUNTED (see `appendLine`), so a lost event is never a
     * silent one. */
    // The event when its line reached the spool, and null when the append failed (and was counted): one
    // caller, § 6.16's to-do emit, persists what it sent only after the send landed.
    if (!appendLine(path.join(spool, `${utcBucket(now())}.jsonl`), line, 'events')) return null;
    count('events_emitted');
    return ev;
  };
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * THE HOOK SUBCOMMAND (§ 6, § 8)
 *
 * ORDER INSIDE ONE INVOCATION IS PART OF THE CONTRACT (§ 8.3): a hook REAPS FIRST — closing
 * every entry the reap table declares aborted, in spool order, ahead of its own event — then
 * emits the boundary events, then the trigger's own event. § 8.7 traces the whole of it for a
 * /clear during a subagent's Bash call: its whole boundary set is produced by ONE SessionEnd hook
 * invocation, one spool append per event, in that order.
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

function readStdin() {
  try { return fs.readFileSync(0, 'utf8'); } catch (e) { return ''; }
}

function parsePayload(raw) {
  if (!raw || !raw.trim()) return {};
  try { const v = JSON.parse(raw); return v && typeof v === 'object' ? v : {}; }
  catch (e) { return {}; }
}

function key(payload, name) {
  if (payload[name] === undefined) { count(`payload_key_missing.${name}`); return null; }
  return payload[name];
}

/* § 6.5 — the tool call a hook payload names, held to the bounds the ingest enforces: `tool_name` to its
 * pattern (else the literal `INVALID_TOOL_NAME`, counted) and `tool_use_id` to `harness_call_ref`'s 64 B
 * (else `null`). The open AND the close read it here, because a close that matches no open call puts its
 * own name and ref on the wire as the synthesized pair's (§ 6.6), and the ingest refuses a whole batch
 * with `422` for one field over its bound. One reader also keeps the close's name and ref
 * comparable with the ones the open stored, which `matchClose`'s keys compare against. */
function toolCallOf(payload) {
  let toolName = key(payload, 'tool_name');
  if (typeof toolName !== 'string' || !TOOL_NAME_RE.test(toolName)) { count('invalid_tool_name'); toolName = 'INVALID_TOOL_NAME'; }
  const ref = typeof payload.tool_use_id === 'string' && bytes(payload.tool_use_id) <= 64 ? payload.tool_use_id : null;
  return { toolName, ref };
}

/* A PROJECT LABEL IS A PROJECT NAME, AND THE HOME DIRECTORY'S BASENAME IS THE OS USERNAME.
 * § 1's non-goals are explicit and binding: "PII beyond install_id/seat_id … no OS usernames.
 * Usernames leak through absolute paths, which is why § 7.3 rule 6 rewrites them." Rule 6
 * rewrites `/home/<u>/` → `~/`, and it CANNOT fire here: `path.basename` runs first, so by the
 * time `sanitize` sees the value the path structure that rule 6 matches on is gone and only a
 * bare username token is left. The basename of a cwd that IS the home directory would
 * therefore put the seat owner's username on the wire, a § 1 violation; § 6.1 states this rule.
 *
 * THE SEAT'S OWN HOME IS FOUND BY COMPARING AGAINST os.homedir(), because it can sit anywhere and
 * the runtime reports it. ANOTHER ACCOUNT'S HOME the runtime does not report, so it is found by
 * shape: `OTHER_HOME_RE`, from the same root forms rule 6a reads (`/home/<u>`, `/Users/<u>`,
 * `C:\Users\<u>`, `/mnt/c/Users/<u>`). A project's own `src/home/header` is not at the root and
 * keeps its label. The comparison normalises separators, trailing separators and — on Windows only, where
 * the filesystem is case-insensitive — case, because `C:\Users\Alice` and `c:\users\alice` are
 * one directory there and two strings everywhere.
 *
 * The suppression is NEVER SILENT (`project_label_home_suppressed`): a label that is null
 * because the seat was in a home folder and one that is null because the payload carried no cwd are
 * indistinguishable on the wire, and an unmeasurable suppression is the shape § 3.4 forbids. */
function normalizeDirPath(p) {
  const s = String(p).replace(/[\\/]+/g, '/').replace(/(.)\/+$/, '$1');
  return process.platform === 'win32' ? s.toLowerCase() : s;
}

function isHomeDir(cwd) {
  let home = null;
  try { home = os.homedir(); } catch (e) { return false; }   // no passwd entry / no HOME
  if (typeof home !== 'string' || !home) return false;
  return normalizeDirPath(cwd) === normalizeDirPath(home);
}

function projectLabel(payload) {
  const cwd = typeof payload.cwd === 'string' ? payload.cwd : null;
  if (!cwd) return null;
  if (isHomeDir(cwd) || OTHER_HOME_RE.test(cwd)) { count('project_label_home_suppressed'); return null; }
  const base = path.basename(cwd.replace(/[\\/]+$/, ''));
  if (!base) return null;
  const r = sanitize(base, 48);
  countSanitizer(r);
  return r.text || null;
}

/* § 6.1's harness_label is `claude-code/<version>`, and D1 NAMES NO SOURCE FOR THE VERSION.
 * MEASURED: no hook payload carries one and no CLAUDE_CODE_VERSION
 * exists in a hook-visible environment. So it is read from a config key whoever installs the seat
 * supplies — an install can run `claude --version` once, where it costs nothing, while a hook cannot
 * inside the 250 ms budget — and is honestly `null` plus a counter while the key is unset. `install.js`
 * leaves it unset on purpose (`INSTALL.md` § `config-check`), because a version written once goes stale at
 * Claude Code's next self-update.
 *
 * THE GAP IS COUNTED `harness_label_unset`, NEVER `payload_key_missing.*`. The key is a CONFIG
 * value the installer leaves unset, not a harness payload key, and `payload_key_missing.*` raises
 * `harness_contract_moved` (§ 9.3) — counted there, it would badge every correctly installed seat
 * "the harness payload moved under this reporter", and teach the operator to ignore the one badge
 * that reports a Claude Code upgrade moving the hook payloads. */
function harnessLabel(cfg) {
  const v = typeof cfg.harness_label === 'string' ? cfg.harness_label : null;
  if (!v) { count('harness_label_unset'); return null; }
  return /^[A-Za-z0-9._/-]{1,32}$/.test(v) ? v : null;
}

/* § 6.3's `console_url`: the claude.ai address of this session's console, READ FROM
 * THE SESSION'S OWN TRANSCRIPT — the file the payload's `transcript_path` names. No hook payload
 * carries it, and Anthropic documents the transcript as an internal, unstable format, so this read
 * is version-tolerant by construction: every way it can fail answers `null`, and none of them throws.
 *
 * WHICH RECORD ANSWERS. The transcript carries `{"type":"bridge-session","bridgeSessionId":
 * "cse_<id>"}` records throughout a session, and the id CHANGES within one session; an empty id is
 * the bridge ending. An `attachment` of type `remote_session_change` carried the URL itself on
 * older builds and carries `url: null` on current ones; where both were present the URL was always
 * `https://claude.ai/code/session_<id>` with `<id>` the bridge id minus `cse_` (D1 § 6.3 states
 * the observation and its basis). So the NEWEST deciding record wins, scanning back from the end:
 * a `remote_session_change` with a non-null `url` answers that url, one with a null `url` decides
 * nothing, and a `bridge-session` answers the URL its id derives — or `null` for an empty id.
 *
 * BOUNDED: the read walks back from the end in CONSOLE_CHUNK_BYTES steps and stops at
 * CONSOLE_TAIL_BYTES, because a transcript runs to many MiB and this runs inside P-5's 250 ms. A
 * tail with no deciding record is `null` and counted (`console_url_tail_exhausted`); a value that
 * fails the pattern is dropped and counted (`console_url_malformed`), so a harness that moved the
 * shape is visible on the heartbeat rather than a quiet null.
 *
 * `descriptors` other than `full` sends `null` (§ 3.1): the key is how much a seat sends, and a seat
 * that asked for less than the full label set did not ask for this either. */
const CONSOLE_URL_RE = /^https:\/\/claude\.ai\/code\/session_[A-Za-z0-9]{8,64}$/;
const BRIDGE_ID_RE = /^cse_([A-Za-z0-9]{8,64})$/;

function consoleUrlOfRecord(line) {
  if (!line.includes('"bridge-session"') && !line.includes('"remote_session_change"')) return undefined;
  let o = null;
  try { o = JSON.parse(line); } catch (e) { return undefined; }
  if (!o || typeof o !== 'object') return undefined;
  const a = o.attachment;
  if (a && typeof a === 'object' && a.type === 'remote_session_change') {
    if (a.url === null || a.url === undefined) return undefined;
    if (typeof a.url === 'string' && CONSOLE_URL_RE.test(a.url)) return a.url;
    count('console_url_malformed');
    return null;
  }
  if (o.type !== 'bridge-session') return undefined;
  const id = o.bridgeSessionId;
  if (id === '' || id === null || id === undefined) return null;
  const m = typeof id === 'string' ? BRIDGE_ID_RE.exec(id) : null;
  if (m) return `https://claude.ai/code/session_${m[1]}`;
  count('console_url_malformed');
  return null;
}

function consoleUrl(payload, cfg) {
  if (descriptorMode(cfg) !== 'full') return null;
  const tp = key(payload, 'transcript_path');
  if (typeof tp !== 'string' || !tp) return null;
  const file = tp === '~' || tp.startsWith('~/') ? path.join(os.homedir(), tp.slice(1)) : tp;
  let fd = null;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const floor = Math.max(0, size - K.CONSOLE_TAIL_BYTES);
    let end = size;
    let carry = Buffer.alloc(0);       // the head of a line whose start is further back
    while (end > floor) {
      const start = Math.max(floor, end - K.CONSOLE_CHUNK_BYTES);
      const chunk = Buffer.alloc(end - start);
      fs.readSync(fd, chunk, 0, chunk.length, start);
      const buf = Buffer.concat([chunk, carry]);
      end = start;
      // Bytes before the first newline may belong to a line that starts in an earlier chunk, so
      // they are carried — except at byte 0, where they are a whole line.
      const cut = start === 0 ? -1 : buf.indexOf(0x0a);
      if (start > 0 && cut === -1) { carry = buf; continue; }
      carry = cut === -1 ? Buffer.alloc(0) : buf.subarray(0, cut);
      const lines = buf.subarray(cut + 1).toString('utf8').split('\n');
      for (let i = lines.length - 1; i >= 0; i--) {
        const v = consoleUrlOfRecord(lines[i]);
        if (v !== undefined) return v;
      }
    }
    if (floor > 0) count('console_url_tail_exhausted');
    return null;
  } catch (e) {
    return null;                       // no transcript yet, or unreadable: absence, never an error
  } finally {
    if (fd !== null) { try { fs.closeSync(fd); } catch (e) { /* closing a read fd cannot lose data */ } }
  }
}

function durationFor(entry, payload, atMs) {
  // § 6.6 — the harness's own duration_ms is STRICTLY BETTER than end-minus-start across two
  // processes and is immune to an NTP step. duration_source says which was used, so the two
  // are never conflated in an aggregate.
  if (typeof payload.duration_ms === 'number' && Number.isFinite(payload.duration_ms) && payload.duration_ms >= 0) {
    return { duration_ms: Math.round(payload.duration_ms), duration_source: 'harness' };
  }
  if (entry && entry.started_at) {
    const d = atMs - Date.parse(entry.started_at);
    if (d >= 0) return { duration_ms: d, duration_source: 'index' };
    count('negative_duration');          // the clock stepped mid-call
    return { duration_ms: null, duration_source: 'none' };
  }
  return { duration_ms: null, duration_source: 'none' };
}

/* ── A BACKGROUND DISPATCH OUTLIVES THE CALL THAT LAUNCHED IT (§ 8.5) ─────────────
 * The harness runs a dispatched subagent as a background task: the dispatch tool returns as soon
 * as the subagent is LAUNCHED, so its PostToolUse fires tens of ms after its PreToolUse while the
 * subagent runs on for minutes. The tool says so itself — `tool_response.status` is
 * `"async_launched"` and `tool_response.agentId` is the launched subagent's `agent_id` — which
 * is the discriminator: a call whose tool returned on LAUNCH has not finished, and closing it
 * there would empty the floor's side table (an intern IS an open dispatch call). A foreground
 * dispatch returns `status: "completed"` after its subagent finished and closes there.
 * Never a timing heuristic: the harness's own word for the case is what is read. */
function asyncLaunch(payload) {
  const tr = payload.tool_response;
  if (!tr || typeof tr !== 'object' || tr.status !== 'async_launched') return null;
  const id = tr.agentId;
  if (typeof id !== 'string' || !id || bytes(id) > 64) {
    count('payload_key_missing.tool_response.agentId');
    return { agentId: null };
  }
  return { agentId: id };
}

/* § 8.3 — the selector of a TURN reap (Stop, StopFailure, SubagentStop), given the calls the turn
 * owns. It drops a dispatch call whose subagent the payload's `background_tasks` lists: the harness
 * lists a task only while it is `running` or `pending` AND backgrounded, and a launched subagent's
 * task id IS its `agent_id`. The turn ended, the subagent did not, and its SubagentStop is what
 * closes that call. A dispatch the list does NOT name is reaped — the backstop for a
 * SubagentStop that never arrives. One primitive for every turn reap, so the rule cannot differ
 * between the parent's turn and a subagent's. */
function turnReapScope(ix, payload, ownedByTurn) {
  const running = new Set();
  if (Array.isArray(payload.background_tasks)) {
    for (const t of payload.background_tasks) if (t && typeof t === 'object' && typeof t.id === 'string') running.add(t.id);
  }
  const stillRunning = (e) => !!(e.is_dispatch && e.child_agent_id && running.has(e.child_agent_id));
  const kept = [...ix.calls.values()].filter((e) => ownedByTurn(e) && stillRunning(e)).length;
  if (kept) count('dispatch_kept_across_turn_reap', kept);
  return (e) => ownedByTurn(e) && !stillRunning(e);
}

/* Close one ledger entry as ABORTED and emit its tool.end (+ subagent.stop when it is a
 * dispatch call). Used by every row of § 8.3's reap table. */
function reapOne(ctx, entry, abortReason, closeSource, atMs) {
  journal(ctx, { k: 'tombstone', call_id: entry.call_id });
  const d = durationFor(entry, {}, atMs);
  ctx.emit('tool.end', entry.session_id, {
    call_id: entry.call_id, tool_name: entry.tool_name, outcome: 'aborted',
    abort_reason: abortReason, duration_ms: d.duration_ms, duration_source: d.duration_source,
    close_source: closeSource, match: 'reap',
  });
  if (entry.is_dispatch) {
    ctx.emit('subagent.stop', entry.session_id, {
      call_id: entry.call_id, outcome: 'aborted', abort_reason: abortReason,
      duration_ms: d.duration_ms, close_source: closeSource,
    });
  }
}

function reap(ctx, ix, select, abortReason, closeSource, atMs) {
  /* LIFO — most-recently-opened first. This is not a preference: a call opened INSIDE a
   * subagent is always opened after the dispatch call that created it, so reverse-open order
   * is what guarantees "the inner calls' tool.ends precede the parent call's on the wire and a
   * consumer never sees a parent close while its children are still open" (§ 8.5), and it is
   * the order § 8.7's worked trace shows for a /clear: tool.end(B, the subagent's Bash) at
   * T+18.7s BEFORE tool.end(A, the dispatch), with turn.end naming them `[B, A]`. Insertion
   * order would emit the parent's close first and contradict both. */
  const victims = [...ix.calls.values()].filter(select).reverse();
  for (const e of victims) { reapOne(ctx, e, abortReason, closeSource, atMs); ix.calls.delete(e.call_id); }
  return victims.map((e) => e.call_id);
}

/* A reap that ends a session also closes any attention request open in it: a *blocked* desk
 * whose session has ended is not blocked, and D2-MUST #5 needs the exit edge to say so.
 * Every caller is an OBSERVED edge (§ 6.13): the request has no timer of its own. */
function resolveAttention(ctx, ix, sessionId, resolution, source, atMs) {
  const a = ix.attention.get(sessionId);
  if (!a) return false;
  journal(ctx, { k: 'attention_close', request_id: a.request_id, resolution });
  ix.attention.delete(sessionId);
  ctx.emit('attention.resolved', sessionId, {
    request_id: a.request_id, resolution, resolution_source: source,
    waited_ms: Math.max(0, atMs - Date.parse(a.opened_at || atMs)),
  });
  return true;
}

/* Emit turn.end for a session whose turn is open, and close the turn record.
 * § 6.4: open_calls_at_end and aborted_call_ids are stated over ONE scope — the scope of THE
 * REAP THAT PRODUCED THIS EVENT — which is (session_id, agent_scope_id ?? "main") for
 * stop_hook / api_error and the whole session_id for session_cleared / session_ended. The two
 * readings differ on the /clear case, and AT-1 cases B and C separate them by test. */
function emitTurnEnd(ctx, ix, sessionId, endReason, apiErrorType, openBefore, abortedIds, payload, atMs) {
  const turn = ix.turns.get(sessionId) || null;
  let ids = abortedIds;
  if (ids.length > K.OPEN_CALLS) { count('value_clamped.turn.end.aborted_call_ids'); ids = ids.slice(0, K.OPEN_CALLS); }
  ctx.emit('turn.end', sessionId, {
    end_reason: endReason,
    api_error_type: apiErrorType,
    duration_ms: turn && turn.started_at ? Math.max(0, atMs - Date.parse(turn.started_at)) : null,
    open_calls_at_end: Math.min(openBefore, K.OPEN_CALLS),
    aborted_call_ids: ids,
    stop_hook_active: typeof payload.stop_hook_active === 'boolean' ? payload.stop_hook_active : null,
    background_tasks_open: Array.isArray(payload.background_tasks) ? payload.background_tasks.length : 0,
    tool_calls: turn ? turn.tool_calls : 0,
    failed_calls: turn ? turn.failed_calls : 0,
  });
  journal(ctx, { k: 'turn_close', session_id: sessionId });
  ix.turns.delete(sessionId);
}

/* § 8.3's session-boundary reap — ONE primitive for every hook-observed session end: SessionEnd (the
 * only /clear signal that reaps) and the 16-session eviction, in a hook or in the
 * flusher. The flusher's 90-minute close shares only its session.end builder (emitSessionEnd).
 *
 * A /CLEAR DOES NOT END A RUNNING SUBAGENT; IT RE-HOMES IT (MEASURED twice at 2.1.296, interactive:
 * the subagent's hooks and its new transcript segment carry the NEW session_id, and the
 * new session's Stop counts it in background_tasks), AND WHAT IT IS RUNNING RUNS ON WITH IT. So for
 * `session_cleared` only, two kinds of open call are CARRIED instead of reaped: a dispatch with a bound
 * `child_agent_id`, and every call opened by a subagent whose dispatch is open and bound, a dispatch of
 * its own that is not bound yet included. A carried call is journaled `carry`, named on the
 * wire in `session.end.carried_call_ids`, left out of `aborted_calls` and of the turn.end's scope,
 * and re-keyed to the new session by the `pair` record the second /clear signal writes (§ 8.4). It then
 * ends as any open call does; one the /clear killed ends by the kill's own report (`failureOutcome`).
 * The subagent's dispatch is looked for in EVERY session: a carry whose /clear never paired stays under
 * the session it was opened in, while the subagent's later calls are opened under the next one.
 * A session that ends for any other reason takes everything it owned. An UNBOUND dispatch made by the
 * main agent, or by a subagent that is not itself carried, is reaped: nothing could ever match its
 * SubagentStop. */
function reapSessionBoundary(ctx, ix, sessionId, endReasonWire, abortReason, atMs) {
  const helpers = abortReason === 'session_cleared' ? boundHelpers(ix) : new Set();
  const carried = (e) => helpers.has(e.child_agent_id) || helpers.has(e.agent_scope_id);
  const select = (e) => e.session_id === sessionId && !carried(e);
  const carriedIds = [];
  let dispatches = 0;
  for (const e of [...ix.calls.values()]) {
    if (e.session_id !== sessionId || !carried(e)) continue;
    const rec = { k: 'carry', call_id: e.call_id, from_session_id: sessionId };
    journal(ctx, rec);
    applyIndexRecord(ix, rec, atMs);
    carriedIds.push(e.call_id);
    if (e.is_dispatch) dispatches += 1;
  }
  if (dispatches) count('dispatch_carried_across_clear', dispatches);
  if (carriedIds.length > dispatches) count('command_carried_across_clear', carriedIds.length - dispatches);
  const openBefore = [...ix.calls.values()].filter(select).length;
  const aborted = reap(ctx, ix, select, abortReason, 'reap_session_boundary', atMs);
  if (ix.turns.has(sessionId)) {
    emitTurnEnd(ctx, ix, sessionId, abortReason === 'session_cleared' ? 'session_cleared' : 'session_ended',
      null, openBefore, aborted, {}, atMs);
  }
  emitSessionEnd(ctx, ix.sessions.get(sessionId), sessionId, endReasonWire, aborted.length, carriedIds, atMs);
  resolveAttention(ctx, ix, sessionId, 'session_ended', 'session_end', atMs);
  const close = { k: 'session_close', session_id: sessionId, end_reason: endReasonWire };
  journal(ctx, close);
  applyIndexRecord(ix, close, atMs);
  return aborted;
}

/* § 6.2 — the ONE builder of `session.end`, for both of its emitters: the boundary reap above and
 * the flusher's 90-minute `inferred_silence` close. `carried_call_ids` is on every session.end a
 * current reporter sends, `[]` when nothing was carried, so a consumer reads its absence as an
 * older reporter and nothing else. */
function emitSessionEnd(ctx, s, sessionId, endReasonWire, abortedCount, carriedIds, atMs) {
  let ids = carriedIds;
  if (ids.length > K.OPEN_CALLS) { count('value_clamped.session.end.carried_call_ids'); ids = ids.slice(0, K.OPEN_CALLS); }
  ctx.emit('session.end', sessionId, {
    end_reason: endReasonWire,
    duration_ms: s && s.opened_at ? Math.max(0, atMs - Date.parse(s.opened_at)) : null,
    turns: s ? s.turns : null,
    aborted_calls: abortedCount,
    carried_call_ids: ids,
  });
}

/* Register the session this hook BELONGS TO. Nothing about session B is ever inferred from a
 * hook belonging to session A (§ 8.3) — two terminals on one seat is an ordinary state, and
 * reaping on "a hook carrying an unfamiliar session_id" would make *idle*
 * unreachable on both sessions and mint a session.end storm. This registers only the hook's
 * own session, so the seat's live-session set is real without inferring anything.
 * `source` is passed by SessionStart(source=clear) alone, and is journaled even when the session is
 * already registered: an earlier hook of the new session can precede its SessionStart, and an
 * unmarked session is one SessionEnd(clear) can never pair with (§ 8.4). */
function touchSession(ctx, ix, sessionId, source = null) {
  if (!sessionId) return;
  const s = ix.sessions.get(sessionId);
  // A `resume` is journaled every time: its record is what restores the session's to-do
  // contribution, and it moves no `start_source` (§ 8.4 pairs on `clear` alone).
  if (s && (!source || (source !== 'resume' && s.start_source === source))) return;
  const rec = source ? { k: 'session_open', session_id: sessionId, source } : { k: 'session_open', session_id: sessionId };
  journal(ctx, rec);
  applyIndexRecord(ix, rec, ctx.now());
}

/* § 8.4 — THE TWO /CLEAR SIGNALS PAIR BY TOMBSTONE, NEVER BY ACTIVITY.
 * Each signal carries only its own session_id, so whichever arrives second looks for the first one's
 * mark: SessionStart(clear) for the latest clear-closed session no start has paired yet,
 * SessionEnd(clear) for the latest clear-started session no end has paired yet. This is pairing by
 * RECENCY inside a window, not by identity — the hooks carry nothing that ties one to the other —
 * so the windows are what bound a wrong pick: one clear whose own other signal was lost, beside
 * another terminal's clear, can pair one terminal's half with the other's. SessionEnd's window is
 * the narrow one (K.CLEAR_GAP_MS, twice the largest measured gap) because the twin it adopts is a
 * LIVE session whose calls it re-keys; any pairing older than that window is counted
 * `clear_pair_late`. A pick with more than one candidate pairs nothing and is counted
 * `clear_pair_ambiguous` (pairClear). */
/* THE TWO HALVES OF A /CLEAR, AS THE INDEX HOLDS THEM, AND EACH ONE'S WINDOW: what makes an entry an
 * unpaired half, when it was marked, and how long the OTHER signal may still pair it. The pairing reads
 * them (`latestUnpaired`), and so does `tallyUnpairedClear`, which counts a half its window closed on
 * unpaired — one definition, so the counter cannot drift from what the pairing would have accepted.
 * `side` names the index map the half lives in, which is what a `clear_ambiguous` record marks. */
const CLEAR_HALF = {
  end: { side: 'closed', unpaired: (c) => c.end_reason === 'clear' && !c.paired_to, markedAt: (c) => c.closed_at,
    windowMs: K.CLEAR_PAIR_MS, counter: 'clear_end_unpaired' },
  start: { side: 'open', unpaired: (s) => s.start_source === 'clear' && !s.paired_from, markedAt: (s) => s.opened_at,
    windowMs: K.CLEAR_GAP_MS, counter: 'clear_start_unpaired' },
};
function latestUnpaired(map, half, nowMs) {
  let twin = null;
  const candidates = [];
  for (const [sid, x] of map) {
    if (!half.unpaired(x)) continue;
    const age = nowMs - Date.parse(half.markedAt(x) || 0);
    if (age > half.windowMs) continue;
    candidates.push(sid);
    if (!twin || age < twin.age_ms) twin = { session_id: sid, age_ms: age };
  }
  return twin ? Object.assign(twin, { qualified: candidates.length, candidates, side: half.side }) : null;
}
const findTwinForStart = (ix, nowMs) => latestUnpaired(ix.sessionsClosed, CLEAR_HALF.end, nowMs);
const findTwinForEnd = (ix, nowMs) => latestUnpaired(ix.sessions, CLEAR_HALF.start, nowMs);

/* A HALF OF A /CLEAR THAT NOTHING PAIRED IS COUNTED, ONCE, AND ONLY BY THE
 * FLUSHER'S COUNTING FOLD (`ix.counting`), which applies each journal record once. It is decided when the
 * half's window has closed — after it no signal can pair it — or earlier when the entry leaves the index
 * (`final`: a session that closes or is evicted can no longer be paired). `clear_tally` records the
 * decision on the entry, and the snapshot persists it, so a later pass does not count it again; a half that
 * took part in an ambiguous pick carries `ambiguous` (its `clear_ambiguous` record), since
 * `clear_pair_ambiguous` already counted it. Counting only: nothing here pairs, reaps or emits. */
function tallyUnpairedClear(ix, half, x, nowMs, final) {
  if (!ix.counting || x.clear_tally || !half.unpaired(x)) return;
  if (!final && nowMs - Date.parse(half.markedAt(x) || 0) <= half.windowMs) return;
  x.clear_tally = 'unpaired';
  count(half.counter);
}

/* The pairing is REPORTER-INTERNAL: it moves carried index entries and nothing on the wire names it.
 * `session.start.previous_session_id`, `reap_noop_second_signal`, `clear_second_signal_found_nothing`
 * and `clear_reap_by_session_end` say what § 6.1 and § 8.4 say (`onSessionStart`, `onSessionEnd`), and none
 * of them says a pair was made, because changing what a wire field MEANS is a schema bump
 * (docs/VERSIONING.md, wire rule 4). `clear_signals_paired` is the pairing's own, additive counter. */
function pairClear(ctx, ix, oldSid, newSid, twin) {
  // MORE THAN ONE CANDIDATE IS NOT A PICK. Recency cannot tell this clear's twin from
  // another terminal's: with two terminals' SessionEnd(clear)s both ahead of either SessionStart(clear),
  // taking the latest would cross them, and the other terminal's next Stop would abort this one's running subagent.
  // Unpaired, each carry stays under its own old session, where its SubagentStop still closes it.
  // The halves it could not tell apart are marked, so `tallyUnpairedClear` does not count them a second
  // time as unpaired: the signal that looked (`oldSid` closed, `newSid` open) and every candidate it saw.
  if (twin.qualified > 1) {
    const rec = { k: 'clear_ambiguous',
      closed: [...new Set([oldSid, ...(twin.side === 'closed' ? twin.candidates : [])])],
      open: [...new Set([newSid, ...(twin.side === 'open' ? twin.candidates : [])])] };
    journal(ctx, rec);
    applyIndexRecord(ix, rec, ctx.now());
    count('clear_pair_ambiguous');
    return;
  }
  const rekeyed = [...ix.calls.values()].filter((e) => e.is_dispatch && e.carried_from === oldSid).length;
  const rec = { k: 'pair', old_session_id: oldSid, new_session_id: newSid };
  journal(ctx, rec);
  applyIndexRecord(ix, rec, ctx.now());
  count('clear_signals_paired');
  if (rekeyed) count('dispatch_rekeyed_to_new_session', rekeyed);
  if (twin.age_ms > K.CLEAR_GAP_MS) count('clear_pair_late');
}

/* § 8.5's revival path. The stopped dispatch's kept title and type are re-sent on a NEW
 * dispatch call: an `open` record that carries `child_agent_id` at the open (which is what tells the fold
 * it was synthesized, and takes the id out of the store), its `bind`, and the pair the PreToolUse(Agent)
 * it stands in for would have emitted. The title is re-derived under the CURRENT `descriptors` mode, as
 * § 6.7 gives every spawn: the stored one under `full`, `null` under `paths` or `none`. */
function reviveDispatch(ctx, ix, sid, agentId, payload, atMs) {
  const kept = ix.revivable.get(agentId);
  const mode = descriptorMode(ctx.config);
  const callId = ulid(atMs);
  const openBefore = ix.calls.size;
  const rec = {
    k: 'open', call_id: callId, session_id: sid, tool_name: 'Agent', harness_call_ref: null,
    is_dispatch: true, agent_scope_id: null, child_agent_id: agentId, prompt_id: payload.prompt_id || null,
    title: kept.title, title_truncated: kept.title_truncated, subagent_type: kept.subagent_type,
  };
  journal(ctx, rec);
  applyIndexRecord(ix, Object.assign({}, rec, { at: rfc3339(atMs) }), atMs);
  journal(ctx, { k: 'bind', call_id: callId, child_agent_id: agentId });
  const title = mode === 'full' ? kept.title : null;
  const d = buildDescriptor('Agent', title === null ? {} : { description: title }, mode);
  ctx.emit('tool.start', sid, {
    call_id: callId, tool_name: 'Agent', descriptor: d.descriptor, descriptor_truncated: d.truncated,
    agent_scope: 'main', parent_call_id: null, harness_call_ref: null,
    open_calls_before: Math.min(openBefore, K.OPEN_CALLS),
  });
  ctx.emit('subagent.spawn', sid, {
    call_id: callId, title, title_truncated: title === null ? false : kept.title_truncated, subagent_type: kept.subagent_type,
  });
  count('subagent_revived');
}

/* ── ONE FUNCTION PER HOOK (§ 6) ──────────────────────────────────────────────────────────────
 * Each takes the one object `handleHook` builds, and its signature names what it reads of it. The helpers of one
 * hook stand above it. */

/* ── SessionStart (§ 6.1) — one of the two /clear signals (§ 8.4) ─────────────────────── */
function onSessionStart({ ctx, payload, ix, sid, atMs, emit }) {
  const source = coerceEnum(key(payload, 'source'), ENUM.session_start_source, 'unknown', 'session.start.source');
  let previous = null;
  // Registered FIRST, so a `pair` this hook writes finds the new session in the index. A `resume` is
  // journaled too: it restores the session's to-do contribution (§ 6.16).
  touchSession(ctx, ix, sid, source === 'clear' || source === 'resume' ? source : null);
  // § 6.16 — a /clear's new session starts with no list.
  if (source === 'clear') appendTodo(ctx, ix, { k: 'todo_end', session_id: sid, tool_name: 'SessionStart' });
  if (source === 'clear') {
    /* § 8.4 — SessionStart(clear) carries only its own (new) session_id; this build sends no
     * previous_session_id key (MEASURED). Two separate jobs, and NEITHER reaps:
     *
     * 1. THE SELECTION: the seat's most-recently-active open session other than its own. It sets
     *    `previous_session_id`, the predicate's `false` branch, and — when it selects none —
     *    `reap_noop_second_signal` and `clear_second_signal_found_nothing` (§ 6.1). It only names: in
     *    the measured order the cleared session is already closed, so on a seat with a second terminal
     *    what this selects is that terminal.
     * 2. THE PAIRING (reporter-internal): the latest unpaired clear-closed session, whose carried
     *    dispatches move to this session. */
    let pick = null;
    for (const [x, rec] of ix.sessions) {
      if (x === sid) continue;
      if (!pick || Date.parse(rec.last_active || 0) > Date.parse(ix.sessions.get(pick).last_active || 0)) pick = x;
    }
    if (pick) {
      previous = pick;
      predicate('clear_reap_by_session_end', false);
    } else {
      count('reap_noop_second_signal');
      count('clear_second_signal_found_nothing');
    }
    const twin = findTwinForStart(ix, atMs);
    if (twin) pairClear(ctx, ix, twin.session_id, sid, twin);
  }
  // § 6.10 — this session's own compaction, never another terminal's. With none open there is nothing to end.
  if (source === 'compact') closeCompaction(ctx, ix, sid, 'session_start_compact', atMs);
  emit('session.start', sid, {
    source, project_label: projectLabel(payload), harness_label: harnessLabel(ctx.config),
    previous_session_id: previous,
  });
  if (RESTART_SOURCES.includes(source)) forgetAttentionBefore(ctx, ix, ctx.take(), atMs);
}

/* ── SessionEnd (§ 6.2) — an OBSERVATION, never an inference ──────────────────────────── */
function onSessionEnd({ ctx, payload, ix, sid, atMs }) {
  const reason = coerceEnum(key(payload, 'reason'), ENUM.session_end_reason, 'other', 'session.end.end_reason');
  if (reason === 'clear' && !ix.sessions.has(sid) && ix.sessionsClosed.has(sid)) {
    // This session's boundary set is already on the wire, and a second one would double-close
    // every call it named. SessionStart(clear) reaps nothing, so only three things reach here: a
    // duplicate delivery of this hook, a /clear of a session the flusher already closed as
    // `inferred_silence`, and one the 16-session cap evicted within the last K.TOMBSTONE_MS.
    count('reap_noop_second_signal');
    return;
  }
  touchSession(ctx, ix, sid);
  reapSessionBoundary(ctx, ix, sid, reason, reason === 'clear' ? 'session_cleared' : 'session_ended', atMs);
  // § 6.16 — the session's to-do contribution ends, whatever the reason.
  appendTodo(ctx, ix, { k: 'todo_end', session_id: sid, tool_name: 'SessionEnd' });
  if (reason === 'clear') {
    // A SessionStart that came first makes this hook the second signal, which counts the no-op and
    // does not evaluate the predicate (§ 8.4). The start reaps nothing; the twin it left is what says
    // it came first.
    const twin = findTwinForEnd(ix, atMs);
    if (twin) { pairClear(ctx, ix, sid, twin.session_id, twin); count('reap_noop_second_signal'); }
    else predicate('clear_reap_by_session_end', true);
  }
}

/* ── UserPromptSubmit (§ 6.3) ─────────────────────────────────────────────────────────── */
function onUserPromptSubmit({ ctx, payload, ix, sid, atMs, emit }) {
  const prompt = typeof payload.prompt === 'string' ? payload.prompt : null;
  // A human typing is a human present (§ 6.13); a prompt the harness submits is not one, and withholds
  // the resolution — the second carve-out to § 6.0 rule 2, counted on both branches and per kind.
  // D1-SILENT on the order of the two events; the resolution is emitted FIRST, matching every other
  // close-before-trigger ordering in § 8.3 and putting the human's presence before the turn it starts.
  const harnessKind = harnessPromptKind(prompt);
  predicate('prompt_from_harness', harnessKind !== null);
  if (harnessKind === null) resolveAttention(ctx, ix, sid, 'human_input', 'user_prompt_submit', atMs);
  else count(`prompt_harness_kind.${harnessKind}`);
  touchSession(ctx, ix, sid);
  journal(ctx, { k: 'turn_open', session_id: sid, prompt_id: payload.prompt_id || null });
  applyIndexRecord(ix, { k: 'turn_open', session_id: sid, prompt_id: payload.prompt_id || null, at: rfc3339(atMs) }, atMs);
  emit('turn.start', sid, {
    // Only the LENGTH transits — a size, not content (§ 6.3). The prompt text never does.
    prompt_chars: prompt === null ? null : clampInt(prompt.length, 0, 1000000, 'turn.start.prompt_chars'),
    project_label: projectLabel(payload),
    console_url: consoleUrl(payload, ctx.config),
  });
}

/* ── Stop / StopFailure (§ 6.4) — the turn reap ────────────────────────────────────────── */
function onStop({ ctx, hookName, payload, ix, sid, agentId, atMs }) {
  const isFailure = hookName === 'StopFailure';
  const scope = agentId || 'main';
  // A dispatch whose subagent the payload lists as a running background task is not part of
  // the turn that ended — it is neither reaped nor counted in `open_calls_at_end`.
  const inScope = turnReapScope(ix, payload, (e) => e.session_id === sid && (e.agent_scope_id || 'main') === scope);
  const openBefore = [...ix.calls.values()].filter(inScope).length;
  // A StopFailure lists no background tasks, so a dispatch it reaps says nothing about its helper: the
  // failure ends the turn of the agent that failed, and a helper's wait stays up (§ 6.13).
  const ended = isFailure ? [scope] : agentsEndedWith(ix, scope, inScope);
  const aborted = reap(ctx, ix, inScope, isFailure ? 'api_error' : 'turn_boundary', 'reap_turn_boundary', atMs);
  // § 8.3 — turn.end is emitted ONLY when the triggering payload carries no agent_id: a
  // subagent finishing is not the turn ending.
  if (!agentId) {
    emitTurnEnd(ctx, ix, sid, isFailure ? 'api_error' : 'stop_hook',
      isFailure ? coerceEnum(key(payload, 'error'), ENUM.stopfailure_error, 'unrecognised', 'turn.end.api_error_type') : null,
      openBefore, aborted, payload, atMs);
  }
  dropFromWaits(ctx, ix, sid, { agent_ids: ended }, atMs);
}

/* ── PreToolUse (§ 6.5, § 6.7) ─────────────────────────────────────────────────────────── */

/* The dispatch call that launched the subagent this hook runs under, or null: one whose binding is not known is counted. */
function parentCallOf(ix, agentId) {
  let parentCallId = null;
  if (agentId) {
    for (const e of ix.calls.values()) if (e.child_agent_id === agentId) { parentCallId = e.call_id; break; }
    if (!parentCallId) count('agent_bind_unresolved');
  }
  return parentCallId;
}

/* § 6.15 — THE RESUME: a hook under a subagent THIS fold holds `idle` says it works
 * again, journaled first and emitted immediately BEFORE this call's tool.start. The fold may be
 * stale (it is made outside the lock, and the lock can lapse): a duplicate `working` carries the
 * value the server already holds and moves nothing, and the flusher's next pass repairs any
 * `idle` this fold did not see — so the resume is self-healing, never exact (§ 6.15). */
function resumeSubagent(ctx, ix, sid, parentCallId) {
  if (parentCallId && ix.calls.get(parentCallId).activity === 'idle') {
    journal(ctx, { k: 'activity', call_id: parentCallId, state: 'working' });
    ix.calls.get(parentCallId).activity = 'working';
    ctx.emit('subagent.activity', sid, { call_id: parentCallId, activity_state: 'working' });
  }
}

/* What a dispatch call says of its subagent: its title, sanitized, and its type. Both null on any other call. */
function dispatchLabels(isDispatch, ti, mode) {
  // § 6.7 — the title is the dispatch's free-text description, so only `descriptors: "full"` sends it.
  const title = isDispatch && mode === 'full' && typeof ti.description === 'string' ? sanitize(`${ti.description}`, K.TITLE_CAP) : null;
  const st = isDispatch && typeof ti.subagent_type === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(ti.subagent_type) ? ti.subagent_type : null;
  return { title, st };
}

function emitSpawn(ctx, sid, toolName, callId, title, st) {
  // § 6.7 — the dispatch tool's PAYLOAD tool_name is "Agent" at 2.1.240; "Task" is the
  // model-facing name. Both are matched, because a design keyed on "Task" alone would
  // emit no subagent.spawn on any seat running this build — a whole feature reading zero
  // forever, from one transcribed string. Which one fired is counted.
  count(`dispatch_tool_name.${toolName}`);
  if (title) countSanitizer(title);
  ctx.emit('subagent.spawn', sid, {
    call_id: callId, title: title ? title.text : null,
    title_truncated: title ? title.truncated : false, subagent_type: st,
  });
}

function onPreToolUse({ ctx, payload, ix, sid, agentId, atMs, emit }) {
  touchSession(ctx, ix, sid);
  const { toolName, ref } = toolCallOf(payload);
  const ti = payload.tool_input && typeof payload.tool_input === 'object' ? payload.tool_input : {};
  const mode = descriptorMode(ctx.config);
  const d = buildDescriptor(toolName, ti, mode);
  predicate('descriptor_allowlisted', d.allowlisted);
  const p = buildPurpose(toolName, ti, mode);
  // § 9.4 — a call with no description is ordinary, so it is read past `key()`, whose counter says the
  // harness contract moved. The predicate reads the payload, not `p`: `mode` must not make it constant.
  if (toolName === 'Bash') predicate('bash_description_present', typeof ti.description === 'string');
  // § 6.5 — agent_scope is labelled from the harness's own agent_id PAYLOAD FIELD and from
  // nothing else. Both branches ride the heartbeat as the `agent_scope_subagent` predicate,
  // so a harness that starts sending agent_id everywhere (constant true) or stops sending
  // it (constant false) is an alarm rather than a silent re-meaning. It LABELS: it closes
  // no call and selects no state; the server's step (FLEET-STATE § 4.11) is chosen by it.
  predicate('agent_scope_subagent', !!agentId);
  const parentCallId = parentCallOf(ix, agentId);
  resumeSubagent(ctx, ix, sid, parentCallId);
  const isDispatch = toolName === 'Agent' || toolName === 'Task';
  const callId = ulid(atMs);
  const openBefore = ix.calls.size;
  const { title, st } = dispatchLabels(isDispatch, ti, mode);
  const rec = {
    k: 'open', call_id: callId, session_id: sid, tool_name: toolName, harness_call_ref: ref,
    is_dispatch: isDispatch, agent_scope_id: agentId, prompt_id: payload.prompt_id || null,
  };
  // The dispatch's own title and type ride its open record (§ 8.5): the revival re-sends them and
  // the SubagentStart tie-break reads the type. Exactly what the spawn below sends, never more.
  if (isDispatch) Object.assign(rec, { title: title ? title.text : null, title_truncated: title ? title.truncated : false, subagent_type: st });
  journal(ctx, rec);
  applyIndexRecord(ix, Object.assign({}, rec, { at: rfc3339(atMs) }), atMs);
  emit('tool.start', sid, {
    call_id: callId, tool_name: toolName, descriptor: d.descriptor,
    descriptor_truncated: d.truncated, purpose: p.purpose, purpose_truncated: p.truncated,
    agent_scope: agentId ? 'subagent' : 'main',
    parent_call_id: parentCallId, harness_call_ref: ref,
    open_calls_before: Math.min(openBefore, K.OPEN_CALLS),
  });
  if (isDispatch) emitSpawn(ctx, sid, toolName, callId, title, st);
}

/* ── PostToolUse / PostToolUseFailure (§ 6.6) — the trigger IS the outcome ─────────────── */

/* The call of a close that matched none, its `tool.start` emitted here. */
function synthesizeOpen(ctx, ix, sid, agentId, payload, toolName, ref, atMs) {
  // § 6.6 — a close matching no open call SYNTHESIZES the pair, so the ledger never
  // contains a close without an open. That keeps every consumer's open-call arithmetic
  // total and makes the anomaly a visible flag rather than a silent negative count.
  const callId = ulid(atMs);
  ctx.emit('tool.start', sid, {
    call_id: callId, tool_name: toolName, descriptor: null, descriptor_truncated: false,
    agent_scope: agentId ? 'subagent' : 'main', parent_call_id: null,
    harness_call_ref: ref, open_calls_before: Math.min(ix.calls.size, K.OPEN_CALLS),
    synthesized: true,
  });
  return { call_id: callId, session_id: sid, tool_name: toolName, started_at: rfc3339(atMs), is_dispatch: false, prompt_id: payload.prompt_id || null };
}

function keepLaunchedOpen(ctx, ix, sid, entry, launch, atMs) {
  count('dispatch_background_launch');
  if (launch.agentId && entry.child_agent_id !== launch.agentId) {
    // The EXACT binding: the tool names the subagent it launched, so this outranks
    // SubagentStart's sole-unbound rule and corrects it where that rule guessed.
    journal(ctx, { k: 'bind', call_id: entry.call_id, child_agent_id: launch.agentId });
    entry.child_agent_id = launch.agentId;
    count('agent_bind_launch_ref');
  }
  dropFromWaits(ctx, ix, sid, { call_id: entry.call_id, ran: true }, atMs);
}

/* § 6.6's KILL SIGNATURE — two independent signals, and NEITHER MAY BE PROMOTED TO A SOLE
 * RULE. `is_interrupt` is the harness's own kill-vs-fail discriminator, but it is MEASURED
 * `false` on the headline kill (a `/clear` SIGKILL reports `Exit code 137` with
 * `is_interrupt: false`, at 2.1.245), so it alone misses that kill and mints the
 * false idle this ledger exists to prevent. Exit 137 alone is SIGKILL in general — an OOM
 * kill is a GENUINE failure the agent reads and carries on from, and reading it as `aborted`
 * would block *idle* on a turn that legitimately finished, the same defect wearing the other
 * hat. So the second leg is exit 137 AND a session boundary, which is § 8.6's structural
 * fact: a call belongs to the session it was opened in. A call a /clear carried has crossed one
 * whether its kill is reported before the `pair` record re-keys it or after, so its
 * `crossed_clear` mark stands for the boundary its session id no longer shows.
 *
 * IT IS EVALUATED ONCE THE CLOSE HAS FOUND ITS CALL, and not on the payload alone —
 * the boundary is a property of the CALL, so it is unknowable until the match is made. */
function failureOutcome(payload, sid, entry) {
  let outcome = 'failed', abortReason = null;
  const ii = payload.is_interrupt;
  if (typeof ii !== 'boolean') count('payload_key_missing.is_interrupt');
  const err = key(payload, 'error');
  const exit137 = reportsExit137(err);
  // BOTH ids must be real for the comparison to mean anything: a null session_id is
  // `bad_session_id`'s artifact (§ 3.2), not a boundary, and a SYNTHESIZED entry carries
  // this hook's own session because the open was never seen — in both cases the leg cannot
  // fire, which the counter below then says out loud rather than assuming away.
  const crossSession = typeof sid === 'string' && typeof entry.session_id === 'string'
    && entry.session_id !== sid;
  const crossedClear = entry.crossed_clear === true;
  if (exit137 && crossedClear) count('kill_close_after_carry');
  if (ii === true || (exit137 && (crossSession || crossedClear))) { outcome = 'aborted'; abortReason = 'interrupted'; }
  else if (exit137) {
    // § 6.6's STATED RESIDUAL, made visible instead of assumed away: a SIGKILL whose close
    // did not cross a session boundary closes `failed`. An OOM kill increments this
    // legitimately, so § 9.3 reads it as a rate rather than an alarm; a `/clear` kill
    // appearing here is the close beating both `/clear` signals.
    count('kill_close_same_session');
  }
  return { outcome, abortReason };
}

/* The close a tool's own hook reports: the ledger's, unless a reap already wrote it, and the events of it. */
function closeFromHook(ctx, ix, sid, payload, { entry, tombstone, matchKind, toolName, failed, outcome, abortReason }, atMs) {
  const d = durationFor(entry, payload, atMs);
  if (!tombstone) {
    journal(ctx, { k: 'close', call_id: entry.call_id, close_source: failed ? 'post_tool_use_failure' : 'post_tool_use', outcome });
    applyIndexRecord(ix, { k: 'close', call_id: entry.call_id, outcome, at: rfc3339(atMs) }, atMs);
  }
  ctx.emit('tool.end', sid, {
    call_id: entry.call_id, tool_name: entry.tool_name || toolName, outcome,
    abort_reason: abortReason, duration_ms: d.duration_ms, duration_source: d.duration_source,
    close_source: failed ? 'post_tool_use_failure' : 'post_tool_use', match: matchKind,
  });
  if (entry.is_dispatch) {
    ctx.emit('subagent.stop', sid, {
      call_id: entry.call_id, outcome, abort_reason: abortReason,
      duration_ms: d.duration_ms, close_source: failed ? 'post_tool_use_failure' : 'post_tool_use',
    });
  }
  dropFromWaits(ctx, ix, sid, { call_id: entry.call_id, ran: outcome !== 'aborted' }, atMs,
    entry.is_dispatch && outcome === 'completed');
}

function onPostToolUse({ ctx, hookName, payload, ix, sid, agentId, atMs }) {
  touchSession(ctx, ix, sid);
  const failed = hookName === 'PostToolUseFailure';
  // § 6.16 — a MAIN-AGENT close of a to-do tool appends one record and emits nothing:
  // the flusher derives the title, because a hook that read the map and emitted would be the
  // read-modify-write § 8.2 forbids.
  if (!failed && !agentId) todoFromClose(ctx, ix, sid, payload);
  const { toolName, ref } = toolCallOf(payload);
  const m = matchClose(ix, toolName, ref);
  let entry = m.entry, matchKind = m.match;
  if (!entry) {
    entry = synthesizeOpen(ctx, ix, sid, agentId, payload, toolName, ref, atMs);
    matchKind = 'synthesized';
  } else if (m.tombstone && entry.closed_by === 'subagent_stop_hook') {
    // § 8.5 — the dispatch call's own close arriving SECOND: its SubagentStop already closed
    // it and put the close on the wire. A second close for one call_id is a duplicate, so
    // nothing is emitted; only what it says of an open request is honoured (§ 6.13).
    count('dispatch_close_after_subagent_stop');
    dropFromWaits(ctx, ix, sid, { call_id: entry.call_id, ran: payload.is_interrupt !== true }, atMs, true);
    return;
  } else if (m.tombstone) {
    count('tombstone_late_close');   // the reap was too eager for this call
  }
  // § 8.5 — a dispatch whose tool returned on LAUNCH stays open: its SubagentStop closes it.
  const launch = !failed && !m.tombstone && entry.is_dispatch ? asyncLaunch(payload) : null;
  if (launch) {
    keepLaunchedOpen(ctx, ix, sid, entry, launch, atMs);
    return;
  }
  const { outcome, abortReason } = failed ? failureOutcome(payload, sid, entry) : { outcome: 'completed', abortReason: null };
  closeFromHook(ctx, ix, sid, payload, { entry, tombstone: m.tombstone, matchKind, toolName, failed, outcome, abortReason }, atMs);
}

/* ── SubagentStart (§ 8.5) — a BINDING, not an event ──────────────────────────────────── */
function onSubagentStart({ ctx, payload, ix, sid, agentId, atMs }) {
  touchSession(ctx, ix, sid);
  if (!agentId) { count('payload_key_missing.agent_id'); return; }
  // There is NO exact-reference binding row, because the payload carries no reference to
  // bind on: SubagentStart's complete key set at 2.1.240 has no tool_use_id and no
  // parent_tool_use_id (MEASURED). prompt_id does not discriminate — parent and subagent
  // share it. So the sole-unbound rule is this hook's only rule, and its ambiguous case is
  // counted rather than guessed. The EXACT binding comes from elsewhere: a background
  // launch's own PostToolUse names the agent it launched (§ 8.5), and a call it
  // already bound to THIS agent_id must not have some other call bound to it as well.
  if ([...ix.calls.values()].some((e) => e.child_agent_id === agentId)) return;
  // § 8.5's REVIVAL: a SubagentStart for a subagent whose dispatch its SubagentStop
  // closed is that subagent revived by a message (MEASURED at 2.1.311: the same agent_id, no
  // PreToolUse(Agent)). The closed call never reopens (§ 8.6), so the revival is a NEW dispatch,
  // synthesized here and bound at once — exact by construction, so it outranks the rules below.
  if (ix.revivable.has(agentId)) { reviveDispatch(ctx, ix, sid, agentId, payload, atMs); return; }
  const unbound = [...ix.calls.values()].filter((e) => e.session_id === sid && e.is_dispatch && !e.child_agent_id);
  // The tie-break: `agent_type` is the one key a SubagentStart shares with its
  // dispatch's input (MEASURED equal on every capture), so where several are unbound and exactly one
  // is of that type, that one is the subagent's. Two of one type stay a guess, and are not bound.
  const agentType = typeof payload.agent_type === 'string' ? payload.agent_type : null;
  const typed = unbound.length > 1 && agentType ? unbound.filter((e) => e.subagent_type === agentType) : [];
  const pick = unbound.length === 1 ? unbound[0] : typed.length === 1 ? typed[0] : null;
  if (pick) {
    journal(ctx, { k: 'bind', call_id: pick.call_id, child_agent_id: agentId });
    pick.child_agent_id = agentId;
    count(unbound.length === 1 ? 'agent_bind_sole_unbound' : 'agent_bind_type_match');
  } else if (unbound.length > 1) {
    count('agent_bind_ambiguous');   // no guess is written
  }
}

/* ── SubagentStop (§ 8.5) — one payload value, two lookups, in this order ──────────────── */
function onSubagentStop({ ctx, payload, ix, sid, agentId, atMs, emit }) {
  touchSession(ctx, ix, sid);
  if (agentId) {
    // 1. SCOPE — reap the subagent's own inner calls. This is the ONLY rule in the design
    //    that ever closes a call opened inside a subagent, because Stop does not fire
    //    there (MEASURED). Without it, a call refused by the permission layer — which
    //    fires PreToolUse and then no close hook of any kind — would have no close rule at all
    //    before its session ended. Inner calls close FIRST so a consumer never sees a
    //    parent close while its children are still open.
    //    A dispatch this subagent launched that the payload lists as a running background task
    //    is exempt, by the same rule as the Stop reap.
    //    Scoped by agent_id ALONE, in any session: an agent_id is the subagent's own, and after a
    //    /clear re-homed the subagent its inner calls were opened under a later session_id than
    //    the one this stop may arrive under.
    const inScope = turnReapScope(ix, payload, (e) => e.agent_scope_id === agentId);
    const ended = agentsEndedWith(ix, agentId, inScope);
    reap(ctx, ix, inScope, 'turn_boundary', 'reap_turn_boundary', atMs);
    dropFromWaits(ctx, ix, sid, { agent_ids: ended }, atMs);
  }
  // 2. BINDING — close the dispatch call this subagent belongs to.
  let entry = null, matchKind = null;
  if (agentId) for (const e of ix.calls.values()) if (e.child_agent_id === agentId) { entry = e; matchKind = 'agent_id'; break; }
  if (!entry) {
    // Not a defence against a missing agent_id — the key is always there. It is the
    // recovery path for a LOST bind record (a torn index-journal line), without which that
    // call would sit open to its 60-minute orphan ceiling. So it considers UNBOUND calls
    // only: a call bound to another agent_id is that agent's by construction, and the
    // harness fires SubagentStop for agents no dispatch launched far more often than for
    // dispatches — with a background dispatch open for minutes, an unrestricted
    // rule would close it at the first such stop.
    const dispatches = [...ix.calls.values()].filter((e) => e.is_dispatch && !e.child_agent_id);
    if (dispatches.length === 1) { entry = dispatches[0]; matchKind = 'sole_open'; }
  }
  if (!entry) { count('subagent_stop_unmatched'); return; }
  const d = durationFor(entry, {}, atMs);
  const closeRec = { k: 'close', call_id: entry.call_id, close_source: 'subagent_stop_hook', outcome: 'completed' };
  journal(ctx, closeRec);
  applyIndexRecord(ix, closeRec, atMs);
  // The payload carries agent_id, agent_type, agent_transcript_path, last_assistant_message,
  // stop_hook_active, background_tasks and session_crons — and NO error indicator of any
  // kind (MEASURED). The hook genuinely cannot distinguish a subagent that succeeded from
  // one that failed, so reporting the transition it DOES observe is the only honest option;
  // close_source is what tells a consumer this came from the secondary signal.
  emit('tool.end', sid, {
    call_id: entry.call_id, tool_name: entry.tool_name, outcome: 'completed',
    abort_reason: null, duration_ms: d.duration_ms, duration_source: d.duration_source,
    close_source: 'subagent_stop_hook', match: matchKind,
  });
  emit('subagent.stop', sid, {
    call_id: entry.call_id, outcome: 'completed', abort_reason: null,
    duration_ms: d.duration_ms, close_source: 'subagent_stop_hook',
  });
}

/* ── PreCompact / PostCompact (§ 6.9, § 6.10) ─────────────────────────────────────────── */
function onPreCompact({ ctx, payload, ix, sid, atMs, emit }) {
  touchSession(ctx, ix, sid);
  const trigger = coerceEnum(key(payload, 'trigger'), ENUM.precompact_trigger, 'unknown', 'compaction.start.trigger');
  const sample = readSample(ctx, sid, atMs);
  journal(ctx, { k: 'compaction_open', session_id: sid });
  // custom_instructions is present on this payload and NEVER transits: human-authored prose
  // about the session's content, which § 1 excludes from the wire outright.
  emit('compaction.start', sid, {
    trigger,
    context_used_pct: sample ? sample.used_pct : null,
    context_used_pct_age_s: sample ? Math.round((atMs - Date.parse(sample.at)) / 1000) : null,
    open_calls: Math.min(ix.calls.size, K.OPEN_CALLS),
  });
}

function onPostCompact({ ctx, ix, sid, atMs }) {
  touchSession(ctx, ix, sid);
  // compact_summary — the whole model-authored summary of the conversation — is the single
  // largest and most content-bearing field the harness offers any hook. It is not read, not
  // sanitized and not logged.
  if (!closeCompaction(ctx, ix, sid, 'post_compact', atMs)) count('compaction_double_close');
}

/* ── The attention pair (§ 6.12, § 6.13) ──────────────────────────────────────────────── */
// Not subscribed (§ 6.0): only a settings.json an earlier version wrote still delivers this one, until the
// installer takes the entry out. It opens the request its Notification would.
function onPermissionRequest({ ctx, ix, sid, agentId, atMs }) {
  touchSession(ctx, ix, sid);
  openAttention(ctx, ix, sid, 'permission_request_hook', 'permission_required', agentId, atMs);
}

function onPermissionDenied({ ctx, ix, sid, atMs }) {
  touchSession(ctx, ix, sid);
  // `denied` means AUTO MODE denied it. A human clicking "no" fires nothing at all: that request
  // ends at their next prompt, or when the agents that could have asked have ended their turns (§ 6.13).
  resolveAttention(ctx, ix, sid, 'denied', 'permission_denied_hook', atMs);
}

function onNotification({ ctx, payload, ix, sid, agentId, atMs }) {
  touchSession(ctx, ix, sid);
  const type = typeof payload.notification_type === 'string' ? payload.notification_type : null;
  const kind = type ? NOTIFICATION_KIND[type] : undefined;
  if (kind) { openAttention(ctx, ix, sid, 'notification_hook', kind, agentId, atMs); return; }
  // ONE OF THE TWO CARVE-OUTS to § 6.0 rule 2, and it is never silent; `harnessPromptKind()` decides
  // the other. Most Notification types are not attention requests at all (auth_success, agent_completed, the quota_auto_resume_*
  // family); emitting for them would put EVERY seat into a false *blocked* — the exact
  // mirror of the false-idle defect this design exists to prevent. Every suppressed type is
  // counted INDIVIDUALLY, and a type the table has never seen is counted separately again,
  // so "a type we chose not to emit for" and "a type we have never seen" are never one
  // number. A rising `enum_value_unknown.notification_type` is the trigger for an edit.
  count(`notification_not_attention.${type === null ? 'null' : type}`);
  if (type === null || !NOTIFICATION_NOT_ATTENTION.includes(type)) count('enum_value_unknown.notification_type');
}

/* A Map, so a hook named like a member of every object, `constructor`, is one nobody subscribed to. */
const HOOK_HANDLERS = new Map([
  ['SessionStart', onSessionStart], ['SessionEnd', onSessionEnd], ['UserPromptSubmit', onUserPromptSubmit],
  ['Stop', onStop], ['StopFailure', onStop],
  ['PreToolUse', onPreToolUse], ['PostToolUse', onPostToolUse], ['PostToolUseFailure', onPostToolUse],
  ['SubagentStart', onSubagentStart], ['SubagentStop', onSubagentStop],
  ['PreCompact', onPreCompact], ['PostCompact', onPostCompact],
  ['PermissionRequest', onPermissionRequest], ['PermissionDenied', onPermissionDenied], ['Notification', onNotification],
]);
function handleHook(ctx, hookName, payload, ix, atMs) {
  const sid = validSessionId(payload.session_id);
  const agentId = typeof payload.agent_id === 'string' ? payload.agent_id : null;
  const on = HOOK_HANDLERS.get(hookName);
  if (on) on({ ctx, hookName, payload, ix, sid, agentId, atMs, emit: ctx.emit });
  else count(`payload_key_missing.unsubscribed_hook.${hookName}`);
}

/* ── WHICH AGENTS AN OPEN REQUEST WAITS ON (§ 6.13) ───────────────────────────────────────────
 * No hook names the call or the agent a prompt is about, so a request records in `waits` every agent of its
 * session that could be the one asking: `{agent: [call_id…]}`, `main` for the main agent. An agent leaves when
 * a close hook has been matched to each call recorded for it, or when its turn ends. One recorded with no call leaves
 * at its turn's end, or, once a second ask has added calls for it, when those calls close. A new call of its own
 * proves nothing, and neither does a reap this reporter infers.
 *
 * A hook never writes the set back (§ 8.2): it appends what it saw, and the fold derives the set. */

/* What an ask of `kind` records now. A dispatch bound to its helper was allowed to launch, so it is no call a
 * prompt can be waiting on. A permission ask is about a call that is already open, so it records the agents that
 * hold one; any other ask, or a permission ask that finds none, records every agent known to be alive. */
function waitsAtAsk(ix, sid, kind) {
  const open = [...ix.calls.values()].filter((e) => e.session_id === sid);
  const waits = {};
  const agent = (id) => waits[id] || (waits[id] = []);
  for (const e of open) if (!(e.is_dispatch && e.child_agent_id)) agent(e.agent_scope_id || 'main').push(e.call_id);
  const noCall = !Object.keys(waits).length;
  if (kind === 'permission_required' && noCall) count('attention_request_no_call');
  if (kind !== 'permission_required' || noCall) {
    agent('main');
    for (const e of open) { agent(e.agent_scope_id || 'main'); if (e.is_dispatch && e.child_agent_id) agent(e.child_agent_id); }
  }
  return waits;
}

/* The fold's two moves. A second ask's call that closed before its record landed is left out: its drop, if it
 * had one, is already behind it in the journal. */
function joinWaits(ix, a, r) {
  for (const [agent, calls] of Object.entries(r.waits)) {
    const held = calls.filter((id) => ix.calls.has(id));
    if (calls.length && !held.length) continue;
    a.waits[agent] = [...new Set([...(a.waits[agent] || []), ...held])];
  }
}
function dropWaits(ix, a, r) {
  for (const id of r.agent_ids || []) delete a.waits[id];
  for (const [agent, calls] of Object.entries(a.waits)) {
    if (!calls.includes(r.call_id)) continue;
    a.ran = a.ran || r.ran;
    a.waits[agent] = calls.filter((id) => id !== r.call_id);
    if (!a.waits[agent].length) delete a.waits[agent];
  }
}

/* The agents whose turns a `Stop` or `SubagentStop` reap ends: the one that stopped, and each helper whose dispatch
 * the reap closes, which is the backstop for a SubagentStop that never arrives. The payload lists the helpers still
 * running, so the reap spares theirs. Read before the reap takes the entries. */
function agentsEndedWith(ix, agent, inScope) {
  return [agent, ...[...ix.calls.values()].filter((e) => inScope(e) && e.is_dispatch && e.child_agent_id).map((e) => e.child_agent_id)];
}

/* The one place that decides that every agent has moved on. `drop` is a call a close hook was matched to, with
 * whether it ran, or the agents whose turns ended. `granted` needs a recorded call that ran; without one, every
 * agent's turn ended on a prompt refused or dismissed, which is a human's answer too. `helperFinished` says the
 * call is a dispatch closing on its helper's end. */
function dropFromWaits(ctx, ix, sid, drop, atMs, helperFinished = false) {
  const a = ix.attention.get(sid);
  if (!a || !a.waits) return;
  const before = Object.keys(a.waits).length;
  const rec = Object.assign({ k: 'attention_drop', request_id: a.request_id }, drop);
  journal(ctx, rec);
  applyIndexRecord(ix, rec, atMs);
  const left = Object.keys(a.waits).length;
  if (helperFinished && left < before) count('attention_wait_held_by_dispatch');
  if (!left) resolveAttention(ctx, ix, sid, a.ran ? 'granted' : 'human_input', 'call_close', atMs);
}

/* § 6.13 — a session of the seat starting after a kill, or beside a live one: the server resolves every request
 * the seat had open before that event, so this end lets go of the same ones and sends nothing. Held here, a
 * request the server ended would swallow its session's next ask. */
function forgetAttentionBefore(ctx, ix, startMs, atMs) {
  for (const a of [...ix.attention.values()]) {
    if (!(Date.parse(a.opened_at) < startMs)) continue;
    const rec = { k: 'attention_close', request_id: a.request_id, resolution: null };
    journal(ctx, rec);
    applyIndexRecord(ix, rec, atMs);
    count('attention_closed_at_session_start');
  }
}

/* `agentId` is counted and decides nothing: whether a prompt's hook names the agent it is for is not known. */
function openAttention(ctx, ix, sid, source, kind, agentId, atMs) {
  const waits = waitsAtAsk(ix, sid, kind);
  const agents = Object.keys(waits).length;
  count(agentId ? 'attention_request_agent_named' : 'attention_request_agent_unnamed');
  count(`attention_request_agents.${agents > 2 ? '3plus' : agents}`);
  const open = ix.attention.get(sid);
  if (open) {
    // One request per session is on the wire (§ 6.12), so a second ask joins it: the desk waits for both.
    count('attention_request_duplicate');
    const rec = { k: 'attention_join', request_id: open.request_id, waits };
    journal(ctx, rec);
    applyIndexRecord(ix, rec, atMs);
    return;
  }
  const openCalls = [...ix.calls.values()].filter((e) => e.session_id === sid);
  // § 6.12 — neither hook names a tool call (PermissionRequest carries no tool_use_id, and
  // Notification carries no tool reference at all on this build), so call_id is filled only
  // when exactly one call is open and is null otherwise. It describes the ask; `waits` decides its end.
  const callId = openCalls.length === 1 ? openCalls[0].call_id : null;
  const requestId = ulid(atMs);
  const rec = { k: 'attention_open', request_id: requestId, session_id: sid, call_id: callId, waits };
  journal(ctx, rec);
  applyIndexRecord(ix, rec, atMs);
  ctx.emit('attention.request', sid, {
    request_id: requestId, source, notification_kind: kind,
    call_id: callId, open_calls: Math.min(openCalls.length, K.OPEN_CALLS),
  });
}

function closeCompaction(ctx, ix, sid, closeSource, atMs) {
  const c = ix.compactions.get(sid);
  if (!c) return false;
  journal(ctx, { k: 'compaction_close', session_id: sid });
  ix.compactions.delete(sid);
  ctx.emit('compaction.end', sid, {
    duration_ms: c.started_at ? Math.max(0, atMs - Date.parse(c.started_at)) : null,
    close_source: closeSource,
  });
  return true;
}

/* ── The sample store (§ 11.1) ───────────────────────────────────────────────────────────────
 * The ONE piece of cross-process state that is not a journal, because it is not an
 * accumulation: it is one current value per session. Keyed by the first 16 hex characters of
 * SHA-256(session_id) so an opaque id never becomes a filename. Concurrent statusLine renders
 * of the same session can race, and the race is harmless and stated: the loser's value is
 * overwritten, the cost is at most one extra context.sample, and no counter or ledger entry
 * depends on it. */
const sampleFile = (spool, sid) =>
  path.join(spool, 'sample', `${crypto.createHash('sha256').update(String(sid)).digest('hex').slice(0, 16)}.json`);

function readSample(ctx, sid, atMs) {
  if (!sid) return null;
  try {
    const s = JSON.parse(fs.readFileSync(sampleFile(ctx.spool, sid), 'utf8'));
    // § 6.9 — a sample older than 300 s is NOT used. The failure direction is an honest null
    // plus a counter, never a stale number rendered as current: a seat compacts because its
    // context filled, so a five-minute-old percentage is describing a different context.
    // Nor is one from after the section's clock: a delivery read from the tray can be older than the last render.
    const at = Date.parse(s.at);
    if (atMs - at > K.SAMPLE_STALE_MS || at > ctx.now()) { count('context_sample_stale'); return null; }
    return s;
  } catch (e) { count('context_sample_stale'); return null; }
}

/* THE ONE FLUSHER SPAWN (P-7), shared by the hook's respawn below and the installer's Windows start
 * (`install.js`), so the two cannot drift. `cwd` is the user's home and never the spawner's: a child
 * inherits its parent's working directory and holds it for its whole life, and on Windows a process's
 * working directory cannot be deleted or renamed while it runs — a flusher started in the hook's own folder
 * would hold it until the flusher exited.
 *
 * WHAT THE SPAWNER RESOLVED AGAINST ITS OWN DIRECTORY, THE FLUSHER STILL RESOLVES THE SAME WAY. The two
 * paths the flusher takes from its environment, `FLEET_REPORTER_CONFIG` and `$COORD_CONFIG`, are made
 * absolute against the spawner's directory first when they are relative; an empty `$COORD_CONFIG` keeps
 * its own meaning (§ 3.1) and is passed as it is. The other paths it reads are absolute already: the script
 * and `process.execPath` by construction, the default config path because it is built from the home or
 * `%APPDATA%`, and `spool_dir` and `ca_file` because the config refuses a relative one. */
function spawnFlusher(script, env) {
  const child = { ...env };
  for (const k of ['FLEET_REPORTER_CONFIG', 'COORD_CONFIG']) {
    if (typeof child[k] === 'string' && child[k] !== '' && !path.isAbsolute(child[k])) child[k] = path.resolve(child[k]);
  }
  // `os.homedir()` throws on an account with no home (no passwd entry, no HOME), as § 3.1's roster read
  // allows for; that seat's flusher keeps its spawner's directory rather than not starting at all.
  let cwd;
  try { cwd = os.homedir(); } catch (e) { cwd = undefined; }
  const proc = lazy('child_process').spawn(process.execPath, [script, 'flusher'],
    { detached: true, stdio: 'ignore', windowsHide: true, cwd, env: child });
  proc.unref();
  return proc;
}

/* ── § 2.3 — the flusher must be alive whenever the seat is ──────────────────────────────────
 * The heartbeat is only a liveness signal if its absence means something, so every hook
 * invocation opportunistically respawns a dead flusher. 90 s = 1.5 heartbeat intervals: long
 * enough that a flusher busy in a 15 s POST is never declared dead, and under two intervals, so
 * a crashed one is replaced by the next hook fire.
 *
 * ONE HOOK CLAIMS THE START. A flusher takes its lock some 100 ms after the hook that started it, and one that
 * cannot claim the seat leaves no lock: hooks that read the lock alone would each start another. So a hook creates
 * `START_CLAIM` beside the lock before it starts one, and starts none while that file is younger than
 * K.LOCK_STALE_MS. The flusher that takes the seat removes it (`claimSeat`), so one that then ends is replaced with no
 * wait; one that fails to start leaves it, and the next try is K.LOCK_STALE_MS later. The claim is an empty file, which
 * a disk with no room still takes. Where not even that can be created (no inode left, a spool this account cannot
 * write) the flusher could not create its lock either, so none is started until it can.
 *
 * P-7: detached, stdio ignored, unref'd — the hook must not wait on the flusher's lifetime —
 * and windowsHide, without which every respawn flashes a console window on a Windows seat.  */
function maybeRespawnFlusher(spool, configPathUsed) {
  try {
    const lock = path.join(spool, 'flusher.lock');
    let fresh = false;
    try { fresh = (now() - fs.statSync(lock).mtimeMs) < K.LOCK_STALE_MS; } catch (e) { fresh = false; }
    if (fresh) return false;
    ensureDir(spool);   // with light hooks a new seat's first hook delivers to the tray and has made no spool
    if (!takeLock(path.join(spool, START_CLAIM), '')) return false;
    const env = Object.assign({}, process.env);
    if (configPathUsed) env.FLEET_REPORTER_CONFIG = configPathUsed;
    spawnFlusher(__filename, env);
    return true;
  } catch (e) { return false; }
}

const START_CLAIM = 'flusher.start';

/* The flusher that takes the seat lets the next hook start one. */
function dropStartClaim(spool) {
  try { fs.unlinkSync(path.join(spool, START_CLAIM)); } catch (e) { /* none, when no hook started this flusher; or Windows holds it open, and it ages out */ }
}

function spoolBytes(spool) {
  let total = 0;
  for (const f of listBuckets(spool)) { try { total += fs.statSync(path.join(spool, f)).size; } catch (e) { /* raced away */ } }
  return total;
}

/* § 11.3 — a hook that finds the spool over its bound drops the oldest bucket, so a seat whose
 * flusher is dead cannot fill a disk. A HOOK MAY NEVER DROP THE CURRENT-HOUR BUCKET: without
 * that restriction a single-hour burst over 32 MiB makes the oldest bucket also the current
 * one, and a hook would unlink a file other hooks are appending to and the flusher is
 * mid-read — losing events that were never counted, on the one path § 0 item 9 promises is
 * always counted. */
function enforceSpoolBoundFromHook(spool, atMs, config, sites) {
  if (spoolBytes(spool) <= K.SPOOL_BYTES) return;
  const cur = utcBucket(atMs);
  const buckets = listBuckets(spool);
  const oldest = buckets[0];
  if (!oldest || oldest.slice(0, 10) === cur) { count('spool_overflow_deferred'); return; }
  if (!deletableBucket(oldest.slice(0, 10), atMs)) { count('spool_overflow_deferred'); return; }
  /* A hook holds no state, so it reads each site's cursor from the flusher's state.json, read-only and
   * through the one entry predicate the flusher uses (§ 3.1): the flusher writes it by
   * atomic rename, so the read is never torn, and a site with no usable entry gives no cursor, which
   * counts the whole bucket. The hook WRITES NOTHING to state.json — an entry marked for reset is read
   * with its kept cursors unchanged — and its counts leave by the sink's `s` member. The saved cursor
   * can only lag what the flusher has disposed of, never lead it, so a stale read over-counts and never
   * hides a loss. */
  const state = loadState(spool).state;
  dropSpoolBucket(spool, oldest, bucketCursors(state, sites, config, oldest.slice(0, 10)));
}

/* Each named site's delivery cursor in bucket `b`, `undefined` for a site with none, as `dropSpoolBucket` takes them. */
function bucketCursors(state, sites, cfg, b) {
  const out = nameMap();
  for (const site of sites) {
    if (site.name === null) continue;
    const found = siteEntry(state, site, cfg);
    out[site.name] = found ? found.entry.cursors[b] : undefined;
  }
  return out;
}

/* § 11.3 — `spool_dropped_events` counts the lines of the dropped bucket PAST EACH SITE'S DELIVERY
 * CURSOR, the byte offset up to which every line has been delivered to that site or already
 * counted under its own loss counter (corrupt, rejected, oversize, unreadable). A site with no cursor had
 * nothing of the bucket disposed of and counts every line. Each site's loss is counted on that site, so
 * `lossy` is raised where the loss was felt and nowhere else; counting the whole file would make a seat whose
 * spool sits at its bound with delivered history render `lossy` on every drop with nothing lost.
 * Neither caller touches any site's persisted request: it carries its own bytes. */
function dropSpoolBucket(spool, file, cursorsBySite) {
  const p = path.join(spool, file);
  let buf = null;
  try { buf = fs.readFileSync(p); } catch (e) { buf = null; }
  const past = (cursor) => {
    let lines = 0;
    if (buf) for (let i = cursor || 0; i < buf.length; i++) if (buf[i] === 0x0A) lines += 1;
    return lines;
  };
  try { fs.unlinkSync(p); }
  catch (e) { return false; /* ENOENT or EBUSY: leave it for the next pass rather than throwing */ }
  for (const [name, cursor] of Object.entries(cursorsBySite)) { const n = past(cursor); if (n) count('spool_dropped_events', n, name); }
  return true;
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * ENTRY POINTS
 *
 * P-1 lives here and nowhere else: every subcommand runs inside one try/catch with
 * process.exit(0) in a finally. There is no path — parse error, missing config, read-only
 * spool, torn journal, empty stdin — on which a hook exits non-zero, because exit 2 is the
 * harness's BLOCK signal and every other non-zero puts our stderr in the transcript.
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

/* `config_invalid` BY SCOPE (§ 3.1, § 9.3): a seat-scoped error counts the seat-level total,
 * which every site's heartbeat carries; a site-scoped one counts on the site it names and on no other. A
 * site element with no valid name has no entry to hold a count, and is named by its index in the log and
 * in `selftest`, which is where it shows. Returns every error, for the caller's one log line. */
function countConfigErrors(loaded) {
  if (loaded.errors.length) count('config_invalid');
  for (const site of loaded.sites) if (site.errors.length && site.name !== null) count('config_invalid', 1, site.name);
  return allConfigErrors(loaded);
}

/* ONE HOOK PAYLOAD INTERPRETED: the section a hook process runs, and the one the flusher runs for each delivery it
 * reads from the tray (`drainOne`), on that delivery's clock. */
function interpretHook(config, spool, hookName, payload, clock) {
  return withSeatWriter(config, spool, (ctx, sectionAt) => {
    const ix = foldIndex(spool, sectionAt);
    // § 8.2 — the seventeenth session evicts the least-recently-active one, and the eviction
    // REAPS: its open calls close exactly as a SessionEnd would and its session.end goes out as
    // `inferred_silence`. Without this nothing would enforce the bound, and the seventeenth
    // session's calls would never be reaped at all.
    for (const evicted of ix.evicted) reapSessionBoundary(ctx, ix, evicted, 'inferred_silence', 'session_ended', sectionAt);
    handleHook(ctx, hookName, payload, ix, sectionAt);
    return sectionAt;
  }, clock);
}

/* `delivered` is a payload `deliverMain` has already read from stdin and could not put in the tray. */
function hookMain(hookName, delivered) {
  const cp = configPath();
  const loaded = loadConfig(cp);
  const { config, spool } = loaded;
  if (!config) return;                                   // nothing to spool to, and nothing to say
  registerConfigSecrets(config);
  const errors = countConfigErrors(loaded);
  if (errors.length) logLine(spool, 'hook', `config invalid: ${errors.join('; ')}`);
  if (!spool || !config.seat_id) { flushCounters(spool, 'hook'); return; }
  // § 3.1/§ 6.14 — `enabled: false` is the ONLY switch that stops emission. The hooks go quiet
  // and the flusher keeps heartbeating with enabled:false, so the desk renders *disabled*
  // rather than sliding through stale into offline and looking broken.
  if (config.enabled === false) { maybeRespawnFlusher(spool, cp); return; }

  // On a seat switched to the light step, a hook that interprets for itself cost a Node start.
  if (config.light_hooks === true) count('inbox_fallback');
  const raw = delivered === undefined ? readStdin() : delivered;
  const payload = parsePayload(raw);
  // § 3.4 — the hook name arrives TWICE (argv[2] and the payload's own hook_event_name) and a
  // disagreement is counted. A free discriminating check on the assumption that the payload's
  // own labelling is what we think it is: it agreed on every payload of the capture run, so the
  // healthy value is 0 and any non-zero is real.
  if (typeof payload.hook_event_name === 'string' && payload.hook_event_name !== hookName) count('hook_name_mismatch');

  /* ONE SECTION OF THE SEAT WRITER (§ 11.2). Its decision clock is read here, after
   * stdin, and its events carry the stamp read when its first emit takes the seat write lock —
   * never a clock read at entry, which would let another writer append a
   * later-stamped event ahead of this hook's older one. No clock is read before this point. */
  const at = interpretHook(config, spool, hookName, payload);
  enforceSpoolBoundFromHook(spool, at, config, loaded.sites);
  maybeRespawnFlusher(spool, cp);
  flushCounters(spool, 'hook', at);
}

/* § 2.4 — `deliver <HookName>`, which SessionStart runs on a seat with light hooks: the tray and the flusher are ready
 * before the session's first action, and the payload goes into the tray behind whatever waits there. With no tray to
 * make, a full one, or a write that fails, this process interprets the payload itself, as `hook` does. */
function deliverMain(hookName) {
  const cp = configPath();
  const { config, spool } = loadConfig(cp);
  const dir = config && spool && config.light_hooks === true ? inboxDir(config.seat_id) : null;
  if (dir === null || ensureInbox(dir) === null || inboxFull(dir)) { hookMain(hookName); return; }
  const raw = readStdin();
  const file = path.join(dir, `${hookName}.${process.pid}`);
  let fd = -1;
  try {
    fd = fs.openSync(file, 'wx', 0o600);
    fs.writeFileSync(fd, raw);
  } catch (e) {
    if (fd >= 0) fs.unlinkSync(file);
    hookMain(hookName, raw);
    return;
  } finally { if (fd >= 0) fs.closeSync(fd); }
  maybeRespawnFlusher(spool, cp);
}

/* ── statusline (§ 6.11) ─────────────────────────────────────────────────────────────────────
 * SAMPLED, NEVER STREAMED: the statusLine command is invoked far more often than this data is
 * worth storing, and every suppression is counted. Note the caveat § 9.3 states and that must
 * not be discovered later — the harness CANCELS an in-flight status-line script when a new
 * render is triggered, and a cancelled process never reaches the exit path where it writes its
 * counter line, so statusLine-side counters are a FLOOR, not a census. They are read for
 * direction (zero vs non-zero), never for arithmetic. */
function statuslineMain() {
  const cp = configPath();
  const loaded = loadConfig(cp);
  const { config, spool } = loaded;
  const raw = readStdin();
  if (!config) { return; }
  registerConfigSecrets(config);
  countConfigErrors(loaded);

  try {
    if (spool && config.seat_id && config.enabled !== false) {
      // A section of the seat writer, like every writer of the events tree (§ 11.2):
      // a `context.sample` carries the stamp its emit takes the lock with. A suppressed render
      // emits nothing and never takes the lock.
      withSeatWriter(config, spool, (ctx, sectionAt) => sampleContext(ctx, parsePayload(raw), sectionAt));
    }
  } catch (e) { logLine(spool, 'statusline', `sample failed: ${e && e.message}`); }

  // THE PASSTHROUGH OBLIGATION (§ 6.11): the statusLine command's stdout IS the rendered status
  // line, so a seat that already has one must not lose it. A wrapped command that exits
  // non-zero or exceeds 1 s costs the seat a blank status line and a counter — never the seat.
  try {
    const wrapped = config.wrapped_statusline;
    if (typeof wrapped === 'string' && wrapped.trim()) {
      // `input` is a BUFFER and no `encoding` is set. Passing a string input together with
      // `encoding: 'buffer'` makes Node do Buffer.from(input, 'buffer') and throw
      // ERR_UNKNOWN_ENCODING — which this function's own try/catch would swallow into a
      // `wrapped_statusline_failures` increment, silently blanking the status line of every
      // seat that has one. With no encoding, spawnSync already returns Buffers.
      const r = lazy('child_process').spawnSync(wrapped, {
        shell: true, input: Buffer.from(raw, 'utf8'), timeout: K.WRAPPED_STATUSLINE_MS,
        windowsHide: true, maxBuffer: 1024 * 1024,
      });
      if (r.stdout && r.stdout.length) process.stdout.write(r.stdout);
      if (r.error || r.status !== 0 || r.signal) count('wrapped_statusline_failures');
    }
  } catch (e) { count('wrapped_statusline_failures'); }
  if (spool) flushCounters(spool, 'statusline');
}

function sampleContext(ctx, payload, atMs) {
  const spool = ctx.spool;
  const cw = payload.context_window && typeof payload.context_window === 'object' ? payload.context_window : null;
  let usedPct = null, source = null, usedTokens = null, totalTokens = null;
  if (cw) {
    usedTokens = typeof cw.total_input_tokens === 'number' ? cw.total_input_tokens : null;
    totalTokens = typeof cw.context_window_size === 'number' ? cw.context_window_size : null;
    if (typeof cw.used_percentage === 'number') { usedPct = cw.used_percentage; source = 'harness'; }
    else if (usedTokens !== null && totalTokens) {
      // INPUT TOKENS ONLY, output tokens EXCLUDED. Not a stylistic choice: the harness's own
      // builder computes used_percentage from total_input_tokens / context_window_size, so
      // adding total_output_tokens here — the obvious reading, and what an implementer would
      // write unprompted — yields a systematically LARGER number and makes one wire field carry
      // two different meanings depending on which branch produced it. That is the re-meaning
      // case the versioning policy singles out as the dangerous one, and it would also mint a
      // spurious threshold_cross on the way in and another on the way out.
      usedPct = (usedTokens / totalTokens) * 100;
      source = 'computed';
    }
  }
  if (usedPct === null) {
    // The ONE suppression in the design driven by payload shape, expected to be non-zero on
    // every seat during the first seconds of a session, and counted precisely because a silent
    // one is how a signal dies unnoticed (§ 3.4).
    //
    // COUNTED `context_window_unavailable`, NEVER `payload_key_missing.*`. That family raises
    // `harness_contract_moved` (§ 9.3), and this gap is expected at the start of every session, so
    // counted there it would raise "the harness payload moved under this reporter" at every session
    // start on every seat that wraps the statusLine, and the 24 h window would never clear it on an
    // active seat.
    count('context_window_unavailable');
    return;
  }
  usedPct = Math.round(Math.min(100, Math.max(0, usedPct)) * 10) / 10;
  const sid = validSessionId(payload.session_id);
  const bucket = Math.floor(usedPct / K.STATUSLINE_BUCKET_PCT);
  const prev = (() => { try { return JSON.parse(fs.readFileSync(sampleFile(spool, sid), 'utf8')); } catch (e) { return null; } })();

  let reason = null;
  if (!prev) reason = 'first_of_session';
  else if (prev.bucket !== bucket) reason = 'threshold_cross';
  else if (atMs - Date.parse(prev.at) >= K.STATUSLINE_CADENCE_MS) reason = 'cadence';

  // EVERY invocation that produces a usable percentage — emitted or suppressed — updates the
  // store, which is what § 6.9 reads and what the cadence rule compares against.
  atomicWrite(sampleFile(spool, sid), JSON.stringify({
    session_id: sid, at: rfc3339(atMs), used_pct: usedPct,
    bucket: reason ? bucket : (prev ? prev.bucket : bucket),
  }));
  if (!reason) { count('statusline_suppressed'); return; }

  const model = payload.model && typeof payload.model === 'object' && typeof payload.model.display_name === 'string'
    ? sanitize(payload.model.display_name, 48) : null;
  if (model) countSanitizer(model);
  ctx.emit('context.sample', sid, {
    used_pct: usedPct,
    used_tokens: usedTokens === null ? null : clampInt(usedTokens, 0, 10000000, 'context.sample.used_tokens'),
    total_tokens: totalTokens === null ? null : clampInt(totalTokens, 1, 10000000, 'context.sample.total_tokens'),
    used_pct_source: source,
    model_label: model ? model.text : null,
    sample_reason: reason,
  });
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * THE FLUSHER (§ 2.3, § 10.2, § 11)
 *
 * ONE PER SEAT, and that exclusivity is MANDATORY rather than advisory. `seq` is a lock-free
 * counter, which is correct only because exactly one process increments it. Two flushers each
 * reading next_seq = X produce either a gap (and the seat renders `lossy` from nothing) or two
 * events sharing one (seq_epoch, seq) — the ordering key D2-MUST #4 makes load-bearing. Dedup
 * absorbs duplicate EVENTS; it does not absorb a duplicated counter.
 *
 * THE LOCK IS NOT THE CORRECTNESS MECHANISM — OWNERSHIP IS. flusher.lock is an atomic
 * exclusive-create so exactly one process can win it, but state.json carries owner_pid and
 * owner_started_at, and every write, every send AND every resume from an awaited request re-reads
 * it and proceeds only if it still names itself. A flusher that finds another owner stops at
 * once: it sends nothing more, writes nothing more, and exits (`assertOwner`, `LostOwnership`).
 * The residual windows — between that re-read and the rename, and between the re-read and the
 * ingest's answer to the one request already in flight — are narrowed, not assumed away: the
 * server counts a repeated (seq_epoch, seq) as `seq_collision`. The third, local window, the
 * synchronous end of a pass after its last check, costs no seq; what it can cost is stated at
 * the exit path in `flusherMain`.
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

const statePath = (spool) => path.join(spool, 'state.json');

/* A state with no owner: `claimSeat` sets `owner_pid`, `owner_started_at` and `started_at` before its first save, and
 * the hook's bound check, the other caller of `loadState`, reads the site cursors alone. */
function newState() {
  return {
    counter_offsets: {}, counters: {}, counter_rises: {}, predicates: {},
    last_hook_at: null,
    /* § 11.4's per-bucket corrupt-line DISPOSAL MARK: the offset up to which a bucket's
     * unusable lines have been quarantined and counted, whichever site's lane reached them first, so a
     * torn line is disposed of once for the seat and not once per site. */
    disposed: {},
    /* ONE ENTRY PER SITE, keyed by the site's name (§ 3.1, *State per site*) — and read ONLY through
     * `siteEntry`. The seat-level members above stay at the top level. There is deliberately no top-level
     * `seq_epoch`/`next_seq`: a build that keeps them there reads this file as the wrong shape and takes
     * § 11.4's reset (a fresh epoch, a re-send), which is what makes a downgrade safe. */
    sites: nameMap(),
  };
}

/* A NEW SITE ENTRY (§ 3.1 rule 1): a fresh `seq_epoch`, `next_seq` 1 and NO cursors — every bucket from
 * byte 0, which is the one cursor-initialisation rule this document has, whether the site was just added,
 * repointed, or its entry could not be read. The entry is bound to its site's key and the seat's pair.
 *
 * A PER-BUCKET offset map, not a single (bucket, offset) cursor. A single cursor has to
 * decide what to do with a bucket OLDER than the one it points at, and every answer is
 * wrong: skipping it loses events silently, re-reading it re-sends them. And an older
 * bucket does receive late writes — that is the whole reason § 11.1 puts a 5 s grace on
 * bucket deletion. A writer descheduled between deriving its bucket name and its writeSync
 * lands in the previous hour after the flusher has moved on, and under a single cursor its
 * events would never be delivered and never be counted as dropped, which is the one loss
 * shape § 0 item 9 forbids. One offset per bucket has no such case. */
function newEntry(site, cfg, atMs) {
  return {
    seq_epoch: ulid(atMs), next_seq: 1, cursors: {}, counters: {}, counter_rises: {},
    selftest: { tls_verify: null, schema_version_accepted: null, token_accepted: null },
    request: null, window: {},
    ingest_url_sha256: urlBinding(site), identity_sha256: identityBinding(cfg),
  };
}

const isPlain = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
/* A map keyed by a SITE NAME has no prototype: a name is the operator's text, and `constructor` is a valid one
 * (§ 3.1's slug pattern admits it) that a plain `{}` already "holds" through Object.prototype. Every site-name map
 * is built here or copied through here, and read by own-property only (`hasOwn`). */
const nameMap = (from) => Object.assign(Object.create(null), from || {});
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function loadState(spool) {
  try {
    const s = JSON.parse(fs.readFileSync(statePath(spool), 'utf8'));
    if (!isPlain(s) || !isPlain(s.sites)) throw new Error('shape');
    s.sites = nameMap(s.sites);
    s.counters = isPlain(s.counters) ? s.counters : {}; s.predicates = isPlain(s.predicates) ? s.predicates : {};
    // A state.json an earlier build saved has no `counter_rises`. Its first heartbeat records every
    // non-zero total as rising then (`windowedCounters`), so an upgrade keeps each badge it showed
    // for one window and the next save writes the map.
    s.counter_rises = isPlain(s.counter_rises) ? s.counter_rises : {};
    s.counter_offsets = isPlain(s.counter_offsets) ? s.counter_offsets : {};
    s.disposed = isPlain(s.disposed) ? s.disposed : {};
    return { state: s, reset: false, minted: false };
  } catch (e) {
    /* § 11.4 — A MINTED STATE RE-SENDS; IT DOES NOT SKIP. Both branches below get the same
     * state: no site entries, so every site starts by § 3.1 rule 1 — a fresh seq_epoch, and every
     * bucket still on disk from byte 0, the oldest included. Skipping to the end of the spool instead
     * would silently discard up to a full spool of unsent events — days of them — with
     * no counter incremented, while § 0 item 9 promises a counter for every discarded event and
     * seq_epoch_change is explicitly never alarmed: a corrupt 200-byte file would delete a
     * week of a seat's history invisibly. Re-sending is nearly free and provably safe: every
     * event carries a unique event_id and the server's 10-day dedup window exceeds the spool's
     * 8-day residency BY DESIGN.
     *
     * WHICH BRANCH IS A RESET (§ 9.3's `state_reset` row). A state.json that EXISTS
     * and cannot be used (a read error other than ENOENT, empty, truncated, unparseable, the
     * wrong shape) is a reset, counted `state_reset` and badged `epoch_reset`. A MISSING one is
     * a first start, or state lost with the file, and counts nothing: counting it would badge every
     * new seat `epoch_reset`. The
     * spool cannot tell a first start from lost state: a hook spools its event before it
     * respawns the flusher, so a first start usually finds data waiting. Lost state on a seat
     * that has already reported is still visible, as the server's `seq_epoch_change` on the new
     * epoch minted here (§ 10.2). */
    return { state: newState(), reset: e.code !== 'ENOENT', minted: true };
  }
}

/* The persisted request's member set, EXACTLY (§ 3.1, *One request per site*): every member of
 * `REQUEST_KEYS`, and `install_id` when the config the request was built from carried one (`seatIdentity`).
 * An entry whose `request` is anything else is not one this build can resend, so it is not a usable entry. */
const REQUEST_KEYS = ['events', 'batch_id', 'schema_version', 'seq_epoch', 'seat_id',
  'reporter_version', 'reporter_platform', 'runtime_version', 'first_seq', 'count', 'advance',
  'heartbeat_event_id', 'built_at', 'attempts'];

function readableRequest(r, e) {
  if (r === null) return true;
  if (!isPlain(r)) return false;
  const keys = Object.keys(r).filter((k) => k !== 'install_id');
  if (keys.length !== REQUEST_KEYS.length || !REQUEST_KEYS.every((k) => keys.includes(k))) return false;
  return Array.isArray(r.events) && r.events.length > 0 && r.events.every(isPlain) && r.events.length === r.count
    && typeof r.batch_id === 'string' && typeof r.schema_version === 'number' && r.seq_epoch === e.seq_epoch
    && (r.install_id === undefined || typeof r.install_id === 'string')
    && ['seat_id', 'reporter_version', 'reporter_platform', 'runtime_version'].every((k) => typeof r[k] === 'string')
    && r.first_seq === e.next_seq && isPlain(r.advance) && Object.values(r.advance).every((v) => typeof v === 'number')
    && (r.heartbeat_event_id === null || typeof r.heartbeat_event_id === 'string')
    && Number.isFinite(r.built_at) && Number.isInteger(r.attempts) && r.attempts >= 0;
}

function usableEntry(e) {
  if (!isPlain(e) || typeof e.seq_epoch !== 'string' || !e.seq_epoch || !Number.isInteger(e.next_seq) || e.next_seq < 1) return false;
  if (!isPlain(e.cursors) || !Object.values(e.cursors).every((v) => typeof v === 'number')) return false;
  if (e.request === undefined || !readableRequest(e.request, e)) return false;
  e.counters = isPlain(e.counters) ? e.counters : {};
  e.counter_rises = isPlain(e.counter_rises) ? e.counter_rises : {};
  e.window = isPlain(e.window) ? e.window : {};
  const st = isPlain(e.selftest) ? e.selftest : {};
  e.selftest = {};
  for (const c of NETWORK_CHECKS) e.selftest[c] = typeof st[c] === 'boolean' ? st[c] : null;
  return true;
}

/* § 3.1's ONE ENTRY PREDICATE, shared by the flusher and the hook — and the only reader of `state.sites`.
 * Three outcomes: `{ entry, reset: false }`, the entry this site owns (its `ingest_url_sha256` is the hash
 * of the configured site key); `{ entry, reset: true }`, the same entry MARKED FOR RESET because it was
 * built under an identity pair the config no longer carries — the flusher's start performs the reset and
 * nothing else does, and the hook reads its kept cursors unchanged; or `null`: no entry, an unusable one,
 * or one bound to another server (rule 2). */
function siteEntry(state, site, cfg) {
  if (!state || !isPlain(state.sites) || site.name === null || !Object.prototype.hasOwnProperty.call(state.sites, site.name)) return null;
  const e = state.sites[site.name];
  if (!usableEntry(e)) return null;
  // A configured URL that does not parse is that site's config error (§ 3.1: the site sends nothing), not a
  // repoint: there is no site key to compare, so the entry stays the site's — its cursors still the best
  // statement of what that server holds — until a URL that parses decides. Replacing it would re-send the
  // whole spool the moment the typo is fixed.
  if (urlBinding(site) === null) return { entry: e, reset: false };
  if (e.ingest_url_sha256 !== urlBinding(site)) return null;
  return { entry: e, reset: e.identity_sha256 !== identityBinding(cfg) };
}

/* THE EXPLICIT EPOCH RESET of a site (§ 3.1, *One request per site*): the age rule's, and the identity
 * rule's, which reuses it unchanged. The persisted request is cleared — its heartbeat, an undelivered event
 * the reset discards, counted one `spool_dropped_events` on that site; its spooled events are still behind
 * the cursor — a new `seq_epoch` is minted and `next_seq` reset, the cursors kept. The caller saves. */
function resetSiteEpoch(entry, atMs) {
  if (entry.request && entry.request.heartbeat_event_id !== null) entry.counters.spool_dropped_events = (entry.counters.spool_dropped_events || 0) + 1;
  entry.request = null;
  entry.seq_epoch = ulid(atMs);
  entry.next_seq = 1;
}

/* THE FLUSHER'S START, per site (§ 3.1's rules): each configured site gets its entry through the one
 * predicate — an entry marked for reset is reset here, before anything is built; an entry the predicate
 * refuses is replaced by a new one (rule 1, rule 2) — and an entry for a name the config no longer
 * carries is dropped, logged by name (rule 4). */
function reconcileSites(state, cfg, sites, atMs, log) {
  const prior = isPlain(state.sites) ? state.sites : nameMap();
  const kept = nameMap();
  for (const site of sites) {
    if (site.name === null || hasOwn(kept, site.name)) continue;
    const found = siteEntry(state, site, cfg);
    let entry;
    if (found && urlBinding(site) === null) {
      // Kept exactly as it was: no binding is rewritten from a URL that names no server (above).
      log(`site ${site.name}: its ingest_url does not parse — its state entry is kept unchanged, and the site sends nothing until the config is fixed (§ 3.1)`);
      kept[site.name] = found.entry;
      continue;
    }
    if (!found) {
      if (hasOwn(prior, site.name)) log(`site ${site.name}: its state entry is unusable or bound to another server — new seq_epoch, sending from the oldest bucket (§ 3.1)`);
      entry = newEntry(site, cfg, atMs);
    } else {
      entry = found.entry;
      if (found.reset) {
        log(`site ${site.name}: the config names another identity pair than this entry was built under — new seq_epoch, cursors kept (§ 3.1)`);
        resetSiteEpoch(entry, atMs);
      }
      entry.ingest_url_sha256 = urlBinding(site);
      entry.identity_sha256 = identityBinding(cfg);
    }
    kept[site.name] = entry;
  }
  for (const name of Object.keys(prior)) {
    if (hasOwn(kept, name)) continue;
    log(`site ${name}: no longer configured — its state entry is dropped (§ 3.1 rule 4)`);
  }
  state.sites = kept;
}

/* § 2.3 — ONE ANSWER TO "AM I STILL THE OWNER", AND ONE OUTCOME WHEN IT IS NO.
 *
 * THROWN, NOT RETURNED. A returned `false` is one forgotten `if` away from a flusher that has
 * DETECTED another owner and goes on emitting the same seqs as that owner — the two-producer
 * state the check exists to prevent. An exception unwinds the pass to the flusher loop whatever the call
 * site remembers, and the loop is the one place that counts it, logs it and exits (`flusherMain`).
 * Every ownership-sensitive act goes through here: each state.json and snapshot write, the lock
 * renewal, and each request the drain sends.
 *
 * AND EVERY AWAIT IN A PASS IS FOLLOWED BY IT. A pass is synchronous local work except where it
 * awaits the network — the health probe and each batch POST — and an await is where a takeover
 * lands: a new owner claims state.json while this process is suspended. What the pass does on
 * resuming is ownership-sensitive whether or not it writes state.json: it disposes of corrupt
 * lines and quarantines rejected batches the new owner will dispose of too, advances a site's
 * cursor, and builds that site's next request. So the check runs on resuming from each await (the
 * probe in a lane's pass, the POST in `laneDrain`), before any of those — in every lane, since the
 * lanes share one process and one `state.json`. What remains is the synchronous work after a check: no
 * await, local file operations only, but a new owner can still claim state.json inside it — see
 * the exit path in `flusherMain` for what that window can and cannot cost. */
class LostOwnership extends Error {}

function assertOwner(spool, state) {
  let on;
  try { on = JSON.parse(fs.readFileSync(statePath(spool), 'utf8')); } catch (e) { return; }   // unreadable: this process is as entitled as any other
  if (!on || !on.owner_pid) return;
  if (on.owner_pid === state.owner_pid && on.owner_started_at === state.owner_started_at) return;
  throw new LostOwnership(`state.json names pid ${on.owner_pid} started ${on.owner_started_at}`);
}

function saveState(spool, state, opts) {
  assertOwner(spool, state);
  if (!atomicWrite(statePath(spool), JSON.stringify(state), opts)) return false;
  FOLDED_UNSAVED.c = Object.create(null); FOLDED_UNSAVED.p = Object.create(null); FOLDED_UNSAVED.s = Object.create(null);
  return true;
}

/* Field 22 of /proc/<pid>/stat — the process's start, in clock ticks since boot — or null where there is no /proc
 * or no such process. The kernel's own counter, so a wall-clock step moves it not at all.
 * `comm`, field 2, is in parentheses and may itself hold spaces and parentheses, so the fields are split after
 * the LAST `)`: what follows is field 3 on, which puts field 22 at index 19. The one parser of it, used by the
 * flusher for its own lock and by the installer to recognise that flusher (`install.js`'s `lockHolder`). */
function procStartTicks(pid) {
  let stat;
  try { stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); } catch (e) { return null; }
  const close = stat.lastIndexOf(')');
  if (close < 0) return null;
  const v = Number(stat.slice(close + 2).split(' ')[19]);
  return Number.isSafeInteger(v) && v >= 0 ? v : null;
}

/* THE KEY OF `flusher.lock` THAT SAYS WHICH BUILD THE HOLDER RUNS: the instant this process BEGAN, on
 * the wall clock, which is before node read this file. `started_at` is taken after the read, so a flusher that read
 * the previous artifact a moment before an install replaced it writes a `started_at` after the install and would
 * read as running the new build. The installer reads the key's name from here, so an artifact that exports none is one
 * whose flusher does not write it (`install.js`'s `holderRuns`). */
const LOCK_BEGAN_AT_KEY = 'began_at';

/* § 2.3 — take `lock` by exclusive create, atomic on both platforms; false when another process has it or it cannot be
 * created. The loser of the create reads the file: a mtime newer than K.LOCK_STALE_MS means it is held; an older one is
 * unlinked ONLY IF the mtime read is still the one on disk, and the create is retried exactly once. It takes a flusher's
 * `flusher.lock` and a hook's `START_CLAIM`.
 *
 * One the disk has no room for stays and ages like any other: its mtime holds the next start off. */
function takeLock(lock, body) {
  const tryCreate = () => {
    try { createLock(lock, body, true); return true; } catch (e) { return false; }
  };
  if (tryCreate()) return true;
  let st;
  try { st = fs.statSync(lock); } catch (e) { return tryCreate(); }
  if (now() - st.mtimeMs < K.LOCK_STALE_MS) return false;
  try {
    const again = fs.statSync(lock);
    if (again.mtimeMs !== st.mtimeMs) return false;   // it moved under us: a live owner
    fs.unlinkSync(lock);
  } catch (e) { return false; }
  return tryCreate();
}

/* Take `flusher.lock` for this process. False is an immediate exit 0. */
function acquireLock(spool, state) {
  // On Linux the lock also carries this process's own start ticks, an identity no wall-clock step can move; the
  // installer compares it with the pid's live /proc entry to tell this flusher from a reused pid. `process.uptime()`
  // counts from the process's own start, before node reads the script: measured on Linux by the order of the
  // execve, the instant and the script's open; on every OS install.selftest.py's held-read case reds if it is not.
  const ticks = process.platform === 'linux' ? procStartTicks(process.pid) : null;
  const body = JSON.stringify({ pid: process.pid, started_at: state.owner_started_at, ...(ticks === null ? {} : { start_ticks: ticks }),
    [LOCK_BEGAN_AT_KEY]: rfc3339(Math.floor(now() - process.uptime() * 1000)) });
  ensureDir(spool);
  return takeLock(path.join(spool, 'flusher.lock'), body);
}

/* § 2.3 — the lock's mtime is the liveness every hook reads, so it is renewed at the start of
 * every pass AND immediately before every request the pass awaits: the health probe and each
 * batch POST, the 413 retry included. Once per pass is not enough — one pass on a slow ingest
 * awaits several requests of up to K.REQUEST_MS each, so a LIVE flusher's lock would age past
 * K.LOCK_STALE_MS and a hook would start a second flusher. Renewed here, a live lock ages
 * between touches by at most one request plus one K.FLUSH_MS sleep plus the pass's local work,
 * which is the bound § 2.3's 90 s derivation rests on. Ownership is re-checked FIRST, so an
 * ex-owner never freshens a lock that is no longer its own. */
function renewLock(spool, state) {
  assertOwner(spool, state);
  try { const t = new Date(now()); fs.utimesSync(path.join(spool, 'flusher.lock'), t, t); } catch (e) { /* removed under us; ownership still governs */ }
}

/* Release the lock ONLY while it still names this process. An exiting ex-owner that unlinked
 * unconditionally would delete the NEW owner's lock, and the next hook to fire would start a third
 * flusher. Read-then-unlink is not atomic, and does not need to be: § 2.3's acquire rule replaces
 * a lock only once it is K.LOCK_STALE_MS old, which a lock renewed by its live owner is not. */
function releaseLock(spool, state) {
  const lock = path.join(spool, 'flusher.lock');
  try {
    const held = JSON.parse(fs.readFileSync(lock, 'utf8'));
    if (held && held.pid === process.pid && held.started_at === state.owner_started_at) fs.unlinkSync(lock);
  } catch (e) { /* absent or unreadable: nothing of ours to release */ }
}

/* ── The counter sink fold (§ 11.1) ──────────────────────────────────────────────────────────
 * Read each bucket up to the LAST COMPLETE LINE, add the deltas to the totals in state.json,
 * and record the byte offset per bucket so the same line is never folded twice. AT-16's second
 * RED is exactly the omission of that offset: the totals double on the next pass. */
function foldCounterSink(spool, state) {
  const dir = path.join(spool, 'counters');
  for (const f of listBuckets(dir)) {
    const b = f.slice(0, 10);
    const from = state.counter_offsets[b] || 0;
    let read;
    try { read = readCompleteLines(path.join(dir, f), from); } catch (e) { continue; }
    if (read.end <= from) continue;
    for (const line of read.lines) {
      if (!line) continue;
      let r; try { r = JSON.parse(line); } catch (e) { continue; }
      for (const [k, v] of Object.entries(r.c || {})) if (typeof v === 'number') state.counters[k] = (state.counters[k] || 0) + v;
      /* `s`, the per-site deltas (§ 11.1), into that site's entry. A name the config no
       * longer carries has no entry — rule 4 dropped it at start — and its deltas go with it. */
      for (const [name, deltas] of Object.entries(isPlain(r.s) ? r.s : {})) {
        const e = Object.prototype.hasOwnProperty.call(state.sites, name) ? state.sites[name] : null;
        if (!e || !isPlain(deltas)) continue;
        for (const [k, v] of Object.entries(deltas)) if (typeof v === 'number') e.counters[k] = (e.counters[k] || 0) + v;
      }
      for (const [k, v] of Object.entries(r.k || {})) {
        if (!state.predicates[k]) state.predicates[k] = { true: 0, false: 0 };
        state.predicates[k].true += (v && v.true) || 0;
        state.predicates[k].false += (v && v.false) || 0;
      }
      if (r.p === 'hook' && r.t && (!state.last_hook_at || r.t > state.last_hook_at)) state.last_hook_at = r.t;
    }
    state.counter_offsets[b] = read.end;
  }
}

/* THE BUCKET-DELETION PRECONDITION, one rule for all four trees (§ 11.1): a bucket may be
 * deleted only when now >= bucket_end + 5 s grace. A counter or index bucket also waits until it has been
 * folded (`reapOldBuckets`). A spool bucket waits for no delivery: `enforceSpoolBounds` drops it by age or by
 * size, delivered or not, and counts what each site had not received. 5 s is 20x the P-5 hook budget, and it covers
 * the residual the write-time bucket derivation cannot: a process descheduled BETWEEN deriving
 * the name and the writeSync. Without both halves, AT-16's exact-equality GREEN would flake
 * under a real hour roll roughly once per hour per busy seat and be read as test flakiness
 * rather than as the lost-counter defect it is. */
function deletableBucket(bucket, atMs) { return atMs >= bucketEndMs(bucket) + K.BUCKET_GRACE_MS; }

function reapOldBuckets(spool, state, atMs) {
  const cdir = path.join(spool, 'counters');
  for (const f of listBuckets(cdir)) {
    const b = f.slice(0, 10);
    if (!deletableBucket(b, atMs)) continue;
    let size = 0; try { size = fs.statSync(path.join(cdir, f)).size; } catch (e) { continue; }
    if ((state.counter_offsets[b] || 0) < size) continue;      // not fully folded
    try { fs.unlinkSync(path.join(cdir, f)); delete state.counter_offsets[b]; } catch (e) { /* next pass */ }
  }
  const idir = indexDir(spool);
  let snapBucket = null;
  try { snapBucket = JSON.parse(fs.readFileSync(path.join(idir, 'snapshot.json'), 'utf8')).bucket; } catch (e) { snapBucket = null; }
  if (snapBucket) {
    for (const f of listBuckets(idir)) {
      const b = f.slice(0, 10);
      if (b < snapBucket && deletableBucket(b, atMs)) { try { fs.unlinkSync(path.join(idir, f)); } catch (e) { /* next pass */ } }
    }
  }
  const ldir = path.join(spool, 'log');
  try {
    for (const f of fs.readdirSync(ldir)) {
      const m = /^(\d{8})\.log$/.exec(f);
      if (!m) continue;
      const end = Date.UTC(+m[1].slice(0, 4), +m[1].slice(4, 6) - 1, +m[1].slice(6, 8)) + 86400000;
      if (atMs > end + K.LOG_RETAIN_DAYS * 86400000) { try { fs.unlinkSync(path.join(ldir, f)); } catch (e) { /* next pass */ } }
    }
  } catch (e) { /* no log dir yet */ }
  const sdir = path.join(spool, 'sample');
  try {
    for (const f of fs.readdirSync(sdir)) {
      const p = path.join(sdir, f);
      try { if (atMs - fs.statSync(p).mtimeMs > K.SAMPLE_TTL_MS) fs.unlinkSync(p); } catch (e) { /* next pass */ }
    }
  } catch (e) { /* no sample dir yet */ }
}

/* § 11.3 — both bounds are evaluated on every pass. Drop-oldest, one whole hour bucket at a
 * time: the dashboard's value is CURRENT state, and a week-old queued event has no consumer
 * left, while dropping newest would discard exactly the events that still matter. */
function enforceSpoolBounds(spool, state, atMs, sites, cfg) {
  /* PER SITE: a dropped bucket counts its lines past EACH site's cursor on that site,
   * through the one entry predicate (an entry marked for reset is read with its kept cursors), and every
   * site's cursor for it goes with it. The bounds themselves are the seat's and wait for no lagging site
   * (§ 11.3); no site's persisted request is read or touched, because it carries its own bytes. */
  const drop = (f) => {
    const b = f.slice(0, 10);
    if (!dropSpoolBucket(spool, f, bucketCursors(state, sites, cfg, b))) return;
    for (const e of Object.values(state.sites)) delete e.cursors[b];
    delete state.disposed[b];
  };
  for (const f of listBuckets(spool)) {
    const b = f.slice(0, 10);
    if (atMs - bucketEndMs(b) > K.RESIDENCY_MS && deletableBucket(b, atMs)) drop(f);
  }
  let guard = 0;
  while (spoolBytes(spool) > K.SPOOL_BYTES && guard++ < 64) {
    const buckets = listBuckets(spool);
    const oldest = buckets[0];
    if (!oldest || !deletableBucket(oldest.slice(0, 10), atMs)) { count('spool_overflow_deferred'); break; }
    drop(oldest);
  }
}

/* Read pending spool lines from ONE SITE'S cursor forward. A trailing partial line (no final LF) is a
 * write in progress and is NOT consumed — it is picked up next pass (§ 11.4).
 *
 * § 3.1 rule 1's ONE SKIPPED CLASS: a `reporter.heartbeat` line in the spool (only a build that reports `0.1.0` writes one), whose
 * `config_fingerprint` is not this site's own, is one site's liveness statement and was never owed to any
 * other site. It is returned as a `pass` item — its cursor advances past it, it consumes no `seq`, and
 * nothing counts it, because nothing was lost. The site whose fingerprint it carries delivers it. */
function collectPending(spool, entry, siteName, fingerprint, limit) {
  const items = [];
  const buckets = listBuckets(spool);
  for (const f of buckets) {
    const b = f.slice(0, 10);
    const from = entry.cursors[b] || 0;
    let read, size = 0;
    // A bucket this site already has every line of is nothing it can lose, readable or not: the size is
    // read before the open, so an unreadable bucket counts only on the sites that had not received it.
    try { size = fs.statSync(path.join(spool, f)).size; if (size <= from) continue; } catch (e) { /* the open below says why */ }
    try { read = readCompleteLines(path.join(spool, f), from); } catch (e) {
      /* § 11.4 — an entire bucket unreadable: record it, skip it, continue. Counted into this site's
       * spool_dropped_events (an ESTIMATE that says so) and NOT into spool_corrupt_lines,
       * which counts LINES the flusher read and could not use — one loss, one counter.
       * THE CURSOR IS ADVANCED PAST IT IMMEDIATELY. Nothing here is deliverable, so the
       * disposal is committed now rather than on a delivery that can never happen — otherwise
       * every retry pass of an outage re-counts the same loss. */
      quarantine(spool, 'corrupt', JSON.stringify({ at: rfc3339(now()), unreadable_bucket: f }));
      count('spool_dropped_events', Math.max(1, Math.round((size || 512) / 512)), siteName);
      entry.cursors[b] = Number.MAX_SAFE_INTEGER;
      continue;
    }
    for (const { bytes: raw, start, end } of read.walk()) {
      if (!raw.length) continue;
      const line = raw.toString('utf8');
      if (raw.length > K.EVENT_CAP) {
        items.push({ skip: true, raw: line, bucket: b, start, endOffset: end }); continue;
      }
      let rec;
      try { rec = JSON.parse(line); } catch (e) {
        // ONE TORN LINE NEVER POISONS A BATCH and never wedges the queue: bounded to the line,
        // counted, quarantined for inspection — never "abort the batch", which would let one
        // bad byte stop a seat's telemetry indefinitely. The counting happens when a request
        // that spans it is BUILT (`disposeSkips`), not here, and once per seat by the disposal mark:
        // collectPending runs again on every build of every site, and `spool_corrupt_lines` is a
        // number the floor RENDERS beside a `lossy` badge.
        items.push({ skip: true, raw: line, bucket: b, start, endOffset: end }); continue;
      }
      if (!rec || typeof rec !== 'object' || !rec.e || typeof rec.e !== 'object' || !rec.e.kind) {
        items.push({ skip: true, raw: line, bucket: b, start, endOffset: end }); continue;
      }
      if (rec.e.kind === 'reporter.heartbeat' && !(rec.e.data && rec.e.data.config_fingerprint === fingerprint)) {
        items.push({ pass: true, bucket: b, endOffset: end }); continue;
      }
      items.push({ v: rec.v || SCHEMA_VERSION, t: rec.t, e: rec.e, bucket: b, endOffset: end });
      if (items.length >= limit) return items;
    }
  }
  return items;
}

/* Quarantine and count every unusable line in items[0..upTo] ONCE FOR THE SEAT (§ 11.4):
 * `state.disposed[bucket]` is the offset up to which a bucket's unusable lines have been disposed of, by
 * whichever site's lane reached them first, and a lane disposes only of lines that start past it. Every
 * lane walks a bucket in order, so the mark only grows. Called when the lines' disposal is COMMITTED — at
 * the cursor with nothing undelivered before them, or inside a request being built and persisted. */
function disposeSkips(spool, state, items, upTo) {
  for (let i = 0; i <= upTo && i < items.length; i++) {
    const it = items[i];
    if (!it.skip || it.disposed) continue;
    it.disposed = true;
    if (it.start < (state.disposed[it.bucket] || 0)) continue;
    state.disposed[it.bucket] = it.endOffset;
    quarantine(spool, 'corrupt', it.raw);
    count('spool_corrupt_lines');
  }
}

/* The cursor advance items[0..upTo] earn: every bucket they touch, at its consumed offset. */
function advanceOf(items, upTo) {
  const adv = {};
  for (let i = 0; i <= upTo && i < items.length; i++) {
    const it = items[i];
    adv[it.bucket] = Math.max(adv[it.bucket] || 0, it.endOffset);
  }
  return adv;
}

/* Apply an advance map to a site's cursors — for buckets STILL ON DISK: a bucket dropped while a request
 * spanning it was out earns no cursor entry, because there is nothing left for the cursor to describe. */
function applyAdvance(spool, entry, adv) {
  const onDisk = new Set(listBuckets(spool).map((f) => f.slice(0, 10)));
  for (const [b, off] of Object.entries(adv)) if (onDisk.has(b)) entry.cursors[b] = Math.max(entry.cursors[b] || 0, off);
}

/* The quarantine files (§ 11.1): `corrupt.jsonl` is the seat's — a line is disposed of once — and the
 * rejected-batch file is ONE PER SITE, each under its own cap, so one site's poison stream evicts nothing
 * of another's. A capped write is counted on the site whose file refused it. */
function quarantine(spool, which, line, siteName) {
  const file = path.join(spool, 'quarantine', which === 'corrupt' ? 'corrupt.jsonl' : `rejected.${siteName}.jsonl`);
  const cap = which === 'corrupt' ? K.Q_CORRUPT_CAP : K.Q_REJECTED_CAP;
  if (!appendCapped(file, redactSecrets(line), cap, 'quarantine')) {
    if (which === 'corrupt') count('quarantine_corrupt_dropped');
    else count('quarantine_rejected_dropped', 1, siteName);
  }
}

/* The batch envelope's fixed members, IN ONE FIXED KEY ORDER, so a single-site seat's envelope stays
 * byte-equal but for the members that differ per batch or per build (§ 3.1, AT-28 Case F). */
const platformName = () => (['linux', 'win32', 'darwin'].includes(process.platform) ? process.platform : 'other');
function envelopeOf(r, sentAt) {
  return {
    schema_version: r.schema_version, batch_id: r.batch_id,
    ...seatIdentity(r),
    reporter_version: r.reporter_version,
    // `other` is the unknown member for any process.platform outside the three (§ 4.2).
    reporter_platform: r.reporter_platform,
    runtime_version: r.runtime_version,
    seq_epoch: r.seq_epoch, sent_at: sentAt, events: r.events,
  };
}
/* THE BODY OF ONE ATTEMPT (§ 3.1): the persisted request, with `sent_at` stamped at the send and nothing
 * else varying. `events` is a parsed JSON value, so `JSON.stringify` reproduces its bytes on every attempt
 * and after every restart. `sent_at` is a transport stamp the server measures `clock_skew_ms` from (§ 10.1):
 * resent verbatim after a 120 s backoff it would badge every seat that ever retried. */
const composeBody = (r) => JSON.stringify(envelopeOf(r, rfc3339(now())));

/* BUILD ONE REQUEST for a site (§ 3.1, *One request per site*), from contiguous same-`v` items: the
 * heartbeat, when one is given, at item 0 under `seq = next_seq`, the spooled events behind it in spool
 * order, every `seq` and `event_id` fixed here and never again. The flusher groups contiguous same-`v`
 * runs so a reporter upgraded mid-spool drains cleanly — old lines go out under the old version, which the
 * ingest still accepts inside its N/N-1 window (§ 11.2).
 *
 * THE BUDGET IS THE INGEST'S UNIT: UTF-8 bytes of the whole body, envelope included
 * (`BodyReader::MAX_BYTES` against `strlen`) — `K.BATCH_BYTES` less the serialized envelope, spent in
 * `Buffer.byteLength(JSON.stringify(ev)) + 1` per event. Summing `.length` would count UTF-16 code units of
 * the events alone, so a batch of non-ASCII text, or a full one plus its envelope, could draw the `413`
 * the cap exists to rule out. Returns `{ request, lastIdx }`, `request` null when nothing was built. */
function buildBatch(cfg, entry, items, maxEvents, heartbeat, atMs) {
  const events = [];
  let used = heartbeat ? heartbeat.schema_version : null, lastIdx = -1;
  const base = {
    schema_version: null, batch_id: ulid(atMs), ...seatIdentity(cfg),
    reporter_version: REPORTER_VERSION, reporter_platform: platformName(), runtime_version: process.version,
    seq_epoch: entry.seq_epoch,
  };
  const envelopeBytes = bytes(JSON.stringify(envelopeOf(Object.assign({}, base, { schema_version: SCHEMA_VERSION, events: [] }), rfc3339(atMs))));
  let size = envelopeBytes;
  const take = (ev) => {
    const cost = bytes(JSON.stringify(ev)) + 1;
    if (events.length && (events.length >= maxEvents || size + cost > K.BATCH_BYTES)) return false;
    events.push(ev); size += cost; return true;
  };
  if (heartbeat) {
    take({ event_id: heartbeat.event_id, schema_version: heartbeat.schema_version, kind: heartbeat.kind,
      event_time: heartbeat.event_time, seq: entry.next_seq, ...seatIdentity(heartbeat),
      session_id: null, data: heartbeat.data });
  }
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.skip || it.pass) { lastIdx = i; continue; }
    if (used === null) used = it.v;
    if (it.v !== used) break;
    const ev = {
      event_id: it.e.event_id, schema_version: it.v, kind: it.e.kind, event_time: it.e.event_time,
      seq: entry.next_seq + events.length,
      ...seatIdentity(it.e), session_id: it.e.session_id === undefined ? null : it.e.session_id,
      data: it.e.data,
    };
    if (it.e.oversize) ev.oversize = true;
    if (!take(ev)) break;
    lastIdx = i;
  }
  if (!events.length) return { request: null, lastIdx };
  const request = Object.assign(base, {
    schema_version: used, events, first_seq: entry.next_seq, count: events.length,
    advance: advanceOf(items, lastIdx), heartbeat_event_id: heartbeat ? heartbeat.event_id : null,
    built_at: atMs, attempts: 0,
  });
  return { request, lastIdx };
}

/* ── Transport (§ 3.5) — WAN, ALWAYS ─────────────────────────────────────────────────────────
 * The Mezzanine server runs on a physically separate host from every agent seat:
 * no loopback mode, no unix socket, no "it's local so a retry is cheap".
 *
 * CERTIFICATE VERIFICATION IS ALWAYS ON. There is no `rejectUnauthorized: false` in this file,
 * no read of NODE_TLS_REJECT_UNAUTHORIZED and no `checkServerIdentity` override — a sandbox host
 * with a private CA is supported by config.ca_file, which is passed as the TLS `ca` option with
 * verification intact. `ca` REPLACES the default trust store: a seat with `ca_file` set trusts
 * only the certificates in that file, and a `ca_file` that is not an absolute path or that it cannot
 * read is a config error that sends nothing — never a fallback to the default store (`readCaFile`).
 * Loosening verification to make a sandbox work is the classic constraint-weakening fix, and it
 * ships to production seats. `selftest` and the acceptance suite both lint for it. */
/* ONE KEEP-ALIVE AGENT PER SITE, created on that site's first request: a kept-alive socket
 * is a connection to one server, and a lane holds at most one request in flight. */
const getAgent = (site) => (site.agent || (site.agent = new (lazy('https').Agent)({ keepAlive: true, maxSockets: 2 })));

/* THE ONE OUTBOUND REQUEST PRIMITIVE. Every request this process makes to the ingest
 * goes through here — the batch POST (`postBatch`) and the health probe (`refreshHealth`), which the
 * flusher, the one-shot `selftest` and the installer's `health` check all run — so a probe takes the
 * route and the deadlines a batch does, and on a seat whose egress requires `proxy_url` it measures the
 * path the sender uses.
 *
 * What it owns, so no caller restates it (§ 3.5):
 *   - ROUTE: the site's `proxy_url` set ⇒ an HTTP CONNECT tunnel to the ingest host through that proxy;
 *     null ⇒ direct, on the site's keep-alive agent. The site's `proxy_url` ONLY — HTTP(S)_PROXY
 *     environment variables are IGNORED, § 3.4 rule 1: no transport decision from ambient environment.
 *     A `proxy_url` with userinfo sends it on the CONNECT as `Proxy-Authorization: Basic`
 *     (`proxyAuthorization`, a registered secret); an `https://` proxy's own TLS session verifies against
 *     `ca_file` as the ingest's does; and a CONNECT answered `407` ends the request with `proxyRefused`
 *     set — a refusal of the config's credential, which no retry can change.
 *   - TLS: `https://` ingest only, verification on, `ca_file` as the TLS `ca` option, which replaces
 *     the default trust store (the seat trusts only that file). It is read per request, and one that
 *     is not an absolute path, or cannot be read, ends the request as `invalid` before any socket
 *     opens, naming the rule or the path and the errno. The host name is verified on both
 *     routes; SNI carries it only when it is a name (RFC 6066 forbids an IP literal there, and Node
 *     warns, DEP0123, that it will stop honouring one).
 *   - THE CONNECT DEADLINE, K.CONNECT_MS, from the start of the request to a verified TLS session
 *     with the ingest: DNS, the TCP connect, the proxy's CONNECT answer and the handshake all spend
 *     it. A kept-alive socket arrives verified and spends none. A proxy that accepts TCP and never
 *     answers CONNECT therefore costs the flush loop K.CONNECT_MS, not K.REQUEST_MS.
 *   - THE TOTAL DEADLINE, K.REQUEST_MS, from the start of the request to the end of the response.
 *
 * It always RESOLVES, never rejects, with what it observed: `status`/`headers`/`body` for an answer
 * (`body` is set only once the response ended), `error` otherwise, `deadline` ('connect' | 'request')
 * when a deadline ended it, `invalid` when the config named no request to make or one the seat must not
 * send (a `ca_file` that is not an absolute path or cannot be read), and the two stages a
 * caller needs to tell a refused certificate from nothing learned: `tcp` (a connection to the ingest
 * — through a proxy, the CONNECT answered 200) and `secured` (the TLS handshake with it completed). */
function ingestRequest(site, { method, path: pathOf, headers, body }) {
  return new Promise((resolve) => {
    const out = { status: null, headers: null, body: null, error: null, deadline: null, invalid: null, tcp: false, secured: false, proxyRefused: false };
    let settled = false, connectTimer = null, requestTimer = null;
    const live = [];   // every request and socket this call opened, destroyed when a deadline ends it
    const done = (error) => {
      if (settled) return;
      settled = true; clearTimeout(connectTimer); clearTimeout(requestTimer);
      if (error) out.error = error;
      resolve(out);
    };
    let url;
    try { url = new URL(site.ingest_url); } catch (e) { out.invalid = 'bad ingest_url'; done(out.invalid); return; }
    if (url.protocol !== 'https:') { out.invalid = 'ingest_url is not https'; done(out.invalid); return; }
    const { ca, error: caError } = readCaFile(site);
    if (caError) { out.invalid = caError; done(out.invalid); return; }

    const endByDeadline = (which, error) => {
      if (settled) return;
      out.deadline = which; done(error);
      for (const x of live) { try { x.destroy(); } catch (e) { /* already gone */ } }
    };
    requestTimer = setTimeout(() => endByDeadline('request', 'timeout'), K.REQUEST_MS);
    connectTimer = setTimeout(() => endByDeadline('connect', 'connect deadline'), K.CONNECT_MS);
    const established = () => { out.tcp = true; out.secured = true; clearTimeout(connectTimer); };

    const port = Number(url.port || 443);
    const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname) || url.hostname.includes(':');
    const opts = {
      host: url.hostname, port, path: pathOf(url), method,
      headers: Object.assign({ Authorization: `Bearer ${site.token}` }, headers), agent: getAgent(site),
    };
    if (!isIp) opts.servername = url.hostname;
    if (ca) opts.ca = ca;

    const send = () => {
      const req = lazy('https').request(opts, (res) => {
        out.status = res.statusCode; out.headers = res.headers;
        const chunks = [];
        res.on('data', (c) => { if (chunks.length < 64) chunks.push(c); });
        res.on('end', () => { out.body = Buffer.concat(chunks); done(null); });
      });
      live.push(req);
      // A kept-alive socket, or the tunnel's socket below, arrives already connected and verified;
      // a fresh direct one reports each stage.
      req.on('socket', (sock) => {
        if (!sock.connecting) { established(); return; }
        sock.once('connect', () => { out.tcp = true; });
        sock.once('secureConnect', established);
      });
      req.on('error', (e) => done(String(e && e.code || e && e.message)));
      req.end(body);
    };

    if (!site.proxy_url) { send(); return; }
    let connect;
    try {
      const u = new URL(site.proxy_url);
      const tlsProxy = u.protocol === 'https:';
      const connectHeaders = { Host: `${url.hostname}:${port}` };
      const auth = proxyAuthorization(u);
      if (auth) connectHeaders['Proxy-Authorization'] = auth;
      const connectOpts = {
        host: u.hostname, port: u.port || (tlsProxy ? 443 : 80),
        method: 'CONNECT', path: `${url.hostname}:${port}`, headers: connectHeaders, agent: false,
      };
      // An `https://` proxy's own TLS session trusts what the ingest's does: `ca_file` replaces the
      // default store for every certificate this seat verifies.
      if (tlsProxy && ca) connectOpts.ca = ca;
      connect = lazy(tlsProxy ? 'https' : 'http').request(connectOpts);
    } catch (e) { done(`proxy: ${e && e.message}`); return; }
    live.push(connect);
    connect.on('error', (e) => done(`proxy: ${e && e.message}`));
    connect.on('connect', (res, tunnel) => {
      live.push(tunnel);
      tunnel.on('error', (e) => done(String(e && e.code || e && e.message)));
      if (settled) { tunnel.destroy(); return; }
      if (res.statusCode === 407) {
        out.proxyRefused = true; tunnel.destroy();
        done("proxy: proxy CONNECT 407 — the proxy refused proxy_url's credential (or it carries none)");
        return;
      }
      if (res.statusCode !== 200) { tunnel.destroy(); done(`proxy: proxy CONNECT ${res.statusCode}`); return; }
      out.tcp = true;
      const tlsOpts = { socket: tunnel, host: url.hostname };
      if (!isIp) tlsOpts.servername = url.hostname;
      if (ca) tlsOpts.ca = ca;
      const secure = lazy('tls').connect(tlsOpts);
      live.push(secure);
      secure.on('error', (e) => done(String(e && e.code || e && e.message)));
      secure.once('secureConnect', () => {
        if (settled) return;
        established();
        // NO AGENT, NOT `agent: false`: Node answers `agent: false` with a fresh Agent, which ignores
        // `createConnection` and dials the ingest direct — the tunnel then carries nothing.
        delete opts.agent; opts.createConnection = () => secure;
        send();
      });
    });
    connect.end();
  });
}

function postBatch(site, body) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8' };
  let payload = Buffer.from(body, 'utf8');
  if (payload.length > K.GZIP_MIN) {
    try { payload = lazy('zlib').gzipSync(payload); headers['Content-Encoding'] = 'gzip'; } catch (e) { payload = Buffer.from(body, 'utf8'); }
  }
  headers['Content-Length'] = String(payload.length);
  return ingestRequest(site, { method: 'POST', path: (u) => u.pathname + u.search, headers, body: payload }).then((r) => {
    // A request the config forbids — an ingest_url that is not an https:// URL or does not parse, a `ca_file` that
    // is not absolute or cannot be read — is `refused`: config_invalid, keep spooling, send nothing (§ 3.5). Never
    // `permanent`: that quarantines the batch, and a config typo would cost the events it holds.
    if (r.invalid) return { kind: 'refused', status: 0, error: r.invalid };
    // The proxy refused `proxy_url`'s credential: a config failure, so the lane stops (`authStop`), never
    // the retry ladder, which would resend it forever.
    if (r.proxyRefused) return { kind: 'proxy_auth', status: 407, error: r.error };
    // A deadline, a connect/DNS/TLS failure, a proxy that refused or never answered, or an answer
    // cut off before its end: all transient by nature (§ 11.5).
    if (r.error) return { kind: 'retryable', status: 0, error: r.error };
    return classify(r.status, r.headers, r.body.toString('utf8').slice(0, 4096));
  });
}

/* § 11.5's ONE STATUS-AND-BODY TABLE, and its one implementation: the lane's disposal, the
 * auth stop and the poison pill all read this verdict and none re-reads a status. It keys on the BODY
 * because a status alone does not say who answered: the ingest's routes take no route middleware, so every
 * `4xx` refusal the ingest makes carries one of `Refusal.php`'s codes, and one without came from a proxy, a
 * WAF or a host in front of it, which judged neither the bytes nor the credential.
 *   ok          a `202` whose body carries numeric `accepted` and `duplicates` — the one answer the ingest
 *               gives (`Acceptance.php`); a `200`, or a `202` without that body, is a front end's
 *   too_large   `413`, on its status, whoever answered: a path's own body limit is about size too
 *   permanent   `400` malformed_body|unsupported_schema_version, `415` unsupported_media_type,
 *               `422` invalid_batch|invalid_event — the bytes are refused
 *   auth        `401` unauthenticated, `403` identity_mismatch — the credential is refused (the auth stop)
 *   retryable   everything else: `408`, `429` (with its `Retry-After`), any `5xx`, a status the table does
 *               not list, and a listed status whose body is not the ingest's. `foreign` marks an answer
 *               something other than the ingest gave — the lane surfaces its body — so a mistyped
 *               path's backlog is retried and not quarantined. */
const INGEST_REFUSALS = {
  400: ['malformed_body', 'unsupported_schema_version'], 415: ['unsupported_media_type'],
  422: ['invalid_batch', 'invalid_event'],
};
const INGEST_AUTH = { 401: 'unauthenticated', 403: 'identity_mismatch' };
function classify(status, headers, text) {
  let parsed = null; try { parsed = JSON.parse(text); } catch (e) { parsed = null; }
  const code = isPlain(parsed) && typeof parsed.error === 'string' ? parsed.error : null;
  if (status === 202 && isPlain(parsed) && typeof parsed.accepted === 'number' && typeof parsed.duplicates === 'number') {
    return { kind: 'ok', status, body: parsed, text };
  }
  if (status === 413) return { kind: 'too_large', status, body: parsed, text };
  if (INGEST_REFUSALS[status] && INGEST_REFUSALS[status].includes(code)) return { kind: 'permanent', status, body: parsed, text };
  if (INGEST_AUTH[status] && INGEST_AUTH[status] === code) return { kind: 'auth', status, body: parsed, text };
  if (status === 429) {
    let after = isPlain(parsed) && typeof parsed.retry_after_s === 'number' ? parsed.retry_after_s : null;
    if (after === null && headers && headers['retry-after']) { const n = Number(headers['retry-after']); if (Number.isFinite(n)) after = n; }
    // A server's explicit instruction outranks the ladder; the clamp stops a bad header
    // parking a seat for hours.
    return { kind: 'retryable', status, retry_after_s: after === null ? null : Math.min(K.RETRY_AFTER_CAP_S, Math.max(0, after)), body: parsed, text };
  }
  if (status === 408 || status >= 500) return { kind: 'retryable', status, body: parsed, text };
  return { kind: 'retryable', status, foreign: true, body: parsed, text };
}

/* A TIMING-ONLY TEST SEAM, beside FLEET_REPORTER_NOW_MS and as inert (AT-33): the instant a
 * one-pass flusher takes as its OWN START for § 8.3's restart reap, so the suite can drive the pass of a
 * flusher that was already running when the calls it holds were opened. It can only move the start EARLIER
 * (it narrows the reap and never widens it), and gates nothing else. */
function flusherStartSeam(atStart) {
  const v = process.env.FLEET_REPORTER_FLUSHER_START_MS;
  const n = v === undefined || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? Math.min(n, atStart) : atStart;
}

/* When the machine last started, on the seat's clock: `os.uptime()` is in seconds. FLEET_REPORTER_BOOT_MS is a
 * TIMING-ONLY TEST SEAM, as inert as the one above: a trace on a pinned clock has no relation to the test
 * machine's own uptime, so the suite names the instant itself. The reap that reads it is bounded by the
 * flusher's start, so no value of it closes a call opened after that. */
function machineStartMs() {
  const v = process.env.FLEET_REPORTER_BOOT_MS;
  const n = v === undefined || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? n : now() - os.uptime() * 1000;
}

/* A TIMING-ONLY TEST SEAM, beside FLEET_REPORTER_NOW_MS and as inert (AT-28 Cases B and M): it lowers the
 * ladder's cap so a lane in backoff attempts on every pass, and gates nothing else. */
const BACKOFF_CAP_MS = (() => {
  const v = process.env.FLEET_REPORTER_BACKOFF_MAX_MS;
  const n = v === undefined || v === '' ? NaN : Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, K.BACKOFF_MAX_MS) : K.BACKOFF_MAX_MS;
})();
function backoffDelay(attempt) {
  const computed = Math.min(BACKOFF_CAP_MS, K.BACKOFF_BASE_MS * Math.pow(2, Math.max(0, attempt - 1)));
  // FULL jitter, uniform in [0, computed]: it stops N seats re-synchronising into a thundering
  // herd after a server restart.
  return Math.floor(Math.random() * computed);
}

/* ── The heartbeat (§ 6.14) ──────────────────────────────────────────────────────────────────
 * THE EVENT THAT MAKES REPORTER SILENCE A STATE RATHER THAN AN APPEARANCE. § 3.4's incident
 * cost 30 days not because a predicate was wrong — predicates break routinely — but because a
 * dark consumer and a healthy one were indistinguishable from outside. Liveness is asserted
 * continuously by the producer, so silence becomes a positive observation the server alarms on.
 *
 * THE ONE THING IT MAY NEVER DO IS FAIL ON THE SEATS THAT NEED IT. That is what the counters
 * reduction rule below is for: a DEGRADED seat is exactly the seat where many counters are
 * non-zero at once, so without a bound the mechanism that makes a broken seat visible would be
 * the first thing to break on a broken seat — a 422, a rejected 200-event batch, a permanent
 * quarantine, and the liveness backstop dying at the moment the seat becomes interesting. */
function buildCounters(all) {
  const ordered = [];
  for (const k of ALWAYS_COUNTERS) ordered.push([k, all[k] || 0]);
  const rest = Object.entries(all).filter(([k, v]) => !ALWAYS_COUNTERS.includes(k) && v);
  // Descending value keeps the loudest signals; name-ascending makes the output identical for
  // identical input, so a fixture can assert the exact serialization.
  rest.sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  for (const e of rest) ordered.push(e);
  const out = {};
  let i = 0;
  for (; i < ordered.length; i++) {
    const [k, v] = ordered[i];
    out[k] = v;
    if (JSON.stringify(out).length > K.COUNTERS_CAP) { delete out[k]; break; }
  }
  return { counters: out, counters_omitted: ordered.length - i };
}

/* THE BADGE WINDOW (§ 9.3). The totals in `state.counters` persist across flusher restarts in
 * state.json, so a member derived from "non-zero" would stay raised for the life of the seat: one
 * dropped event would badge `lossy` for good. A member says "a counter that raises it rose within
 * K.BADGE_WINDOW_MS"; the total itself rides the heartbeat unchanged, so the badge clearing never
 * hides that the event happened.
 *
 * `state.counter_rises` holds, per counter, the total last seen and when it was last seen to rise.
 * It is read and written HERE, at the heartbeat, rather than at each site that increments a
 * counter, because a rise is the same fact whichever site produced it. Observing it once per heartbeat dates a rise to within one heartbeat interval, which
 * is far inside a 24 h window. An entry for a counter no longer in the totals (a rename moved it)
 * is dropped. Returns the totals that rose within the window, which is what `buildDegraded` maps. */
function windowedCounters(state, atMs) {
  const rises = state.counter_rises;
  const recent = {};
  for (const [k, v] of Object.entries(state.counters)) {
    if (!v) continue;
    if (!rises[k] || v > rises[k].value) rises[k] = { value: v, at: rfc3339(atMs) };
    if (atMs - Date.parse(rises[k].at) < K.BADGE_WINDOW_MS) recent[k] = v;
  }
  for (const k of Object.keys(rises)) if (!state.counters[k]) delete rises[k];
  return recent;
}

function buildDegraded(all) {
  const on = [];
  for (const [member, raisers] of DEGRADED) {
    let hit = false;
    for (const r of raisers) {
      if (r instanceof RegExp) { for (const [k, v] of Object.entries(all)) if (v && r.test(k)) { hit = true; break; } }
      else if (all[r]) hit = true;
      if (hit) break;
    }
    if (hit) on.push(member);
  }
  return on;   // one of each, in § 9.3's order — which is why the array's bound IS this table
}

function configFingerprint(cfg, site) {
  // The TOKEN IS EXCLUDED, deliberately: a fingerprint that covered the secret would let anyone
  // holding the event stream confirm a guessed token by comparing hashes. It exists so an
  // operator can tell "this seat was reconfigured" from "this seat is a different seat". The URL is
  // the RAW one of the site receiving the heartbeat (§ 6.14).
  return crypto.createHash('sha256')
    .update(`${identityPair(cfg)}|${site.ingest_url}`).digest('hex').slice(0, 16);
}

/* What is behind ONE SITE'S cursor (§ 6.14's `spool_lag_events` and `oldest_unsent_age_s`, per site). */
function spoolLag(spool, entry) {
  let lines = 0, oldest = null;
  for (const f of listBuckets(spool)) {
    const b = f.slice(0, 10);
    const from = entry.cursors[b] || 0;
    try {
      if (fs.statSync(path.join(spool, f)).size <= from) continue;
      const read = readCompleteLines(path.join(spool, f), from);
      for (const _ of read.walk()) lines += 1;
      if (oldest === null) {
        const m = /"t":"([^"]+)"/.exec(read.buf.toString('utf8', 0, 512));
        if (m) oldest = m[1];
      }
    } catch (e) { /* raced away; the next pass sees it */ }
  }
  return { lines, oldest };
}

/* THE COUNTERS ONE SITE'S HEARTBEAT CARRIES (§ 9.3): every seat-level total, and for each
 * name in the per-site set that site's total PLUS the seat-level total of the same name — `config_invalid`
 * is the case, a seat-scoped error being every site's. A site-scoped fact never reaches a seat total, so a
 * site `b` count is on `b`'s heartbeat and on no other. */
function siteCounters(state, entry) {
  const all = Object.assign({}, state.counters);
  for (const k of PER_SITE_COUNTERS) {
    const v = (state.counters[k] || 0) + (entry.counters[k] || 0);
    if (v || k in all) all[k] = v;
  }
  return all;
}

/* `degraded`, PER SITE: the badge window of `windowedCounters` over that site's composed counters. A rise
 * of a per-site name is that site's fact and is dated in its entry; a rise of a seat counter is one fact for
 * every site and is dated at the top level, whichever site's heartbeat first observed it. */
function siteWindowed(state, entry, all, atMs) {
  const rises = Object.assign({}, state.counter_rises, entry.counter_rises);
  const recent = windowedCounters({ counters: all, counter_rises: rises }, atMs);
  const seat = {}, own = {};
  for (const [k, v] of Object.entries(rises)) (PER_SITE_COUNTERS.includes(k) ? own : seat)[k] = v;
  state.counter_rises = seat; entry.counter_rises = own;
  return recent;
}

/* THE HEARTBEAT, BUILT FOR ONE SITE AND NEVER SPOOLED (§ 6.14). It becomes item 0 of that
 * site's next request (`buildBatch`), so every member carries the value true OF THAT SITE where one is the
 * site's — its lag, its fingerprint, its three network checks, its `config_readable`, its delivery counters
 * and the `degraded` composed from them — and the seat's value at build for every other member. It is
 * stamped from the clock now, OUTSIDE the seat write lock: it is not a spool line, its position in
 * the batch is the one it has, and § 6.14 states why that orders nothing that matters. */
function buildHeartbeat(cfg, spool, state, ix, site, entry, selftest, declaration, atMs) {
  lastStamp = Math.max(lastStamp, atMs);
  const all = siteCounters(state, entry);
  const { counters, counters_omitted } = buildCounters(all);
  if (counters_omitted > 0) state.counters['data_truncated.reporter.heartbeat.counters'] = (state.counters['data_truncated.reporter.heartbeat.counters'] || 0) + 1;
  const lag = spoolLag(spool, entry);
  const predicates = {};
  for (const p of PREDICATES) predicates[p] = state.predicates[p] || { true: 0, false: 0 };
  const st = {};
  // The wire object carries two values (§ 6.14's field row), so a check no probe or accepted request has
  // yet measured (null) rides it as `fail`; only the one-shot subcommand reports `not_measured`. Once
  // measured, a check holds its last measured value, never null again.
  for (const c of SELFTEST_CHECKS) st[c] = selftest[c] === true ? 'pass' : 'fail';
  return {
    event_id: ulid(atMs), schema_version: SCHEMA_VERSION, kind: 'reporter.heartbeat', event_time: rfc3339(atMs),
    ...seatIdentity(cfg), session_id: null,
    data: {
      uptime_s: Math.max(0, Math.round((atMs - Date.parse(state.started_at)) / 1000)),
      spool_bytes: Math.min(spoolBytes(spool), K.SPOOL_BYTES),
      spool_files: Math.min(listBuckets(spool).length, 400),
      spool_lag_events: lag.lines,
      oldest_unsent_age_s: lag.oldest ? Math.max(0, Math.round((atMs - Date.parse(lag.oldest)) / 1000)) : null,
      last_hook_at: state.last_hook_at || null,
      open_calls: ix.calls.size, open_sessions: ix.sessions.size, open_attention: ix.attention.size,
      // A deliberately-disabled seat must be distinguishable from a dead one: the hooks stop
      // emitting and the flusher keeps heartbeating with enabled:false, so the desk renders
      // *disabled* rather than sliding through stale into offline and looking broken.
      enabled: cfg.enabled !== false,
      // § 6.14's declaration pair: one row of § 3.1's state table on EVERY heartbeat, so the check is
      // never omitted and the name is null exactly when the check is `undeclared`. Resolved once, at
      // flusher start — never per flush.
      // § 6.14's roundtable pair, the same rules one key over: present on EVERY
      // heartbeat, the name null exactly when the check is `undeclared`; resolved at flusher start.
      roundtable_agent_name: declaration.roundtable.name,
      roundtable_agent_name_check: declaration.roundtable.check,
      protocol_agent_name: declaration.name,
      protocol_agent_name_check: declaration.check,
      // § 6.14's relayed role: the selected roster entry's `role`, and `null` whenever
      // the check is not `checked`, the name selects more than one entry, or the entry carries no
      // slug-shaped role. Resolved with the name, at flusher start.
      protocol_agent_role: declaration.role,
      // § 6.14's board pair: on EVERY heartbeat, `null` and `null` when the seat declares
      // none or its declaration is malformed — never omitted, so a site tells a current reporter that
      // declares nothing from one that predates the members. The base itself never rides the wire.
      board_user_id: declaration.board.user_id,
      board_fingerprint: declaration.board.fingerprint,
      degraded: buildDegraded(siteWindowed(state, entry, all, atMs)),
      counters, counters_omitted, predicates, selftest: st,
      config_fingerprint: configFingerprint(cfg, site),
    },
  };
}

function writeSnapshot(spool, state, ix) {
  assertOwner(spool, state);
  atomicWrite(path.join(indexDir(spool), 'snapshot.json'), JSON.stringify({
    taken_at: rfc3339(now()), bucket: ix.bucket, offset: ix.offset,
    entries: [...ix.calls.values()], tombstones: [...ix.tombstones.values()],
    sessions: [...ix.sessions.values()], turns: [...ix.turns.entries()].map(([session_id, t]) => Object.assign({ session_id }, t)),
    attention: [...ix.attention.values()], compactions: [...ix.compactions.values()],
    sessions_closed: [...ix.sessionsClosed.entries()].map(([session_id, c]) => Object.assign({ session_id }, c)),
    agents: [...ix.agents.entries()].map(([agent_id, a]) => Object.assign({ agent_id }, a)),
    revivable: [...ix.revivable.entries()].map(([agent_id, v]) => Object.assign({ agent_id }, v)),
    todo: dumpTodo(ix.todo),
  }));
}

/* § 6.16's `todo` member of the snapshot: the retained per-session state and `last_emitted`
 * — the title this flusher last put on the spool, and nothing else — with ABSENT spelled by leaving the
 * key out, never as `null`, which is a title the seat sent. */
function dumpTodo(td) {
  const out = {
    sessions: [...td.sessions.entries()].map(([session_id, t]) => Object.assign({ session_id }, t, { map: [...t.map.entries()].map(([id, v]) => [id, v.text, v.truncated]) })),
    trigger: td.trigger,
  };
  if (td.last_emitted !== undefined) out.last_emitted = td.last_emitted;
  return out;
}
function loadTodo(o) {
  const td = emptyTodo();
  for (const x of Array.isArray(o.sessions) ? o.sessions : []) {
    if (!x || typeof x.session_id !== 'string') continue;
    const t = { map: new Map(), titled_id: x.titled_id ?? null, title: typeof x.title === 'string' ? x.title : null,
      title_truncated: !!x.title_truncated, title_at: x.title_at ?? null, contributing: !!x.contributing,
      closed_by_inference: !!x.closed_by_inference, touched_at: x.touched_at ?? null };
    for (const m of Array.isArray(x.map) ? x.map : []) if (Array.isArray(m) && typeof m[0] === 'string') t.map.set(m[0], { text: m[1], truncated: !!m[2] });
    td.sessions.set(x.session_id, t);
  }
  if (o.trigger && typeof o.trigger.session_id === 'string') td.trigger = { session_id: o.trigger.session_id, tool_name: String(o.trigger.tool_name) };
  if (Object.prototype.hasOwnProperty.call(o, 'last_emitted') && (o.last_emitted === null || typeof o.last_emitted === 'string')) td.last_emitted = o.last_emitted;
  return td;
}

/* The flusher's own process-local counters are part of the same totals the hook processes
 * contribute through the sink.
 *
 * A FOLD IS NOT DELIVERY UNTIL A STATE.JSON WRITE LANDS. Folding moves a count out of `C`, the
 * one place the exit path can still flush it from, into `state.counters`, which reaches the
 * heartbeat only through a later `saveState`. A pass that folds and then never saves — a
 * takeover between its last ownership check and its save, or a pass that fails and a shutdown
 * before the next — would take those counts with it, and the count most exposed is the one
 * that reports a loss: `spool_dropped_events` from `enforceSpoolBounds` is folded immediately
 * before the save (§ 0 item 9). `FOLDED_UNSAVED` records what has been folded since the last
 * write that landed; `saveState` clears it, and `unfoldUnsaved` hands it back to `C`/`P` for the
 * exit flush. */
function foldLocalCounters(state) {
  for (const [k, v] of Object.entries(C)) {
    state.counters[k] = (state.counters[k] || 0) + v;
    FOLDED_UNSAVED.c[k] = (FOLDED_UNSAVED.c[k] || 0) + v;
    delete C[k];
  }
  for (const [k, v] of Object.entries(P)) {
    if (!state.predicates[k]) state.predicates[k] = { true: 0, false: 0 };
    state.predicates[k].true += v.true; state.predicates[k].false += v.false;
    if (!FOLDED_UNSAVED.p[k]) FOLDED_UNSAVED.p[k] = { true: 0, false: 0 };
    FOLDED_UNSAVED.p[k].true += v.true; FOLDED_UNSAVED.p[k].false += v.false;
    delete P[k];
  }
  // A lane's per-site counts, into that site's entry (§ 9.3: one primitive, two writers). A name with no
  // entry is a site the config does not carry, and its count goes with it, as the sink fold's does.
  for (const [name, m] of Object.entries(CS)) {
    const e = Object.prototype.hasOwnProperty.call(state.sites, name) ? state.sites[name] : null;
    if (e) {
      const u = FOLDED_UNSAVED.s[name] || (FOLDED_UNSAVED.s[name] = Object.create(null));
      for (const [k, v] of Object.entries(m)) { e.counters[k] = (e.counters[k] || 0) + v; u[k] = (u[k] || 0) + v; }
    }
    delete CS[name];
  }
}

function unfoldUnsaved() {
  for (const [k, v] of Object.entries(FOLDED_UNSAVED.c)) C[k] = (C[k] || 0) + v;
  for (const [k, v] of Object.entries(FOLDED_UNSAVED.p)) {
    if (!P[k]) P[k] = { true: 0, false: 0 };
    P[k].true += v.true; P[k].false += v.false;
  }
  for (const [name, m] of Object.entries(FOLDED_UNSAVED.s)) for (const [k, v] of Object.entries(m)) count(k, v, name);
  FOLDED_UNSAVED.c = Object.create(null); FOLDED_UNSAVED.p = Object.create(null); FOLDED_UNSAVED.s = Object.create(null);
}

/* THE SPOOL WATCH (§ 11.5): a hook's append to a bucket file calls `onAppend`. The watch is not recursive, so the
 * index, the counters and the log raise nothing, and every other name in the spool — `state.json` above all, which
 * the flusher itself saves — is ignored. The platform may give an event no name; that one counts as an append, and
 * a drain that then finds nothing writes nothing, so the flusher's own save cannot feed itself.
 *
 * It is a notification and never the delivery: a watch the platform refuses (an exhausted inotify limit, a network
 * file system) is counted `spool_watch_unavailable` and logged, and the timer passes deliver as they do anyway. A
 * watch that is up and SILENT (the directory was deleted and recreated, so the watch holds the old inode) shows as
 * `flush_wake_missed`, which `noteMissedWake` counts from the two instants returned here.
 *
 * The tray of a seat with light hooks is watched by the same function, over its delivery files (`keepInbox`). */
function watchSpool(spool, onAppend, dir = spool, names = BUCKET_RE) {
  const watch = { up: true, startedAt: now(), heardAt: 0 };
  const unavailable = (e) => {
    watch.up = false;
    count('spool_watch_unavailable');
    logLine(spool, 'flusher', `cannot watch ${dir === spool ? 'the spool' : 'the tray'} (${e.code || e.message}) — what lands there now waits for the ${K.FLUSH_MS / 1000} s pass`);
  };
  try {
    watch.handle = fs.watch(dir, { persistent: false }, (_type, name) => {
      if (name && !names.test(name)) return;
      watch.heardAt = now();
      onAppend();
    }).on('error', unavailable);
  } catch (e) { unavailable(e); }
  return watch;
}

/* ── The tray (§ 2.4) ─────────────────────────────────────────────────────────────────────────
 * ON A SEAT WITH LIGHT HOOKS (`light_hooks: true`, Linux) A HOOK DELIVERS AND THE FLUSHER INTERPRETS. The hook is a
 * shell line (`lightCommand` in install.js) that puts its payload in a file here, `<HookName>.<pid>`, and starts no
 * Node process. The flusher reads each one and runs the section a hook process runs (`interpretHook`).
 *
 * THE PAYLOADS HERE ARE NOT REDACTED YET, so the tray is only ever made in memory, under a directory no other account
 * can open or replace: `/run/user/<uid>`, checked by `inboxRefusal`. No parse error's message is logged, because
 * it quotes the text it could not parse.
 *
 * FLEET_REPORTER_RUNTIME_DIR IS A TEST SEAM naming another directory for `/run/user/<uid>`. The check holds for it. */
const TMPFS_MAGIC = 0x01021994;
const INBOX_FILE_RE = /^([A-Za-z]+)\.\d+$/;
/* The step appends one byte here for each delivery it drops at the tray's bound. */
const INBOX_DROPPED = '.dropped';
/* The order of deliveries whose files carry one modification time: a call opens before it closes, a turn's calls
 * come before its end. `PermissionRequest` is not subscribed; an earlier version's light entry can still deliver it. */
const HOOK_ORDER = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PermissionDenied',
  'SubagentStart', 'PostToolUse', 'PostToolUseFailure', 'SubagentStop', 'Notification', 'PreCompact', 'PostCompact',
  'Stop', 'StopFailure', 'SessionEnd'];

const runtimeDir = () => process.env.FLEET_REPORTER_RUNTIME_DIR || `/run/user/${process.getuid()}`;
/* A seat's tray, or null where there is none: another OS than Linux, or a `seat_id` that is not one. */
function inboxDir(seatId) {
  return process.platform === 'linux' && SLUG_SEAT.test(seatId || '') ? path.join(runtimeDir(), 'fleet-reporter', seatId) : null;
}
/* Why no tray may be made on this machine, or null when one may. */
function inboxRefusal() {
  const dir = runtimeDir();
  try {
    const st = fs.lstatSync(dir);
    if (!st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o777) !== 0o700) return `${dir} is not a directory only this account can open`;
    if (typeof fs.statfsSync !== 'function') return `node ${process.versions.node} cannot tell whether ${dir} is in memory (18.15 or later can)`;
    if (fs.statfsSync(dir).type !== TMPFS_MAGIC) return `${dir} is not in memory (tmpfs)`;
  } catch (e) { return `${dir} cannot be used: ${e.code || e.message}`; }
  return null;
}
/* The tray's identity on its file system, made when it is absent, or null when none may be made. */
function ensureInbox(dir) {
  const id = () => { const st = fs.lstatSync(dir); return `${st.dev}:${st.ino}`; };
  try { return id(); } catch (e) { /* absent */ }
  if (inboxRefusal() !== null) return null;
  ensureDir(dir);
  try { return id(); } catch (e) { return null; }
}

/* Whether the tray is at a bound the light step holds: the deliveries waiting, or their total size. */
function inboxFull(dir) {
  const files = fs.readdirSync(dir).filter((name) => INBOX_FILE_RE.test(name));
  const size = (name) => { try { return fs.statSync(path.join(dir, name)).size; } catch (e) { return 0; } };   // drained meanwhile
  return files.length >= K.INBOX_FILES || files.reduce((sum, name) => sum + size(name), 0) >= K.INBOX_BYTES;
}

/* The flusher's hold on its seat's tray, or null on a seat with no light hooks and no tray left from them.
 * `onDelivery` runs when a file lands there. */
function openInbox(config, cp, onDelivery) {
  const dir = inboxDir(config.seat_id);
  if (dir === null || (config.light_hooks !== true && !fs.existsSync(dir))) return null;
  return { dir, cp, onDelivery, config, configStamp: null, usable: true, id: undefined, fd: -1, watch: null };
}

/* THE CONFIG, RE-READ WHEN ITS FILE CHANGED, so a `set-descriptors` or an `enabled` takes effect at the next action, as
 * it does when a hook process reads it. A config that cannot be used, by the test `hookMain` makes, leaves
 * `usable` false: nothing is interpreted under the previous one. */
function rereadConfig(inbox, spool) {
  let stamp;
  try { const st = fs.statSync(inbox.cp); stamp = `${st.ino}:${st.mtimeMs}:${st.size}`; } catch (e) { stamp = 'absent'; }
  if (stamp === inbox.configStamp) return;
  inbox.configStamp = stamp;
  const r = loadConfig(inbox.cp);
  inbox.usable = !!(r.config && r.spool && r.config.seat_id);
  if (inbox.usable) { inbox.config = r.config; registerConfigSecrets(r.config); }
  else logLine(spool, 'flusher', 'the config cannot be read — deliveries wait in the tray until it can');
}

/* Make the tray when it is absent, and watch it. An open descriptor on the tray keeps its inode number from being
 * given to another directory, so a tray removed and made again, by this process or by a `deliver`, never reads as
 * the same one. What waited in the removed one is gone: `inbox_lost`. */
function keepInbox(inbox, spool) {
  const id = ensureInbox(inbox.dir);
  if (id === inbox.id) return;
  const lost = !!inbox.id;
  releaseInbox(inbox);
  inbox.id = id;
  if (lost) count('inbox_lost');
  if (id === null) { count('inbox_not_memory'); logLine(spool, 'flusher', `no tray, so every hook starts Node: ${inboxRefusal()}`); return; }
  inbox.fd = fs.openSync(inbox.dir, 'r');
  inbox.watch = watchSpool(spool, inbox.onDelivery, inbox.dir, INBOX_FILE_RE);
}
function releaseInbox(inbox) {
  if (inbox.fd >= 0) fs.closeSync(inbox.fd);
  if (inbox.watch && inbox.watch.handle) inbox.watch.handle.close();
  inbox.fd = -1; inbox.watch = null;
}

/* The deliveries waiting, oldest first. */
function waitingDeliveries(dir) {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const m = INBOX_FILE_RE.exec(name);
    if (!m) continue;
    const st = fs.lstatSync(path.join(dir, name), { bigint: true });
    out.push({ file: path.join(dir, name), hook: m[1], ns: st.mtimeNs, ms: Number(st.mtimeMs) });
  }
  return out.sort((a, b) => (a.ns < b.ns ? -1 : a.ns > b.ns ? 1 : HOOK_ORDER.indexOf(a.hook) - HOOK_ORDER.indexOf(b.hook)));
}

/* THE DRAIN. Each batch opens by renewing the lock, which also checks this process still owns the seat, and yields to
 * the event loop before the next, so a full tray neither ages the lock nor holds the lanes. */
async function drainInbox(inbox, spool, state) {
  const dropped = path.join(inbox.dir, INBOX_DROPPED);
  let files;
  try {
    if (fs.existsSync(dropped)) {
      const n = fs.statSync(dropped).size;
      fs.unlinkSync(dropped);
      count('inbox_dropped', n);
      logLine(spool, 'flusher', `the tray reached its bound and the light step dropped ${n} deliver${n === 1 ? 'y' : 'ies'}`);
    }
    files = waitingDeliveries(inbox.dir);
  } catch (e) { return; }   // the tray, or a file in it, was removed meanwhile: the next pass reads what is there
  if (!files.length || !inbox.usable) return;
  for (let i = 0; i < files.length; i++) {
    if (i % K.INBOX_BATCH === 0) {
      if (i) await new Promise((resolve) => { setImmediate(resolve); });
      renewLock(spool, state);
    }
    drainOne(inbox.config, spool, state, files[i]);
  }
}

/* ONE DELIVERY: PARSED BEFORE IT IS REMOVED, AND REMOVED BEFORE IT IS INTERPRETED. A JSON object is not valid until its
 * last byte, so a file still being written never parses, and is left for its writer until K.INBOX_PARTIAL_MS.
 * `parsePayload` is not used: it reads a broken payload as `{}`, and a `{}` close ends whatever call is open
 * (`matchClose`'s sole-open rule). A file that cannot be removed is not interpreted, so none is interpreted twice.
 *
 * ITS CLOCK is the file's modification time, which is when the hook wrote it, raised to the last instant this process
 * stamped. */
function drainOne(config, spool, state, d) {
  const enabled = config.enabled !== false;
  let payload = null;
  if (enabled) {
    try { payload = JSON.parse(fs.readFileSync(d.file, 'utf8')); } catch (e) { /* incomplete or damaged: judged below */ }
    if (payload === null || typeof payload !== 'object' || payload.hook_event_name !== d.hook) payload = null;
    if (payload === null && now() - d.ms < K.INBOX_PARTIAL_MS) return;
  }
  try { fs.unlinkSync(d.file); } catch (e) { return; }
  if (!enabled) return;
  if (payload === null) { count('inbox_unreadable'); return; }
  const at = lastStamp = Math.max(d.ms, lastStamp);
  try {
    interpretHook(config, spool, d.hook, payload, () => at);
    count('inbox_deliveries');
  } catch (e) {
    count('inbox_failed');
    logLine(spool, 'flusher', `a ${d.hook} delivery failed: ${e && e.stack}`);
  }
  const hookAt = rfc3339(at);
  if (!state.last_hook_at || hookAt > state.last_hook_at) state.last_hook_at = hookAt;
}

/* The tray's part of a pass and of a wake. False once the seat is switched back and its tray is drained and gone. */
async function serveInbox(inbox, spool, state) {
  rereadConfig(inbox, spool);
  const light = inbox.config.light_hooks === true;
  if (light) keepInbox(inbox, spool);
  await drainInbox(inbox, spool, state);
  if (light) return true;
  try { fs.rmdirSync(inbox.dir); } catch (e) { if (e.code !== 'ENOENT') return true; }   // something still waits in it
  releaseInbox(inbox);
  return false;
}

/* A request built with a line no wake announced, counted once per request. A line is left out when it was spooled
 * before the watch started (a starting flusher's backlog) or inside the last K.WAKE_MISSED_AFTER_MS (its watch
 * callback may still be queued behind this pass). A counted line moves `heardAt`, so a second site's lane that
 * reads the same line does not count it again. */
function noteMissedWake(watch, items, atMs) {
  if (!watch || !watch.up) return;
  let missed = 0;
  for (const it of items) {
    const t = Date.parse(it.t);
    if (t > watch.startedAt && t > watch.heardAt && t < atMs - K.WAKE_MISSED_AFTER_MS) missed = Math.max(missed, t);
  }
  if (!missed) return;
  watch.heardAt = missed;
  count('flush_wake_missed');
}

/* THE FLUSHER'S START: the config read, the lock taken, the sites reconciled and `state.json` claimed, in that order.
 * Null when this process is not to run: no spool it can use, another owner, or a `state.json` it cannot write. Else
 * THE SEAT, the one object the flusher's parts share: what the start read, the seat loop's own wake state (`role`,
 * `woken`, `rouse`, `gapFrom`, the members `attempt` and `serveWakes` use of a lane), `ix`, the index the last seat
 * pass folded, and `todoResyncOwed`. */
function claimSeat() {
  const cp = configPath();
  const loaded = loadConfig(cp);
  const { config, errors, spool, sites } = loaded;
  if (!config || !spool) { return null; }   // no spool_dir a process can use: nowhere to write, so nothing runs
  registerConfigSecrets(config);
  ensureDir(spool);
  const atStart = now();
  const { state, reset, minted } = loadState(spool);
  state.owner_pid = process.pid; state.owner_started_at = rfc3339(atStart); state.started_at = rfc3339(atStart);
  if (!acquireLock(spool, state)) { logLine(spool, 'flusher', 'another flusher owns the lock, or this one could not write it; exiting'); return null; }
  // § 3.1 rules 1–4, decided once at start and persisted by the claim below, before anything is built.
  const startLog = [];
  reconcileSites(state, config, sites, atStart, (m) => startLog.push(m));
  /* CLAIM state.json before any ownership-checked write. Winning the exclusive create IS the
   * grant (§ 2.3); the ownership field is what protects the writes AFTER it. Without this claim
   * the check compares this process against the PREVIOUS owner's record, never matches, and
   * every subsequent write is refused — measured: the cursor and `next_seq` then never persist,
   * so each flusher restart re-sends the whole spool from seq 1. Server dedup absorbs the
   * duplicate EVENTS, but not the duplicated `seq`: two runs emit the same (seq_epoch, seq) for
   * different events, which is the ordering-key collision D2-MUST #4 forbids. */
  if (!atomicWrite(statePath(spool), JSON.stringify(state))) {
    logLine(spool, 'flusher', 'cannot write state.json; exiting rather than running unowned');
    releaseLock(spool, state);
    return null;
  }
  dropStartClaim(spool);
  for (const m of startLog) logLine(spool, 'flusher', m);
  if (reset) { count('state_reset'); logLine(spool, 'flusher', 'state.json unreadable — new seq_epoch, re-sending from the oldest bucket'); }
  else if (minted) logLine(spool, 'flusher', 'no state.json (a first start, or lost state) — new seq_epoch, sending from the oldest bucket');
  const allErrors = countConfigErrors(loaded);
  if (allErrors.length) logLine(spool, 'flusher', `config invalid: ${allErrors.join('; ')} — spooling, sending nothing to the site(s) each error scopes to`);

  return {
    config, cp, errors, allErrors, spool, sites, state, atStart,
    persist: (opts) => { foldLocalCounters(state); return saveState(spool, state, opts); },
    ix: null,
    // § 6.16 — after EVERY flusher start the seat's derived to-do answer is emitted once,
    // unconditionally, `null` included: a title the previous flusher never sent, or a `null` lost with a
    // dying process, is re-synced without waiting for the next change.
    todoResyncOwed: true,
    role: 'flusher', woken: false, rouse: null, gapFrom: 0,
  };
}

/* One seat pass, at `atMs`: the seat-level duties THE FLUSHER's header below lists. */
function seatPass(seat, atMs) {
  const { config, spool, state, sites } = seat;
  renewLock(spool, state);
  foldCounterSink(spool, state);
  foldLocalCounters(state);
  /* THE FOLD, THE DECISIONS AND THEIR EMITS HOLD THE SEAT WRITE LOCK TOGETHER (§ 11.2):
   * `take()` comes before the fold, and its stamp is the decision clock too. The
   * 90-minute inferred close then decides against an index holding every hook section that
   * emitted before it, and its `session.end` cannot be appended ahead of an older event. A hook
   * that has not emitted yet stamps after this section, so it lands after it in both orders.
   * `atMs` stays the pass's clock for cadences only. */
  seat.ix = withSeatWriter(config, spool, (ctx) => {
    const at = ctx.take();
    const fx = foldIndex(spool, at, { counting: true });
    for (const evicted of fx.evicted) reapSessionBoundary(ctx, fx, evicted, 'inferred_silence', 'session_ended', at);
    expireOpenFacts(ctx, fx, at);
    // § 6.16 — the section's ONE `todo.progress`, derived LAST, over every record and close above. The
    // start's re-sync is owed until a fold holding a session sends it.
    if (emitTodo(ctx, fx, seat.todoResyncOwed)) seat.todoResyncOwed = false;
    return fx;
  });
  writeSnapshot(spool, state, seat.ix);
  enforceSpoolBounds(spool, state, atMs, sites, config);
  reapOldBuckets(spool, state, atMs);
  // FOLD AGAIN, AT THE END. Everything above can raise a counter — a dropped bucket, a
  // lost quarantine write, a corrupt line — and folding only at the START of a pass leaves
  // those in process memory until a NEXT pass that a shutdown may never run. The loss is
  // invisible by construction: the counter that would have reported it is the one lost.
  seat.persist();
}

/* The seat's lanes, one per valid site name, in config order. */
function buildLanes(seat) {
  const { config, errors, sites, state } = seat;
  const lanes = [];
  for (const site of sites) {
    if (site.name === null || lanes.some((l) => l.name === site.name)) continue;
    /* ONE VERDICT PER SITE, `configOk`, FROM ONE READ. It decides whether this
     * lane probes and sends, and it IS that site's heartbeat `config_readable`: the seat's errors and that
     * site's own, from the read this process started on. Two reads could disagree: a `ca_file` rotation
     * landing between them would leave a delivering seat heartbeating `fail` until restart.
     *
     * A `ca_file` the seat cannot read is the ONE config error a running flusher outlives: what
     * changes is the file — a delete-and-recreate rotation, a mount that comes up late — and not the config
     * this process loaded. So while every other rule passes, each pass re-reads it through `readCaFile`, the
     * read every request makes: the first pass that finds it readable probes and drains, and the first that
     * finds it gone sends nothing and heartbeats `fail`. Any other config error holds until the flusher
     * restarts on a corrected config, and so does a `ca_file` that is not an absolute path: its re-check
     * fails every pass. */
    lanes.push({
      site, name: site.name, entry: state.sites[site.name], role: `flusher[${site.name}]`,
      fingerprint: configFingerprint(config, site),
      configOk: errors.length === 0 && site.errors.length === 0,
      caRechecked: errors.length === 0 && site.errors.length === (site.caError ? 1 : 0) && typeof site.ca_file === 'string',
      attempt: 0, waitUntil: 0, lastHealth: 0, healthEveryMs: K.HEALTH_MS, lastHeartbeat: 0,
      authStopped: false, maxEvents: K.BATCH_EVENTS,
      woken: false, rouse: null, gapFrom: 0,
    });
  }
  return lanes;
}

/* THE FLUSHER: ONE PROCESS, ONE LOCK, ONE `state.json`, ONE LANE PER SITE (§ 3.1).
 *
 * THE SEAT PASS, every K.FLUSH_MS, owns the seat-level duties — the lock, the counter sink, the index fold
 * and its snapshot, the reaps and the § 6.2 close, the spool bounds, the bucket reaps, the save — and
 * awaits no network. EACH LANE is its own loop in this process, with its own cursor, epoch, backoff,
 * probe cadence, heartbeat timer, persisted request, send window and auth stop, and awaits only its own
 * site: a site that is down, slow, rate-limiting or refusing holds its own lane and holds nothing else.
 * That isolation is a property of WHERE THE AWAIT IS, and one event loop gives it without a second process.
 * OWNERSHIP IS THE SEAT'S: a lane that finds another owner stops EVERY loop, and the process exits as § 2.3
 * says, because the new owner runs every lane. */
async function flusherMain() {
  let running = true;
  /* THE LOOPS' SLEEP ENDS EARLY WHEN THE PROCESS STOPS. Several loops share this process, and a stop —
   * a signal, or ownership lost in any lane — must not wait out another loop's K.FLUSH_MS before the
   * process can exit: an ex-owner lingering 10 s holds nothing, but it is 10 s in which § 2.3's exit has
   * not happened. */
  const sleepers = new Set();
  const nap = (ms) => new Promise((resolve) => {
    const done = () => { clearTimeout(t); sleepers.delete(done); resolve(); };
    const t = setTimeout(done, ms);
    sleepers.add(done);
  });
  const halt = () => { running = false; for (const done of [...sleepers]) done(); };
  /* LISTENED FOR BEFORE THE LOCK IS TAKEN: a signal with no listener ends the process where it stands, and a lock it
   * left would hold every new flusher off for K.LOCK_STALE_MS. One that lands during the start is acted on once the
   * start is done: no lane runs, so nothing is sent; a seat without light hooks still makes its one seat pass; and the
   * exit below releases the lock. */
  process.on('SIGTERM', halt); process.on('SIGINT', halt);

  const seat = claimSeat();
  if (seat === null) return;
  const { config, cp, spool, state, atStart, allErrors } = seat;
  let inbox = openInbox(config, cp, () => { seat.woken = true; if (seat.rouse) seat.rouse(); });
  // Before the reap below: a call whose close already waits in the tray has ended, and is not the reap's.
  if (inbox && !await serveInbox(inbox, spool, state)) inbox = null;

  // Flusher start finds index entries older than the machine's last start: no process outlives a machine
  // restart, so those calls are dead (§ 8.3's last row). A call opened since then may still be running — an
  // update restarts the flusher under working agents — and closes by its own hooks. The bound by the
  // flusher's start leaves every call opened after it alone. The fold and the closes run under the seat write
  // lock, on its stamp (§ 11.2).
  withSeatWriter(config, spool, (ctx) => {
    const at = ctx.take();
    const fx = foldIndex(spool, at);
    const deadBefore = Math.min(flusherStartSeam(atStart), machineStartMs());
    reap(ctx, fx, (e) => Date.parse(e.started_at || 0) < deadBefore, 'reporter_restart', 'reap_reporter_restart', at);
  });

  const started = runSelftestChecks(config, cp, allErrors);
  const seatChecks = started.results;   // the seat's own checks; each lane carries its site's four over them
  const declaration = started.declaration;   // § 3.1: read at flusher start, and never again per flush
  // Loud on the seat's own surface, once per start, and WITHOUT the value: D1 § 3.1 gives the value
  // one home, the `selftest` subcommand's detail.
  if (declaration.malformed !== null) logLine(spool, 'flusher', 'protocol_agent_name is not a valid declaration (§ 3.1) — heartbeating as undeclared; `selftest` names the value');
  if (declaration.board.malformed !== null) logLine(spool, 'flusher', `the board declaration is malformed at ${declaration.board.malformed} (§ 3.1) — heartbeating board_user_id null; \`selftest\` names the key`);

  let lostCounted = false;
  const onePass = !!process.env.FLEET_REPORTER_ONE_PASS;
  const lost = (e) => {
    /* § 2.3 — another flusher owns the seat: stop every loop, send nothing, write nothing, exit 0. The
     * count reaches the heartbeat through the counter sink at exit, never through state.json, which is
     * no longer this process's to write — once, however many lanes found it. */
    halt();
    if (lostCounted) return;
    lostCounted = true;
    count('flusher_lost_ownership');
    logLine(spool, 'flusher', `lost ownership: ${e.message}; sending nothing more, writing nothing more, exiting`);
  };
  const lanes = buildLanes(seat);
  const watch = onePass ? null : watchSpool(spool, () => {
    for (const lane of lanes) { lane.woken = true; if (lane.rouse) lane.rouse(); }
  });
  const ctxOf = { config, spool, state, persist: seat.persist, seatChecks, declaration, ix: () => seat.ix, watch };

  const recheckCaFile = (lane) => {
    if (lane.caRechecked) {
      const caNow = readCaFile(lane.site).error;
      if ((caNow === null) !== lane.configOk) {
        lane.configOk = caNow === null;
        if (lane.configOk) logLine(spool, lane.role, `ca_file readable at ${lane.site.ca_file} — probing and sending resume`);
        else { count('config_invalid', 1, lane.name); logLine(spool, lane.role, `config invalid: ${caNow} — spooling, sending nothing to this site`); }
      }
    }
  };

  const lanePass = async (lane) => {
    const atMs = now();
    recheckCaFile(lane);
    // The auth stop: nothing sent and nothing probed until a restart on a corrected config (§ 11.5).
    if (!lane.configOk || lane.authStopped) return;
    if (atMs - lane.lastHealth > lane.healthEveryMs) {
      lane.lastHealth = atMs; renewLock(spool, state);
      const probe = await refreshHealth(lane.site);
      assertOwner(spool, state);   // resumed from an await: see assertOwner's header
      /* KEEP THE LAST MEASUREMENT, per site. The heartbeat carries two values, so a check
       * held at null rides the wire as `fail` and the seat shows a failure. A probe that measured a
       * check overwrites it, `false` included; a probe that measured nothing for it (a deadline, a
       * dropped kept-alive socket, an answer carrying no set) has falsified nothing, so the value
       * the last measuring probe left stays. While anything went unmeasured the next probe comes no
       * sooner than one heartbeat interval after this one began rather than K.HEALTH_MS: the
       * heartbeat is where the result is read, so probing more often changes nothing on the wire. */
      let unmeasured = false;
      for (const c of NETWORK_CHECKS) {
        if (probe.checks[c] === null) unmeasured = true;
        else lane.entry.selftest[c] = probe.checks[c];
      }
      lane.healthEveryMs = unmeasured ? K.HEARTBEAT_MS : K.HEALTH_MS;
      // A probe the ingest refused `401 unauthenticated` is a measured `token_accepted` fail, and it
      // starts the same auth stop a refused batch does (§ 6.14, § 11.5); so does a probe whose CONNECT the
      // site's proxy answered `407`.
      if (probe.proxy_refused) authStop(ctxOf, lane, { status: 407, text: '', body: null }, 'probe');
      else if (probe.checks.token_accepted === false) authStop(ctxOf, lane, { status: probe.http_status, text: probe.text, body: probe.body }, 'probe');
    }
    if (lane.authStopped) return;
    await laneDrain(ctxOf, lane);
  };

  /* A wake-driven drain: ONE request, no health probe. The backoff, the send window and the auth stop hold it as
   * they hold a timer pass, inside `laneDrain`; a site whose config does not pass is sent nothing. It starts the
   * gap whatever it finds, so a busy seat whose lane is held back wakes it no oftener than one that is sending. */
  const wakeDrain = async (lane) => {
    lane.gapFrom = now();
    recheckCaFile(lane);
    if (lane.configOk) await laneDrain(ctxOf, lane, 1);
  };

  // One pass or drain by one lane, its failure logged. False when the seat has another owner: the lane ends.
  const attempt = async (lane, pass) => {
    // Cleared BEFORE the spool is read: an append during the pass wakes the lane again.
    lane.woken = false;
    try { await pass(lane); }
    catch (e) {
      if (e instanceof LostOwnership) { lost(e); return false; }
      logLine(spool, lane.role, `pass failed: ${e && e.message}`);
    }
    return true;
  };

  /* BETWEEN TWO TIMER PASSES A LANE SERVES WAKES, for one K.FLUSH_MS nap that no wake shortens or restarts. Every
   * wait here is one of `nap`'s sleepers, so `halt` ends it. The gap is clamped to its two bounds, so a stepped
   * wall clock cannot stretch it. */
  const serveWakes = async (lane, drain) => {
    let timerDue = false;
    const timer = nap(K.FLUSH_MS).then(() => { timerDue = true; });
    while (!timerDue) {
      if (!lane.woken) {
        await Promise.race([timer, new Promise((resolve) => { lane.rouse = resolve; })]);
        continue;
      }
      await nap(Math.max(K.WAKE_LINGER_MS, Math.min(K.WAKE_GAP_MS, lane.gapFrom + K.WAKE_GAP_MS - now())));
      if (timerDue || !running) return true;
      if (!await attempt(lane, drain)) return false;
      if (!running) return true;
    }
    return true;
  };

  const laneMain = async (lane) => {
    while (running) {
      if (!await attempt(lane, lanePass)) break;
      // A TEST SEAM, and a deliberately inert one: one seat pass and one drain by every lane, then exit.
      // It changes no logic inside a pass, which is what lets the acceptance suite assert a pass's effects
      // deterministically instead of polling a background process and flaking.
      if (onePass || !running) break;
      if (!await serveWakes(lane, wakeDrain)) break;
    }
  };

  /* The seat loop: a pass every K.FLUSH_MS, the tray before the pass's own fold; between passes a delivery wakes it
   * as an append wakes a lane, K.WAKE_LINGER_MS after the file lands (`seat.gapFrom` stays 0, so no gap follows). */
  const trayDrain = async () => { if (inbox && !await serveInbox(inbox, spool, state)) inbox = null; };
  const seatRound = async () => { await trayDrain(); seatPass(seat, now()); };
  const seatMain = async () => {
    for (let first = true; running; first = false) {
      if (!first && !await attempt(seat, seatRound)) break;
      if (onePass || !running) break;
      if (!await serveWakes(seat, trayDrain)) break;
    }
  };

  // The first seat pass runs before any lane starts: a lane's heartbeat reads the index it folds.
  /* FLEET_REPORTER_SEAT_PASSES — A TEST SEAM beside FLEET_REPORTER_ONE_PASS and as inert: under
   * ONE_PASS it runs that many seat passes back to back in this one process, so the suite can see what a
   * long-running flusher's LATER passes do (§ 6.16: no change, no emit) without a ten-second nap. It
   * changes no logic inside a pass, and without ONE_PASS it is not read. */
  const seatPasses = onePass ? Math.max(1, Math.min(10, Number(process.env.FLEET_REPORTER_SEAT_PASSES) || 1)) : 1;
  for (let i = 0; i < seatPasses && running; i++) await attempt(seat, seatRound);
  if (running) await Promise.all([seatMain(), ...lanes.map(laneMain)]);
  /* Counts that never reached a state.json this process wrote go to the counter sink the next
   * owner folds, the path hook processes use: those still in `C`/`CS`, and those folded out of them
   * since the last save that landed (`unfoldUnsaved`) — a lane's per-site counts leave by the sink's `s`
   * member, like a hook's. After a clean pass that is nothing, because the pass folds before its save.
   * After a lost-ownership exit it is the loss itself plus whatever the abandoned passes counted. Some of
   * that may describe work the new owner redoes and counts again (a corrupt line it re-disposes); that
   * over-count is the tolerable direction, because discarding it would also discard losses nobody redoes.
   *
   * WHAT THE OWNERSHIP CHECKS DO NOT COVER. Every await is followed by one (see assertOwner's
   * header), so an ex-owner resuming from a request acts on nothing. The synchronous work between
   * a pass's last check and its save — `enforceSpoolBounds`, `reapOldBuckets` — has
   * no await and does local file operations only, but a new owner can still claim state.json
   * inside it, and the save then throws. Of what that pass did: a spool bucket it dropped is
   * still COUNTED, because the fold's count comes back here and reaches the sink. A counter
   * bucket it reaped by offsets the new owner had not folded is LOST, and uncounted: the hook
   * counter lines in it reach no total. That window is narrowed to one pass's local work, not closed. */
  unfoldUnsaved();
  flushCounters(spool, 'flusher');
  releaseLock(spool, state);
}

/* Every open HARNESS fact has a ceiling, and each one's expiry is a WIRE EVENT this reporter
 * emits — an entry edge with no exit event is not a state, it is a one-way trapdoor (§ 6.12).
 * An attention request is the one open fact with NO ceiling (§ 6.13): it is a wait on a
 * human, and the agent is taken to be stuck until its next
 * status update. Its exits are all observed edges, and D2 closes the trapdoor when the waiting session ends or a
 * session of the seat starts — so this loop neither times it out nor lets the silence close below end its
 * session. */
function expireOpenFacts(ctx, ix, atMs) {
  judgeSubagents(ctx, ix, atMs);
  for (const [sid, c] of [...ix.compactions]) {
    if (atMs - Date.parse(c.started_at || atMs) > K.COMPACTION_MS) closeCompaction(ctx, ix, sid, 'timeout', atMs);
  }
  for (const [sid, s] of [...ix.sessions]) {
    // A session waiting on a human is silent BECAUSE it is waiting, which is not the silence
    // § 6.2's 90 minutes infers a dead session from. Closing it would hand D2 a `session.end` that
    // reads as the agent going away while it still waits (§ 6.2).
    if (ix.attention.has(sid)) continue;
    if (atMs - Date.parse(s.last_active || s.opened_at || atMs) > K.SILENCE_MS) {
      /* § 6.2 — the 90-minute `inferred_silence` close is NOT the reap path and emits NO
       * turn.end: it fires in the flusher, which holds no observation of a turn ending. The
       * server closes any turn still open at that boundary itself. A hook-path exception here
       * would put a second writer on a fact one writer already owns. */
      journal(ctx, { k: 'session_close', session_id: sid, end_reason: 'inferred_silence' });
      ix.sessions.delete(sid); ix.turns.delete(sid);
      todoSessionClosed(ix, sid, 'inferred_silence', rfc3339(atMs));   // § 6.16: its to-do contribution ends here
      emitSessionEnd(ctx, s, sid, 'inferred_silence', 0, [], atMs);
    }
  }
}

/* § 6.15 — THE FLUSHER'S READING OF A SUBAGENT'S SILENCE, under the seat write lock, on the
 * pass's own fold. A bound open dispatch is `idle` when no open call is under its child AND the child's
 * kept `last_at` is more than K.SUBAGENT_IDLE_MS behind; it is journaled and emitted on the edge. THE
 * REPAIR is the same rule read the other way: a dispatch journaled `idle` for which the rule no longer
 * holds — a call open under the child, or `last_at` inside the threshold (a call that opened and closed
 * before the `idle` record landed, which a rule reading only "a call is open" misses) — is journaled and
 * emitted `working`. Only OPEN dispatch entries are read, so no `working` goes out for a call this fold
 * holds closed or tombstoned. An unbound dispatch is never judged (no hook can be attributed to it), and
 * a bound one whose child has no kept instant yet (bound by a build that kept none) waits for its next hook. */
function judgeSubagents(ctx, ix, atMs) {
  const busy = new Set();
  for (const e of ix.calls.values()) if (e.agent_scope_id) busy.add(e.agent_scope_id);
  for (const e of [...ix.calls.values()]) {
    if (!e.is_dispatch || !e.child_agent_id) continue;
    const a = ix.agents.get(e.child_agent_id);
    if (!a) continue;
    const idle = !busy.has(e.child_agent_id) && atMs - Date.parse(a.last_at) > K.SUBAGENT_IDLE_MS;
    const held = e.activity === 'idle' ? 'idle' : 'working';
    const want = idle ? 'idle' : 'working';
    if (want === held) continue;
    journal(ctx, { k: 'activity', call_id: e.call_id, state: want });
    e.activity = want;
    ctx.emit('subagent.activity', e.session_id, { call_id: e.call_id, activity_state: want });
  }
}

/* ── One lane's drain (§ 3.1, *One request per site*; § 11.5) ──────────────────────────────────────────
 * THE INVARIANT EVERY PER-SITE `seq` RULE RESTS ON: a site never receives two different events under one
 * `(seq_epoch, seq)`, because the seat never builds two different requests under one `next_seq`. A `seq`
 * is assigned once, when a request is built; the request is persisted in the site's entry and fsynced
 * BEFORE its first attempt; and it is then the only thing the lane sends to that site until the site
 * answers definitively. NO SECOND REQUEST IS BUILT WHILE ONE IS PERSISTED — not a batch, and not a
 * heartbeat: a timer due meanwhile is deferred to the request built on the disposal. The retry IS the
 * persisted request: the send window may delay it and never shortens it, a bucket drop never touches it,
 * and a restart resends it. The one disposal that re-uses `next_seq` is a `413` to a request's FIRST
 * attempt, which the ingest answers before any write. Apart from that `413`, nothing rebuilds a sent request
 * from the spool, so a retry cannot differ from its attempt. */

/* The trailing send window (§ 11.5): per-minute counts of every event a request to the site CLAIMED,
 * recorded before the request — what `RateLimiter::check` counts at step 5, the heartbeat, a retry's
 * second copy and a refused request included. A minute is in the window while any part of it is (the
 * over-count direction); the rest are pruned. */
function windowTotal(entry, atMs) {
  let total = 0;
  for (const [m, n] of Object.entries(entry.window)) {
    if ((Number(m) + 1) * 60000 > atMs - K.SEND_WINDOW_MS) total += n;
    else delete entry.window[m];
  }
  return total;
}
/* A batch carrying spooled events is admitted while the total stays within the limit less the heartbeat
 * headroom; a heartbeat-only batch while it stays within the limit (§ 11.5, § 14). */
const spooledBound = () => K.SITE_EVENTS_PER_HOUR - K.HEARTBEAT_HEADROOM;
function windowAdmits(entry, req, atMs) {
  const spooled = req.count - (req.heartbeat_event_id === null ? 0 : 1);
  return windowTotal(entry, atMs) + req.count <= (spooled > 0 ? spooledBound() : K.SITE_EVENTS_PER_HOUR);
}

/* REJECTED.<site>.txt caps at 64 KiB and DROPS OLDEST — a human opening it wants the most recent
 * refusal. It is the one capped file here that rewrites rather than stops, and it is safe to
 * rewrite because the flusher is its only writer. One per site, so one site's refusals evict nothing
 * of another's (§ 11.1). */
function appendRejectedMarker(spool, siteName, line) {
  const p = path.join(spool, `REJECTED.${siteName}.txt`);
  let prev = '';
  try { prev = fs.readFileSync(p, 'utf8'); } catch (e) { prev = ''; }
  let text = prev + line + '\n';
  if (bytes(text) > K.REJECTED_TXT_CAP) text = text.slice(-Math.floor(K.REJECTED_TXT_CAP / 2));
  atomicWrite(p, text);
}

/* The marker line, with the Authorization header value EXCLUDED: the reporter writes the answer's status,
 * code and body — through `redactSecrets` — and never the request's headers. */
const markerLine = (siteName, res, count) =>
  `${rfc3339(now())} site=${siteName} status=${res.status} code=${(isPlain(res.body) && res.body.error) || 'unknown'}`
  + `${count === undefined ? '' : ` events=${count}`} body=${redactSecrets(String(res.text || '').slice(0, 512))}`;

/* THE AUTH STOP (§ 11.5): the ingest's own `401 unauthenticated` or `403 identity_mismatch`, to a batch or
 * (the `401`) to the probe — or the site's proxy answering its CONNECT `407`, to either. The
 * bytes are not what was refused, so the cursor and the persisted request stay and nothing is quarantined;
 * the marker and the log say which, and the lane sends nothing and probes nothing until the flusher
 * restarts — every recovery is a config write, so a restart is the one thing that can lift it. The ingest's
 * refusals count `auth_refused` on the site; the proxy's is a config failure, `config_invalid` on the site,
 * because the token was never presented to the ingest. Lane state, never saved. */
function authStop(c, lane, res, what) {
  lane.authStopped = true;
  const proxy = res.status === 407;
  if (proxy) count('config_invalid', 1, lane.name);
  else lane.entry.counters.auth_refused = (lane.entry.counters.auth_refused || 0) + 1;
  if (res.status === 401) lane.entry.selftest.token_accepted = false;
  const line = markerLine(lane.name, res);
  appendRejectedMarker(c.spool, lane.name, line);
  logLine(c.spool, lane.role, proxy
    ? `${what} refused by the proxy on proxy_url's credential (407: missing, wrong, or a scheme other than Basic) — this site's lane stops until the flusher restarts on a corrected config: ${line}`
    : `${what} refused on its credential — this site's lane stops until the flusher restarts on a corrected config (a 401 is the token, a 403 the pair it was issued for): ${line}`);
  c.persist();
}

/* BUILD THE NEXT REQUEST (step 3): only when none is persisted. The heartbeat is item 0 when its timer is
 * due; the spooled events behind it are what the send window admits, from this site's cursor. Leading
 * unusable lines have nothing undelivered before them, so their disposal is committed now and the cursor
 * moves past them whether or not a request follows. Returns whether a request is now persisted in memory. */
function buildRequest(c, lane, atMs) {
  const { config, spool, state } = c;
  const entry = lane.entry;
  const total = windowTotal(entry, atMs);
  const due = atMs - lane.lastHeartbeat >= K.HEARTBEAT_MS;
  const room = Math.min(lane.maxEvents - (due ? 1 : 0), spooledBound() - total - (due ? 1 : 0));
  let items = [];
  // Under `enabled: false` a lane builds heartbeat-only requests, so the desk renders *disabled* (§ 6.14).
  if (config.enabled !== false && room >= 1) items = collectPending(spool, entry, lane.name, lane.fingerprint, room);
  let lead = -1;
  while (lead + 1 < items.length && (items[lead + 1].skip || items[lead + 1].pass)) lead += 1;
  if (lead >= 0) {
    disposeSkips(spool, state, items, lead);
    applyAdvance(spool, entry, advanceOf(items, lead));
    c.persist();
    items = items.slice(lead + 1);
  }
  const hb = due && total + 1 <= K.SITE_EVENTS_PER_HOUR;
  if (!items.length && !hb) return false;
  const heartbeat = hb
    ? buildHeartbeat(config, spool, state, c.ix(), lane.site, entry,
      Object.assign({}, c.seatChecks, { config_readable: lane.configOk }, entry.selftest), c.declaration, atMs)
    : null;
  const built = buildBatch(config, entry, items, lane.maxEvents, heartbeat, atMs);
  if (!built.request) {
    // Only unusable lines remain in this run: dispose and advance past them.
    if (built.lastIdx >= 0) { disposeSkips(spool, state, items, built.lastIdx); applyAdvance(spool, entry, advanceOf(items, built.lastIdx)); c.persist(); }
    return false;
  }
  // The unusable lines inside the request are disposed of now — it is persisted with their mark.
  disposeSkips(spool, state, items, built.lastIdx);
  if (heartbeat) lane.lastHeartbeat = atMs;
  /* THE REQUEST IS A VALUE, COPIED OUT OF EVERYTHING IT WAS BUILT FROM. Its heartbeat was composed from the
   * seat's live bookkeeping (the predicate branch counts are objects the next fold adds to), so holding the
   * built object would let a later fold rewrite the bytes of a request already sent — a retry that is not
   * the attempt it repeats, the defect the persisted request exists to rule out. A JSON round-trip is also
   * exactly what a restart reads back from state.json, so a resend is the same whether or not one came. */
  entry.request = JSON.parse(JSON.stringify(built.request));
  noteMissedWake(c.watch, items.slice(0, built.lastIdx + 1), atMs);
  return true;
}

/* One drain by one lane: up to 8 rounds, one request each; a wake-driven drain passes `rounds` = 1, which is inside
 * the same bound. THE LOOP LINE IS READ AS TEXT, so it keeps its exact spelling and its literal: `install.js`
 * `stopBoundMs()` matches it in the INSTALLED artifact to derive how long a stop waits, and signals nothing when it
 * does not match. */
async function laneDrain(c, lane, rounds) {
  const { spool, state } = c;
  const entry = lane.entry;
  for (let round = 0; round < 8; round++) {
    if (round === rounds) return;
    if (lane.authStopped) return;
    let atMs = now();
    // THE ONE RETENTION PRESSURE THAT REACHES A REQUEST IS ITS OWN AGE: past the residency cap its lines
    // are older than the dedup window protects, so it is discarded under an explicit epoch reset of the
    // site, in one save, before anything is built under the new epoch (§ 3.1).
    if (entry.request && atMs - entry.request.built_at > K.RESIDENCY_MS) {
      resetSiteEpoch(entry, atMs);
      logLine(spool, lane.role, 'a request unanswered past the residency cap is discarded — new seq_epoch, its heartbeat counted (§ 3.1)');
      c.persist();
    }
    if (!entry.request && !buildRequest(c, lane, atMs)) return;
    const req = entry.request;
    // The window and the backoff DELAY a send; neither ever changes one.
    if (atMs < lane.waitUntil || !windowAdmits(entry, req, atMs)) return;
    // Spooled lines start the wake gap. A heartbeat alone does not: the seat is quiet, and its next event goes at once.
    if (req.count > (req.heartbeat_event_id === null ? 0 : 1)) lane.gapFrom = atMs;
    // THE PRE-SEND SAVE: the attempt and its claimed count recorded, the request persisted, fsynced. A
    // save that is refused sends nothing.
    req.attempts += 1;
    const minute = Math.floor(atMs / 60000);
    entry.window[minute] = (entry.window[minute] || 0) + req.count;
    if (!c.persist({ sync: true })) { logLine(spool, lane.role, 'the pre-send save of state.json failed — sending nothing'); return; }
    /* EVERY request is preceded by the ownership check and the lock renewal (§ 2.3), and followed by
     * the check, so an ex-owner disposes of nothing; a new owner that claimed state.json meanwhile finds
     * this request persisted and resends the same bytes under the same seqs — a duplicate, not a
     * collision. */
    renewLock(spool, state);
    const res = await postBatch(lane.site, composeBody(req));
    assertOwner(spool, state);   // resumed from an await: nothing below acts for an ex-owner
    atMs = now();

    if (res.kind === 'ok') {
      applyAdvance(spool, entry, req.advance);
      entry.next_seq += req.count;
      entry.counters.events_sent = (entry.counters.events_sent || 0) + req.count;
      entry.counters.batches_ok = (entry.counters.batches_ok || 0) + 1;
      entry.request = null;
      // An accepted request measures both, for this site, before its next heartbeat is built (§ 6.14).
      entry.selftest.tls_verify = tlsVerifyResult(true);
      entry.selftest.token_accepted = true;
      lane.attempt = 0; lane.waitUntil = 0; lane.maxEvents = K.BATCH_EVENTS;
      c.persist();
      continue;
    }
    if (res.kind === 'permanent') {
      /* THE POISON-PILL RULE (§ 11.5). A request refused on its bytes is NEVER retried:
       * quarantined in this site's file, cursor advanced, counted, surfaced locally, and the lane
       * moves to the next request. One bad batch costs its own events, never the stream behind it —
       * and the events it costs ARE COUNTED, on this site; every other site still has them queued. */
      quarantine(spool, 'rejected', composeBody(req), lane.name);
      entry.counters.batches_rejected = (entry.counters.batches_rejected || 0) + 1;
      entry.counters.events_rejected_dropped = (entry.counters.events_rejected_dropped || 0) + req.count;
      const line = markerLine(lane.name, res, req.count);
      appendRejectedMarker(spool, lane.name, line);
      logLine(spool, lane.role, `batch REJECTED permanently: ${line}`);
      applyAdvance(spool, entry, req.advance);
      entry.next_seq += req.count;
      entry.request = null;
      lane.attempt = 0; lane.waitUntil = 0;
      c.persist();
      continue;
    }
    if (res.kind === 'too_large') {
      if (req.count === 1) {
        // A SINGLE event over every limit can never be delivered: quarantined and counted, rather than
        // blocking every event behind it forever.
        quarantine(spool, 'rejected', JSON.stringify(req.events[0]), lane.name);
        count('oversize_event_dropped', 1, lane.name);
        applyAdvance(spool, entry, req.advance);
        entry.next_seq += 1;
      } else {
        /* § 11.5's one adaptive retry, BUILT rather than resent: the request is discarded uncounted —
         * its spooled events are still behind the cursor, and a heartbeat it carried is rebuilt fresh,
         * its timer left due — and the next build is halved. Under the same `next_seq` only after a FIRST
         * attempt, which the ingest answers at § 12.1 step 2 before any write; a `413` to a later attempt
         * follows one the site may have committed, so the site gets a new epoch first. */
        if (req.attempts > 1) {
          entry.seq_epoch = ulid(atMs); entry.next_seq = 1;
          logLine(spool, lane.role, 'a 413 to a later attempt — new seq_epoch before the halved build (§ 3.1)');
        }
        if (req.heartbeat_event_id !== null) lane.lastHeartbeat = 0;
        lane.maxEvents = Math.max(1, Math.floor(req.count / 2));
      }
      entry.request = null;
      c.persist();
      continue;
    }
    if (res.kind === 'auth' || res.kind === 'proxy_auth') { authStop(c, lane, res, 'batch'); return; }
    if (res.kind === 'refused') {
      // config_invalid: keep spooling and send nothing. Fail closed, loudly, on the client's
      // own surface (§ 3.5), naming what the config got wrong. The request stays persisted.
      count('config_invalid', 1, lane.name);
      logLine(spool, lane.role, `batch refused by the config, sending nothing: ${res.error}`);
    } else {
      // Retryable: the request stays persisted and is resent, as built, on the ladder.
      entry.counters.batches_retried = (entry.counters.batches_retried || 0) + 1;
      if (res.foreign) {
        // Answered by something other than the ingest — a front end, a WAF, a mistyped path: retried,
        // and the operator reads what answered (§ 11.5).
        const line = markerLine(lane.name, res, req.count);
        appendRejectedMarker(spool, lane.name, line);
        logLine(spool, lane.role, `batch retryable, not an ingest answer: ${line}`);
      } else logLine(spool, lane.role, `batch retryable: status=${res.status} ${res.error || ''}`);
    }
    lane.attempt += 1;
    lane.waitUntil = now() + (res.retry_after_s !== undefined && res.retry_after_s !== null ? res.retry_after_s * 1000 : backoffDelay(lane.attempt));
    c.persist();
    return;
  }
}

/* GET /api/ingest/health — the accepted schema-version set is read from the RUNNING ingest, and
 * this document deliberately restates no accepted set anywhere (VERSIONING.md rule 2).
 *
 * THE ONE PROBE BEHIND THE THREE NETWORK CHECKS (and the installer's `health` check, which reads `body`), per site,
 * for each lane's heartbeat and for the one-shot `selftest` alike. It returns the
 * probe, whose `checks` is the MEASUREMENT; each caller decides what to do with it (the one-shot
 * reports it as it stands, a lane keeps a previous value over a null). It asks through
 * `ingestRequest`, the sender's own primitive, so it takes the site's route — `proxy_url` included —
 * and its deadlines. Each check is true, false, or null — NOT MEASURED, which
 * § 6.14 keeps distinct from a fail:
 *   - tls_verify: an HTTP answer arrived with verification on ⇒ reached. A connection to the ingest
 *     (through a proxy: a CONNECT answered 200) whose TLS handshake failed ⇒ refused (false). No such
 *     connection (a proxy that refused or never answered included), a deadline, or a failure after
 *     the handshake and before an answer ⇒ null: nothing about verification was learned. The source
 *     posture is the check's other half, and `tlsVerifyResult` composes the two.
 *   - schema_version_accepted: a 200 carrying an `accepted_schema_versions` array ⇒ whether it holds
 *     SCHEMA_VERSION. Any other answer (a 401 for a refused token, an outage page) carries no set, so
 *     it cannot refuse the version ⇒ null.
 *   - token_accepted: the health route is authenticated, so a 200 ⇒ the site's token
 *     resolves there; a 401 WHOSE BODY'S `error` IS `unauthenticated` — the one 401 the ingest emits ⇒
 *     it does not; any other answer or none ⇒ null, because a 5xx page, or a 401/403 something in front of
 *     the ingest gave, says nothing about the token. The route compares no identity, so a token bound to
 *     another seat is `true` here and meets `403 identity_mismatch` on the first batch (§ 6.14). */
function refreshHealth(site) {
  return ingestRequest(site, { method: 'GET', path: (u) => u.pathname.replace(/\/events$/, '/health') }).then((r) => {
    const probe = { reached: null, http_status: r.status, accepted_schema_versions: null, error: r.error, checks: null, body: null, text: null,
      proxy_refused: r.proxyRefused };
    if (r.status !== null) probe.reached = true;
    else if (r.error && !r.deadline && r.tcp && !r.secured) probe.reached = false;
    if (r.body) {
      probe.text = r.body.toString('utf8').slice(0, 4096);
      try { probe.body = JSON.parse(probe.text); } catch (e) { probe.body = null; }
    }
    if (r.status === 200 && isPlain(probe.body) && Array.isArray(probe.body.accepted_schema_versions)) {
      probe.accepted_schema_versions = probe.body.accepted_schema_versions;
    }
    probe.checks = {
      tls_verify: tlsVerifyResult(probe.reached),
      schema_version_accepted: Array.isArray(probe.accepted_schema_versions)
        ? probe.accepted_schema_versions.includes(SCHEMA_VERSION) : null,
      token_accepted: r.status === 200 ? true
        : r.status === 401 && isPlain(probe.body) && probe.body.error === INGEST_AUTH[401] ? false : null,
    };
    return probe;
  });
}

/* ════════════════════════════════════════════════════════════════════════════════════════════
 * SELFTEST (§ 2.1, § 6.14, and § 6.0's SELFTEST-MUST)
 *
 * The checks of § 6.14's member table this build implements — the SAME set the heartbeat reports pass/fail
 * for, so the subcommand and the wire object cannot drift apart. Two of them need a word: `sanitizer_fixtures`, because a fixture set that only
 * ever passes proves the harness runs and nothing else; and `harness_payload_keys`, which compares what
 * this file reads with the hook fixtures shipped beside it. It cannot see a harness that has moved until
 * those fixtures are captured again.
 * ════════════════════════════════════════════════════════════════════════════════════════════ */

/* § 7.5's RED fixtures for the `descriptor` profile and for `purpose` (`purpose: true`), verbatim,
 * with the "Rules that fire" trace column. The trace is asserted too: a fixture whose documented
 * trace and actual trace disagree FAILS EVEN IF its output string matches, because that
 * disagreement is drift between two tables that are one behaviour written twice. The acceptance
 * suite reads the fixture NUMBERS out of § 7.5's rows for this producer and asserts this array holds
 * exactly those, so a row added to one table and not the other reds. 14-17 are the `coord.subject`
 * profile's and are not this producer's. */
const SANITIZER_FIXTURES = [
  { n: 1, tool: 'Bash', input: { command: 'curl -H "Authorization: Bearer ghp_ABCDEF1234567890abcdef1234" https://api.github.com/user' }, rules: [3, 9], out: 'Bash: curl -H "Authorization: Bearer \u2039redacted:token\u203a" https://\u2039redacted:host\u203a/user' },
  { n: 2, tool: 'Bash', input: { command: 'psql "postgres://mez:s3cr3t-pw@db.example.com:5432/mezz" -c \'\\dt\'' }, rules: [1, 9], out: 'Bash: psql "postgres://\u2039redacted\u203a@\u2039redacted:host\u203a:5432/mezz" -c \'\\dt\'' },
  { n: 3, tool: 'Bash', input: { command: 'echo "${STRIPE_SECRET:-sk_live_51H8xYzAbCdEfGhIj}" > /tmp/k' }, rules: [2], out: 'Bash: echo "${STRIPE_SECRET:-\u2039redacted\u203a}" > /tmp/k' },
  { n: 4, tool: 'Bash', input: { command: 'deploy --host 203.0.113.47 --notify ops@example.org' }, rules: [8, 9], out: 'Bash: deploy --host \u2039redacted:ip\u203a --notify \u2039redacted:email\u203a' },
  { n: 5, tool: 'Read', input: { file_path: '/home/jane/projects/mezzanine/app/Http/Controllers/IngestController.php' }, rules: [6], out: 'Read: ~/\u2026/Controllers/IngestController.php' },
  { n: 6, tool: 'Bash', input: { command: 'git commit -m "\x1b[31mline one\nline two"' }, rules: [10], out: 'Bash: git commit -m "line one' },
  { n: 7, tool: 'Bash', input: { command: `echo "${'\u00e9'.repeat(300)}"` }, rules: [14], out: null /* asserted by property below */ },
  { n: 8, tool: 'mcp__vault__read', input: { password: 'hunter2', path: '/prod/db' }, rules: [], out: null, expectNull: true },
  { n: 9, tool: 'Bash', input: { command: 'deploy --password hunter2 --host db1' }, rules: [4], out: 'Bash: deploy --password \u2039redacted\u203a --host db1' },
  { n: 10, tool: 'Bash', input: { command: 'curl -u admin:s3cr3t https://api.example.org/v1/ping' }, rules: [5, 9], out: 'Bash: curl -u \u2039redacted\u203a https://\u2039redacted:host\u203a/v1/ping' },
  { n: 11, tool: 'Bash', input: { command: 'mysql -pS3cr3tP@ss -h db1 mezz' }, rules: [5], out: 'Bash: mysql -p\u2039redacted\u203a -h db1 mezz' },
  { n: 12, tool: 'Read', input: { file_path: '/var/www/app/Http/Controllers/HealthController.php' }, rules: [6], out: 'Read: /\u2026/Controllers/HealthController.php' },
  { n: 13, tool: 'Read', input: { file_path: '/opt/verylongdirectoryname/application.php' }, rules: [7], out: 'Read: /\u2039redacted:blob\u203a.php' },
  // Secret and hostname shapes: a keyword anywhere in a name, headers, JWTs, flags, bare hosts, mixed-case blobs.
  { n: 18, tool: 'Bash', input: { command: 'PGPASSWORD=hunter2 psql -h db mezz' }, rules: [4], out: 'Bash: PGPASSWORD=\u2039redacted\u203a psql -h db mezz' },
  { n: 19, tool: 'Bash', input: { command: 'MYSQL_PWD=hunter2 mysql mezz' }, rules: [4], out: 'Bash: MYSQL_PWD=\u2039redacted\u203a mysql mezz' },
  { n: 20, tool: 'Bash', input: { command: 'export SECRET_KEY=abc123def456' }, rules: [4], out: 'Bash: export SECRET_KEY=\u2039redacted\u203a' },
  { n: 21, tool: 'Bash', input: { command: 'APP_SECRET_KEY=short123 php artisan serve' }, rules: [4], out: 'Bash: APP_SECRET_KEY=\u2039redacted\u203a php artisan serve' },
  { n: 22, tool: 'Bash', input: { command: 'export STRIPE_KEY=rk_live_51H8xYzAbCdEfGhIj' }, rules: [3], out: 'Bash: export STRIPE_KEY=\u2039redacted:token\u203a' },
  { n: 23, tool: 'Bash', input: { command: 'curl -H "Authorization: Basic dXNlcjpwYXNzd29yZA==" "$URL"' }, rules: [4], out: 'Bash: curl -H "Authorization: Basic \u2039redacted\u203a" "$URL"' },
  { n: 24, tool: 'Bash', input: { command: 'curl -H \'Set-Cookie: sid=hunter2; Path=/\' -H "Authorization: hunter2xyz" "$URL"' }, rules: [4], out: 'Bash: curl -H \'Set-Cookie: \u2039redacted\u203a\' -H "Authorization: \u2039redacted\u203a" "$URL"' },
  { n: 25, tool: 'Bash', input: { command: 'curl -H "Cookie: sid=abcd1234efgh" "$URL"' }, rules: [4], out: 'Bash: curl -H "Cookie: \u2039redacted\u203a" "$URL"' },
  { n: 26, tool: 'Bash', input: { command: 'jwt decode eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJodW50ZXIyIn0.c2lnbmF0dXJlLW5vdC1yZWFs' }, rules: [3], out: 'Bash: jwt decode \u2039redacted:token\u203a' },
  { n: 27, tool: 'Bash', input: { command: 'vault write secret/x value=hunter2' }, rules: [4], out: 'Bash: vault write secret/x value=\u2039redacted\u203a' },
  { n: 28, tool: 'Bash', input: { command: 'deploy --api-token=abc123 --db-pass hunter2' }, rules: [4], out: 'Bash: deploy --api-token=\u2039redacted\u203a --db-pass \u2039redacted\u203a' },
  { n: 29, tool: 'Bash', input: { command: 'ssh db01.internal.example.com uptime' }, rules: [9], out: 'Bash: ssh \u2039redacted:host\u203a uptime' },
  { n: 30, tool: 'Bash', input: { command: 'curl http://buildbox:8080/health' }, rules: [9], out: 'Bash: curl http://\u2039redacted:host\u203a:8080/health' },
  { n: 31, tool: 'Agent', input: { description: 'check PGPASSWORD=hunter2 on db01.internal.example.com' }, rules: [4, 9], out: 'Agent: check PGPASSWORD=\u2039redacted\u203a on \u2039redacted:host\u203a' },
  { n: 32, tool: 'Bash', input: { command: 'echo Zx9-Ab3dEf6hIj9kLm2n_Op5qRs8tUv1wXy4z-Q7r | base64 -d' }, rules: [7], out: 'Bash: echo \u2039redacted:blob\u203a | base64 -d' },
  { n: 33, tool: 'Bash', input: { command: 'python3 setup.py && ./run.sh README.md && node app.js' }, rules: [], out: 'Bash: python3 setup.py && ./run.sh README.md && node app.js' },
  // JSON-body keys, `pw`, more provider prefixes, user-only URLs, IPv6.
  { n: 34, tool: 'Bash', input: { command: `curl -d '{"password":"zq9w8kabc"}' "$URL"` }, rules: [4], out: `Bash: curl -d '{"password":"\u2039redacted\u203a"}' "$URL"` },
  { n: 35, tool: 'Bash', input: { command: `curl -d '{"token": "zq9w8kabc", "user": "bob"}' "$URL"` }, rules: [4], out: `Bash: curl -d '{"token": "\u2039redacted\u203a", "user": "bob"}' "$URL"` },
  { n: 36, tool: 'Bash', input: { command: `curl -d "{'secret': 'zq9w8kabc'}" "$URL"` }, rules: [4], out: `Bash: curl -d "{'secret': '\u2039redacted\u203a'}" "$URL"` },
  { n: 37, tool: 'Bash', input: { command: 'MY_PW=zq9w8kabc PW=zq9w8kabc deploy --pw zq9w8kabc' }, rules: [4], out: 'Bash: MY_PW=\u2039redacted\u203a PW=\u2039redacted\u203a deploy --pw \u2039redacted\u203a' },
  { n: 38, tool: 'Bash', input: { command: "terraform apply -var 'db_pw=zq9w8kabc'" }, rules: [4], out: "Bash: terraform apply -var 'db_pw=\u2039redacted\u203a" },
  { n: 39, tool: 'Bash', input: { command: 'kubectl create configmap x --from-literal=pw=zq9w8kabc' }, rules: [4], out: 'Bash: kubectl create configmap x --from-literal=pw=\u2039redacted\u203a' },
  { n: 40, tool: 'Bash', input: { command: 'git commit -m "fix the upward scroll"' }, rules: [], out: 'Bash: git commit -m "fix the upward scroll"' },
  { n: 41, tool: 'Bash', input: { command: 'echo npm_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789 SG.AbCdEfGhIjKlMnOp12.QrStUvWxYz0123456789ab' }, rules: [3], out: 'Bash: echo \u2039redacted:token\u203a \u2039redacted:token\u203a' },
  { n: 42, tool: 'Bash', input: { command: 'echo ya29.AbCdEfGh12 dop_v1_abcdef1234 shpat_abcdef1234 pypi-AgEIcHlwaS5vcmcAbCd1234' }, rules: [3], out: 'Bash: echo \u2039redacted:token\u203a \u2039redacted:token\u203a \u2039redacted:token\u203a \u2039redacted:token\u203a' },
  { n: 43, tool: 'Bash', input: { command: 'DATABASE_URL=postgres://root@dbhost/db' }, rules: [9], out: 'Bash: DATABASE_URL=postgres://root@\u2039redacted:host\u203a/db' },
  { n: 44, tool: 'Bash', input: { command: 'curl http://[2001:db8::1]/x && curl [::1]:8080' }, rules: [9], out: 'Bash: curl http://[\u2039redacted:ip\u203a]/x && curl [\u2039redacted:ip\u203a]:8080' },
  { n: 45, tool: 'Bash', input: { command: 'ssh 2001:db8:0:0:0:0:0:1 && ping6 2001:db8::1' }, rules: [9], out: 'Bash: ssh \u2039redacted:ip\u203a && ping6 \u2039redacted:ip\u203a' },
  { n: 46, tool: 'Bash', input: { command: 'grep -rn std::vector src && echo cafe::babe 12:30:45' }, rules: [], out: 'Bash: grep -rn std::vector src && echo cafe::babe 12:30:45' },
  { n: 47, tool: 'Bash', purpose: true, input: { description: 'Run the export tests' }, rules: [], out: 'Run the export tests' },
  { n: 48, tool: 'Bash', purpose: true, input: { description: 'Run the auth tests' }, rules: [4], out: 'Run the auth \u2039redacted\u203a' },
  { n: 49, tool: 'Bash', purpose: true, input: { description: 'Check token expiry handling' }, rules: [4], out: 'Check token \u2039redacted\u203a handling' },
  { n: 50, tool: 'Bash', purpose: true, input: { description: 'Fix password reset flow' }, rules: [4], out: 'Fix password \u2039redacted\u203a flow' },
  { n: 51, tool: 'Bash', purpose: true, input: { description: 'Ping build.example.com as a@b.org' }, rules: [8, 9], out: 'Ping \u2039redacted:host\u203a as \u2039redacted:email\u203a' },
  { n: 52, tool: 'Bash', purpose: true, input: { description: 'Restart db-prod-01' }, rules: [], out: 'Restart db-prod-01' },
  { n: 53, tool: 'Bash', purpose: true, input: { description: 'Ask Jane Doe at Acme Corp' }, rules: [], out: 'Ask Jane Doe at Acme Corp' },
  { n: 54, tool: 'Bash', purpose: true, input: { description: 'Log in to staging with hunter2' }, rules: [], out: 'Log in to staging with hunter2' },
  { n: 55, tool: 'Bash', purpose: true, input: { description: 'Copy ghp_ABCDEF1234567890abcdef1234 from /home/alice/notes.txt to ops@example.org' }, rules: [3, 6, 8], out: 'Copy \u2039redacted:token\u203a from ~/notes.txt to \u2039redacted:email\u203a' },
  { n: 56, tool: 'Bash', input: { command: 'cd /home/jane' }, rules: [6], out: 'Bash: cd ~' },
  { n: 57, tool: 'Bash', input: { command: 'export PATH=/home/jane:/home/alice/bin:$PATH' }, rules: [6], out: 'Bash: export PATH=~:~/bin:$PATH' },
  { n: 58, tool: 'Bash', input: { command: 'cp /home/jane.doe/a.txt "/Users/jane";ls (/home/jane)>/home/alice' }, rules: [6], out: 'Bash: cp ~/a.txt "~";ls (~)>~' },
  { n: 59, tool: 'Bash', input: { command: 'copy C:\\Users\\jane c:\\users\\alice\\old "C:/Users/jane" /mnt/c/users/jane' }, rules: [6], out: 'Bash: copy ~ ~/old "C:~" /mnt/c~' },
  { n: 60, tool: 'Bash', input: { command: 'echo "{\\"cwd\\":\\"C:\\\\Users\\\\jane\\\\notes\\"}" file:///home/jane' }, rules: [6], out: 'Bash: echo "{\\"cwd\\":\\"~/notes\\"}" file://~' },
  { n: 61, tool: 'Bash', purpose: true, input: { description: 'List the files in /home/jane' }, rules: [6], out: 'List the files in ~' },
  { n: 62, tool: 'Bash', input: { command: 'git add src/home/index.js && ls /home /home/* /home/$USER' }, rules: [], out: 'Bash: git add src/home/index.js && ls /home /home/* /home/$USER' },
];
/* The planted secrets each fixture must never leak, for the whole-event assertion (§ 7.5). */
const FIXTURE_SECRETS = {
  1: ['ghp_ABCDEF1234567890abcdef1234', 'api.github.com'], 2: ['s3cr3t-pw', 'db.example.com'], 3: ['sk_live_51H8xYzAbCdEfGhIj'],
  4: ['ops@example.org', '203.0.113.47'], 5: ['jane'], 8: ['hunter2'],
  9: ['hunter2'], 10: ['admin:s3cr3t', 'api.example.org'], 11: ['S3cr3tP@ss'],
  18: ['hunter2'], 19: ['hunter2'], 20: ['abc123def456'], 21: ['short123'], 22: ['rk_live_51H8xYzAbCdEfGhIj'],
  23: ['dXNlcjpwYXNzd29yZA=='], 24: ['hunter2'], 25: ['abcd1234efgh'],
  26: ['eyJzdWIiOiJodW50ZXIyIn0', 'c2lnbmF0dXJlLW5vdC1yZWFs'], 27: ['hunter2'], 28: ['abc123', 'hunter2'],
  29: ['db01', 'example.com'], 30: ['buildbox'], 31: ['hunter2', 'db01'], 32: ['Ab3dEf6hIj9kLm2n'],
  34: ['zq9w8kabc'], 35: ['zq9w8kabc'], 36: ['zq9w8kabc'], 37: ['zq9w8kabc'], 38: ['zq9w8kabc'], 39: ['zq9w8kabc'],
  41: ['npm_AbCd', 'SG.AbCd'], 42: ['ya29.', 'dop_v1_', 'shpat_', 'pypi-'], 43: ['dbhost'],
  44: ['2001:db8', '::1'], 45: ['2001:db8'], 51: ['build.example', 'a@b.org'],
  55: ['ghp_ABCDEF1234567890abcdef1234', 'alice', 'ops@example.org'],
  56: ['jane'], 57: ['jane', 'alice'], 58: ['jane', 'alice'], 59: ['jane', 'alice'], 60: ['jane'], 61: ['jane'],
};

function checkSanitizerFixtures() {
  const detail = [];
  let ok = true;
  COUNTING_SUSPENDED = true;   // see the note on COUNTING_SUSPENDED: this is a diagnostic
  try {
  for (const f of SANITIZER_FIXTURES) {
    const r = f.purpose ? buildPurpose(f.tool, f.input) : buildDescriptor(f.tool, f.input);
    const got = f.purpose ? r.purpose : r.descriptor;
    const traceOk = JSON.stringify(r.rules) === JSON.stringify(f.rules);
    let outOk;
    if (f.expectNull) outOk = got === null;
    else if (f.n === 7) {
      const b = Buffer.from(got, 'utf8');
      outOk = b.length <= K.DESCRIPTOR_CAP && r.truncated === true && got.endsWith('\u2026')
        && b.toString('utf8') === got && !/\uFFFD/.test(got);
    } else outOk = got === f.out;
    // The whole-event assertion a per-function test cannot make: serialize the COMPLETE event
    // and assert the raw secret substring is absent from the serialized bytes.
    const serialized = JSON.stringify({ data: { [f.purpose ? 'purpose' : 'descriptor']: got, tool_name: f.tool } });
    let leaked = null;
    for (const s of (FIXTURE_SECRETS[f.n] || [])) if (serialized.includes(s)) leaked = s;
    const pass = traceOk && outOk && !leaked;
    if (!pass) ok = false;
    detail.push({ fixture: f.n, pass, trace: r.rules, expected_trace: f.rules, got, leaked });
  }
  } finally { COUNTING_SUSPENDED = false; }
  return { ok, detail };
}

/* § 6.0's SELFTEST-MUST. For EVERY hook in the subscription table, load that hook's vendored
 * fixture and assert that every payload key this reporter READS for that hook is present, and
 * that every value a fixture carries in a closed-enum field is a member of the declared set. A MISSING FIXTURE
 * IS A FAIL, NEVER A SKIP — a check that silently skips a hook with no fixture is the same
 * false-clean the whole rule is about. The reach is one-directional and deliberately so: the
 * harness ADDING a field is the additive case and must not red a seat, so an extra key in the
 * payload passes; only a key the reporter READS being absent fails. */
const READS = {
  SessionStart: { keys: ['session_id', 'hook_event_name', 'source', 'cwd'], enums: { source: ENUM.session_start_source } },
  SessionEnd: { keys: ['session_id', 'hook_event_name', 'reason'], enums: { reason: ENUM.session_end_reason } },
  UserPromptSubmit: { keys: ['session_id', 'hook_event_name', 'prompt_id', 'prompt', 'cwd', 'transcript_path'], enums: {} },
  Stop: { keys: ['session_id', 'hook_event_name', 'prompt_id', 'stop_hook_active', 'background_tasks'], enums: {} },
  StopFailure: { keys: ['session_id', 'hook_event_name', 'error'], enums: { error: ENUM.stopfailure_error } },
  PreToolUse: { keys: ['session_id', 'hook_event_name', 'tool_name', 'tool_input', 'tool_use_id', 'prompt_id', 'agent_id'], enums: {} },
  PostToolUse: { keys: ['session_id', 'hook_event_name', 'tool_name', 'tool_use_id', 'duration_ms', 'prompt_id', 'tool_response'], enums: {} },
  PostToolUseFailure: { keys: ['session_id', 'hook_event_name', 'tool_name', 'tool_use_id', 'duration_ms', 'is_interrupt', 'error', 'prompt_id'], enums: {} },
  SubagentStart: { keys: ['session_id', 'hook_event_name', 'agent_id'], enums: {} },
  SubagentStop: { keys: ['session_id', 'hook_event_name', 'agent_id', 'background_tasks'], enums: {} },
  PreCompact: { keys: ['session_id', 'hook_event_name', 'trigger'], enums: { trigger: ENUM.precompact_trigger } },
  PostCompact: { keys: ['session_id', 'hook_event_name'], enums: {} },
  PermissionDenied: { keys: ['session_id', 'hook_event_name', 'tool_name'], enums: {} },
  Notification: { keys: ['session_id', 'hook_event_name', 'notification_type'], enums: {} },
};

function checkHarnessPayloadKeys() {
  const dir = path.join(__dirname, 'fixtures', 'hooks');
  const detail = [];
  let ok = true;
  for (const [hook, spec] of Object.entries(READS)) {
    let fx = null;
    try { fx = JSON.parse(fs.readFileSync(path.join(dir, `${hook}.json`), 'utf8')); } catch (e) { fx = null; }
    if (!fx || !Array.isArray(fx.shapes) || !fx.shapes.length) {
      ok = false; detail.push({ hook, pass: false, reason: 'fixture missing or malformed' }); continue;
    }
    const present = new Set();
    for (const shape of fx.shapes) for (const k of Object.keys(shape)) present.add(k);
    const missing = spec.keys.filter((k) => !present.has(k));
    // The VALUE-SET half: a set transcribed wrong passes the key check, so the value each fixture
    // shape carries in an enum field must be a member of the set this file declares for it.
    const badEnums = [];
    for (const [field, set] of Object.entries(spec.enums)) {
      for (const shape of fx.shapes) {
        const v = shape[field];
        if (typeof v === 'string' && !set.includes(v)) badEnums.push(`${field}=${v}`);
      }
    }
    const pass = missing.length === 0 && badEnums.length === 0;
    if (!pass) ok = false;
    detail.push({ hook, pass, source: fx._source, missing, unrecognised_enum_values: badEnums });
  }
  return { ok, detail };
}

/* The predicates this source evaluates and § 9.4's table (`PREDICATES`) must be the same set of names: one
 * evaluated and undeclared never reaches the heartbeat's `predicates`, and one declared and never evaluated
 * can raise no alarm. It compares names only, never whether an alarm's threshold is within reach. */
function checkPredicateDiscrimination() {
  const declared = new Set(PREDICATES);
  const emitted = new Set();
  const src = fs.readFileSync(__filename, 'utf8');
  const re = /predicate\('([a-z_]+)'/g;
  let mm; while ((mm = re.exec(src)) !== null) emitted.add(mm[1]);
  const missing = [...emitted].filter((p) => !declared.has(p));
  const unreachable = [...declared].filter((p) => !emitted.has(p));
  return { ok: missing.length === 0 && unreachable.length === 0, detail: { missing_from_table: missing, never_evaluated: unreachable } };
}

/* The TLS posture lint AT-15 asks for, made mechanical: this source may not contain a
 * verification-disabling spelling anywhere. */
function checkTlsPosture() {
  // COMMENTS ARE STRIPPED FIRST, and the needles are ASSEMBLED rather than written out. Both
  // are load-bearing: a lint that scans
  // its own literal needles reports every source containing the lint as unsafe, and a lint
  // that cannot tell code from prose forbids the file from NAMING the thing it forbids.
  const src = fs.readFileSync(__filename, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
  const banned = [
    new RegExp('reject' + 'Unauthorized\\s*:\\s*false'),
    new RegExp('NODE_TLS_' + 'REJECT_UNAUTHORIZED'),
    new RegExp('check' + 'ServerIdentity'),
  ];
  const hits = banned.filter((r) => r.test(src)).map((r) => r.source);
  return { ok: hits.length === 0, detail: { forbidden_spellings_present: hits } };
}

/* tls_verify = the source posture AND reachability with verification on (§ 6.14's row: "reachable
 * with certificate verification on, and refuses to proceed without it"). The posture is a property
 * of this file, constant for the process, so it is linted once. A failing posture is `false` whatever
 * a probe saw — an answer from the ingest never overrides it — and a passing one leaves the verdict
 * to reachability: true, false, or null (not measured). Every writer of tls_verify goes through here. */
let TLS_POSTURE = null;
function tlsPosture() { return TLS_POSTURE || (TLS_POSTURE = checkTlsPosture()); }
function tlsVerifyResult(reached) { return tlsPosture().ok ? reached : false; }

/* `config` and `errors` are the caller's own `loadConfig` read, never a second one: the
 * flusher decides whether to send from that read, and its heartbeat's `config_readable` must be the
 * same verdict. */
function runSelftestChecks(config, cp, errors) {
  const results = {}; const detail = {};
  results.config_readable = !!config && errors.length === 0;
  detail.config_readable = { errors, path: cp };
  const s = checkSanitizerFixtures(); results.sanitizer_fixtures = s.ok; detail.sanitizer_fixtures = s.detail;
  const h = checkHarnessPayloadKeys(); results.harness_payload_keys = h.ok; detail.harness_payload_keys = h.detail;
  const p = checkPredicateDiscrimination(); results.predicate_discrimination = p.ok; detail.predicate_discrimination = p.detail;
  const t = tlsPosture();
  // The two network checks are measured only by a probe of the real host (`refreshHealth`), which
  // these synchronous checks do not run. Until one does, both are NOT MEASURED (null) — never
  // assumed to pass, never reported as a refusal — except that a failing posture already falsifies
  // tls_verify.
  results.tls_verify = tlsVerifyResult(null);
  detail.tls_verify = Object.assign({ reached: null }, t.detail);
  results.schema_version_accepted = null;
  detail.schema_version_accepted = { reporter_schema_version: SCHEMA_VERSION, accepted_schema_versions: null, http_status: null };
  results.token_accepted = null;
  detail.token_accepted = { http_status: null };
  // § 6.14: `fail` on `disagreed` and on a malformed declaration, and on nothing else — a `pass` states
  // that no disagreement was found, and `protocol_agent_name_check` says whether a roster was read at
  // all. With no config there is no declaration to check, so nothing was measured (only the subcommand
  // can reach that: the flusher never starts without a config).
  const declaration = config ? Object.assign(resolveDeclaration(config), { roundtable: resolveRoundtable(config), board: resolveBoard(config) }) : null;
  results.protocol_agent_name_in_roster = declaration ? declaration.check !== 'disagreed' && declaration.malformed === null : null;
  detail.protocol_agent_name_in_roster = declaration
    ? { declared: declaration.name, protocol_agent_name_check: declaration.check, roster: declaration.roster,
      read_via: declaration.via, roster_error: declaration.error, roster_names: declaration.roster_names,
      roster_role: declaration.roster_role, malformed_declaration: declaration.malformed }
    : { declared: null, protocol_agent_name_check: null, reason: 'no readable config' };
  // § 6.14's `rt_name_ok`: `fail` on `disagreed` and on a malformed declaration, and on
  // nothing else — `protocol_agent_name_in_roster`'s rule, against the config's `cross_project.identity`.
  const rt = declaration ? declaration.roundtable : null;
  results.rt_name_ok = rt ? rt.check !== 'disagreed' && rt.malformed === null : null;
  detail.rt_name_ok = rt
    ? { declared: rt.name, roundtable_agent_name_check: rt.check, config: rt.config ?? null,
      cross_project_identity: rt.identity ?? null, read_error: rt.read_error ?? null, malformed_declaration: rt.malformed }
    : { declared: null, roundtable_agent_name_check: null, reason: 'no readable config' };
  // § 3.1's board declaration: DETAIL ONLY, never a check — the `selftest` object's cap is
  // exempt from a reduction rule on arithmetic a tenth member would break (§ 6.14). The base is shown
  // by its scheme and host alone, and a malformed pair by the KEY that is wrong.
  const bd = declaration ? declaration.board : null;
  detail.board_declaration = bd
    ? { board_user_id: bd.user_id, board_api_base: bd.base_shown, board_fingerprint: bd.fingerprint, malformed_key: bd.malformed }
    : { board_user_id: null, reason: 'no readable config' };
  return { results, detail, declaration };
}

/* `true`/`false`/`null` to the subcommand's three values. */
const verdict = (v) => (v === true ? 'pass' : v === false ? 'fail' : 'not_measured');

async function selftestMain() {
  const cp = configPath();
  const loaded = loadConfig(cp);
  const { config } = loaded;
  registerConfigSecrets(config);   // null-guarded internally
  const errors = allConfigErrors(loaded);
  const { results, detail } = runSelftestChecks(config, cp, errors);
  /* PER SITE (§ 6.14): every site the config carries gets a block, keyed by its name (its
   * index where it has no valid one), with its own `config_readable` and the three network checks its own
   * probe measures — the flusher's probe (the sender's route and TLS path — `proxy_url`, `ca_file` — and
   * deadlines), once, and only for a site whose config passed: an invalid one names no ingest
   * this command may trust with the token. `checks` keeps its shape and aggregates the four by
   * one rule — `fail` when any site fails, else `not_measured` when any is unmeasured, else `pass`. */
  const sites = nameMap(), siteDetail = nameMap();
  for (const site of loaded.sites) {
    const key = site.name !== null ? site.name : String(site.index);
    const readable = !!config && loaded.errors.length === 0 && site.errors.length === 0;
    const r = { config_readable: readable, tls_verify: readable ? null : tlsVerifyResult(null), schema_version_accepted: null, token_accepted: null };
    const d = { errors: site.errors, reached: null, probe_error: null, http_status: null, accepted_schema_versions: null };
    if (readable) {
      const probe = await refreshHealth(site);
      Object.assign(r, probe.checks);
      Object.assign(d, { reached: probe.reached, probe_error: probe.error, http_status: probe.http_status, accepted_schema_versions: probe.accepted_schema_versions });
      // The proxy refused `proxy_url`'s credential: a config failure the flusher stops on (`authStop`), so the
      // site's `config_readable` fails here, its error naming the field and never the value.
      if (probe.proxy_refused) {
        const e = `${site.label}proxy_url: the proxy answered CONNECT 407 — its credential is missing from proxy_url's userinfo, wrong, or needs a scheme other than Basic (§ 3.5)`;
        r.config_readable = false; d.errors = d.errors.concat([e]); detail.config_readable.errors = detail.config_readable.errors.concat([e]);
      }
    }
    sites[key] = {};
    for (const c of SITE_CHECKS) sites[key][c] = verdict(r[c]);
    siteDetail[key] = d;
  }
  for (const c of SITE_CHECKS) {
    const vs = Object.values(sites).map((b) => b[c]);
    if (c === 'config_readable') { results[c] = results[c] && vs.every((v) => v === 'pass'); continue; }
    if (results[c] === false || vs.includes('fail')) results[c] = false;
    else if (!vs.length || vs.includes('not_measured')) results[c] = null;
    else results[c] = true;
  }
  detail.sites = siteDetail;
  const report = { reporter_version: REPORTER_VERSION, schema_version: SCHEMA_VERSION, checks: {}, sites, detail };
  for (const c of SELFTEST_CHECKS) report.checks[c] = verdict(results[c]);
  process.stdout.write(redactSecrets(JSON.stringify(report, null, 2)) + '\n');
  // § 6.14's exit rule: 0 every check passed; 1 at least one failed; 2 none failed and at least one
  // was not measured — a verification that did not happen is neither a pass nor a fail.
  const verdicts = Object.values(report.checks);
  return verdicts.includes('fail') ? 1 : verdicts.includes('not_measured') ? 2 : 0;
}

/* ── main ────────────────────────────────────────────────────────────────────────────────────
 * P-1 IS ENFORCED HERE. hook, deliver, rouse and statusline exit 0 on every path including a crash; selftest
 * is the one subcommand allowed a non-zero exit, because it is run by the installer and by CI
 * and never by the harness. */
function main() {
  const cmd = process.argv[2];
  if (['hook', 'deliver', 'statusline'].includes(cmd)) FD_CACHE = new Map();
  if (cmd === 'flusher') {
    flusherMain().catch(() => { /* nothing above this to report to */ }).then(() => process.exit(0));
    return;
  }
  if (cmd === 'selftest') {
    selftestMain()
      .catch((e) => { process.stderr.write(`selftest crashed: ${redactSecrets(String(e && e.stack || e))}\n`); return 1; })
      .then((code) => process.exit(code));
    return;
  }
  try {
    if (cmd === 'statusline') statuslineMain();
    else if (cmd === 'hook') hookMain(process.argv[3] || '');
    else if (cmd === 'deliver') deliverMain(process.argv[3] || '');
    else if (cmd === 'rouse') { const { spool } = loadConfig(configPath()); if (spool) maybeRespawnFlusher(spool, configPath()); }
  } catch (e) {
    // The catch of last resort. It writes to the seat's own log if it can and to NOTHING else:
    // stderr from a hook reaches the transcript, and stdout on SessionStart / UserPromptSubmit
    // reaches the MODEL.
    try {
      const { spool } = loadConfig(configPath());
      if (spool) logLine(spool, cmd || 'unknown', `crashed: ${e && e.stack}`);
    } catch (e2) { /* there is nowhere left to write, and the seat must still be untouched */ }
  } finally {
    process.exit(0);
  }
}

if (require.main === module) main();
/* `appendLine` is exported for ONE reason: AT-10's atomicity claim is a claim about THIS
 * primitive, and driving it through a hook invocation makes the write a microsecond window
 * inside a 200 ms process, so the RED that is supposed to prove interleaving is possible
 * reproduces only by luck. A RED that reproduces by luck is not evidence. The stress harness
 * calls the primitive directly, in a tight loop, from concurrent processes. */
module.exports = { sanitize, buildDescriptor, buildCounters, buildDegraded,
  windowedCounters,
  appendLine, K, SANITIZER_FIXTURES, SELFTEST_CHECKS, CRED_PREFIX_RE,
  /* Rule 6a, exported for the acceptance suite, which gives it to the build it compares the other rules with. */
  HOME_DIR_RE, shortHome,
  /* `loadConfig`, `parseConfig`, `atomicWrite`, `siteKey`, `REPORTER_VERSION` and `procStartTicks` are exported for ONE
   * caller, the installer (`install.js`): it validates the config it is about to write with
   * the reader's own rules, so the two cannot disagree about a valid site, a duplicate name or URL, or
   * both forms present (§ 3.1, *The installer's writer*); it writes every file through the one
   * temp-and-rename primitive; it keys a site as the reader does; and it reads a process's start ticks as the
   * flusher records its own in `flusher.lock`. Requiring this file runs nothing:
   * `main` is guarded above. */
  loadConfig, parseConfig, allConfigErrors, atomicWrite, siteKey, REPORTER_VERSION, procStartTicks,
  /* `inboxDir` and `inboxRefusal` are exported for the installer's light hooks (§ 2.4): the tray its hook commands
   * name is the one the flusher drains, and the check it makes before wiring them is the flusher's. */
  inboxDir, inboxRefusal,
  /* `LOCK_BEGAN_AT_KEY` is exported for the installer's holder check alone: the lock key it judges a
   * holder's build by, read from the INSTALLED artifact, so an artifact that predates the key exports none. */
  LOCK_BEGAN_AT_KEY,
  /* `refreshHealth` is exported for the installer's `health` check alone, which runs it from the INSTALLED artifact:
   * the check then reaches a site by the route the seat's batches take, its `proxy_url` included. */
  refreshHealth,
  /* `spawnFlusher` is exported for the installer's Windows start alone: one spawn, one set of
   * P-7 options and one working directory for every flusher a seat starts. */
  spawnFlusher };
