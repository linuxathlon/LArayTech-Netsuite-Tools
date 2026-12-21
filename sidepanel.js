// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// SuiteQL Builder side panel: tables, fields and joins come from NetSuite's Records Catalog.
import { builderSql } from "./shared/sql.js";
import { fetchRows, windowFetcher, CEILING } from "./shared/fetch.js";
import { resultsPage, resultsTable, toCsv } from "./shared/results.js";
import { newAlias } from "./shared/alias.js";
import { accountOf, accountChanged, badgeOf } from "./shared/account.js";
import { recordsCatalog, PAIR_RE } from "./shared/catalog.js";
import { addQuery, queriesFor, openQuery, openAs } from "./shared/library.js";
import { libraryGet, librarySet, openLibraryPanel } from "./shared/library-panel.js";
import { designFieldTypes } from "./shared/excel.js";
import { downloadXlsx } from "./shared/excel-file.js";
import { rowsToExport } from "./shared/export-rows.js";
import { confirmRun, runError } from "./shared/large-tables.js";
import { askExport, askLargeTable } from "./shared/dialog.js";

const $ = (id) => document.getElementById(id);
const OPS = ["=", "!=", ">", ">=", "<", "<=", "LIKE", "IS NULL", "IS NOT NULL"];

const state = {
  tablesOf: "",               // the ID of the Account the tables and details below came from, "" when none loaded
  tables: [],                 // [{id, label}]
  base: null,                 // {id, label}
  sources: [],                // [{alias, table, label, link}] the base first, then joins; link = {a, b}: the fields it joins on
  account: null,             // the Account of the active tab: where queries run and are saved
  view: "",                   // which source the field list is showing
  details: {},                // tableId -> {fields, joins}; a new object each time the tables load, so late answers can tell
  selected: [],               // ["t.tranid", "c.companyname", ...]
  // the last run: its rows, why it stopped, the Records Catalog type of each column (when its SQL was the Design's),
  // and how to run that same SQL again in the same Account, for an export of all rows
  lastRun: { rows: [], stopped: "finished", fieldTypes: {}, fetchWindow: null, accountId: "" },
  dateFormat: "",             // the person's NetSuite date format, as the last run reported it
};

// ---------- messaging with the NetSuite tab ----------
async function nsTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https:\/\/[^/]+\.app\.netsuite\.com\//.test(tab.url || "")) throw new Error("Open a NetSuite tab first.");
  return tab;
}
// accountId: refuse to send to any other Account's tab (the active tab can change between two requests)
async function send(msg, accountId) {
  const tab = await nsTab();
  if (accountId && accountOf(new URL(tab.url).hostname)?.id !== accountId) throw new Error(`Go back to the ${accountId} tab first: this query ran there.`);
  return sendTo(tab, msg);
}
async function sendTo(tab, msg) {
  const res = await chrome.tabs.sendMessage(tab.id, msg);
  if (!res) throw new Error("No answer from the page. Reload the NetSuite tab.");
  if (res.error) throw new Error(res.error);
  return res;
}
// Tables, fields and joins, cached per Account: each request stays with the tab it started in.
const catalog = recordsCatalog({
  connect: async () => {
    const tab = await nsTab();
    return {
      host: new URL(tab.url).hostname,
      request: async (action, payload) => (await sendTo(tab, { type: "CATALOG", action, payload })).data,
    };
  },
  storage: chrome.storage.local,
});
const runSql = async (sql, accountId) => {
  const res = await send({ type: "RUN_SQL", sql }, accountId);
  state.dateFormat = res.dateFormat || "";
  return res.rows;
};

// ---------- Environment badge: the Account of the active tab, where queries run ----------
async function showAccount() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const account = tab?.url ? accountOf(new URL(tab.url).hostname) : null;
  state.account = account;
  refreshSaved();
  const el = $("acct");
  el.hidden = !account;
  if (account) {
    const { text, colour } = badgeOf(account);
    el.textContent = text;
    el.className = `env ${colour}`;
  }
  followAccount(account, tab);
}
// The tables follow the badge. The query being built stays, so it can run in the other Account.
function followAccount(account, tab) {
  if (!accountChanged(state.tablesOf, account)) {
    if (!account && !state.tablesOf) noTables("Open a NetSuite tab to load its tables.");
    return;
  }
  if (tab.status === "complete") return loadTables({ account });
  // the page can't answer yet: Chrome reports the tab again when it has loaded
  Object.assign(state, { tablesOf: "", details: {} });
  noTables("Waiting for the NetSuite page to load…");
}
chrome.tabs.onActivated.addListener(showAccount);
chrome.tabs.onUpdated.addListener((id, info) => { if (info.url || info.status) showAccount(); });

function status(msg, isErr = false) { $("status").textContent = msg; $("status").className = isErr ? "err" : ""; }
const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------- 1. tables ----------
function noTables(message) {
  state.tables = [];
  $("tables").innerHTML = `<em class="muted">${esc(message)}</em>`;
}
// account: the Account the active tab moved to. Without it (the reload button), the same Account's list is asked for again.
async function loadTables({ account, force } = {}) {
  const details = state.details = {};
  if (account) state.tablesOf = account.id;
  noTables("Loading tables from the Records Catalog…");
  showSource();   // the query being built, with this Account's fields
  try {
    const got = await catalog.tables({ force });
    if (state.details !== details) return;   // the tables were loaded again meanwhile
    state.tablesOf = got.account.id;
    state.tables = got.tables;
    renderTables();
    status(`${account ? `Now in ${got.account.id}: ` : ""}${got.tables.length} tables available.`);
  } catch (e) {
    if (state.details !== details) return;
    state.tablesOf = "";   // so the next tab change tries again
    $("tables").innerHTML = "";
    status(e.message, true);
  }
  // the other tables of the query: new filters and Excel export need their fields
  for (const s of state.sources) if (state.details === details) await getDetail(s.table).catch(() => {});
}

function renderTables() {
  if (!state.tables.length) return;   // keep the message shown instead
  const q = $("tableSearch").value.toLowerCase();
  const hits = state.tables.filter((t) => !q || t.id.toLowerCase().includes(q) || t.label.toLowerCase().includes(q)).slice(0, 200);
  $("tables").innerHTML = hits.length
    ? hits.map((t) => `<label data-id="${esc(t.id)}" style="cursor:pointer"><span class="lbl">${esc(t.label)}</span><span class="id">${esc(t.id)}</span></label>`).join("")
    : '<em class="muted">No match.</em>';
}
$("tableSearch").addEventListener("input", renderTables);
$("reload").addEventListener("click", () => loadTables({ force: true }));
$("tables").addEventListener("click", (e) => {
  const row = e.target.closest("[data-id]");
  if (!row) return;
  const t = state.tables.find((x) => x.id === row.dataset.id);
  pickBase(t);
});

// ---------- table detail: fields + joins ----------
async function getDetail(tableId) {
  const details = state.details;
  if (details[tableId]) return;
  const { account, detail } = await catalog.detail(tableId);
  // never keep one Account's fields among another's
  if (state.details !== details || (state.tablesOf && account.id !== state.tablesOf)) {
    throw new Error("The tables were reloaded while the fields were loading. Try again.");
  }
  details[tableId] = detail;
}

async function pickBase(t) {
  state.base = t;
  state.sources = [{ alias: newAlias(t.id, t.label, []), table: t.id, label: t.label, link: null }];
  state.view = state.sources[0].alias;
  state.selected = [];
  $("filters").innerHTML = "";
  renderActiveJoins(); buildSql();
  await showSource();
}

// ---------- 2. fields (for whichever source is being viewed) ----------
function currentSource() { return state.sources.find((s) => s.alias === state.view); }

// Shows the viewed table's fields and joins, loading them first when this Account's aren't in memory.
async function showSource() {
  const src = currentSource(), details = state.details;
  if (!src) return;
  if (!details[src.table]) {
    $("tableName").textContent = `— ${src.label} (${src.alias})`;
    $("fields").innerHTML = '<em class="muted">Loading fields…</em>';
    $("joins").innerHTML = '<em class="muted">Loading joins…</em>';
  }
  try {
    await getDetail(src.table);
    if (src === currentSource()) { renderFields(); renderJoins(); }
  } catch (e) {
    if (src !== currentSource() || state.details !== details) return;   // something newer is shown
    $("fields").innerHTML = `<em class="muted">Couldn't load the fields of ${esc(src.label)}: ${esc(e.message)}</em>`;
    $("joins").innerHTML = "";
  }
}

function renderFields() {
  const src = currentSource();
  if (!src) return;
  const d = state.details[src.table];
  if (!d) return;   // still loading, or this Account doesn't have the table
  $("tableName").textContent = `— ${src.label} (${src.alias})`;
  const q = $("fieldSearch").value.toLowerCase();
  const list = d.fields.filter((f) => !q || f.id.toLowerCase().includes(q) || f.label.toLowerCase().includes(q));
  $("fields").innerHTML = list.length ? list.map((f) => {
    const key = `${src.alias}.${f.id}`;
    return `<label><input type="checkbox" value="${esc(key)}" ${state.selected.includes(key) ? "checked" : ""}>` +
      `<span class="lbl">${esc(f.label)}</span><span class="badge">${esc(f.type)}</span><span class="id">${esc(f.id)}</span></label>`;
  }).join("") : '<em class="muted">No fields.</em>';
}
$("fieldSearch").addEventListener("input", renderFields);
$("fields").addEventListener("change", (e) => {
  const v = e.target.value;
  if (e.target.checked) { if (!state.selected.includes(v)) state.selected.push(v); }
  else state.selected = state.selected.filter((x) => x !== v);
  buildSql();
});

// ---------- 3. joins ----------
function renderJoins() {
  const src = currentSource();
  const d = state.details[src.table];
  if (!d) return;
  $("joins").innerHTML = d.joins.length ? d.joins.map((j, i) =>
    `<div class="join"><span>${esc(j.label)} <span class="id">→ ${esc(j.target)}</span> <span class="badge">${esc(j.cardinality)}</span></span>` +
    `<button class="sec" data-i="${i}">+ join</button></div>`).join("") : '<em class="muted">No joins listed.</em>';
}

$("joins").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-i]");
  if (!btn) return;
  const from = currentSource();
  const j = state.details[from.table]?.joins[+btn.dataset.i];
  if (!j) return;
  const alias = newAlias(j.target, j.targetLabel, state.sources.map((s) => s.alias));
  try {
    await getDetail(j.target);
    const link = joinCondition(j, from, alias);
    if (!link) return status(`Couldn't work out how ${j.label} links to ${from.label}. Use the Designer to join it by hand.`, true);
    state.sources.push({ alias, table: j.target, label: j.targetLabel, link });
    state.view = alias;
    renderActiveJoins(); renderFields(); renderJoins(); buildSql();
    status(`Joined ${j.targetLabel} as ${alias}. Its fields are shown above.`);
  } catch (err) { status(err.message, true); }
});

// "transaction.entity = customer.id"  ->  t.entity = c.id, as { a: {alias, field}, b: {alias, field} }
// Falls back to the naming convention: transactionLine.transaction -> transaction.id
// null when the link can't be worked out.
function joinCondition(j, from, alias) {
  const src = from.table.toLowerCase(), dst = j.target.toLowerCase();
  if (src === dst) return null;   // a table joined to itself: the pair can't say which side is which
  const link = (aAlias, aField, bAlias, bField) => ({ a: { alias: aAlias, field: aField }, b: { alias: bAlias, field: bField } });
  const m = (j.pair || "").match(PAIR_RE);
  if (m) {
    const [, ta, fa, tb, fb] = m;
    const map = (t) => (t.toLowerCase() === src ? from.alias : t.toLowerCase() === dst ? alias : null);
    if (map(ta) && map(tb) && map(ta) !== map(tb)) return link(map(ta), fa, map(tb), fb);
  }
  const has = (table, f) => (state.details[table]?.fields || []).find((x) => x.id.toLowerCase() === f);
  const fkFrom = has(from.table, dst), pkTo = has(j.target, "id");
  if (fkFrom && pkTo) return link(from.alias, fkFrom.id, alias, pkTo.id);
  const fkTo = has(j.target, src), pkFrom = has(from.table, "id");
  if (fkTo && pkFrom) return link(alias, fkTo.id, from.alias, pkFrom.id);
  return null;
}

function renderActiveJoins() {
  $("activeJoins").innerHTML = state.sources.map((s) =>
    `<button class="${s.alias === state.view ? "" : "sec"}" data-alias="${esc(s.alias)}" style="margin:2px">${esc(s.label)} (${esc(s.alias)})</button>`).join("");
}
$("activeJoins").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-alias]");
  if (!b) return;
  state.view = b.dataset.alias;
  renderActiveJoins(); showSource();
});

// ---------- 4. filters ----------
function allFieldKeys() {
  return state.sources.flatMap((s) => (state.details[s.table]?.fields || []).map((f) => `${s.alias}.${f.id}`));
}
$("addFilter").addEventListener("click", () => {
  if (!state.base) return status("Pick a table first.", true);
  if (!allFieldKeys().length) return status("The fields of this query aren't loaded in this Account.", true);
  addFilterRow();
  buildSql();
});
function addFilterRow({ field, op, value } = {}) {
  const row = document.createElement("div");
  row.className = "filter";
  row.innerHTML =
    `<select class="f">${allFieldKeys().map((k) => `<option>${esc(k)}</option>`).join("")}</select>` +
    `<select class="op">${OPS.map((o) => `<option>${o}</option>`).join("")}</select>` +
    `<input class="v" placeholder="value"><button class="sec x">✕</button>`;
  if (field) row.querySelector(".f").value = field;
  if (op) row.querySelector(".op").value = op;
  if (value) row.querySelector(".v").value = value;
  row.querySelector(".x").onclick = () => { row.remove(); buildSql(); };
  row.addEventListener("input", buildSql);
  row.addEventListener("change", buildSql);
  $("filters").appendChild(row);
}
$("allRows").addEventListener("change", () => { $("limit").disabled = $("allRows").checked; });

// ---------- 5. build SQL ----------
// The Builder's Design: what it needs to reopen a Saved query as it was built.
function builderDesign() {
  const filters = [...document.querySelectorAll("#filters .filter")].map((r) =>
    ({ field: r.querySelector(".f").value, op: r.querySelector(".op").value, value: r.querySelector(".v").value }));
  return { tool: "SuiteQL Builder", sources: state.sources, selected: state.selected, filters };
}
function buildSql() {
  if (!state.base) return;
  $("sql").value = builderSql(builderDesign());   // exactly what runs: the Limit only stops fetching (ADR 0002)
}

// ---------- run + results ----------
let cancelRun = null;
const INCOMPLETE = `Stopped at ${CEILING.toLocaleString()} rows: results are incomplete. Add filters to fetch fewer rows.`;
$("run").addEventListener("click", async () => {
  const limit = $("allRows").checked ? "all" : parseInt($("limit").value, 10);
  if (limit !== "all" && !(limit > 0)) return status("Enter a Limit of 1 or more, or tick All rows.", true);
  const sql = $("sql").value;
  if (!await confirmRun(sql, askLargeTable)) return status("Not run. Add a filter to make it faster.");
  const run = new AbortController();
  cancelRun = () => run.abort();
  running(true);
  status("Running…");
  try {
    const t0 = performance.now();
    // the Design's field types describe the columns only while the SQL is exactly the Design's
    const fieldTypes = state.base && sql === builderSql(builderDesign()) ? designFieldTypes(builderDesign(), typeOf) : {};
    const accountId = accountOf(new URL((await nsTab()).url).hostname)?.id;
    const fetchWindow = windowFetcher((windowSql) => runSql(windowSql, accountId), sql);
    const { rows, stopped } = await fetchRows({
      fetchWindow,
      limit,
      signal: run.signal,
      onProgress: (n) => status(`${n.toLocaleString()} rows fetched…`),
    });
    state.lastRun = { rows, stopped, fieldTypes, fetchWindow, accountId };
    renderResults(rows);
    const n = rows.length.toLocaleString(), ms = Math.round(performance.now() - t0);
    if (stopped === "ceiling") status(INCOMPLETE, true);
    else if (stopped === "cancelled") status(`Cancelled. Kept the ${n} rows fetched so far.`);
    else status(`${n} rows in ${ms} ms`);
  } catch (e) { clearResults(); status(runError(e.message), true); }
  finally { running(false); }
});
$("cancel").addEventListener("click", () => cancelRun?.());
function running(on) {
  $("run").disabled = $("excel").disabled = on;
  $("progress").hidden = $("cancel").hidden = !on;
}
// The grid draws one page of about 100 rows at a time, so large results never freeze the panel.
let page = 1;
function renderResults(rows, to = 1) {
  if (!rows.length) { clearResults(); $("results").innerHTML = "<em>No rows.</em>"; return; }
  const p = resultsPage(rows, to);
  page = p.page;
  $("pageLabel").textContent = p.label;
  $("prevPage").disabled = p.page <= 1;
  $("nextPage").disabled = p.page >= p.pages;
  $("pager").hidden = false;
  $("results").innerHTML = resultsTable(rows, p.page);
  $("results").scrollTop = 0;
}
function clearResults() { $("results").innerHTML = ""; $("pager").hidden = true; }
$("prevPage").addEventListener("click", () => renderResults(state.lastRun.rows, page - 1));
$("nextPage").addEventListener("click", () => renderResults(state.lastRun.rows, page + 1));
$("copy").addEventListener("click", () => { navigator.clipboard.writeText($("sql").value); status("SQL copied."); });
$("csv").addEventListener("click", () => {
  const { rows } = state.lastRun;
  if (!rows.length) return status("Run a query first.", true);
  navigator.clipboard.writeText(toCsv(rows));   // every row, not only the page drawn
  status(`${rows.length} rows copied as CSV. Paste into Excel.`);
});
// A field's Records Catalog type, from the tables already loaded
const typeOf = (table, field) => (state.details[table]?.fields || []).find((f) => f.id === field)?.type;
$("excel").addEventListener("click", async () => {
  const last = state.lastRun;
  if (!last.rows.length) return status("Run a query first.", true);
  const run = new AbortController();
  cancelRun = () => run.abort();
  try {
    const got = await rowsToExport({
      ...last,
      ask: async () => {
        const choice = await askExport(last.rows.length);
        if (choice === "all") { running(true); status("Running the query again for all rows…"); }
        return choice;
      },
      signal: run.signal,
      onProgress: (n) => status(`${n.toLocaleString()} rows fetched…`),
    });
    if (!got) return status("Export cancelled. No file was downloaded.");
    if (!got.rows.length) return status("The query no longer returns any rows. No file was downloaded.", true);
    downloadXlsx(got.rows, last.fieldTypes, state.dateFormat, `${last.accountId || "NetSuite"} ${state.base?.label || "SuiteQL"} ${new Date().toISOString().slice(0, 10)}`);
    const done = `${got.rows.length.toLocaleString()} rows exported to Excel.`;
    if (got.stopped === "ceiling") status(`${done} ${INCOMPLETE}`, true);
    else status(done);
  } catch (e) { status(runError(e.message), true); }   // the results on screen stay
  finally { running(false); }
});

// ---------- Query Library: Saved queries of the active tab's Account ----------
async function refreshSaved() {
  const names = state.account ? queriesFor(await libraryGet(), state.account.id).map((q) => q.name) : [];
  $("openSel").innerHTML = `<option value="">Open saved…</option>` + names.map((n) => `<option>${esc(n)}</option>`).join("");
}
// Saves the SQL box with the Builder's Design; SQL edited by hand is saved as SQL alone.
$("save").addEventListener("click", async () => {
  const name = $("saveName").value.trim(), sql = $("sql").value;
  if (!sql.trim()) return status("Nothing to save yet.", true);
  if (!state.account) return status("Open a NetSuite tab first.", true);
  if (!name) return status("Name the query first.", true);
  const library = addQuery(await libraryGet(), {
    name, folder: "My queries", account: state.account.id, sql, design: state.base ? builderDesign() : undefined,
  });
  await librarySet(library);
  await refreshSaved();
  const kept = openQuery(library, state.account.id, name).design;
  status(kept || !state.base ? `Saved "${name}".` : `Saved "${name}" as SQL: it was edited by hand, so it reopens in the SQL box.`);
});
$("openSel").addEventListener("change", async (e) => {
  const query = state.account && openQuery(await libraryGet(), state.account.id, e.target.value);
  e.target.value = "";
  if (query) await openSaved(query);
});
// The Query Library panel works on the active tab's Account; an "all Accounts" query opened there runs there.
$("library").addEventListener("click", () => {
  if (!state.account) return status("Open a NetSuite tab first.", true);
  openLibraryPanel({ accountId: state.account.id, onOpen: openSaved, onChange: refreshSaved });
});
async function openSaved(query) {
  $("saveName").value = query.name;
  try {
    if (openAs(query, "SuiteQL Builder") === "design") await restoreDesign(query.design);
    else openSql(query.sql);
    status(`Opened "${query.name}".`);
  } catch (err) { status(err.message, true); }
}
// Reopens a Builder Design with its table, joins, fields and filters.
async function restoreDesign({ sources, selected, filters }) {
  for (const s of sources) await getDetail(s.table);
  state.base = { id: sources[0].table, label: sources[0].label };
  state.sources = sources;
  state.view = sources[0].alias;
  state.selected = [...selected];
  $("filters").innerHTML = "";
  filters.forEach(addFilterRow);
  renderFields(); renderJoins(); renderActiveJoins(); buildSql();
}
// A Saved query with no Builder Design: its SQL goes into the SQL box, ready to run, and the selections are cleared.
function openSql(sql) {
  Object.assign(state, { base: null, sources: [], view: "", selected: [] });
  $("filters").innerHTML = $("activeJoins").innerHTML = "";
  $("tableName").textContent = "";
  $("fields").innerHTML = $("joins").innerHTML = '<em class="muted">Pick a table.</em>';
  $("sql").value = sql;
}

// The Query Designer opens locked to the Account of the active tab, and only ever runs there.
$("designer").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const host = tab?.url ? new URL(tab.url).hostname : "";
  if (!accountOf(host)) return status("Open a NetSuite tab first.", true);
  chrome.tabs.create({ url: chrome.runtime.getURL(`builder.html?host=${encodeURIComponent(host)}`) });
});

// start
showAccount();   // loads the tables too
