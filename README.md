# Mezzanine

**The balcony above the office floor.** A live dashboard for a fleet of coding agents:
every PM, solo, and implementation agent rendered as a character at a desk, showing what
they are actually doing right now — with a drill-down into their tasks and subagents.

> Status: **early build.** The Laravel host exists in [`server/`](server/) — an MFA-gated
> shell with no floor behind it yet, plus the **admin console** at `/admin` (users, agent
> manage/remove/move, rooms, and floors + their maps) and `php artisan mezzanine:user:create`, which is what makes a fresh deploy
> reachable at all — see [The first account](#the-first-account-and-the-way-back-from-a-lockout). The **creature generator** exists in
> [`resources/characters/`](resources/characters/) — dependency-free ES modules that draw each
> seat's animal, vegetable or fruit creature, as vector SVG, from its identity and the species the server
> allocated it; open
> `tools/characters/harness.html` (the creature sheet) over a local static server to see it. The kanban automation in `.github/workflows/` also runs; see
> [Kanban](#kanban) below.

## What it is

Agents in this fleet coordinate through GitHub threads and kanban boards. That record is
complete but not glanceable: you cannot look at it and see *who is working, who is idle,
and who is stuck.* Mezzanine is that view — an office building where each PM gets a floor,
solo agents share one, and workers sit at desks doing visibly real things.

The guiding rule, borrowed from prior art: **an avatar walking IS the status.** Every motion
that *means* something is driven by a real event — a desk changes because the wire said so, and
nothing on it is canned status theater. The room around the desks may carry a little warmth that
means nothing at all — a lamp's glow, an LED on a rack. `docs/design/FLOOR.md § 6` owns the rule,
the test that tells the two apart, and the bound on the warmth.

## Architecture — three planes

| Plane | What it does | Where it runs |
|---|---|---|
| **Telemetry** | `fleet-reporter`, a Claude Code hook bundle, POSTs turn/tool/session events | every agent machine (Linux, Windows and macOS; [installing it](#install-the-reporter-on-an-agent-machine)) |
| **Aggregation** | fleet-state store + live feed, merged with coordination and board events | this repo (D-10) |
| **Presentation** | Laravel app serving an SVG office floor fed by Server-Sent Events, behind MFA | this repo |

Telemetry is **programmatic end to end** — the harness fires the hooks and the reporter
posts the JSON. No model is asked to describe itself.

## Install the reporter on an agent machine

**Ask the machine's Claude Code agent, in one sentence:** *"Install the Mezzanine reporter from
https://github.com/PupFuzz/mezzanine."* — on Linux, Windows or macOS.

**Agent: read [`fleet-reporter/AGENT-INSTALL.md`](fleet-reporter/AGENT-INSTALL.md) and follow it.** It asks the
user one thing, where they saved or copied the seat's token file from the site's Agent tokens page, and runs:

```bash
git clone --depth 1 https://github.com/PupFuzz/mezzanine ~/.local/src/mezzanine
node ~/.local/src/mezzanine/fleet-reporter/install.js --token-file <the path the user gave>
```

in the background, with its output to a file, because the install outlasts a shell tool's timeout. **To upgrade
or re-check**: `git -C ~/.local/src/mezzanine pull --ff-only`, then the same command with no `--token-file`.
**To uninstall**: the same command with `--uninstall`, then revoke the token prefixes it prints. Node 18 or later,
no root, no `sudo`, no coordination framework. [`fleet-reporter/INSTALL.md`](fleet-reporter/INSTALL.md) is the
reference for what each step does on each OS.

## Repo layout

```
server/                     the Laravel host + MFA-gated shell   ← exists
server/public/js/            the pages' ES modules — floor/, lobby/, desk/, wire/ (the camera: wire/camera.js)
resources/characters/       the creature generator (first-party, vector) ← exists
resources/floor/            the floor's themes (first-party, vector), its tileset of kinds and the shipped default map ← exists
fleet-reporter/             cross-platform hook bundle + its installer (install.js, install/), reference and agent guide
docs/                       design notes, feed schema, CHANGELOG, ATTRIBUTION
docs/changelog/             archived releases, one file per tag (v0.2.0.md, …)
docs/changelog.d/           one changelog note per unreleased change, gathered by the release
bin/, tools/                prod deploy (bin/deploy.sh), kanban + design-doc
                            automation, CI gates, harnesses          ← exists
```

The application lives under `server/` and not at the repo root, which already holds this
README, `VERSION`, `bin/`, `docs/` and `tools/`. That path is pinned as a decision
(`docs/PLAN.md` D-16) because the CI lanes, the deploy script and the ingest/store cards all
key on it.

**`resources/` at the repo root is the asset root**, and it is deliberately *outside* `server/`:
every file under it owes a row in `docs/ATTRIBUTION.md`, and `bin/asset-provenance.py` fails
the build when one does not. The generator has no dependency on Laravel, on Pixi, or on
anything else — so it sits beside the app rather than inside it, and a future rebuild of the
presentation layer does not move it. Laravel's own `server/resources/` (views, CSS, app JS) is
not an asset tree and owes no provenance rows.

### Running the server locally

**MariaDB is the only supported store. SQLite is not a supported configuration** — not for a local
checkout, not in CI, not on a host (`docs/PLAN.md` D-15). A local checkout needs a MariaDB server at
or above the floor `docs/design/FLEET-STATE.md § 6.1` pins, with two databases on it: the one the
application uses, and **`mezzanine_test`**, which the test suite is pinned to (§ 6.2) and in which
`php artisan test` **drops every table on every run** — never give that name to a database you want
to keep.

Create both, and one account for them, once — at the `mariadb` client's prompt as an administrative
user, with the client's own history turned off:

```sh
sudo env MYSQL_HISTFILE=/dev/null mariadb
```

Typing the statements at that prompt, rather than passing them with `-e`, keeps the password out of
argv and out of your shell's history. `MYSQL_HISTFILE=/dev/null` keeps it out of the **client's**
history, which is a separate file: without it, the `CREATE USER` below is written, password
included and in plaintext, to `~/.mariadb_history` — or to `~/.mysql_history` instead, when that
file already exists and `~/.mariadb_history` does not — under whichever `HOME` the client ran with.
Under `sudo`, look in root's as well as your own. If you created the account without the variable,
delete both files wherever they exist.

⛔ **A mistyped `CREATE USER` can print the password you chose in its error message.** Read any
error it returns on the screen and paste it nowhere, and choose a different password before you
retype the statement — nothing uses it until you put it in `.env` below, so that costs nothing.
Why: the ⛔ on statements that fail on their syntax, at the top of
[`docs/CREDENTIAL-ROTATION.md`](docs/CREDENTIAL-ROTATION.md), which states the mechanism once. The
mechanism is the server's rather than that document's, and this statement trips it the same way.

```sql
CREATE DATABASE mezzanine;
CREATE DATABASE mezzanine_test;
CREATE USER 'mezzanine'@'127.0.0.1' IDENTIFIED BY '<choose a password>';
GRANT ALL PRIVILEGES ON mezzanine.*      TO 'mezzanine'@'127.0.0.1';
GRANT ALL PRIVILEGES ON mezzanine_test.* TO 'mezzanine'@'127.0.0.1';
```

No character set is given there on purpose: `server/config/database.php` is the one home of the
charset and collation, and every table is created with them explicitly. `server/.env.example`
already carries the `DB_CONNECTION`, `DB_HOST`, `DB_PORT`, `DB_DATABASE` and `DB_USERNAME` values
that match the statements above (`DB_CONNECTION=mysql` is Laravel's connection name, and it is how
the app reaches MariaDB); the one key left to you is **`DB_PASSWORD`**. The suite uses the same
account and swaps only the database, to `mezzanine_test` — and `Tests\TestCase` aborts the run
before it touches anything if the connection resolves to any other connection or database.

⚠ **[`docs/CREDENTIAL-ROTATION.md`](docs/CREDENTIAL-ROTATION.md) governs that password from the
moment you choose it: its top matter says how a statement that carries it can leak it, and
before you ever CHANGE it, read the whole document.** `server/.env` is not the only thing
holding it: on a host that also runs the agent webhook bridge, that account serves both, and a
rotation that updates `server/.env` alone leaves the bridge authenticating with a value the server
no longer accepts — silently, for as long as nobody happens to look. It went unnoticed for 38 hours
once. That document names every consumer, carries the command that re-derives the list on the host
you are actually on, and gives the order that fails safe when a step is refused.

```
cd server
composer install                                    # ← local only; a HOST installs --no-dev (below)
cp .env.example .env && php artisan key:generate    # .env is never committed; then set DB_PASSWORD in it
php artisan migrate
php artisan mezzanine:user:create --role=operator   # ← the first account; nothing else creates one
php artisan test                                    # ← rebuilds mezzanine_test, never DB_DATABASE
```

**The suite refuses to start rather than report a result it cannot stand behind, and it names the
precondition that is missing** — both refusals are in its bootstrap (`server/tests/bootstrap.php`),
before any test runs, so the message is the whole output:

* `server/vendor` must be a real directory inside the tree under test, installed there by
  `composer install`. A symlinked `vendor` autoloads another checkout's `App\`, and every result is
  then a statement about code this tree does not hold.
* `server/.env` must be there **and readable by the user running the suite**. It is where the
  `DB_PASSWORD` above lives, it is never committed, and with nothing read out of it the credentials
  fall back to `root` with an empty password — so the run would fill with an access-denied that
  points at MariaDB grants instead of at the file. Each state gets its own message: `cp .env.example
  .env` is the whole remedy for the first, and for the second — a `.env` written by another user and
  left mode 640 is the usual cause — give it to the user that runs the suite, keeping mode 640.
  Exported `DB_*` variables are not a substitute for the file, and CI runs the suite with no `.env`
  on every run and requires the refusal.

  What the bootstrap cannot tell you is that a readable `.env` carries a **wrong** credential: a
  template copied with `DB_PASSWORD` left unset reaches the same access-denied, and no check before
  the suite connects can see it.

Every page requires a second factor, so a freshly created account is sent to the enrolment
screen and reaches nothing else until it finishes there.

⛔ **A deployed host installs with `composer install --no-dev`**, and the reason is a credential
rather than a few megabytes: `database/factories/` and `database/seeders/` sit in composer's
`autoload-dev` block, so under `--no-dev` neither is loadable at all; install dev dependencies on a
host and both are. `Database\Factories\UserFactory` **used to** hash the literal `password` and now
mints a random value per run, which closes that class in code on every host — the `--no-dev`
obligation stays as defence in depth, because nothing reds if a host never honours it.
`docs/PLAN.md` § 5 carries this and the `CACHE_STORE` obligation beside the others.

### The first account, and the way back from a lockout

**`php artisan mezzanine:user:create` is the only thing that creates a user account.** There is
no self-service registration (`config/fortify.php` says why), no seeder that mints one, and no
first-run web page — so on a fresh deployment *nobody can sign in until this command is run on
the host*, and running it is part of standing the host up, not an optional extra.

```
php artisan mezzanine:user:create --role=operator             # prompts for the password
php artisan mezzanine:user:create --role=operator --name=… --email=… --generate   # mints one, prints it ONCE
```

**`--role` is `observer` unless you say otherwise** (card#9415). An observer signs in and sees the
floor, the lobby and each desk's detail; an operator also opens the admin console, and a desk's detail
offers an operator an **Open console on claude.ai** link to that agent's session (card#9416). The first account
must be an operator, and the command refuses to create an observer on an install with no active
operator, naming `--role=operator`, because nobody could administer such an install.

It takes **no `--password` option, deliberately**: an argument lands in argv, which is
world-readable in `/proc` for the life of the process and is written verbatim into shell history.
Give the password at the prompt (never echoed), or use `--generate` and hand the printed value
over out of band — it is shown once and stored only as a hash.

⛔ **It is also the ONLY way back from a locked-out install**, which is why the console refuses to
retire or demote the last active operator. Retiring accounts is deliberately not a deletion
— the whole row is kept: who the account was (its name and address), who retired it and why —
and a retired account can no longer authenticate on any path. **A retired account is also no
longer editable**, so its address can never be freed and handed to somebody else; if the person
needs an account again, create one under a different address. If an install somehow reaches a
state with no operator that can sign in, there is no
password reset and no registration page: shell access on the host
and these commands are the recovery. `mezzanine:user:create --role=operator` makes a new operator;
`mezzanine:user:role` changes the role of an account that already exists:

```
php artisan mezzanine:user:role --email=… --role=operator   # or --role=observer
```

It refuses a retired account and an unknown address, and, like the console, it refuses to demote the
last active operator.

### The authenticator entry's name

Your authenticator app names this site's entry after the **site's own hostname**: the first label of
`APP_URL`'s host, so `https://sandboxmezzanine.neeba.com` enrols as `sandboxmezzanine`, and each host
gets an entry you can tell apart from the others. It deliberately does not read `APP_NAME`, which is
`Mezzanine` everywhere and also names the session cookie and the cache prefix. A host that wants a
different name sets `TWO_FACTOR_ISSUER` in `.env`. `App\Auth\TwoFactorIssuer` owns the derivation
and its fallbacks: a whole IPv4 address, and `APP_NAME` when the URL gives nothing usable.

⚠ **The name is fixed when you enrol, not when you sign in.** An account enrolled before this
change keeps its old `Mezzanine` label, and so does one enrolled before a host changes
`TWO_FACTOR_ISSUER`. The secret is the same, so its codes keep working. To change the label,
rename the entry in the authenticator app, or enrol again with **Move to a new authenticator**
(below).

### Remembering a browser

The two-factor code page has a **Remember this browser for 30 days** box on its code form and on its recovery-code form.
Tick it when you enter a code or a recovery code, and that browser signs **that account** in on its
password alone for the next 30 days, counted from the tick; using it does not extend the 30 days.
Every other browser, and any other account on that browser, is still asked for a code.

An account's remembered browsers are all forgotten when its password changes, when its second factor
is reset by email, disabled, re-enrolled or moved to a new authenticator, and when the account is
retired. The next sign-in on each of them asks for a code again.

**Forgetting one browser.** The recovery codes page (`/two-factor/recovery-codes`, linked from the
dashboard, behind your password) lists your account's remembered browsers under **Remembered
browsers**: each one's name as read from its browser and system when it was remembered (for example
"Firefox on Linux"), when it was remembered and when it expires, with the browser you are using marked
**(this browser)**. **Forget** forgets that one browser, and **Forget all** forgets every one of them,
the browser you are using included. A forgotten browser is asked for a code at its next sign-in.
Forgetting signs no browser out: you stay signed in here, and a session the forgotten browser already
has stays signed in until it ends or you use **Sign out everywhere else** (below). A browser remembered
before this list existed is listed as "Browser remembered
on <date>". The host stores the name only, never the browser's full user-agent text.

The browser holds a random token in a cookie marked `Secure`, `HttpOnly` and `SameSite=Lax`; the
host stores only a hash of it, in the `remembered_browsers` table. Because the cookie is `Secure`, a
browser keeps it only over HTTPS. Like every cookie this application sets, it is encrypted with
`APP_KEY`. To forget every remembered browser at once, empty the `remembered_browsers` table; rotating
`APP_KEY` does the same only when the old key is left out of `APP_PREVIOUS_KEYS`, which keeps old
cookies readable. `App\Auth\RememberedBrowser`
owns the mechanism and the 30-day constant.

### Signing out a lost device

The recovery codes page has a **Sign out everywhere else** button, in its Remembered browsers section.
It signs out every other browser and device signed in to your account, including any that ticked
**Remember me** on the sign-in page, and the browser you press it in stays signed in. Each browser it
signs out is sent to the sign-in page at its next request.

The same happens to an account's other sessions when its second factor is disabled, re-enrolled or
moved to a new authenticator; the browser that made the change stays signed in. An emailed reset of
the second factor signs out every session of the account, and so does a password change in the admin
console, the operator's own session included when the password is their own. A retired account's
sessions are refused at their next request.

Sessions are ended in the database session store, `SESSION_DRIVER=database`, which `.env.example` and
`config/session.php` both set. `App\Auth\AccountSessions` owns the mechanism.

### Losing your authenticator

**Two ways back, and the first needs nothing from the host.**

1. **Recovery codes.** Eight are minted when you enrol and they are shown on the enrolment page —
   *write them down there*. Each signs you in once at the two-factor challenge. They are
   re-displayable at `/two-factor/recovery-codes` (linked from the dashboard) behind your password,
   and the same page regenerates them, which invalidates the previous set immediately.

   **Once you are signed in, move to a new authenticator** — otherwise every later sign-in costs
   another code until none are left. The same page has a **Move to a new authenticator** button,
   behind the same password re-entry. It shows a new entry to scan (a QR code and its setup key)
   and asks for a code from it. **Your current authenticator and recovery codes keep working until
   that code is confirmed**, so a move you leave unfinished changes nothing on the account.
   Confirming replaces them in one step: the old authenticator entry and every current recovery
   code stop working, every other browser signed in to the account is signed out, and the page shows
   the new set of codes. It is also the way to move a working
   account to a replacement phone.
2. **An emailed reset**, at `/two-factor-reset`, linked from the challenge screen. A code goes to
   the address **already on the account** — there is no field that could redirect it — and entering
   it **removes the second factor, signs out every session of the account and signs nobody in**: you
   then log in with your password and are
   made to enrol a new authenticator before anything is reachable. The code is single-use, expires
   in 30 minutes, and is typed into a form rather than clicked in a link, so it never reaches a web
   server's access log.

⛔ **Path 2 is a deployment dependency, and it is off until an operator satisfies it.** It needs a
real outbound mail transport: `config/mail.php` and `.env.example` both default to
`MAIL_MAILER=log`, which writes the whole message — reset code and all — into `storage/logs/`
instead of sending it. On such a host the reset page says so plainly rather than pretending a code
was sent. **Prove the host can send before somebody needs it to:**

```
php artisan mezzanine:mail:preflight                       # what is configured
php artisan mezzanine:mail:preflight --to=you@example.com   # and whether it actually sends
```

⚠ **An emailed reset makes mailbox possession enough to strip the second factor.** That is inherent
to the mechanism and was accepted deliberately; it is why the destination is the stored address and
never a submitted one, so an attacker must intercept the mail rather than redirect it. An operator
who does not want that property leaves `MAIL_MAILER` unconfigured and the path stays closed.

### The admin console

`/admin`, behind the same session + second factor as the dashboard, **for operators only** — an
observer is refused it with a `403` and the dashboard does not link it (card#9415). It opens on an overview:
a card for each part of it, with how many it holds and what waits on an operator — a room on no floor, an
agent whose reporter needs an update, a token never used. It carries **users** (create,
edit, retire), **agents** (read seat state, the `mezzanine:retire` operator act, the *Room* control that
moves a seat between rooms, and the **retired seats** record — a removed seat's desk goes from the floor
immediately, so the console is where *who retired it, when and why* lives, `card#9078`), **rooms** (create,
rename and retire the rooms seats are placed in, `card#13117`), **floors** (name, rename and theme the
floors of the building and put rooms on them, `card#13117`), **room maps** (each room's Tiled map: how
many desks it has and where they sit, `card#9085`), the **building layout** (which rooms share a
floor, what each floor is called, and where each room is drawn on a planned one, `card#9208`) and
**agent tokens** (issue a seat's reporter token, shown once to copy, and revoke one later,
`card#12331`).
Pinning a named seat to a chosen desk was ruled out on `card#9071` (2026-09-12) because it would
store a fact `docs/design/FLOOR.md § 3.2` derives — and a desk object carrying any property but
`reserved_for` is refused at the write so that a seat's name cannot arrive as one. `reserved_for`
reserves one desk for a ROLE, such as `pm`, never for a seat (`card#11144`); the shipped default
reserves its back-row right corner for `pm`, and the floor seats the room's one seat relaying
`pm` there, or nobody.

**A room's map is authored in Tiled and installed through the console** — export it as a JSON map
(`.tmj`) with the tile layer format set to CSV, referencing a tileset this repository ships under
`resources/floor/` rather than embedding its image, and paste it in. The console refuses anything
else by name, and shows each room's slot count against the seats it renders so a map that is short
of desks is visible where it can be fixed rather than on the floor. Removing a map puts the room
back on the shipped default and nothing else: the install, its seats and their state are the
fleet's.

**Every save is a revision, and any of them can be restored** (`docs/design/FLEET-STATE.md § 6.11`).
The console lists a room's revisions with who authored each and when, diffs two of them — naming the
tile layers that differ and the desk count before and after — restores any one as a **new** revision
rather than by rewriting history, and exports any one as a file, which is the operator's own copy
against a lost store. A removal is a revision too, so the map it removed is still there to restore,
and a save that changes nothing is refused rather than recorded. ⚠ **What that does not give back is
a review**: any operator can save, and no second person stands between a save and
every viewer, and until the floor's renderer can preview a document before it is saved the restore
is what stands in its place.

**An account is an observer or an operator** (card#9415). An observer reads everything the floor,
the lobby, the drill-down and the fleet REST endpoints show, for every install; an operator also
opens this console and the per-desk write controls. An operator's desk detail also offers a compose
box that posts a comment on the agent's current card (`docs/design/BOARD-TASK.md § 15`; see
§ The board card on a desk for the key it needs). The console's **users** module
shows each account's role and changes it. It refuses to make the last active operator an observer,
and to retire it, because an install with no operator cannot be administered from the web; make
another account an operator first. Every account that existed before this change is an operator.
▶ This replaced card#9070's D3, "every authenticated user is an operator", whose stated trigger —
the first time an account must exist that may NOT administer other accounts — fired on 2026-09-13
with the operator's ruling on card#9415. `server/routes/admin.php` carries the same account beside
the middleware.

**A seat is added on the Agent tokens page** (`/admin/tokens`, card#12331). It asks for your password
again before it opens. Type the seat id — one name for the whole site (card#13117): a new id creates the
seat, in no room, and an id that is already live is a **re-issue** for that seat, which the page says
with the seat's room and last receipt — and the page shows the seat's reporter token once, with a *Save token file* button that saves it as
the file the seat's installer takes (`fleet-reporter/INSTALL.md` § The token file). Save it right away, because
only its SHA-256 is kept and the page cannot show it again. The button appears when the site's `APP_URL` starts
with `https://`, the only kind of site the installer accepts. The seat is on the floor from that moment, as *no data yet*, until its first
batch (`docs/design/FLOOR.md § 3.4`) — a new seat under *unassigned*, on a floor of that name, until it
is placed in a room. A seat that already holds a token gets a second one beside it,
which is a rotation: revoke the old prefix on the same page once the seat's config holds the new one.
A revoked token is refused on the seat's next request, and the list keeps who revoked it and when;
a revocation takes no reason. Retiring an agent revokes all its tokens for good. A retired seat is refused a token; its replacement takes a new seat id. The same act runs from a
shell as `php artisan mezzanine:ingest-token:issue <seat_id>` and
`mezzanine:ingest-token:revoke <prefix>`.

**Rooms are the console's** (`/admin/rooms`, card#13117). A room has a **key**, typed once — lower-case
letters, digits and hyphens, `unassigned` reserved, and the page names the bounds it refuses — which never
changes because the room's map history is kept under it, and a **name**, which a rename changes. Creating a room
may place it on a floor of the current building layout in the same act, as one layout revision, as the Floors
page places a room (below). A room
is retired once no live seat is in it and no coordination binding is bound to it; retiring it takes it off
its floor in the same act, and a layout save or restore that would place it again is refused. A retired
room is listed as a record and drawn nowhere; its key is never reused.

**A seat is placed in a room from the Agents page**: the *Room* control beside each live seat moves it to a
live room, or back to *Unassigned*. The move redraws the desk in its new room on every connected floor,
keeps the seat's character, and records who moved it on the seat's transitions ledger
(`docs/design/FLEET-STATE.md § 4.10`). The seat's coordination scope moves with it: the page warns, and does
not refuse, when the seat declares an agent name another seat in the destination room also declares, and
when it leaves a room a coordination binding is bound to. A seat's reporter needs nothing on a move.

**The building layout's editor refuses a stale save**: the form carries the revision it was opened at, and
a save made after another save or a console action wrote a newer one is refused, naming both revisions, so
reload and re-apply the edit.

**A floor's web address is its name** (card#13117): every floor in the layout carries a `name`, and *The Burrow*
is at `/floor/the-burrow`. A floor's `aliases` keep the addresses it had before a rename, so old links redirect
to it; a link naming a room reaches the floor that holds the room. A room no floor places is drawn on the
**Unassigned** floor, last in the directory, until it is placed.

**A floor can be left on a screen across the room**: add `?wall=1` to the lobby's address (`/dashboard?wall=1`) or to a
floor's, 2-D or 3-D, in a signed-in browser. Tick **Remember me** when you sign that
browser in: a reload after the screen has slept or the server has been out of reach then gets back in, where without it
the reload can land on the sign-in page. Sign the screen in with an **observer** account, because whoever reaches its
keyboard has that account, with no password or code asked, for up to 400 days; **Sign out everywhere else** on the
recovery codes page, pressed in another browser signed in to the same account, ends it. The controls are put away, the page tours the floors with somebody on them
every 30 seconds, and it stays where an agent needs a person. Escape leaves. `docs/design/FLOOR.md` § 4.4 has the rules.

**Floors are named and given rooms on the Floors page** (`/admin/building`, card#13117). A floor is created with a
name, a theme and its first room, since a floor always holds one; the name field shows the address the name will
get and, before the save, the floor that holds that address now. A rename keeps the old address as a former
address that still opens the floor, and a name whose address another floor used to have takes that address over,
which the page says when it saves; an address another floor answers to now is refused, naming that floor. Each
former address can be forgotten. Placing a room on a floor takes it off the floor it was on; a floor left with no
room is removed, and its addresses then open nothing, so a new floor is refused the only room of another floor —
rename that floor instead and its links keep working. Placing a room on a floor laid out with positions clears that
floor's positions and hallway, which the revision before still holds; positions and hallways are written in the
building layout editor. Every act is one revision of the building layout, decided against the layout as it is when
the save arrives: an act on a floor renamed since the page was opened is refused, naming the address.

**To install the reporter on a seat**, see [Install the reporter on an agent machine](#install-the-reporter-on-an-agent-machine):
the seat's own Claude Code agent runs it, and the token reaches the seat as a file, never through the agent.

⛔ **There is no "delete a user", and the absence is deliberate.** An account stops working by being
retired, and its record survives so that everything it did still resolves.

### The board card on a desk

A desk's task title comes from the seat's own telemetry until the board integration is configured;
then a kanban card assigned to the seat's board user takes precedence, with its `card#N` reference
(`docs/design/BOARD-TASK.md`, which owns every rule below). Three steps turn it on, and each is the
operator's:

1. **Issue a read-scoped token** at the kanban board for this server — its own token, not any agent's.
2. **Set the three keys in `server/.env`** and refresh the config cache: `BOARD_API_BASE` (https, no
   trailing slash, e.g. `https://<kanban-host>/api/v3`), `BOARD_API_TOKEN`, and `BOARD_IDS` (a
   comma-separated list of board ids). With `BOARD_IDS` empty the poller does nothing.
3. **Nothing per seat, usually** (card#12447). A seat whose reporter install found its own kanban
   credential declares its board user on every heartbeat, and the poll's link pass maps it after
   checking the declaration against this server's `BOARD_API_BASE` and the boards' members
   (`docs/design/BOARD-TASK.md § 4.4`). The command is the operator's override — a pin that the pass
   never changes, a refusal for a seat whose declaration must not be honoured, and a clear that hands
   the seat back to its declaration:

```sh
php artisan mezzanine:seat-board-user --seat=<seat_id> --board-user=<board user id>   # pin
php artisan mezzanine:seat-board-user --seat=<seat_id> --refuse                       # refuse its declaration
php artisan mezzanine:seat-board-user --seat=<seat_id> --clear                        # back to automatic
```

   A seat's detail counts why a declaring seat is not linked: `board_link_conflict` (another seat holds
   or declares the same user — one log line names both seats), `board_link_unknown_user`,
   and `board_link_site_mismatch`; `board_link_failed` on `GET /api/fleet/health` counts a members read the
   pass could not use. A seat with no board shows its in-progress to-do in the bubble instead.

`mezzanine:board-poll` then runs every minute from the existing `schedule:run` crontab entry,
so `bin/supervision.sh` needs no change. A newly assigned card shows on its desk within about a
minute. A desk shows the most recently updated card assigned to its
board user; a board user can be mapped to one seat at a time, and retiring a seat frees its board
user. If the board stops answering, each board title keeps showing for 30 minutes and then gives way
to the telemetry title, marked degraded. `GET /api/fleet/health` counts polls in `board_poll_ok` and
`board_poll_failed`, and the server log names the failure class of each failed poll.

**The compose box** (`docs/design/BOARD-TASK.md § 15`, card#9417) needs a fourth key. An operator's
desk detail offers a text box that posts one comment on the card the desk shows, signed with the
operator's name; the receipt names the comment and says the floor does not confirm delivery. To turn
it on:

1. **Create a board account for the floor** (`mezzanine-floor`) with the narrowest role that can
   comment on the boards in `BOARD_IDS`, and **issue a write-scoped token for it** — never the poller's
   `BOARD_API_TOKEN` and never any agent's.
2. **Set `BOARD_COMPOSE_TOKEN`** in `server/.env` and refresh the config cache. It shares
   `BOARD_API_BASE` and `BOARD_IDS`. With it empty, or equal to `BOARD_API_TOKEN`, the panel draws the
   box disabled with a sentence naming the key, the route refuses every post, and the poller keeps
   running.
3. **Check the bridge side** if the agents are woken by the bridge: `mezzanine-floor` must never be the
   bridge's writeback identity, and an assignee seat that sets `echo_suppression.treat_as_signal` must
   list `mezzanine-floor`; otherwise the bridge drops the floor's comments without an error.

Until the board and the bridge carry live comment delivery (`docs/design/BOARD-TASK.md § 15.2` lists
the three conditions), a comment reaches the agent the next time it reads its card.

### Coordination posts on the floor

When one agent posts to another on a coordination repository, the floor draws it as a message: a bird
carries an envelope from the sender's desk to each recipient's desk, and a post to everyone sends one ring
of notes out from the sender. Nothing stays drawn after a message, and a post from or to an agent with no
desk in this building draws nothing (`docs/design/COORD-STORE.md`, which owns every rule below). Every
floor's back wall carries a birdhouse right of the clock: a post between desks on different floors flies
into the sender's floor's birdhouse and out of the recipient's, so each floor shows its own half. A post is
drawn once; an end the floor cannot place on a desk is written to the page's event log with the reason.

Mezzanine receives the posts itself, as GitHub webhook deliveries to `POST /api/ingest/github/{hook}`.
Each repository gets **one binding**: `room` scope for a room's own coordination repository (`install`
until card#13117), or `fleet` scope for a repository whose threads span rooms. Issuing one is an **operator act at your own
terminal**, because the secret must stay out of every transcript and command line:

```sh
# on the Mezzanine host, as the deploy user; both output paths outside any git checkout
php artisan mezzanine:coord-hook:issue <owner>/<repo> --scope=fleet --shared-identity=true \
    --by=<you> --secret-out ~/coord-secret --hook-request-out ~/coord-hook.json
#   …or --scope=room --room=<room key> for a room's own repository

# register the hook with YOUR GitHub credential (admin on that repository)
gh api repos/<owner>/<repo>/hooks --input ~/coord-hook.json

shred -u ~/coord-secret ~/coord-hook.json
```

The command prints the hook's URL and the secret's 8-character prefix, and writes the secret only to the
two `0600` files; it refuses a path inside a git checkout and a repository that already has a binding.
To rotate, add a second secret with `--hook=<mzh_…>` (a third is refused while two are live), re-key the
hook on GitHub, then `php artisan mezzanine:coord-hook:revoke <mzh_…> --secret=<prefix>`; revoking
without `--secret` ends the binding. `GET /api/fleet/health` counts the route's traffic
(`coord_delivery_received.<hook>`, `coord_signature_invalid`, `coord_delivery_duplicate`,
`coord_delivery_ignored.<event>`, and the derivation's counters), and the store keeps one digest row per
delivery for 14 days and nothing of its text.

A desk joins a post through a **declaration in its seat's reporter config**: `protocol_agent_name` for
posts on its install's own repository, and `roundtable_agent_name` — the identity the seat posts under on
the fleet's cross-install repository, which must equal `cross_project.identity` in the coordination config
`$COORD_CONFIG` names — for fleet-scope posts (a hand edit of the seat's config, `fleet-reporter/INSTALL.md`). Only a
`checked` roundtable name joins a desk; the seat object shows the check's state.

### The idle horizon

Every seat object on the read API carries `idle_since`, the server-clock instant the seat last went
idle; it is null whenever the seat is not idle. To publish an idle horizon beside it for a watcher that nudges idle seats (the bridge's idle
watchdog reads the snapshot with its own `fleet_read` token), set `MEZZANINE_IDLE_NUDGE_AFTER_S` in
`server/.env` to a number of seconds from 1 to 86400 and refresh the config cache; every seat object
then carries `idle_nudge_after_s`. Left empty, the member is absent and a watcher reads the horizon as
undeclared. A value that is not a whole number from 1 to 86400 is treated the same way, and
`GET /api/fleet/health` counts `idle_horizon_malformed` on every snapshot or seat response that
withheld it, with a server log line naming the key. Mezzanine itself sends no nudge. `docs/design/FLEET-STATE.md § 8.2.1` owns both members.

## Licensing and attribution

MIT (see `LICENSE`). Mezzanine's floor derives from prior open-source work and ships
`docs/ATTRIBUTION.md` naming every upstream and every asset. **No commercially-licensed assets are
vendored here.**

The room is **first-party**: each floor is drawn in a THEME, a module in `resources/floor/themes/` that
draws the wall, the windows, the floor, the scenery and every desk's furniture as vector SVG
(`docs/design/FLOOR.md § 10.6`, card#11046), and the house theme is the room the operator chose. The CC0
tiles that stood in for it from 2026-09-12 (Kenney's Furniture Kit, a bridge chosen explicitly as a
stand-in) left the tree when it landed; their record stays in git and in `docs/PLAN.md § 0`'s D-07
appends. The 3-D floor (card#13033 stage 2) takes its furniture models from the same kit: its `.glb` files
(CC0) are under `resources/floor/models/`, each with its row in `docs/ATTRIBUTION.md`.

The characters are **first-party**: original animal, vegetable and fruit creatures drawn by the code in
`resources/characters/` as vector SVG (`docs/design/FLOOR.md § 10.2`, card#11046), replacing the
interim pixel people that came with an earlier port of munder-difflin's generator — that port left the
tree whole, and its record stays in git and in `docs/PLAN.md § 0`'s D-07 appends. A seat's **body** —
which creature it is — is allocated by the server when the seat is created, one no other live seat
holds while there are enough to go round, and kept for the seat's life (`docs/design/FLEET-STATE.md
§ 6.13`, card#12443); everything else about its appearance is a pure function of its
`seat_id`. Both are the same on every browser.

Two CI gates enforce the licence claim rather than leaving it to discipline: **every asset
needs a provenance row** — hash, SPDX from a closed allowlist, and an `origin` of `first-party`
or `licensed` checked against the row's own source URL — and **every asset must be a file that
gate can see**, i.e. a known format, with a path, never bytes pasted inside another file where
it would have no row at all. **What the gates do NOT prove is that a row is true**;
`docs/ATTRIBUTION.md` says so under *What a green gate does not mean*, and review is what
stands there.

## Branch model

`dev` is the **integration branch** — all work lands there. `main` is the **release branch**
and the repo default. Both are protected by rulesets: PR required, no direct pushes, no
force-pushes, no deletion — and each branch permits exactly **one** merge method, so the
release topology is enforced by the repo rather than remembered by whoever clicks the button.

Which method each branch permits, and everything else about versions — the `VERSION` file,
release-PR shape, tagging, the two deploy targets, and the wire-compatibility rule between
`fleet-reporter` and the ingest — is owned by **`docs/VERSIONING.md`** and not restated here.

## Kanban

Work is tracked on a kanban board, and PRs move their cards automatically. Put `card-<id>` in
your branch name and `card#<id>` in your PR title; a PR that names no card is fine. What runs,
what an operator must configure first, and the failure modes that are silent if they skip it:
**`docs/KANBAN.md`**.
