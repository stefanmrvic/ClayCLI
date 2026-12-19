# Clay CLI: command cheat sheet

Every command you'll need, in one place. Each one says what it does in plain words,
then the exact command.

**If you use Claude Code:** you don't need to type any of these. Just ask for the
thing in plain English ("count the rows in t_xyz", "turn auto-run off on this
table") and Claude will pick the right command from this file.

**For Claude:** run these from the `clay-cli` folder. Swap in the real ids from the
user's Clay URL. Follow GUARDRAILS.md before anything marked 💰 or 🗑️.

---

## Where the ids come from

Everything in Clay has an id, and you can read them straight off the address bar:

```
app.clay.com/workspaces/12345/workbooks/wb_abc/tables/t_xyz/views/gv_123
                        ^^^^^                       ^^^^^       ^^^^^^
                     workspace id                  table id     view id
```

| Id | Looks like | Where to find it |
|---|---|---|
| Workspace | `12345` | The number after `/workspaces/` in the URL |
| Table | `t_xyz` | After `/tables/` in the URL |
| View | `gv_123` | After `/views/` in the URL |
| Column | `f_abc` | Run "See a table's full setup" below and look up the column by name |
| Row | `r_...` | Run "List every row id" below |

In the commands below, replace `12345`, `t_xyz`, `gv_123`, `f_abc` and `r_...` with
your own.

---

## Setup and checks

**See all the commands**
```bash
node clay.mjs --help
```

**Check your login works and see your credit balance**
```bash
node clay.mjs credits 12345
```
`basic` is the shared pot of Clay credits. Run this before and after anything that
might cost money.

**Are the safety locks on or off?**
```bash
node clay.mjs locks
```

**Turn the safety locks off** (lets runs and deletes through)
```bash
node clay.mjs locks off
```

**Turn the safety locks back on**
```bash
node clay.mjs locks on
```

---

## Looking around (free, safe)

**List every table in the workspace**
```bash
node clay.mjs GET /workspaces/12345/tables
```

**List every workbook**
```bash
node clay.mjs GET /workspaces/12345/workbooks
```

**See a table's full setup**: every column with its id, type, prompt, model and run
conditions, plus whether auto-run is on (`AUTO_RUN_ON`)
```bash
node clay.mjs GET /tables/t_xyz
```

**Count the rows in a table**
```bash
node clay.mjs GET /tables/t_xyz/count
```

**List every row id**
```bash
node clay.mjs GET /tables/t_xyz/views/gv_123/records/ids
```

**Read specific rows**
```bash
node clay.mjs POST /tables/t_xyz/bulk-fetch-records '{"recordIds":["r_1","r_2"]}'
```

**Quick look at the first rows** (fine for a peek, not for big tables)
```bash
node clay.mjs GET "/tables/t_xyz/views/gv_123/records?limit=20"
```

**See what each column has spent in the last 7 days**
```bash
node clay.mjs GET "/workspaces/12345/realtime-credit-usage/table/t_xyz/column/recent?days=7"
```

**See each run on a table in the last 7 days and what it cost**
```bash
node clay.mjs GET "/workspaces/12345/realtime-credit-usage/table/t_xyz/run/recent?days=7"
```

**See spend across the whole workspace for a date range**
```bash
node clay.mjs GET "/workspaces/12345/credit-reporting/creditReportType/workspace?timeRange[startTime]=2026-12-01T00:00:00Z&timeRange[endTime]=2026-12-08T00:00:00Z"
```

**See which accounts are connected** (OpenAI, Gemini, finders; keys are never shown)
```bash
node clay.mjs GET /workspaces/12345/app-accounts
```

---

## Tables

**Turn auto-run OFF** (do this on every new or cloned table before loading rows)
```bash
node clay.mjs PATCH /tables/t_xyz '{"tableSettings":{"AUTO_RUN_ON":false}}'
```

**Create a new empty table** (inside an existing workbook, auto-run off)
```bash
node clay.mjs POST /tables '{"name":"My Table","type":"spreadsheet","workspaceId":12345,"workbookId":"wb_abc","tableSettings":{"AUTO_RUN_ON":false}}'
```

---

## Columns

**Add a plain text column**
```bash
node clay.mjs POST /tables/t_xyz/fields '{"name":"Notes","type":"text","typeSettings":{"dataTypeSettings":{"type":"text"}}}'
```

**Add a formula column**
```bash
node clay.mjs POST /tables/t_xyz/fields '{"name":"Full Name","type":"formula","typeSettings":{"formulaType":"text","dataTypeSettings":{"type":"text"},"formulaText":"{{f_first}} + \" \" + {{f_last}}"}}'
```

**Rename a column**
```bash
node clay.mjs PATCH /tables/t_xyz/fields/f_abc '{"name":"Company Name FINAL"}'
```

**Move a column so it sits after another one**
```bash
node clay.mjs PATCH /tables/t_xyz/views/gv_123/fields/f_abc '{"afterFieldId":"f_def"}'
```

**Move a column so it sits before another one**
```bash
node clay.mjs PATCH /tables/t_xyz/views/gv_123/fields/f_abc '{"beforeFieldId":"f_def"}'
```

**Hide a column**
```bash
node clay.mjs PATCH /tables/t_xyz/views/gv_123/fields/f_abc '{"isVisible":false}'
```

**Show a hidden column**
```bash
node clay.mjs PATCH /tables/t_xyz/views/gv_123/fields/f_abc '{"isVisible":true}'
```

**Change a column's width**
```bash
node clay.mjs PATCH /tables/t_xyz/views/gv_123/fields/f_abc '{"width":250}'
```

🗑️ **Delete a column** (permanent; blocked while locks are on)
```bash
CLAY_ALLOW_DELETE=1 node clay.mjs DELETE /tables/t_xyz/fields '{"fieldIds":["f_abc"]}'
```

---

## Rows

**Add rows with values filled in** (up to 5,000 per command)
```bash
node clay.mjs POST /tables/t_xyz/records '{"records":[{"cells":{"f_abc":"Acme Ltd","f_def":"acme.com"}},{"cells":{"f_abc":"Globex","f_def":"globex.com"}}]}'
```

**Edit one row**
```bash
node clay.mjs PATCH /tables/t_xyz/records/r_123 '{"f_abc":"New value"}'
```

🗑️ **Delete rows** (permanent; blocked while locks are on)
```bash
CLAY_ALLOW_DELETE=1 node clay.mjs DELETE /tables/t_xyz/records '{"recordIds":["r_1","r_2"]}'
```

---

## Running columns 💰 (this is where money goes)

Read GUARDRAILS.md first. Every time: check credits, run on 10 rows, check credits
again, multiply up, then decide.

**Run a column on specific rows** (blocked while locks are on)
```bash
CLAY_ALLOW_SPEND=1 node clay.mjs PATCH /tables/t_xyz/run '{"fieldIds":["f_abc"],"runRecords":{"recordIds":["r_1","r_2","r_3"]},"forceRun":false,"callerName":"clay_cli"}'
```

- Always run by row ids (`recordIds`). Runs by view tend to stall.
- `"forceRun":false` doesn't always skip rows that already have results, so only pass the rows that still need it.
- `"forceRun":true` re-runs cells that already have results, and you pay again.

**Export a table to CSV** (gives you a download link)
```bash
node clay.mjs POST /tables/t_xyz/export '{}'
```
Then check on it with the id it gives back:
```bash
node clay.mjs GET /exports/<export id>
```

---

## Quick fixes

| You see | Do this |
|---|---|
| `401` or `You must be logged in` | Copy a fresh cookie into `~/.clay-auth.json` (README, Step 2) |
| `403 You do not have proper access` | Wrong account or workspace for that table |
| `BLOCKED: ...` | A safety lock. Unlock that one command, or `node clay.mjs locks off` |
| `404` on something that used to work | Clay changed their app. Do it by hand with DevTools' Network tab open and copy the new request |

More detail on every endpoint, and the odd behaviour to watch for, is in
`reference/endpoints.md`.
