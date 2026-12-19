<p align="center">
  <img src="assets/claycli-banner.svg" alt="ClayCLI" width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/node-18%2B-5fa04e?logo=node.js&logoColor=white" alt="Node 18+">
  <img src="https://img.shields.io/badge/dependencies-zero-7c5cff" alt="Zero dependencies">
  <img src="https://img.shields.io/badge/works%20with-Claude%20Code-d97757" alt="Works with Claude Code">
  <img src="https://img.shields.io/badge/safety%20locks-on%20by%20default-2ea44f" alt="Safety locks on by default">
  <img src="https://img.shields.io/badge/price-free-ff7ab6" alt="Free">
</p>

<p align="center">
  <b>Stop clicking around in Clay.</b><br>
  Tell Claude what you want in plain English, and it does it for you.
</p>

```bash
$ node clay.mjs credits 12345
{ "basic": 10000, "longExpiry": 1000, "centsPerCredit": 1 }

$ node clay.mjs GET /tables/t_xyz/count
{ "tableTotalRecordsCount": 40000 }

$ node clay.mjs PATCH /tables/t_xyz/run '{"fieldIds":["f_abc"]}'
ERR BLOCKED: this runs a column and can spend credits.
    Do a 10-row test first, check credits before/after.

$ node clay.mjs locks
{ "locks": "on" }   # paid runs and deletes stay blocked
```

## ✨ What you can do with it

| | |
|---|---|
| 🧱 **Build and change tables** | Add, rename, move, hide or delete columns. Write prompts and formulas. |
| 🚀 **Load leads in bulk** | Thousands of rows in seconds. |
| 🔍 **Read every single row** | Even in huge tables that freeze your browser. |
| ✅ **Check a table before you push it** | Count rows, find empty fields, catch problems before they hit a campaign. |
| 📋 **Copy a table's setup** | Start a new table from one that already works, or duplicate it outright. |
| 🎯 **Run columns on the rows you pick** | Test on 10 rows before you spend on thousands. |
| 🏆 **Reuse your winners** | Duplicate the table behind your best campaign, load new leads into it, then tweak it for the new copy. This is how I use it 99% of the time. |

## 🤖 How it works

<p align="center">
  <img src="assets/claycli-how-it-works.svg" alt="You talk to Claude Code, Claude Code runs clay.mjs, clay.mjs checks the safety locks and talks to Clay" width="100%">
</p>

The Clay web app talks to Clay's servers with ordinary web requests. This tool sends those same requests from your computer, logged in as you. Claude Code reads the docs in this folder, so it knows which command to run for whatever you ask.

<p align="center">
  <img src="assets/claycli-chat-demo.svg" alt="Example conversation with Claude Code" width="100%">
</p>

## ⚡ Set it up in 2 minutes

1. Download this repo (green **Code** button, then **Download ZIP**) or clone it.
2. Open Claude Code, or Codex, Cursor, or any AI that can run commands on your computer.
3. Point it at the folder and paste this:

```text
Read the README and GUARDRAILS in this folder and set up the ClayCLI for me. Check that I have Node 18+, create the login file, then show me how to copy my Clay cookie into it myself. Don't ask me to paste the cookie in this chat. When I'm done, test the connection and keep the safety locks on.
```

That's it. The AI walks you through the rest. After that, just ask for what you want, like *"list all the columns in this table"* with your table link.

> [!IMPORTANT]
> Your Clay cookie works like a password. It stays on your computer, so never share it with anyone, not even a teammate. They should use their own.

> [!NOTE]
> Uploading this to the normal Claude or ChatGPT chat won't work properly. The tool needs to run on your computer.

## 🔒 Safety locks

The locks are **on by default**. While they're on, the tool blocks:

- 💸 running columns (that's where credits get spent)
- ⚙️ turning auto-run on
- 🗑️ deleting anything

Say *"turn the ClayCLI locks off"* when you're ready, and *"turn them back on"* when you're done.

> [!WARNING]
> The locks don't cover adding new sources like Find Companies, so check the cost before you add one. And please read [GUARDRAILS.md](GUARDRAILS.md) before you run anything paid. It covers the mistakes I made so you don't burn a pile of Clay credits like I did 🙃

## 📚 Docs

| File | What's in it |
|---|---|
| [COMMANDS.md](COMMANDS.md) | Every command, with a plain-English line on what it does |
| [GUARDRAILS.md](GUARDRAILS.md) | How to keep credit spend under control, and where I tripped up |
| [reference/endpoints.md](reference/endpoints.md) | Every Clay endpoint I know about, plus the weird stuff that'll catch you out |
| [Full guide](#-full-guide) | The manual setup and everything else, below |

> [!CAUTION]
> This is a homemade tool, not an official Clay product. It uses Clay's internal API, which Clay can change at any time, so things may break. Use it at your own risk.

---

# 📖 Full guide

Clay doesn't give us a proper API for building tables. Everything you can click in
Clay, though, the web app does by sending ordinary web requests to Clay's own
servers. This tool sends those same requests from your terminal, logged in as you.

That means you (or Claude Code) can add columns, read every row of a 40,000-row
table, copy a table's setup, check how many credits a column has eaten, or bulk
load leads, without clicking through the UI or waiting for a giant table to render.

It's two files that do the real work:

- `clay.mjs` runs in your terminal with Node. Use this 95% of the time.
- `clay-crud.js` runs inside a Clay tab in your browser. Only needed if you'd rather
  work from the browser console.

Every command, with a plain-English line on what it does, is in **COMMANDS.md**.

Before you run anything that costs money, read **GUARDRAILS.md**. It's short, and it
exists because I've already paid for the lessons in it.

---

## What you need

- **Node 18 or newer.** Check with `node -v`. If it's older or missing, install the
  LTS version from nodejs.org.
- **Your own Clay login**, with access to the workspace you'll work in.
- Nothing else. There are no packages to install.

---

## Step 1. Put the folder somewhere sensible

Unzip `clay-cli` anywhere you like, for example `~/tools/clay-cli`. Open a terminal
in that folder:

```bash
cd ~/tools/clay-cli
```

Run the help to make sure Node is happy:

```bash
node clay.mjs --help
```

---

## Step 2. Give it your login (your cookie)

The tool logs in the same way your browser does: with your session cookie. You copy
it once from Chrome, and it lasts until Clay logs you out.

Treat this cookie like your password. Anyone who has it can do anything in Clay as
you, including spending credits. It stays on your laptop, in a file only you read.

1. Open Chrome and go to app.clay.com. Make sure you're logged in and can see your
   workspace.
2. Open DevTools: `Cmd + Option + I` on a Mac, `F12` on Windows.
3. Click the **Network** tab.
4. In the filter box at the top of the Network tab, type `api.clay.com`.
5. Click into any table in Clay so some requests show up in the list.
6. Click one of those requests. On the right, open **Headers** and scroll down to
   **Request Headers**.
7. Find the line called `cookie`. Right-click it and choose **Copy value**. It's one
   very long line full of semicolons. You need all of it.
8. Create a file called `.clay-auth.json` in your home folder (so on a Mac,
   `/Users/<you>/.clay-auth.json`) with this inside, pasting your cookie between the
   quotes:

   ```json
   {
     "cookie": "paste the whole thing here"
   }
   ```

   There's a template in `.clay-auth.example.json` if you want to copy it.

A couple of things that trip people up:

- Don't use `document.cookie` in the console to grab it. That skips the one cookie
  that actually logs you in (it's hidden from JavaScript on purpose), so you'll get
  401 errors.
- Keep the file in your home folder, not inside a Git repo. If you do keep it next
  to the script, the included `.gitignore` stops it being committed, but home is safer.
- If you want it somewhere else, point the tool at it:
  `export CLAY_AUTH_FILE=/path/to/.clay-auth.json`

---

## Step 3. Check it works

Find your workspace id. It's the number in the address bar when you're in Clay:
`app.clay.com/workspaces/12345/...` means your workspace id is `12345`.

```bash
node clay.mjs credits 12345
```

You should see your credit balances, something like:

```json
{
  "basic": 10000,
  "longExpiry": 1000,
  "agentAllowance": 500,
  "centsPerCredit": 1
}
```

If you get that, you're set up. `basic` is the number to watch. It's the shared pot
everyone on the workspace draws from.

If you get `401` or `You must be logged in`, the cookie is wrong or has expired. Go
back to Step 2 and copy it again.

If you get `403 You do not have proper access`, your cookie works but belongs to an
account that can't see that workspace or table.

---

## Step 4. Everyday use

The shape of every command is:

```
node clay.mjs <METHOD> <endpoint> '<json body, if there is one>'
```

Ids come straight from Clay's URLs. In
`app.clay.com/workspaces/12345/workbooks/wb_abc/tables/t_xyz/views/gv_123`
the table id is `t_xyz` and the view id is `gv_123`. Column ids (`f_...`) come from
reading the table.

### Look around (all free)

List every table in the workspace:

```bash
node clay.mjs GET /workspaces/12345/tables
```

See a table's full setup: every column, its prompt, its model, its run conditions,
and whether auto-run is on:

```bash
node clay.mjs GET /tables/t_xyz
```

Count rows:

```bash
node clay.mjs GET /tables/t_xyz/count
```

See what a table has spent in the last week, column by column:

```bash
node clay.mjs GET "/workspaces/12345/realtime-credit-usage/table/t_xyz/column/recent?days=7"
```

### Change things (free, but be careful which table you're in)

Add a plain text column:

```bash
node clay.mjs POST /tables/t_xyz/fields '{"name":"Notes","type":"text","typeSettings":{"dataTypeSettings":{"type":"text"}}}'
```

Rename a column:

```bash
node clay.mjs PATCH /tables/t_xyz/fields/f_abc '{"name":"Company Name FINAL"}'
```

Move a column to sit after another one:

```bash
node clay.mjs PATCH /tables/t_xyz/views/gv_123/fields/f_abc '{"afterFieldId":"f_def"}'
```

Add rows with values already filled in:

```bash
node clay.mjs POST /tables/t_xyz/records '{"records":[{"cells":{"f_abc":"Acme Ltd","f_def":"acme.com"}}]}'
```

Turn auto-run off on a table (do this on every new or cloned table before you load
anything into it):

```bash
node clay.mjs PATCH /tables/t_xyz '{"tableSettings":{"AUTO_RUN_ON":false}}'
```

### Delete things

Deletes are blocked while the safety locks are on (they are by default), because
they can't be undone. Export what you need first. Then either unlock just that one
command:

```bash
CLAY_ALLOW_DELETE=1 node clay.mjs DELETE /tables/t_xyz/fields '{"fieldIds":["f_abc"]}'
```

or turn the locks off altogether (see "Turning the safety locks off" below).

### Run a column (this is the one that costs money)

Running enrichment, AI, Claygent, or finder columns spends credits or AI budget.
While the locks are on, the tool blocks it unless you add `CLAY_ALLOW_SPEND=1` (or
turn the locks off). The routine every time is:

1. `node clay.mjs credits 12345` and write the number down.
2. Run on 10 rows only (by row id, see below).
3. `node clay.mjs credits 12345` again. Compare.
4. Multiply what those 10 rows cost by the full row count. That's your bill. If
   you wouldn't sign off on that number, stop.

```bash
CLAY_ALLOW_SPEND=1 node clay.mjs PATCH /tables/t_xyz/run '{"fieldIds":["f_abc"],"runRecords":{"recordIds":["r_1","r_2","r_3"]},"forceRun":false,"callerName":"clay_cli"}'
```

Run by row ids rather than by view. Runs by view tend to sit there looking
triggered and never actually go.

### Turning the safety locks off

The locks are there to stop accidents, not to slow you down. If they're getting in
your way, switch them off with one command, and back on just as easily. The tool
remembers your choice until you change it.

```bash
node clay.mjs locks off
```

```bash
node clay.mjs locks on
```

```bash
node clay.mjs locks
```

The last one just tells you whether they're on or off right now.

If you're using Claude Code, you don't need to remember any of this. Just tell it
"turn the ClayCLI locks off" (or "on"), and it runs the command for you.

With the locks off, nothing stops a paid run or a delete except you, so the habits in
GUARDRAILS.md matter even more.

---

## Using it from a script

For anything bigger than a one-off command, write a small `.mjs` script next to
`clay.mjs` and import what you need:

```js
import { api, credits, fetchAllRecords } from "./clay.mjs";

const WS = "12345";
const T = "t_xyz";

console.log("Before:", await credits(WS));

const { rows, fields } = await fetchAllRecords(T);
const nameCol = fields.find((f) => f.name === "Company Name").id;
const empty = rows.filter((r) => !r.cells[nameCol]?.value);
console.log(`${rows.length} rows, ${empty.length} with no company name`);
```

Run it with `node myscript.mjs`.

- `api(endpoint, method, body)` is the one to use in scripts. It retries if the
  network hiccups, but stops dead on a login problem so a long job never half-runs
  on a dead cookie.
- `fetchAllRecords(tableId)` reads every single row, and refuses to hand you a
  partial result if anything goes missing.
- `credits(workspaceId)` returns your balances.
- `runColumn(tableId, fieldIds, { recordIds })` runs a column on specific rows
  (blocked while the locks are on, unless `CLAY_ALLOW_SPEND=1`).
- `setLocks(true | false)` and `lockStatus()` switch and read the safety locks.

---

## Using it with Claude Code

Point Claude at this folder and tell it what you want in plain English, for example
"list the columns in t_xyz and tell me which ones are AI columns" or "add a Notes
column after Company Name".

Before you let it loose, put your own rules in the project's `CLAUDE.md`: which
clients it's allowed to touch, that it must ask before anything that spends, and
that it never runs a column without a 10-row test. GUARDRAILS.md has a block you can
copy. Claude will follow those rules every session, and the safety locks in
`clay.mjs` catch it if it forgets.

The folder also has its own `CLAUDE.md`, so Claude already knows how to use the tool
and how to switch the locks when you ask it to.

---

## The browser version (optional)

If you'd rather work from Chrome: open any Clay page, open the DevTools **Console**,
paste the whole of `clay-crud.js`, and press Enter. You now have
`window.ClayCRUD` with helpers like:

```js
await ClayCRUD.listColumns({ tableId: "t_xyz" });
await ClayCRUD.moveColumn("Status", { toIndex: 0 }, { tableId: "t_xyz", viewId: "gv_123" });
await ClayCRUD.exportRows({ tableId: "t_xyz", viewId: "gv_123" });
```

This one uses whatever account your browser is logged into, so check the workspace
in the address bar first. It has no safety locks, so be twice as careful.
If a table is huge, run it from a light page like the Clay home screen and pass
the table id, otherwise the tab freezes trying to draw all the rows.

---

## When it stops working

| You see | What it means | What to do |
|---|---|---|
| `401` / `You must be logged in` | Cookie expired (logging out of Clay kills it too) | Copy a fresh one, Step 2 |
| `403 You do not have proper access` | Your account can't see that table | Check the workspace id and that you have access |
| `BLOCKED: ...` | A safety lock caught it | Read the message. Unlock that one command, or run `node clay.mjs locks off` |
| `fetch failed` | Network blip | Try again, or use `api()` in scripts, which retries |
| A call that used to work now 404s | Clay changed their app | Do the action by hand with the Network tab open and copy the new request |

All the endpoints we know about, plus the odd behaviour that'll waste your afternoon
if you don't know it, are in `reference/endpoints.md`.

---

## Keeping your account safe

- Your cookie never goes in Slack, email, a doc, a ticket, a screenshot, or a Git
  commit. Not even to a teammate. They get their own.
- If you think it leaked, log out of Clay in your browser. That kills the session
  and the cookie stops working everywhere.
- When you leave a project or hand over a laptop, delete `~/.clay-auth.json`.
