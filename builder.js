// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// Query Designer: Access-style canvas for SuiteQL.
// Tables, fields and relationships come from NetSuite's Records Catalog.
import { designSql } from "./shared/sql.js";
import { fetchRows, windowFetcher, CEILING } from "./shared/fetch.js";
import { resultsPage, resultsTable, toCsv } from "./shared/results.js";
import { newAlias, renameAlias } from "./shared/alias.js";
import { accountOf, badgeOf, tabOfAccount } from "./shared/account.js";
import { emptyLibrary, addQuery, queriesFor, openQuery, openAs, moveOldSaves } from "./shared/library.js";
import { libraryGet, librarySet, openLibraryPanel } from "./shared/library-panel.js";
import { designFieldTypes } from "./shared/excel.js";
import { downloadXlsx } from "./shared/excel-file.js";
import { rowsToExport } from "./shared/export-rows.js";
import { confirmRun, runError } from "./shared/large-tables.js";
import { askExport, askLargeTable } from "./shared/dialog.js";

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const S = {
  host: "",
  tables: [],      // [{id,label}]
  details: {},     // tableId -> {fields:[{id,label,type}], joins:[{label,target,targetLabel,cardinality,pair}]}
  nodes: [],       // [{alias, table, label, x, y}]
  edges: [],       // [{id, a:{alias,field}, b:{alias,field}, type}]
  cols: [],        // [{alias, field, sort, show, crit}]
  // the last run: its rows, why it stopped, the Records Catalog type of each column (when its SQL was the Design's),
  // and how to run that same SQL again, for an export of all rows
  lastRun: { rows: [], stopped: "finished", fieldTypes: {}, fetchWindow: null },
  dateFormat: "",     // the person's NetSuite date format, as the last run reported it
};

// ---------------- NetSuite messaging ----------------
// The Designer is locked to the Account of the NetSuite tab it was opened from (?host=, set by the
// SuiteQL Builder). Requests only ever go to a tab of that Account, whichever tab was used last.
const LOCKED = accountOf(new URLSearchParams(location.search).get("host") || "");
async function nsTab() {
  if (!LOCKED) throw new Error("Open the Query Designer from the SuiteQL Builder.");
  const tabs = await chrome.tabs.query({ url: ["https://*.app.netsuite.com/*"] });
  const tab = tabOfAccount(tabs, LOCKED.id);
  if (!tab) throw new Error(`Open ${LOCKED.id} in a tab first.`);
  return tab;
}
// The Environment badge names the locked Account.
function showAccount() {
  const el = $("acct");
  el.hidden = !LOCKED;
  if (!LOCKED) return;
  const { text, colour } = badgeOf(LOCKED);
  el.textContent = text;
  el.className = `env ${colour}`;
}
async function send(msg) {
  const tab = await nsTab();
  const res = await chrome.tabs.sendMessage(tab.id, msg);
  if (!res) throw new Error("No answer from NetSuite. Reload the NetSuite tab and try again.");
  if (res.error) throw new Error(res.error);
  return res;
}
const catalog = async (action, payload) => (await send({ type: "CATALOG", action, payload })).data;
const runSql = async (sql) => {
  const res = await send({ type: "RUN_SQL", sql });
  S.dateFormat = res.dateFormat || "";
  return res.rows;
};
function status(m, err = false) { $("status").textContent = m; $("status").className = err ? "err" : ""; }

async function cacheGet(k) { const key = `${S.host}:${k}`; return (await chrome.storage.local.get(key))[key]; }
async function cacheSet(k, v) { await chrome.storage.local.set({ [`${S.host}:${k}`]: v }); }

// ---------------- metadata ----------------
async function loadTables() {
  S.host = (await send({ type: "WHERE_AM_I" })).host;
  let t = await cacheGet("tables");
  if (!t) {
    const data = await catalog("getRecordTypes", { structureType: "FLAT" });
    const list = Array.isArray(data) ? data : (data.recordTypes || data.items || []);
    t = list.map((x) => ({ id: x.id || x.scriptId, label: x.label || x.name || x.id })).filter((x) => x.id)
      .sort((a, b) => a.label.localeCompare(b.label));
    await cacheSet("tables", t);
  }
  S.tables = t;
  $("tableList").innerHTML = t.map((x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join("");
}

async function getDetail(tableId) {
  if (S.details[tableId]) return S.details[tableId];
  let d = await cacheGet(`detail2:${tableId}`);   // detail2: older caches saved joins without their field pair
  if (!d) {
    const data = await catalog("getRecordTypeDetail", { scriptId: tableId, detailType: "SS_ANAL" });
    const fields = (data.fields || []).filter((f) => f.isColumn !== false)
      .map((f) => ({ id: f.id, label: f.label || f.id, type: f.dataType || f.type || "" }))
      .sort((a, b) => a.label.localeCompare(b.label));
    let reported = false;
    const joins = (data.joins || []).map((j) => {
      const tg = j.sourceTargetType || {};
      const pair = findPair(j);
      if (!pair && !reported) { reported = true; console.debug(`[LArayTech] no field pair found for a ${tableId} join; raw entry:`, j); }
      return { label: j.label || tg.label || tg.id, target: tg.id, targetLabel: tg.label || tg.id,
               cardinality: j.cardinality || "", pair };
    }).filter((j) => j.target);
    d = { fields, joins };
    await cacheSet(`detail2:${tableId}`, d);
  }
  S.details[tableId] = d;
  return d;
}

// The Records Catalog doesn't always put the pair ("transactionLine.transaction = transaction.id")
// in the same place, so look for it anywhere in the join entry.
const PAIR_RE = /^\s*(\w+)\.(\w+)\s*=\s*(\w+)\.(\w+)\s*$/;
function findPair(obj, depth = 0) {
  if (typeof obj === "string") return PAIR_RE.test(obj) ? obj.trim() : "";
  if (!obj || typeof obj !== "object" || depth > 5) return "";
  for (const v of Object.values(obj)) { const p = findPair(v, depth + 1); if (p) return p; }
  return "";
}

// "transaction.entity = customer.id" -> {ta, fa, tb, fb}
function parsePair(pair) {
  const m = (pair || "").match(PAIR_RE);
  return m ? { ta: m[1].toLowerCase(), fa: m[2], tb: m[3].toLowerCase(), fb: m[4] } : null;
}

// the field's id as the table spells it (the catalog's pair may differ in case)
function fieldId(table, name) {
  const f = (S.details[table]?.fields || []).find((x) => x.id.toLowerCase() === name.toLowerCase());
  return f ? f.id : name;
}

// Find a join between two nodes, as an edge: first from the catalog's field pairs,
// then by naming convention (transactionLine.transaction -> transaction.id).
function catalogEdge(from, to) {
  if (from.table.toLowerCase() === to.table.toLowerCase()) return null;
  const tryJoins = (src, dst) => {
    for (const j of S.details[src.table]?.joins || []) {
      if (j.target.toLowerCase() !== dst.table.toLowerCase()) continue;
      const p = parsePair(j.pair);
      if (!p) continue;
      const side = (t) => (t === src.table.toLowerCase() ? src : t === dst.table.toLowerCase() ? dst : null);
      const A = side(p.ta), B = side(p.tb);
      if (A && B && A !== B) return { a: { alias: A.alias, field: fieldId(A.table, p.fa) }, b: { alias: B.alias, field: fieldId(B.table, p.fb) } };
    }
    return null;
  };
  const byName = (src, dst) => {
    const fk = (S.details[src.table]?.fields || []).find((f) => f.id.toLowerCase() === dst.table.toLowerCase());
    const pk = (S.details[dst.table]?.fields || []).find((f) => f.id.toLowerCase() === "id");
    return fk && pk ? { a: { alias: src.alias, field: fk.id }, b: { alias: dst.alias, field: pk.id } } : null;
  };
  return tryJoins(from, to) || tryJoins(to, from) || byName(to, from) || byName(from, to);
}

// ---------------- nodes ----------------
// place a new box to the right of `near`, moving down until it doesn't overlap another box
function freeSpot(near) {
  if (!near) return { x: 40, y: 40 };
  let x = near.x + 300, y = near.y;
  const hit = () => S.nodes.some((n) => Math.abs(n.x - x) < 260 && Math.abs(n.y - y) < 320);
  for (let i = 0; i < 20 && hit(); i++) y += 330;
  return { x, y };
}
async function addNode(tableId, opts = {}) {
  tableId = (tableId || "").trim();
  if (!tableId) return;
  const meta = S.tables.find((t) => t.id.toLowerCase() === tableId.toLowerCase()) || { id: tableId, label: tableId };
  status(`Loading ${meta.label}…`);
  try { await getDetail(meta.id); } catch (e) { return status(e.message, true); }
  const alias = newAlias(meta.id, meta.label, S.nodes.map((n) => n.alias));
  const last = opts.near || S.nodes[S.nodes.length - 1];
  const node = { alias, table: meta.id, label: meta.label, ...freeSpot(last) };
  S.nodes.push(node);

  // auto-connect: preferred source first, then any existing table
  const candidates = opts.near ? [opts.near, ...S.nodes.filter((n) => n !== opts.near && n !== node)] : S.nodes.filter((n) => n !== node);
  for (const other of candidates) {
    const e = catalogEdge(other, node);
    if (e) { S.edges.push({ id: `e${Date.now()}${Math.random()}`, ...e, type: "LEFT", pending: alias }); break; }
  }
  renderAll();
  const joined = S.edges.some((e) => e.a.alias === alias || e.b.alias === alias);
  status(S.nodes.length > 1 && !joined
    ? `${meta.label} added, but no relationship was found. Drag a field's ● to join it.`
    : `${meta.label} added.`);
}

// the joins, grid and SQL follow the new Alias; one already in use, or not a valid name, is refused
function renameNode(n) {
  const to = (prompt(`New Alias for ${n.label}:`, n.alias) ?? "").trim().toLowerCase();
  if (!to || to === n.alias) return;
  const { design, error } = renameAlias({ nodes: S.nodes, edges: S.edges, cols: S.cols }, n.alias, to);
  if (error) return status(error, true);
  Object.assign(S, design);
  renderAll();
  status(`${n.label} is now ${to}.`);
}

function removeNode(alias) {
  S.nodes = S.nodes.filter((n) => n.alias !== alias);
  S.edges = S.edges.filter((e) => e.a.alias !== alias && e.b.alias !== alias);
  S.cols = S.cols.filter((c) => c.alias !== alias);
  renderAll();
}

// ---------------- rendering ----------------
const canvas = $("canvas"), svg = $("edges");

function renderAll() {
  canvas.querySelectorAll(".box,.edgeLbl,.rel").forEach((el) => el.remove());
  $("empty").style.display = S.nodes.length ? "none" : "";
  for (const n of S.nodes) canvas.appendChild(boxEl(n));
  drawEdges(); renderGrid(); buildSql(); persist();
}

function boxEl(n) {
  const d = S.details[n.table] || { fields: [] };
  const el = document.createElement("div");
  el.className = "box"; el.dataset.alias = n.alias;
  el.style.left = n.x + "px"; el.style.top = n.y + "px";
  if (n.w) el.style.width = n.w + "px";
  if (n.h) { el.style.height = n.h + "px"; el.classList.add("sized"); }
  el.innerHTML =
    `<div class="hd"><span class="t" title="${esc(n.table)}">${esc(n.label)}</span><span class="a" title="Click to rename this Alias">${esc(n.alias)}</span>` +
    `<button class="relBtn" title="Add a related table">＋</button><button class="xBtn" title="Remove">✕</button></div>` +
    `<input class="fs" placeholder="filter fields…"><div class="flds">` +
    d.fields.map((f) => {
      const on = S.cols.some((c) => c.alias === n.alias && c.field === f.id);
      return `<div class="fld" data-field="${esc(f.id)}"><input type="checkbox" ${on ? "checked" : ""}>` +
             `<span class="n" title="${esc(f.id)}">${esc(f.label)}</span><span class="ty">${esc(f.type)}</span><span class="h" title="Drag onto another table's field to join"></span></div>`;
    }).join("") + `</div>`;

  // drag the box
  el.querySelector(".hd").addEventListener("mousedown", (ev) => {
    if (ev.target.tagName === "BUTTON") return;
    const sx = ev.clientX, sy = ev.clientY, ox = n.x, oy = n.y;
    const mv = (e) => { n.x = Math.max(0, ox + e.clientX - sx); n.y = Math.max(0, oy + e.clientY - sy);
                        el.style.left = n.x + "px"; el.style.top = n.y + "px"; drawEdges(); };
    const up = () => { document.removeEventListener("mousemove", mv); document.removeEventListener("mouseup", up); persist(); };
    document.addEventListener("mousemove", mv); document.addEventListener("mouseup", up);
  });
  // resize the box (bottom-right corner): the field list grows with it, joins follow
  new ResizeObserver(() => {
    if (el.style.height) el.classList.add("sized");
    if (el.isConnected) drawEdges();
  }).observe(el);
  el.addEventListener("mousedown", () => {
    const w0 = el.offsetWidth, h0 = el.offsetHeight;
    document.addEventListener("mouseup", () => {
      if (el.offsetWidth === w0 && el.offsetHeight === h0) return;
      n.w = el.offsetWidth; n.h = el.offsetHeight;
      el.classList.add("sized"); persist();
    }, { once: true });
  });
  el.querySelector(".hd").addEventListener("dblclick", () => { delete n.w; delete n.h; renderAll(); });
  el.querySelector(".xBtn").onclick = () => removeNode(n.alias);
  el.querySelector(".a").onclick = () => renameNode(n);
  el.querySelector(".relBtn").onclick = (ev) => showRelated(n, ev);
  el.querySelector(".fs").addEventListener("input", (ev) => {
    const q = ev.target.value.toLowerCase();
    el.querySelectorAll(".fld").forEach((r) => { r.style.display = !q || r.textContent.toLowerCase().includes(q) || r.dataset.field.toLowerCase().includes(q) ? "" : "none"; });
    drawEdges();
  });
  el.querySelector(".flds").addEventListener("scroll", drawEdges);

  // tick fields
  el.querySelector(".flds").addEventListener("change", (ev) => {
    const field = ev.target.closest(".fld").dataset.field;
    if (ev.target.checked) S.cols.push({ alias: n.alias, field, sort: "", show: true, crit: "" });
    else S.cols = S.cols.filter((c) => !(c.alias === n.alias && c.field === field));
    renderGrid(); buildSql(); drawEdges(); persist();
  });

  // drag a handle to create a join
  el.querySelectorAll(".h").forEach((h) => h.addEventListener("mousedown", (ev) => startLink(ev, n, h.closest(".fld").dataset.field)));
  return el;
}

function showRelated(n, ev) {
  canvas.querySelectorAll(".rel").forEach((r) => r.remove());
  const joins = S.details[n.table]?.joins || [];
  const menu = document.createElement("div");
  menu.className = "rel";
  menu.style.left = n.x + 200 + "px"; menu.style.top = n.y + 30 + "px";
  menu.innerHTML = joins.length
    ? joins.map((j, i) => `<div data-i="${i}">${esc(j.label)} <small>→ ${esc(j.target)} ${esc(j.cardinality)}</small></div>`).join("")
    : `<div><small>No related tables listed.</small></div>`;
  menu.addEventListener("click", (e) => {
    const it = e.target.closest("[data-i]");
    menu.remove();
    if (it) addNode(joins[+it.dataset.i].target, { near: n });
  });
  canvas.appendChild(menu);
  ev.stopPropagation();
  setTimeout(() => document.addEventListener("click", () => menu.remove(), { once: true }));
}

// anchor point for a field on a box edge
function anchor(alias, field, side) {
  const box = canvas.querySelector(`.box[data-alias="${alias}"]`);
  if (!box) return null;
  const cr = canvas.getBoundingClientRect(), br = box.getBoundingClientRect();
  const list = box.querySelector(".flds").getBoundingClientRect();
  const row = box.querySelector(`.fld[data-field="${CSS.escape(field)}"]`);
  let y;
  if (row && row.style.display !== "none") {
    const rr = row.getBoundingClientRect();
    y = Math.min(Math.max(rr.top + rr.height / 2, list.top + 4), list.bottom - 4);
  } else y = br.top + 14;
  return { x: (side === "right" ? br.right : br.left) - cr.left, y: y - cr.top };
}

// a table is in use if it has ticked fields, or it leads to a table added from it that is in use
function inUse(alias, seen = new Set()) {
  if (seen.has(alias)) return false;
  seen.add(alias);
  return S.cols.some((c) => c.alias === alias) ||
    S.edges.some((e) => e.pending && e.pending !== alias && (e.a.alias === alias || e.b.alias === alias) && inUse(e.pending, seen));
}

function drawEdges(tmp) {
  canvas.querySelectorAll(".edgeLbl").forEach((l) => l.remove());
  let html = "";
  for (const e of S.edges) {
    const A = S.nodes.find((n) => n.alias === e.a.alias), B = S.nodes.find((n) => n.alias === e.b.alias);
    if (!A || !B) continue;
    const aRight = A.x <= B.x;
    const p1 = anchor(e.a.alias, e.a.field, aRight ? "right" : "left");
    const p2 = anchor(e.b.alias, e.b.field, aRight ? "left" : "right");
    if (!p1 || !p2) continue;
    const dx = Math.max(40, Math.abs(p2.x - p1.x) / 2) * (aRight ? 1 : -1);
    // a join added automatically stays faint until a field of the new table is ticked
    const pendingNode = e.pending && !inUse(e.pending) && S.nodes.find((n) => n.alias === e.pending);
    html += `<path${pendingNode ? ' class="faint"' : ""} d="M${p1.x},${p1.y} C${p1.x + dx},${p1.y} ${p2.x - dx},${p2.y} ${p2.x},${p2.y}"/>`;
    const lbl = document.createElement("div");
    lbl.className = "edgeLbl" + (pendingNode ? " faint" : "");
    lbl.style.left = (p1.x + p2.x) / 2 + "px"; lbl.style.top = (p1.y + p2.y) / 2 + "px";
    lbl.title = `${e.a.alias}.${e.a.field} = ${e.b.alias}.${e.b.field}\nClick to change the join type` +
      (pendingNode ? `\nSuggested join: tick fields in ${pendingNode.label} to confirm it` : "");
    lbl.innerHTML = `${esc(e.type)}<b title="Remove join">×</b>`;
    lbl.onclick = (ev) => {
      if (ev.target.tagName === "B") S.edges = S.edges.filter((x) => x !== e);
      else e.type = { LEFT: "INNER", INNER: "RIGHT", RIGHT: "LEFT" }[e.type];
      drawEdges(); buildSql(); persist();
    };
    canvas.appendChild(lbl);
  }
  if (tmp) html += `<path class="tmp" d="M${tmp.x1},${tmp.y1} L${tmp.x2},${tmp.y2}"/>`;
  svg.innerHTML = html;
}

// manual join by dragging a field handle
function startLink(ev, node, field) {
  ev.preventDefault(); ev.stopPropagation();
  const cr = () => canvas.getBoundingClientRect();
  const start = anchor(node.alias, field, "right");
  let over = null;
  const mv = (e) => {
    const c = cr();
    drawEdges({ x1: start.x, y1: start.y, x2: e.clientX - c.left, y2: e.clientY - c.top });
    if (over) over.classList.remove("drop");
    const t = document.elementFromPoint(e.clientX, e.clientY)?.closest(".fld");
    over = t && t.closest(".box").dataset.alias !== node.alias ? t : null;
    if (over) over.classList.add("drop");
  };
  const up = () => {
    document.removeEventListener("mousemove", mv); document.removeEventListener("mouseup", up);
    if (over) {
      over.classList.remove("drop");
      S.edges.push({ id: `e${Date.now()}${Math.random()}`, a: { alias: node.alias, field },
                     b: { alias: over.closest(".box").dataset.alias, field: over.dataset.field }, type: "LEFT" });
      buildSql(); persist();
    }
    drawEdges();
  };
  document.addEventListener("mousemove", mv); document.addEventListener("mouseup", up);
}

// ---------------- design grid (Access-style QBE) ----------------
function renderGrid() {
  if (!S.cols.length) { $("gridWrap").innerHTML = '<em style="color:var(--mut)">Tick fields in the tables to add them here.</em>'; return; }
  const cell = (fn) => S.cols.map((c, i) => `<td>${fn(c, i)}</td>`).join("");
  $("gridWrap").innerHTML = `<table class="grid">
    <tr><th>Field</th>${cell((c) => `<b>${esc(c.field)}</b>`)}</tr>
    <tr><th>Table</th>${cell((c) => esc((S.nodes.find((n) => n.alias === c.alias) || {}).label) + ` <span style="color:var(--mut)">${esc(c.alias)}</span>`)}</tr>
    <tr><th>Sort</th>${cell((c, i) => `<select data-i="${i}" data-k="sort">${["", "ASC", "DESC"].map((o) => `<option ${c.sort === o ? "selected" : ""}>${o}</option>`).join("")}</select>`)}</tr>
    <tr><th>Show</th>${cell((c, i) => `<input type="checkbox" data-i="${i}" data-k="show" ${c.show ? "checked" : ""}>`)}</tr>
    <tr><th>Criteria</th>${cell((c, i) => `<input type="text" data-i="${i}" data-k="crit" value="${esc(c.crit)}" placeholder="e.g. > 1000">`)}</tr>
  </table>`;
}
$("gridWrap").addEventListener("input", (e) => {
  const i = e.target.dataset.i, k = e.target.dataset.k;
  if (i === undefined) return;
  S.cols[i][k] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
  buildSql(); persist();
});

// ---------------- SQL ----------------
function buildSql() {
  // exactly what runs: the Limit only stops fetching (ADR 0002)
  $("sql").value = S.nodes.length ? designSql({ nodes: S.nodes, edges: S.edges, cols: S.cols }) : "";
}
$("allRows").addEventListener("change", () => { $("limit").disabled = $("allRows").checked; persist(); });
$("limit").addEventListener("change", persist);

// ---------------- run ----------------
let cancelRun = null;
const INCOMPLETE = `Stopped at ${CEILING.toLocaleString()} rows: results are incomplete. Add criteria to fetch fewer rows.`;
$("runBtn").onclick = async () => {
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
    const design = { nodes: S.nodes, edges: S.edges, cols: S.cols };
    const fieldTypes = S.nodes.length && sql === designSql(design) ? designFieldTypes(design, typeOf) : {};
    const fetchWindow = windowFetcher(runSql, sql.replace(/^--.*\n/gm, ""));
    const { rows, stopped } = await fetchRows({
      fetchWindow,
      limit,
      signal: run.signal,
      onProgress: (n) => status(`${n.toLocaleString()} rows fetched…`),
    });
    S.lastRun = { rows, stopped, fieldTypes, fetchWindow };
    renderResults(rows);
    const n = rows.length.toLocaleString(), ms = Math.round(performance.now() - t0);
    if (stopped === "ceiling") status(INCOMPLETE, true);
    else if (stopped === "cancelled") status(`Cancelled. Kept the ${n} rows fetched so far.`);
    else status(`${n} rows in ${ms} ms`);
  } catch (e) { clearResults(); status(runError(e.message), true); }
  finally { running(false); }
};
$("cancelBtn").onclick = () => cancelRun?.();
function running(on) {
  $("runBtn").disabled = $("exportXlsx").disabled = on;
  $("progress").hidden = $("cancelBtn").hidden = !on;
}
// The grid draws one page of about 100 rows at a time, so large results never freeze the tab.
let page = 1;
function renderResults(rows, to = 1) {
  if (!rows.length) { clearResults(); $("results").innerHTML = "<em style='padding:8px;display:block'>No rows.</em>"; return; }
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
$("prevPage").onclick = () => renderResults(S.lastRun.rows, page - 1);
$("nextPage").onclick = () => renderResults(S.lastRun.rows, page + 1);
$("copySql").onclick = () => { navigator.clipboard.writeText($("sql").value); status("SQL copied."); };
$("copyCsv").onclick = () => {
  const { rows } = S.lastRun;
  if (!rows.length) return status("Run a query first.", true);
  navigator.clipboard.writeText(toCsv(rows));   // every row, not only the page drawn
  status(`${rows.length} rows copied as CSV. Paste into Excel.`);
};
// A field's Records Catalog type, from the tables already loaded
const typeOf = (table, field) => (S.details[table]?.fields || []).find((f) => f.id === field)?.type;
$("exportXlsx").onclick = async () => {
  const last = S.lastRun;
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
    downloadXlsx(got.rows, last.fieldTypes, S.dateFormat, `${LOCKED?.id || "NetSuite"} Query Designer ${new Date().toISOString().slice(0, 10)}`);
    const done = `${got.rows.length.toLocaleString()} rows exported to Excel.`;
    if (got.stopped === "ceiling") status(`${done} ${INCOMPLETE}`, true);
    else status(done);
  } catch (e) { status(runError(e.message), true); }   // the results on screen stay
  finally { running(false); }
};

// ---------------- save / open / restore ----------------
const snapshot = () => ({ nodes: S.nodes, edges: S.edges, cols: S.cols, limit: $("allRows").checked ? "all" : $("limit").value });
async function persist() { if (S.host) await cacheSet("designer:current", snapshot()); }
async function restore(snap) {
  if (!snap) return;
  for (const n of snap.nodes) { try { await getDetail(n.table); } catch (_) {} }
  Object.assign(S, { nodes: snap.nodes, edges: snap.edges, cols: snap.cols });   // older Designs keep their t0/t1 Aliases
  $("allRows").checked = snap.limit === "all";
  $("limit").disabled = $("allRows").checked;
  if (snap.limit && snap.limit !== "all") $("limit").value = snap.limit;
  renderAll();
}
// Saved queries live in the Query Library: one store for the whole extension, not one per host.
// The first time this version runs, the old per-host Designer saves move into the library (their keys stay).
async function moveOldDesignerSaves() {
  const storage = await chrome.storage.local.get(null);
  const library = storage.library || emptyLibrary();
  if (!library.movedOldSaves) await librarySet(moveOldSaves(library, storage));
}
// Open lists only the Saved queries of the Designer's Account (and the all-Accounts ones).
async function refreshSaved() {
  const names = LOCKED ? queriesFor(await libraryGet(), LOCKED.id).map((q) => q.name) : [];
  $("openSel").innerHTML = `<option value="">Open saved…</option>` + names.map((n) => `<option>${esc(n)}</option>`).join("");
}
// Saves the SQL box with the canvas as its Design; SQL edited by hand is saved as SQL alone.
$("saveBtn").onclick = async () => {
  if (!$("sql").value.trim()) return status("Nothing to save yet.", true);
  if (!LOCKED) return status("Open the Query Designer from the SuiteQL Builder.", true);
  const name = prompt("Name this query:");
  if (!name) return;
  const library = addQuery(await libraryGet(), {
    name, folder: "My queries", account: LOCKED.id, sql: $("sql").value,
    design: S.nodes.length ? { tool: "Query Designer", ...snapshot() } : undefined,
  });
  await librarySet(library);
  await refreshSaved();
  const kept = openQuery(library, LOCKED.id, name).design;
  status(kept || !S.nodes.length ? `Saved "${name}".` : `Saved "${name}" as SQL: it was edited by hand, so it reopens in the SQL box.`);
};
$("openSel").onchange = async (e) => {
  const query = LOCKED && openQuery(await libraryGet(), LOCKED.id, e.target.value);
  e.target.value = "";
  if (query) await openSaved(query);
};
// The Query Library panel works on the locked Account: an "all Accounts" query opened here runs there.
$("libraryBtn").onclick = () => {
  if (!LOCKED) return status("Open the Query Designer from the SuiteQL Builder.", true);
  openLibraryPanel({ accountId: LOCKED.id, onOpen: openSaved, onChange: refreshSaved });
};
async function openSaved(query) {
  if (openAs(query, "Query Designer") === "design") return restore(query.design);
  // Not built here: the canvas is cleared and its SQL goes into the SQL box, ready to run.
  Object.assign(S, { nodes: [], edges: [], cols: [] });
  clearResults(); renderAll();
  $("sql").value = query.sql;
  status(`Opened "${query.name}" as SQL.`);
}
$("clearBtn").onclick = () => { Object.assign(S, { nodes: [], edges: [], cols: [] }); clearResults(); renderAll(); };

// ---------------- add table ----------------
$("addBtn").onclick = () => { addNode($("tableInput").value); $("tableInput").value = ""; };
$("tableInput").addEventListener("keydown", (e) => { if (e.key === "Enter") $("addBtn").click(); });
$("canvasWrap").addEventListener("scroll", () => drawEdges());
window.addEventListener("resize", () => drawEdges());

// ---------------- start ----------------
(async () => {
  showAccount();
  try {
    await moveOldDesignerSaves();
    await refreshSaved();
    status("Loading tables from the Records Catalog…");
    await loadTables();
    await restore(await cacheGet("designer:current"));
    status(`${S.tables.length} tables available.`);
  } catch (e) { status(e.message, true); }
})();
