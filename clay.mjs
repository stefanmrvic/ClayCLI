// clay.mjs — a small, dependency-free Node client for Clay's internal API.
//
// Auth is YOUR OWN Clay session cookie, kept in a local file that never leaves
// your machine (see README.md, "Step 2"). Nothing in this file contains anyone's
// login.
//
//   node clay.mjs GET /workspaces/<ws>/tables
//   node clay.mjs credits <ws>
//   node clay.mjs POST /tables/t_x/fields '{"name":"Score","type":"text"}'
//
// Or from your own script:
//   import { clay, api, credits, runColumn, fetchAllRecords } from "./clay.mjs";
//
// Built-in safety locks (see GUARDRAILS.md for why each one exists). ON by default:
//   - Anything that RUNS a column (PATCH /tables/{t}/run) is blocked.
//   - Turning a table's auto-run ON is blocked.
//   - Any DELETE is blocked.
// Turn them off or on whenever you like (it's remembered in ~/.clay-cli-settings.json):
//   node clay.mjs locks off     # everything allowed
//   node clay.mjs locks on      # back to safe
//   node clay.mjs locks         # show current state
// Or just tell Claude "turn the Clay CLI locks off" and it runs that for you.
// One-off override without changing the setting: CLAY_ALLOW_SPEND=1 / CLAY_ALLOW_DELETE=1.
// 401/403 always stops immediately (expired cookie or wrong account), no retries.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API_BASE = "https://api.clay.com/v3";

// Where your cookie file lives. First match wins:
//   1. $CLAY_AUTH_FILE
//   2. ~/.clay-auth.json          (recommended: outside any repo)
//   3. .clay-auth.json next to this script
function authFile() {
  const candidates = [
    process.env.CLAY_AUTH_FILE,
    path.join(os.homedir(), ".clay-auth.json"),
    path.join(__dirname, ".clay-auth.json"),
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) {
    throw new Error(
      "No .clay-auth.json found. Create ~/.clay-auth.json with your own cookie (README.md, Step 2)."
    );
  }
  return found;
}

function cookie() {
  const j = JSON.parse(fs.readFileSync(authFile(), "utf8"));
  // Accept {"cookie":"..."} or the older {"<any name>":{"cookie":"..."}} shape.
  const c = j.cookie || Object.values(j).find((v) => v && v.cookie)?.cookie;
  if (!c || c.includes("PASTE")) throw new Error("Your .clay-auth.json has no real cookie in it yet.");
  return c;
}

const SETTINGS_FILE = process.env.CLAY_SETTINGS_FILE || path.join(os.homedir(), ".clay-cli-settings.json");
function readSettings() {
  try { return JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8")); } catch (_) { return {}; }
}
export function setLocks(on) {
  const s = { ...readSettings(), locks: on ? "on" : "off", changedAt: new Date().toISOString() };
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2));
  return lockStatus();
}
export function lockStatus() {
  const locks = readSettings().locks === "off" ? "off" : "on";
  return {
    locks,
    meaning: locks === "on"
      ? "Running columns, turning auto-run on, and deleting are blocked. Turn off with: node clay.mjs locks off"
      : "Everything is allowed, including runs that cost credits and deletes. Turn back on with: node clay.mjs locks on",
    settingsFile: SETTINGS_FILE,
  };
}

function safetyCheck(method, endpoint, body) {
  if (lockStatus().locks === "off") return;
  const m = method.toUpperCase();
  const bodyText = typeof body === "string" ? body : JSON.stringify(body || {});
  if (/\/tables\/[^/]+\/run\b/.test(endpoint) && process.env.CLAY_ALLOW_SPEND !== "1") {
    throw new Error(
      "BLOCKED: this runs a column and can spend credits. Do a 10-row test first, check credits before/after, then re-run with CLAY_ALLOW_SPEND=1, or turn the locks off with: node clay.mjs locks off"
    );
  }
  if (/"AUTO_RUN_ON"\s*:\s*true/.test(bodyText) && process.env.CLAY_ALLOW_SPEND !== "1") {
    throw new Error("BLOCKED: turning auto-run ON makes every new row fire every paid column. Set CLAY_ALLOW_SPEND=1 if you really mean it, or turn the locks off with: node clay.mjs locks off");
  }
  if (m === "DELETE" && process.env.CLAY_ALLOW_DELETE !== "1") {
    throw new Error("BLOCKED: DELETE is permanent. Export first, then re-run with CLAY_ALLOW_DELETE=1, or turn the locks off with: node clay.mjs locks off");
  }
}

// One raw request. Throws on non-2xx with .status and .body attached.
export async function clay(endpoint, { method = "GET", body, timeoutMs = 240000 } = {}) {
  safetyCheck(method, endpoint, body);
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Clay-Frontend-Version": "unknown",
      Cookie: cookie(),
    },
    body: body ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text().catch(() => "");
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (_) {}
  if (!res.ok) {
    const e = new Error(`${method} ${endpoint} -> ${res.status}: ${(json && json.message) || res.statusText}`);
    e.status = res.status; e.body = json || text; throw e;
  }
  return json;
}

// Same as clay(), but retries network blips with backoff. Use this in long scripts.
// Never retries 401/403 (that means "fix your cookie", not "try again"),
// and never retries a safety block.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function api(endpoint, method = "GET", body, { tries = 5 } = {}) {
  for (let a = 1; ; a++) {
    try { return await clay(endpoint, { method, body }); }
    catch (e) {
      if (e.status === 401 || e.status === 403 || /^BLOCKED/.test(e.message) || a >= tries) throw e;
      await sleep(900 * a);
    }
  }
}

// Current credit balances for a workspace. Read this BEFORE and AFTER anything
// that might cost money, and compare.
export async function credits(workspaceId) {
  const w = await clay(`/workspaces/${workspaceId}`);
  const c = w.credits || {};
  return { basic: c.basic, longExpiry: c.longExpiry, agentAllowance: c.agentAllowance, centsPerCredit: w.centsPerCredit };
}

// Run columns on specific rows. Pass recordIds (an array) — runs by viewId tend to
// stall silently. forceRun:true re-runs cells that already have values (costs again).
// THIS CAN SPEND CREDITS. Blocked unless CLAY_ALLOW_SPEND=1.
export async function runColumn(tableId, fieldIds, { recordIds, viewId, forceRun = false } = {}) {
  const ids = Array.isArray(fieldIds) ? fieldIds : [fieldIds];
  if (!tableId) throw new Error("runColumn needs a tableId");
  const runRecords = recordIds ? { recordIds } : viewId ? { viewId } : null;
  if (!runRecords) throw new Error("runColumn needs recordIds (preferred) or viewId");
  return clay(`/tables/${tableId}/run`, {
    method: "PATCH",
    body: { fieldIds: ids, runRecords, forceRun, callerName: "clay_cli" },
  });
}

// Read EVERY row of a table, reliably. Gets all ids first, then fetches in chunks
// of 1,000. (Don't page with ?offset= — Clay ignores it and hands back page one forever.)
export async function fetchAllRecords(tableId, { viewId } = {}) {
  const tb = (await api(`/tables/${tableId}`)).table;
  const V = viewId || (tb.views || []).find((v) => /all rows/i.test(v.name || ""))?.id || tb.firstViewId;
  const idRes = await api(`/tables/${tableId}/views/${V}/records/ids`);
  const ids = (idRes.results || idRes).map((x) => (typeof x === "string" ? x : x.id || x.recordId)).filter(Boolean);
  const rows = [];
  for (let i = 0; i < ids.length; i += 1000) {
    const page = await api(`/tables/${tableId}/bulk-fetch-records`, "POST", { recordIds: ids.slice(i, i + 1000) });
    rows.push(...(page.results || []));
  }
  if (rows.length !== ids.length) throw new Error(`fetchAllRecords: expected ${ids.length} rows, got ${rows.length}. Not returning a partial set.`);
  return { rows, count: rows.length, fields: tb.fields };
}

// ---- command line ----------------------------------------------------------
const HELP = `Usage:
  node clay.mjs GET    <endpoint>
  node clay.mjs POST   <endpoint> '<json body>'
  node clay.mjs PATCH  <endpoint> '<json body>'
  node clay.mjs DELETE <endpoint> '<json body>'     (needs CLAY_ALLOW_DELETE=1)
  node clay.mjs credits <workspaceId>
  node clay.mjs locks [on|off]                      (safety locks, on by default)

Examples:
  node clay.mjs GET /workspaces/12345/tables
  node clay.mjs GET /tables/t_abc123/count
  node clay.mjs credits 12345

See README.md for the full walkthrough and GUARDRAILS.md before you spend anything.`;

if (process.argv[1] && process.argv[1].endsWith("clay.mjs")) {
  const [cmd, arg, body] = process.argv.slice(2);
  const done = (r) => console.log(JSON.stringify(r, null, 2));
  const fail = (e) => { console.error("ERR", e.message); if (e.body) console.error(JSON.stringify(e.body).slice(0, 400)); process.exit(1); };
  if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") { console.log(HELP); }
  else if (cmd === "locks") {
    if (arg === "on" || arg === "off") done(setLocks(arg === "on"));
    else if (!arg) done(lockStatus());
    else fail(new Error("use: node clay.mjs locks on | locks off | locks"));
  }
  else if (cmd === "credits") { if (!arg) fail(new Error("credits needs a workspace id")); else credits(arg).then(done).catch(fail); }
  else { clay(arg, { method: cmd.toUpperCase(), body }).then(done).catch(fail); }
}
