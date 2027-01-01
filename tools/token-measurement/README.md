# The token-usage measurement: kit and runbook

One person, three terminals, about an hour. It answers what an agent's terminal can tell Mezzanine about
token usage, and what each way of asking costs that machine. What is measured and why is in
[`docs/design/plan-16028-stats.md` § 7.2](../../docs/design/plan-16028-stats.md#72-step-one-is-a-measurement-on-one-real-seat)
(M1 to M4); what each outcome decides is in its § 7.3.

| File | What it does |
|---|---|
| `kit.py` | makes the capture directory, starts the measured session, removes the directory |
| `listener.py` | receives the harness's telemetry on this machine; answers request 2 with `503` and leaves request 5 unanswered |
| `headers-helper.js` | stands in for the headers helper of the plan's § 7.5; its token is a made-up word |
| `report.py` | says which captures have arrived, and prints the findings |
| `timing.py` | M4: CPU and wall time |
| `selftest.py` | runs all of the above on invented input |
| `../at1-kill-vs-complete/capture.py` | writes down each status-line and hook payload |

## What it touches

- **The kit writes only in the capture directory**: a new one under the system's temporary directory, or the one
  you name with `prepare --dir`. It changes no Claude Code settings file, and the seat's fleet reporter does not
  run in the measured session, so nothing of it appears on a floor.
- **Claude Code itself** records the measured session under `~/.claude` and remembers that you trusted the
  folder, as it does for every session. Step 15 removes both.
- **The captures are private.** They can hold the prompts, answers, paths and e-mail address of a live session.
  Every file is readable by your account alone (mode `600`, the directory `700`), and the directory ignores itself
  in git. Commit none of it, and paste no captured file anywhere. What `report.py` prints is made to be shared;
  still read it before you share it.
- It spends tokens: one short interactive session, and six short scripted ones.

## Before the hour

1. In a plain terminal, in this repository, on the machine to be measured (Linux, with `claude` signed in, `node`
   and `python3`):

   ```
   claude --version
   python3 tools/token-measurement/selftest.py
   ```

   It ends with `OK`. If it does not, stop: the kit is broken on this machine.
2. Make the capture directory:

   ```
   python3 tools/token-measurement/kit.py prepare
   ```

   It prints the directory, called `DIR` below, and the three commands for the next steps, ready to copy. Keep
   this checkout where it is until the end: the session runs the kit's files from it.

## The drive

3. **First terminal: the listener.** Paste the first printed command and leave it running. It prints
   `listening on http://127.0.0.1:…`, then one line per request.
4. **Second terminal: the session.** Paste the second printed command. Accept the question about trusting the
   folder: until you do, no status line and no hook runs. The status line stays blank; that is right.
5. **Third terminal: the checklist.** Paste the third printed command whenever you want to know what has arrived.
   Each row reads `captured` or `MISSING`. Run it after each step below; the row named there must have changed to
   `captured` before you go on.

Now type these in the **second terminal**, one at a time, and wait for each answer. If it asks for permission to
run `python3 pause.py`, allow it.

| # | Type | Then the checklist has | Written to |
|---|---|---|---|
| 6 | `Reply with the single word ready.` | *status-line payloads*, *first prompt answered* | `DIR/statusline.jsonl`, `DIR/hooks.jsonl` |
| 7 | `Run python3 pause.py, then read the file pause.py and tell me how many lines it has.` | *turn with tools*. A minute or two after step 6, *telemetry requests* and *token counts* too: look before you go on, because nothing later is worth driving without them | the same, and `DIR/otlp/` |
| 8 | `Use the Agent tool with subagent_type general-purpose and run_in_background true. Its task: run the command python3 pause.py three times, one after another, as separate tool calls, then reply done. Do nothing else while it works.` Then type nothing until its report arrives, at least two and a half minutes later. | *background helper, started and stopped* | the same |
| 9 | `Use the Agent tool with subagent_type general-purpose and run_in_background false, and wait for its result. Its task: run the command python3 pause.py twice, one after another, as separate tool calls, then reply done.` | *foreground helper, started and stopped* | the same |
| 10 | `/compact` | */compact* | the same |
| 11 | `/clear`, then `Reply with the single word ready.` Do the pair three times. | *three /clear* | the same |
| 12 | `/exit`. Then run the second command again with ` --continue` at its end, wait ten seconds, and type `Reply with the single word ready.` | *resume* | the same |
| 13 | `Run python3 pause.py four times, one after another, as separate tool calls.` Repeat it until every row reads `captured`. | *one request refused*, *one request held*, *a request after the held one*, *headers helper called twice or more* | `DIR/otlp/requests.jsonl`, one `DIR/otlp/<number>.body` per request, `DIR/otlp/helper-calls.jsonl` |

Then `/exit` the session, and stop the listener with Ctrl-C in the first terminal.

**If a row stays `MISSING`:**

- *Status-line payloads*: the trust question was not accepted. `/exit`, and start the session again.
- *Foreground helper*: the agent ran it in the background. Ask again, with the words "wait for its result before you
  answer".
- *Telemetry requests*: wait one more minute (the harness sends once a minute). If there are still none, `/exit`, run
  the session command again with ` --continue`, and in the third terminal look at `DIR/otlp/helper-calls.jsonl`: no
  file means the harness never ran the headers helper. **That is a finding, not a fault of the kit**: record it
  (§ 7.3 has a row for it) and go on without the telemetry rows.
- *Request held*: the sender may wait without limit. If it is still held after ten minutes, record that and go on.
- *Headers helper called twice or more*: the kit asks for a call every five minutes instead of the default 29. One
  call only, ten minutes in, is a finding too.

## The costs, and the findings

14. In the first terminal, with the machine otherwise as quiet as you can make it:

    ```
    python3 tools/token-measurement/timing.py statusline --dir DIR
    python3 tools/token-measurement/timing.py helper --dir DIR
    python3 tools/token-measurement/timing.py harness --dir DIR
    python3 tools/token-measurement/report.py --dir DIR --facts
    ```

    The first two are M4(b) and M4(c). The third is M4(a): six scripted sessions of at least three minutes each,
    with telemetry off and on in turn, and it needs nobody at the keyboard. Each prints its figures and adds them
    to `DIR/timing/results.jsonl`; a run that failed, or that did not do the work it times, writes no figure and
    says so. In M4(a) compare the runs' `turns`: a run with a different number did different work, so repeat the
    command. The last command prints the findings of M1 to M3. Copy its output and the timing figures to the card.

    How to read the findings: whether cost rises **while only a helper works** is in the *Timeline*, in the `status:`
    lines after the background dispatch and before its `SubagentStop`. Whether a token figure is a gauge or a
    running total is in the `in=` and `out=` of the same lines, and what resets is in the lines after each
    `SessionStart`. Whether a failed request is sent again is under *requests*, as *points sent again in*.

## Removing everything

15. Keep `DIR` only until the scrubbed fixtures the plan asks for are made. Then, with the session closed and the
    listener stopped:

    ```
    claude purge --dry-run DIR/work
    claude purge DIR/work
    python3 tools/token-measurement/kit.py remove --dir DIR
    ```

    The first lists what Claude Code kept about the measured session, and changes nothing: check that every entry is
    under `DIR/work` or named after it. The second deletes that. The third deletes the capture directory; it refuses a
    directory the kit did not make. Claude Code may also keep a helper's output in its own temporary directory: look for
    an entry ending in `token-measurement-…-work` in `/tmp/claude-$(id -u)/`, and delete it.

## What to know about the method

- **The status line is captured with a setting for that one session**, not with the seat's `wrapped_statusline` as the
  plan first put it. The script receives the same payload, and no other session on the machine is changed.
- **The measured session leaves out your own settings**, so its model is your account's default and your plug-ins are
  off. M4(a) compares two such sessions with each other.
- **Fork mode is off in the measured session.** With it on, which is the default, an interactive session cannot wait for
  a helper, and there would be no foreground dispatch to capture.
- **The status line is redrawn every five seconds**, because the harness's own redraws can stop while only a helper works.
- **M4(c) times a stand-in.** The real helper is a subcommand of `fleet-reporter.js` that is not written yet, and that file
  is much larger. Time the real one the same way when it exists. M4(b)'s *after* figure is taken then too:
  `timing.py statusline --dir DIR --reporter FILE` with the changed file.
- M4(a)'s figure holds the harness and every process it waited for, the headers helper included.

**Checked against the vendor's documentation on 2026-12-31** (Claude Code 2.1.358): the telemetry variables the kit sets,
`otelHeadersHelper`, `refreshInterval`, `--settings`, `--setting-sources`, `CLAUDE_CODE_FORK_SUBAGENT` and `claude purge`.
The documentation does not say whether or how the exporter sends a failed request again, or how long it waits.

**Not tried:** the kit has run on invented input only. No Claude Code session has been started with it, so the first
minutes of the drive are its first real use.
