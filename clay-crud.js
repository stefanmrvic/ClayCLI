/**
 * clay-cli: ClayCRUD client
 * --------------------------
 * A thin REST client over Clay's INTERNAL frontend API (api.clay.com/v3),
 * authenticated by the logged-in session cookie (credentials: "include").
 * Inject this whole file into any app.clay.com page (via the Chrome MCP
 * javascript_tool, or paste it into the DevTools console) and it
 * defines window.ClayCRUD.
 *
 * Validated internal endpoints (all 200 on real tables):
 *   GET    /v3/tables/{t}                          -> full schema (fields w/ typeSettings)
 *   GET    /v3/tables/{t}/count                    -> { tableTotalRecordsCount }
 *   GET    /v3/tables/{t}/views/{v}/records?limit=N-> { results:[record] }  (no offset/cursor)
 *   GET    /v3/tables/{t}/views/{v}                -> view (fields layout: order/width/isVisible, sort)
 *   POST   /v3/tables                              -> create table
 *   POST   /v3/tables/{t}/fields                   -> create column
 *   PATCH  /v3/tables/{t}/fields/{f}               -> edit column (name/desc/type/typeSettings)
 *   DELETE /v3/tables/{t}/fields  {fieldIds:[...]} -> delete column(s)
 *   PATCH  /v3/tables/{t}/views/{v}/fields/{f}      -> column order/width/visibility
 *                                                     { afterFieldId | beforeFieldId | width | isVisible }
 *   POST   /v3/tables/{t}/records  {records:[...]}  -> create row(s) (cells with values supported)
 *   PATCH  /v3/tables/{t}/records/{r} {"<f>":val}   -> edit cell(s) in a row
 *   POST   /v3/tables/{t}/bulk-fetch-records {recordIds} -> read row(s) -> {results:[...]}
 *   DELETE /v3/tables/{t}/records  {recordIds:[...]} -> delete row(s)
 *
 * GOTCHAS (see SKILL.md):
 *  - Undocumented; Clay can change it. Auth = session cookie.
 *  - Row id OPTIONAL on create (server mints one) or pass your own r_… string.
 *  - PATCH /v3/tables/{t}/views/{v} (whole view) is a NO-OP. Use the per-field sub-resource.
 *  - Bulk UPDATE (PATCH /records {records:[…]}) chokes on large batches; to set values on
 *    many existing rows, delete+recreate with cells instead.
 *  - Big tables freeze the renderer; drive by id from a light page.
 *  - runColumn() (enrichment run trigger) is NOT captured yet, so it's a stub.
 */
(function () {
  "use strict";

  const API_BASE = "https://api.clay.com/v3";

  // ── core request helper ──────────────────────────────────────────────
  async function clayApi(endpoint, options = {}) {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      credentials: "include",
      ...options,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Clay-Frontend-Version": window.clay_version || "unknown",
        ...(options.headers || {})
      }
    });
    const text = await res.text().catch(() => "");
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (_) { /* non-JSON */ }
    if (!res.ok) {
      const msg = (json && json.message) || res.statusText || `HTTP ${res.status}`;
      const err = new Error(`[ClayCRUD] ${options.method || "GET"} ${endpoint} -> ${res.status}: ${msg}`);
      err.status = res.status;
      err.body = json || text;
      throw err;
    }
    return json;
  }

  // ── table/view/workspace context from the current URL ────────────────
  function getContext(url = window.location.href) {
    const t = url.match(/tables\/(t_[A-Za-z0-9]+)/);
    const v = url.match(/views\/(gv_[A-Za-z0-9]+)/);
    const ws = url.match(/workspaces\/(\d+)/);
    return {
      tableId: t ? t[1] : null,
      viewId: v ? v[1] : null,
      workspaceId: ws ? ws[1] : null
    };
  }

  // ── SCHEMA (read) ────────────────────────────────────────────────────
  // Full table config: GET /tables/{id} -> { table: { fields: [...with typeSettings] } }.
  // (NOT /views/{v}/table-schema-v2, which is a lightweight {fieldId: {name,type,dataType}}
  // map with NO typeSettings/formulaText - useless for export or reference inspection.)
  async function getSchema({ tableId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId;
    if (!tableId) throw new Error("[ClayCRUD] getSchema needs a tableId (open a table or pass one)");
    return clayApi(`/tables/${tableId}`);
  }

  // The fields array from getSchema, regardless of envelope shape.
  function fieldsOf(schema) { return schema.fields || schema.table?.fields || []; }

  // Convenience: [{ id, name, type }] for the table's columns (excludes created/updated).
  async function listColumns(opts = {}) {
    return fieldsOf(await getSchema(opts))
      .filter((f) => f.id !== "f_created_at" && f.id !== "f_updated_at")
      .map((f) => ({ id: f.id, name: f.name, type: f.type }));
  }

  // ── COLUMNS (create / edit / delete) ─────────────────────────────────
  async function createColumn({ name, type = "text", typeSettings, tableId, viewId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId;
    viewId = viewId || ctx.viewId;
    if (!tableId || !viewId) throw new Error("[ClayCRUD] createColumn needs tableId + viewId");
    if (!name) throw new Error("[ClayCRUD] createColumn needs a name");
    const payload = {
      name,
      type,
      activeViewId: viewId,
      attributionData: { created_from: "clay_cli" },
      typeSettings: typeSettings || (type === "text" ? { dataTypeSettings: { type: "text" } } : undefined)
    };
    const res = await clayApi(`/tables/${tableId}/fields`, { method: "POST", body: JSON.stringify(payload) });
    return res.field || res;
  }

  // Edit one column via PATCH /fields/{id}: { name } | { description } | { type, typeSettings }.
  async function editColumn(fieldId, changes, { tableId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId;
    if (!tableId) throw new Error("[ClayCRUD] editColumn needs a tableId");
    if (!fieldId) throw new Error("[ClayCRUD] editColumn needs a fieldId");
    if (!changes || typeof changes !== "object") throw new Error("[ClayCRUD] editColumn needs a changes object");
    const res = await clayApi(`/tables/${tableId}/fields/${fieldId}`, { method: "PATCH", body: JSON.stringify(changes) });
    return res.field || res;
  }
  function renameColumn(fieldId, name, opts = {}) { return editColumn(fieldId, { name }, opts); }

  async function deleteColumns(fieldIds, { tableId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId;
    if (!tableId) throw new Error("[ClayCRUD] deleteColumns needs a tableId");
    const ids = Array.isArray(fieldIds) ? fieldIds : [fieldIds];
    return clayApi(`/tables/${tableId}/fields`, { method: "DELETE", body: JSON.stringify({ fieldIds: ids }) });
  }

  // ── COLUMN ORDER / VIEW LAYOUT (headless) ────────────────────────────
  // PATCH /v3/tables/{t}/views/{v}/fields/{fieldId} with
  //   { afterFieldId } | { beforeFieldId } | { width } | { isVisible }.
  async function getView({ tableId, viewId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId; viewId = viewId || ctx.viewId;
    if (!tableId || !viewId) throw new Error("[ClayCRUD] getView needs tableId + viewId");
    return clayApi(`/tables/${tableId}/views/${viewId}`);
  }
  async function orderedColumns({ tableId, viewId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId; viewId = viewId || ctx.viewId;
    const [schema, view] = await Promise.all([getSchema({ tableId }), getView({ tableId, viewId })]);
    const id2name = {}; fieldsOf(schema).forEach((f) => (id2name[f.id] = f.name));
    return Object.entries(view.fields || {})
      .filter(([id, v]) => v.isVisible && id !== "f_created_at" && id !== "f_updated_at")
      .sort((a, b) => (a[1].order < b[1].order ? -1 : 1))
      .map(([id, v]) => ({ id, name: id2name[id] || id, order: v.order }));
  }
  async function resolveColumnId(ref, opts = {}) {
    if (typeof ref === "string" && ref.startsWith("f_")) return ref;
    const cols = await listColumns(opts);
    const hit = cols.find((c) => c.name === ref);
    if (!hit) throw new Error(`[ClayCRUD] column not found: ${ref}`);
    return hit.id;
  }
  async function moveColumn(field, target, { tableId, viewId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId; viewId = viewId || ctx.viewId;
    if (!tableId || !viewId) throw new Error("[ClayCRUD] moveColumn needs tableId + viewId");
    const fieldId = await resolveColumnId(field, { tableId, viewId });
    let body;
    if (target && target.after != null) body = { afterFieldId: await resolveColumnId(target.after, { tableId, viewId }) };
    else if (target && target.before != null) body = { beforeFieldId: await resolveColumnId(target.before, { tableId, viewId }) };
    else if (target && typeof target.toIndex === "number") {
      const cols = (await orderedColumns({ tableId, viewId })).filter((c) => c.id !== fieldId);
      const idx = Math.max(0, Math.min(target.toIndex, cols.length));
      body = idx === 0 ? { beforeFieldId: cols[0].id } : { afterFieldId: cols[idx - 1].id };
    } else throw new Error("[ClayCRUD] moveColumn target must be { after } | { before } | { toIndex }");
    await clayApi(`/tables/${tableId}/views/${viewId}/fields/${fieldId}`, { method: "PATCH", body: JSON.stringify(body) });
    return (await orderedColumns({ tableId, viewId })).map((c) => c.name);
  }
  async function reorderColumns(ordered, { tableId, viewId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId; viewId = viewId || ctx.viewId;
    const ids = [];
    for (const ref of ordered) ids.push(await resolveColumnId(ref, { tableId, viewId }));
    await clayApi(`/tables/${tableId}/views/${viewId}/fields/${ids[0]}`, { method: "PATCH", body: JSON.stringify({ beforeFieldId: (await orderedColumns({ tableId, viewId }))[0].id }) });
    for (let i = 1; i < ids.length; i++) {
      await clayApi(`/tables/${tableId}/views/${viewId}/fields/${ids[i]}`, { method: "PATCH", body: JSON.stringify({ afterFieldId: ids[i - 1] }) });
      await new Promise((r) => setTimeout(r, 80));
    }
    return (await orderedColumns({ tableId, viewId })).map((c) => c.name);
  }
  async function setColumnWidth(field, width, { tableId, viewId } = {}) {
    const ctx = getContext(); tableId = tableId || ctx.tableId; viewId = viewId || ctx.viewId;
    const fieldId = await resolveColumnId(field, { tableId, viewId });
    return clayApi(`/tables/${tableId}/views/${viewId}/fields/${fieldId}`, { method: "PATCH", body: JSON.stringify({ width }) });
  }
  async function setColumnVisible(field, isVisible, { tableId, viewId } = {}) {
    const ctx = getContext(); tableId = tableId || ctx.tableId; viewId = viewId || ctx.viewId;
    const fieldId = await resolveColumnId(field, { tableId, viewId });
    return clayApi(`/tables/${tableId}/views/${viewId}/fields/${fieldId}`, { method: "PATCH", body: JSON.stringify({ isVisible }) });
  }

  // ── ROWS (create / read / edit / delete) ─────────────────────────────
  // rows: array of { id?, cells? }. id OPTIONAL. cells with values ARE supported on create.
  async function createRows(rows = 1, { tableId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId;
    if (!tableId) throw new Error("[ClayCRUD] createRows needs a tableId");
    let records;
    if (typeof rows === "number") records = Array.from({ length: rows }, () => ({ cells: {} }));
    else records = rows.map((r) => ({ cells: {}, ...r }));
    const res = await clayApi(`/tables/${tableId}/records`, { method: "POST", body: JSON.stringify({ records }) });
    return res.records || res;
  }
  async function editRow(recordId, cells, { tableId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId;
    if (!tableId) throw new Error("[ClayCRUD] editRow needs a tableId");
    if (!recordId) throw new Error("[ClayCRUD] editRow needs a recordId");
    return clayApi(`/tables/${tableId}/records/${recordId}`, { method: "PATCH", body: JSON.stringify(cells) });
  }
  function editCell(recordId, fieldId, value, opts = {}) {
    return editRow(recordId, { [fieldId]: value }, opts);
  }
  async function getRows(recordIds, { tableId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId;
    if (!tableId) throw new Error("[ClayCRUD] getRows needs a tableId");
    const ids = Array.isArray(recordIds) ? recordIds : [recordIds];
    const res = await clayApi(`/tables/${tableId}/bulk-fetch-records`, { method: "POST", body: JSON.stringify({ recordIds: ids }) });
    return res.results || res.records || res;
  }
  async function deleteRows(recordIds, { tableId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId;
    if (!tableId) throw new Error("[ClayCRUD] deleteRows needs a tableId");
    const ids = Array.isArray(recordIds) ? recordIds : [recordIds];
    return clayApi(`/tables/${tableId}/records`, { method: "DELETE", body: JSON.stringify({ recordIds: ids }) });
  }

  // ── ROW LIST / EXPORT / BULK DELETE ──────────────────────────────────
  const SYSTEM_FIELDS = new Set(["f_created_at", "f_updated_at"]);
  async function rowCount({ tableId } = {}) {
    const ctx = getContext(); tableId = tableId || ctx.tableId;
    if (!tableId) throw new Error("[ClayCRUD] rowCount needs a tableId");
    const r = await clayApi(`/tables/${tableId}/count`);
    return r.tableTotalRecordsCount ?? r.count ?? r;
  }
  // Limit derived from the live /count (no hardcoded cap) unless `limit` is passed.
  async function getAllRows({ tableId, viewId, limit } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId; viewId = viewId || ctx.viewId;
    if (!tableId || !viewId) throw new Error("[ClayCRUD] getAllRows needs tableId + viewId");
    if (limit == null) {
      const n = await rowCount({ tableId });
      limit = (typeof n === "number" ? n : 1000) + 10;
    }
    const r = await clayApi(`/tables/${tableId}/views/${viewId}/records?limit=${limit}`);
    return r.results || r.records || [];
  }
  // Export -> [{ __id, <fieldName>: value, ... }]. Throws on a short read (no silent loss).
  async function exportRows({ tableId, viewId, byId = false, includeIds = true, allowPartial = false } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId; viewId = viewId || ctx.viewId;
    const [schema, rows, total] = await Promise.all([getSchema({ tableId }), getAllRows({ tableId, viewId }), rowCount({ tableId })]);
    if (!allowPartial && typeof total === "number" && rows.length < total) {
      throw new Error(`[ClayCRUD] exportRows incomplete: fetched ${rows.length}/${total} rows (server capped the page). Raise limit or paginate before trusting this export.`);
    }
    const id2name = {}; fieldsOf(schema).forEach((f) => (id2name[f.id] = f.name));
    return rows.map((rec) => {
      const out = includeIds ? { __id: rec.id } : {};
      for (const [fid, cell] of Object.entries(rec.cells || {})) {
        if (SYSTEM_FIELDS.has(fid)) continue;
        if (cell && cell.value !== undefined) out[byId ? fid : (id2name[fid] || fid)] = cell.value;
      }
      return out;
    });
  }
  // Loops fetch+delete until empty (robust to page caps). Irreversible - export first.
  async function deleteAllRows({ tableId, viewId, batchSize = 500 } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId; viewId = viewId || ctx.viewId;
    let total = 0, guard = 0;
    while (guard++ < 1000) {
      const ids = (await getAllRows({ tableId, viewId })).map((r) => r.id);
      if (!ids.length) break;
      for (let i = 0; i < ids.length; i += batchSize) {
        await deleteRows(ids.slice(i, i + batchSize), { tableId });
        total += Math.min(batchSize, ids.length - i);
        await new Promise((r) => setTimeout(r, 100));
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    return total;
  }

  // ── ENRICHMENT RUN / RE-RUN (stub - endpoint not yet captured) ────────
  async function getRunStatus({ tableId, workspaceId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId;
    workspaceId = workspaceId || ctx.workspaceId;
    if (!tableId || !workspaceId) throw new Error("[ClayCRUD] getRunStatus needs tableId + workspaceId");
    return clayApi(`/workspaces/${workspaceId}/tables/${tableId}/fields/runstatus`);
  }
  async function runColumn() {
    throw new Error("[ClayCRUD] runColumn not implemented - run-trigger endpoint not captured yet");
  }

  // ── SCHEMA EXPORT / IMPORT (clone a table's columns via JSON) ─────────
  async function fetchSourceDetails(sourceId) { return clayApi(`/sources/${sourceId}`); }
  async function createSource(workspaceId, tableId, sourceConfig) {
    const payload = {
      workspaceId: parseInt(workspaceId, 10),
      tableId,
      name: sourceConfig.name,
      type: sourceConfig.type || "v3-action",
      typeSettings: sourceConfig.typeSettings
    };
    return clayApi(`/sources`, { method: "POST", body: JSON.stringify(payload) });
  }
  async function createFieldRaw(tableId, viewId, fieldConfig) {
    const payload = { ...fieldConfig, activeViewId: viewId, attributionData: { created_from: "clay_cli" } };
    if (fieldConfig.type === "text") {
      payload.typeSettings = { dataTypeSettings: { type: "text" }, ...(payload.typeSettings || {}) };
    }
    if (fieldConfig.type === "formula") {
      payload.typeSettings = payload.typeSettings
        ? { ...payload.typeSettings, dataTypeSettings: payload.typeSettings.dataTypeSettings || { type: "text" }, formulaType: payload.typeSettings.formulaType || "text" }
        : { dataTypeSettings: { type: "text" }, formulaType: "text", formulaText: '""' };
    }
    if (fieldConfig.type === "action" && payload.typeSettings) {
      payload.typeSettings = { ...payload.typeSettings, useStaticIP: payload.typeSettings.useStaticIP ?? false, dataTypeSettings: payload.typeSettings.dataTypeSettings || { type: "json" } };
    }
    return clayApi(`/tables/${tableId}/fields`, { method: "POST", body: JSON.stringify(payload) });
  }
  function mapColumnType(t) { return ({ basic: "text", text: "text", action: "action", formula: "formula", source: "source" })[t] || "text"; }
  function walkStrings(obj, fn) {
    if (typeof obj === "string") return fn(obj);
    if (Array.isArray(obj)) return obj.map((x) => walkStrings(x, fn));
    if (obj && typeof obj === "object") { const o = {}; for (const k in obj) o[k] = walkStrings(obj[k], fn); return o; }
    return obj;
  }
  function idsToNames(obj, idToName, dataRefToName) {
    return walkStrings(obj, (s) => s.replace(/\{\{(f_[A-Za-z0-9_]+)\}\}/g, (m, id) =>
      idToName[id] ? `{{@${idToName[id]}}}` : (dataRefToName[id] ? `{{@source:${dataRefToName[id]}}}` : m)));
  }
  function namesToIds(obj, nameToId, sourceNameToRef) {
    return walkStrings(obj, (s) => s
      .replace(/\{\{@source:([^}]+)\}\}/g, (m, n) => sourceNameToRef[n] ? `{{${sourceNameToRef[n]}}}` : m)
      .replace(/\{\{@([^}]+)\}\}/g, (m, n) => nameToId[n] ? `{{${nameToId[n]}}}` : m));
  }
  function columnDeps(typeSettings) {
    if (!typeSettings) return [];
    const deps = new Set(), j = JSON.stringify(typeSettings);
    for (const m of j.matchAll(/\{\{@source:([^}]+)\}\}/g)) deps.add(m[1]);
    for (const m of j.matchAll(/\{\{@([^}]+)\}\}/g)) if (!m[1].startsWith("source:")) deps.add(m[1]);
    return [...deps];
  }
  function sortByDeps(columns) {
    const byName = {}, deps = {};
    columns.forEach((c) => { byName[c.name] = c; deps[c.name] = columnDeps(c.typeSettings); });
    const out = [], seen = new Set(), inProgress = new Set();
    const visit = (n) => {
      if (seen.has(n) || inProgress.has(n)) return;
      inProgress.add(n);
      (deps[n] || []).forEach((d) => byName[d] && visit(d));
      inProgress.delete(n); seen.add(n);
      if (byName[n]) out.push(byName[n]);
    };
    columns.filter((c) => c.type === "source").forEach((c) => visit(c.name));
    columns.filter((c) => c.type !== "source").forEach((c) => visit(c.name));
    return out;
  }
  async function exportSchema({ tableId, viewId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId; viewId = viewId || ctx.viewId;
    const data = await getSchema({ tableId, viewId });
    const allFields = data.fields || data.table?.fields || [];
    const gridViews = data.gridViews || data.table?.gridViews || [];
    const order = (gridViews.find((v) => v.id === viewId)?.fieldOrder) || allFields.map((f) => f.id);
    const fields = [];
    for (const id of order) {
      if (id === "f_created_at" || id === "f_updated_at") continue;
      const f = allFields.find((x) => x.id === id);
      if (!f) continue;
      const field = { id, name: f.name, type: f.type, typeSettings: f.typeSettings || null };
      if (f.type === "source" && f.typeSettings?.sourceIds?.length) {
        field.sourceDetails = await Promise.all(f.typeSettings.sourceIds.map((sid) => fetchSourceDetails(sid).catch(() => null))).then((a) => a.filter(Boolean));
      }
      fields.push(field);
    }
    const idToName = {}; fields.forEach((f) => (idToName[f.id] = f.name));
    const dataRefToName = {};
    fields.forEach((f) => (f.sourceDetails || []).forEach((s) => { if (s.dataFieldId) dataRefToName[s.dataFieldId] = f.name; }));
    const columns = fields.map((f, index) => {
      const col = { index, name: f.name, type: f.type };
      if (f.typeSettings) col.typeSettings = idsToNames(JSON.parse(JSON.stringify(f.typeSettings)), idToName, dataRefToName);
      if (f.type === "source" && f.sourceDetails) {
        col.sourceDetails = f.sourceDetails.map((s) => ({ name: s.name, type: s.type, dataFieldId: s.dataFieldId, typeSettings: idsToNames(JSON.parse(JSON.stringify(s.typeSettings)), idToName, dataRefToName) }));
      }
      return col;
    });
    return { version: "1.0", exportedAt: new Date().toISOString(), columnCount: columns.length, columns };
  }
  const ACCOUNT_CRED_KEYS = ["authAccountId", "appAccountId", "connectedAccountId", "authKeyId"];
  function isAccountCredError(e) {
    const m = ((e && e.message) || "") + " " + JSON.stringify((e && e.body) || "");
    return /app account|auth account|account not found|credential|not authorized/i.test(m);
  }
  function stripAccountCreds(obj) {
    let removed = false;
    (function walk(o) {
      if (Array.isArray(o)) o.forEach(walk);
      else if (o && typeof o === "object") for (const k of Object.keys(o)) {
        if (ACCOUNT_CRED_KEYS.includes(k)) { delete o[k]; removed = true; } else walk(o[k]);
      }
    })(obj);
    return removed;
  }
  async function importSchema(schema, { tableId, viewId } = {}) {
    const ctx = getContext();
    tableId = tableId || ctx.tableId; viewId = viewId || ctx.viewId;
    const wsId = ctx.workspaceId;
    if (!tableId || !viewId) throw new Error("[ClayCRUD] importSchema needs tableId + viewId");
    if (typeof schema === "string") schema = JSON.parse(schema);
    const columns = Array.isArray(schema) ? schema : schema.columns;
    if (!Array.isArray(columns)) throw new Error("[ClayCRUD] importSchema: no columns array found");
    const nameToId = {};
    (await listColumns({ tableId, viewId })).forEach((c) => (nameToId[c.name] = c.id));
    const sourceNameToRef = {};
    const results = [];
    for (const col of sortByDeps(columns)) {
      const type = mapColumnType(col.type);
      const hasRefs = col.typeSettings && JSON.stringify(col.typeSettings).includes("{{@");
      try {
        if (type === "source" && col.sourceDetails?.length) {
          const sourceIds = [];
          for (const sd of col.sourceDetails) {
            const ts = namesToIds(JSON.parse(JSON.stringify(sd.typeSettings)), nameToId, sourceNameToRef);
            const sres = await createSource(wsId, tableId, { name: sd.name, type: sd.type, typeSettings: ts });
            const sid = sres.id || sres.source?.id;
            let dataFieldId = sres.dataFieldId || sres.source?.dataFieldId;
            if (sid) {
              sourceIds.push(sid);
              if (!dataFieldId) { try { dataFieldId = (await fetchSourceDetails(sid)).dataFieldId; } catch (_) {} }
              if (dataFieldId) sourceNameToRef[col.name] = dataFieldId;
            }
            await new Promise((r) => setTimeout(r, 150));
          }
          if (!sourceIds.length) throw new Error("no sources created");
          const res = await createFieldRaw(tableId, viewId, { name: col.name, type: "source", typeSettings: { sourceIds, canCreateRecords: col.typeSettings?.canCreateRecords ?? true } });
          const id = res.field?.id || res.id; if (id) nameToId[col.name] = id;
          results.push({ success: true, name: col.name, id, type: "source" });
        } else {
          const fieldConfig = { name: col.name, type };
          if (col.typeSettings) fieldConfig.typeSettings = hasRefs ? namesToIds(JSON.parse(JSON.stringify(col.typeSettings)), nameToId, sourceNameToRef) : col.typeSettings;
          let res, defaultedCreds = false;
          try {
            res = await createFieldRaw(tableId, viewId, fieldConfig);
          } catch (e) {
            if (fieldConfig.typeSettings && isAccountCredError(e) && stripAccountCreds(fieldConfig.typeSettings)) {
              defaultedCreds = true;
              res = await createFieldRaw(tableId, viewId, fieldConfig);
            } else throw e;
          }
          const id = res.field?.id || res.id; if (id) nameToId[col.name] = id;
          results.push({ success: true, name: col.name, id, ...(defaultedCreds ? { defaultedCreds: true } : {}) });
        }
      } catch (e) {
        results.push({ success: false, name: col.name, error: e.message });
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    return results;
  }

  // ── expose ───────────────────────────────────────────────────────────
  const ClayCRUD = {
    _api: clayApi,
    getContext,
    getSchema, listColumns,
    createColumn, editColumn, renameColumn, deleteColumns,
    getView, orderedColumns, moveColumn, reorderColumns, setColumnWidth, setColumnVisible,
    createRows, editRow, editCell, getRows, deleteRows,
    rowCount, getAllRows, exportRows, deleteAllRows,
    exportSchema, importSchema,
    getRunStatus, runColumn
  };
  window.ClayCRUD = ClayCRUD;
  if (typeof module !== "undefined" && module.exports) module.exports = ClayCRUD;
  console.log("[clay-cli] ClayCRUD client loaded - window.ClayCRUD");
})();
