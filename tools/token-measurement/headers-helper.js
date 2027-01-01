#!/usr/bin/env node
'use strict';
/* Stands in for route A's headers helper: a Node process that reads a token from a private JSON file and prints
 * the Authorization header. It notes each call, and puts the call's number in the header, so a received request
 * names the call whose header it carried. The token is the word `measurement` and opens nothing.
 *
 *     node headers-helper.js DIR        (DIR holds helper-config.json; calls are noted in helper-calls.jsonl) */
const fs = require('fs');
const path = require('path');

const dir = process.argv[2];
const { token } = JSON.parse(fs.readFileSync(path.join(dir, 'helper-config.json'), 'utf8'));
const calls = path.join(dir, 'helper-calls.jsonl');
fs.appendFileSync(calls, `${JSON.stringify({ at: Date.now() / 1000 })}\n`, { mode: 0o600 });
const number = fs.readFileSync(calls, 'utf8').split('\n').length - 1;
process.stdout.write(JSON.stringify({ Authorization: `Bearer ${token}-${number}` }));
