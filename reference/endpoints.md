# Clay internal API: endpoint cheat sheet

Everything here is the same API the Clay web app uses behind the scenes, at
`https://api.clay.com/v3`. Clay doesn't document it and can change it without
warning. If something that used to work starts failing, open Clay with DevTools'
Network tab, do the thing by hand, and copy what the app sends.

Replace `{ws}` with your workspace id (the number in `app.clay.com/workspaces/<number>/...`),
`{t}` with a table id (`t_...`), `{v}` with a view id (`gv_...`), `{f}` with a column
id (`f_...`), `{r}` with a row id (`r_...`).

## Reading (free, safe, do as much as you like)

| What | Call | Notes |
|---|---|---|
| Workspace + credit balance | `GET /workspaces/{ws}` | `credits.basic` is the number that matters |
| All workbooks | `GET /workspaces/{ws}/workbooks` | a plain array, not `{results}` |
| All tables | `GET /workspaces/{ws}/tables` | `{results:[...]}` |
| One folder | `GET /folders/{id}` | no "list all folders" call; walk `parentFolderId` upward |
| Full table (columns, prompts, settings) | `GET /tables/{t}` | `{table:{fields, views, tableSettings}}`. Check `tableSettings.AUTO_RUN_ON` |
| Row count | `GET /tables/{t}/count` | `{tableTotalRecordsCount}` |
| Every row id | `GET /tables/{t}/views/{v}/records/ids` | not capped, reliable. Start every full read here |
| Rows by id | `POST /tables/{t}/bulk-fetch-records` | body `{recordIds:[...]}`, chunks of ~1,000 |
| Quick sample of rows | `GET /tables/{t}/views/{v}/records?limit=N` | `offset` is ignored, big limits 500 on large tables |
| Spend per column (last N days) | `GET /workspaces/{ws}/realtime-credit-usage/table/{t}/column/recent?days=7` | `creditsSpent` = real Clay credits |
| Spend per run | `GET /workspaces/{ws}/realtime-credit-usage/table/{t}/run/recent?days=7` | |
| Spend across the workspace | `GET /workspaces/{ws}/credit-reporting/creditReportType/workspace?timeRange[startTime]=ISO&timeRange[endTime]=ISO` | folder/workbook/table tree with credits |
| Connected accounts | `GET /workspaces/{ws}/app-accounts` | keys are never shown, only the type |

## Columns

| What | Call | Body |
|---|---|---|
| Create | `POST /tables/{t}/fields` | `{name, type, typeSettings}` |
| Edit / rename | `PATCH /tables/{t}/fields/{f}` | `{name}` or `{typeSettings}` |
| Delete | `DELETE /tables/{t}/fields` | `{fieldIds:[...]}` (needs `CLAY_ALLOW_DELETE=1`) |
| Move / resize / hide | `PATCH /tables/{t}/views/{v}/fields/{f}` | `{afterFieldId}` / `{beforeFieldId}` / `{width}` / `{isVisible}` |

Column `type` is one of `text`, `formula`, `action` (enrichments and AI), `source`.

## Rows

| What | Call | Body |
|---|---|---|
| Create (with values) | `POST /tables/{t}/records` | `{records:[{cells:{f_id: value}}]}`. 5,000 per call is fine |
| Edit one row | `PATCH /tables/{t}/records/{r}` | `{"f_id": value}` |
| Delete | `DELETE /tables/{t}/records` | `{recordIds:[...]}` (needs `CLAY_ALLOW_DELETE=1`) |

## Tables

| What | Call | Body |
|---|---|---|
| Create | `POST /tables` | `{name, type:"spreadsheet", workspaceId, workbookId, tableSettings:{AUTO_RUN_ON:false}}` |
| Change settings | `PATCH /tables/{t}` | `{tableSettings:{AUTO_RUN_ON:false}}` |

## Running columns (this is where money goes)

| What | Call | Body |
|---|---|---|
| Run a column | `PATCH /tables/{t}/run` | `{fieldIds:[...], runRecords:{recordIds:[...]}, forceRun:false, callerName:"clay_cli"}` |
| Export to CSV | `POST /tables/{t}/export`, then poll `GET /exports/{id}` | gives you a download link |

Blocked in `clay.mjs` unless `CLAY_ALLOW_SPEND=1`. Read GUARDRAILS.md first.

## Things that will catch you out

1. **`?offset=` does nothing.** You get page one forever. Use `records/ids` + `bulk-fetch-records`.
2. **Moving a column with `PATCH /tables/{t}/views/{v}` returns 200 and does nothing.** Use the per-column call above.
3. **Bulk-editing thousands of existing rows chokes.** Creating and deleting 5,000 rows takes seconds, so the fast way to change many rows is: export, delete, re-create with the new values.
4. **Runs by `viewId` often stall** (cells say triggered, never run). Run by `recordIds`.
5. **`forceRun:true` re-runs cells that already have a value**, and you pay again.
6. **Formulas must be a single expression.** `(x)=>{ const a=1; return a }` fails. Write `((a)=>(a+1))({{f_x}})`.
7. **Long prompts (over ~8KB in one column) come back blank with no error.** Split the prompt across two formula columns and join them.
8. **AI cells read through the API are cut to ~150 characters.** Export to CSV for the full text.
9. **Deleting a column silently breaks columns that used it as an input.** After deleting, re-check the inputs on everything downstream.
10. **The API only gives short error codes** (`ERROR_BLANK_TOKEN` means an input column was empty for that row, `ERROR_AUTH` means a connected account's key is bad). Check inputs are filled before you run, not after.
11. **Response shapes vary**: `/workbooks` is a bare array, `/tables` is `{results}`, `/tables/{t}` is `{table}`.
12. **403 "You do not have proper access"** means your cookie belongs to a different account than the table.
