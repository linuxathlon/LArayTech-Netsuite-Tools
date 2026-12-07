// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// Query Designer: Access-style canvas for SuiteQL.
// Tables, fields and relationships come from NetSuite's Records Catalog.
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const S = {
  host: "",
  tables: [],      // [{id,label}]
  details: {},     // tableId -> {fields:[{id,label,type}], joins:[{label,target,targetLabel,cardinality,pair}]}
  nodes: [],       // [{alias, table, label, x, y}]
  edges: [],       // [{id, a:{alias,field}, b:{alias,field}, type}]
  cols: [],        // [{alias, field, sort, show, crit}]
  lastRows: [],
  seq: 0,
};

// ---------------- NetSuite messaging ----------------
async function nsTab() {
  const tabs = await chrome.tabs.query({ url: ["https://*.app.netsuite.com/*"] });
  if (!tabs.length) throw new Error("Open NetSuite in another tab first (any page, e.g. the home dashboard).");
  tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  return tabs[0];
}
async function send(msg) {
  const tab = await nsTab();
  const res = await chrome.tabs.sendMessage(tab.id, msg);
  if (!res) throw new Error("No answer from NetSuite. Reload the NetSuite tab and try again.");
  if (res.error) throw new Error(res.error);
  return res;
}
const catalog = async (action, payload) => (await send({ type: "CATALOG", action, payload })).data;
const runSql = async (sql) => (await send({ type: "RUN_SQL", sql })).rows;
function status(m, err = false) { $("status").textContent = m; $("status").className = err ? "err" : ""; }

async function cacheGet(k) { const key = `${S.host}:${k}`; return (await chrome.storage.local.get(key))[key]; }
async function cacheSet(k, v) { await chrome.storage.local.set({ [`${S.host}:${k}`]: v }); }

// ---------------- metadata ----------------
async function loadTables() {
  S.host = (await send({ type: "WHERE_AM_I" })).host;
  $("acct").textContent = S.host.split(".")[0];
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
  const alias = `t${S.seq++}`;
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
    `<div class="hd"><span class="t" title="${esc(n.table)}">${esc(n.label)}</span><span class="a">${n.alias}</span>` +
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
    lbl.innerHTML = `${e.type}<b title="Remove join">×</b>`;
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
    <tr><th>Table</th>${cell((c) => esc((S.nodes.find((n) => n.alias === c.alias) || {}).label) + ` <span style="color:var(--mut)">${c.alias}</span>`)}</tr>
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
function critSql(col, crit) {
  crit = crit.trim();
  if (!crit) return "";
  if (/^(=|!=|<>|<|>|LIKE\b|NOT\b|IN\b|IS\b|BETWEEN\b)/i.test(crit)) return `${col} ${crit}`;
  if (/^-?\d+(\.\d+)?$/.test(crit)) return `${col} = ${crit}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(crit)) return `${col} = TO_DATE('${crit}', 'YYYY-MM-DD')`;
  return `${col} = '${crit.replace(/'/g, "''")}'`;
}

function buildSql() {
  if (!S.nodes.length) { $("sql").value = ""; return; }
  // walk the relationships from the first table
  const order = [S.nodes[0]], done = new Set([S.nodes[0].alias]), joins = [];
  let progress = true;
  while (progress) {
    progress = false;
    for (const n of S.nodes) {
      if (done.has(n.alias)) continue;
      const links = S.edges.filter((e) => (e.a.alias === n.alias && done.has(e.b.alias)) || (e.b.alias === n.alias && done.has(e.a.alias)));
      if (!links.length) continue;
      joins.push(`${links[0].type} JOIN ${n.table} ${n.alias} ON ` +
        links.map((e) => `${e.a.alias}.${e.a.field} = ${e.b.alias}.${e.b.field}`).join(" AND "));
      done.add(n.alias); order.push(n); progress = true;
    }
  }
  const orphans = S.nodes.filter((n) => !done.has(n.alias));
  const cols = S.cols.filter((c) => done.has(c.alias));
  const shown = cols.filter((c) => c.show).map((c) => `${c.alias}.${c.field} AS ${c.alias}_${c.field}`);
  const where = cols.map((c) => critSql(`${c.alias}.${c.field}`, c.crit)).filter(Boolean);
  const sort = cols.filter((c) => c.sort).map((c) => `${c.alias}.${c.field} ${c.sort}`);
  const limit = parseInt($("limit").value, 10);

  let sql = `SELECT ${shown.length ? shown.join(",\n       ") : `${S.nodes[0].alias}.*`}\nFROM ${S.nodes[0].table} ${S.nodes[0].alias}` +
            joins.map((j) => `\n${j}`).join("");
  if (sort.length) {
    sql += (where.length ? `\nWHERE ${where.join("\n  AND ")}` : "") + `\nORDER BY ${sort.join(", ")}`;
    if (limit > 0) sql = `SELECT * FROM (\n${sql}\n) WHERE ROWNUM <= ${limit}`;   // limit after sorting
  } else {
    if (limit > 0) where.push(`ROWNUM <= ${limit}`);
    sql += where.length ? `\nWHERE ${where.join("\n  AND ")}` : "";
  }
  if (orphans.length) sql = `-- Not joined (left out): ${orphans.map((n) => n.label).join(", ")}\n` + sql;
  $("sql").value = sql;
}
$("limit").addEventListener("input", buildSql);

// ---------------- run ----------------
$("runBtn").onclick = async () => {
  status("Running…");
  try {
    const t0 = performance.now();
    S.lastRows = await runSql($("sql").value.replace(/^--.*\n/gm, ""));
    renderResults(S.lastRows);
    status(`${S.lastRows.length} rows in ${Math.round(performance.now() - t0)} ms`);
  } catch (e) { $("results").innerHTML = ""; status(e.message, true); }
};
function renderResults(rows) {
  if (!rows.length) { $("results").innerHTML = "<em style='padding:8px;display:block'>No rows.</em>"; return; }
  const cols = Object.keys(rows[0]);
  $("results").innerHTML = `<table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>` +
    rows.map((r) => `<tr>${cols.map((c) => `<td>${esc(r[c])}</td>`).join("")}</tr>`).join("") + `</tbody></table>`;
}
$("copySql").onclick = () => { navigator.clipboard.writeText($("sql").value); status("SQL copied."); };
$("copyCsv").onclick = () => {
  const rows = S.lastRows;
  if (!rows.length) return status("Run a query first.", true);
  const cols = Object.keys(rows[0]), q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  navigator.clipboard.writeText([cols.map(q).join(","), ...rows.map((r) => cols.map((c) => q(r[c])).join(","))].join("\n"));
  status(`${rows.length} rows copied as CSV. Paste into Excel.`);
};

// ---------------- save / open / restore ----------------
const snapshot = () => ({ nodes: S.nodes, edges: S.edges, cols: S.cols, seq: S.seq, limit: $("limit").value });
async function persist() { if (S.host) await cacheSet("designer:current", snapshot()); }
async function restore(snap) {
  if (!snap) return;
  for (const n of snap.nodes) { try { await getDetail(n.table); } catch (_) {} }
  Object.assign(S, { nodes: snap.nodes, edges: snap.edges, cols: snap.cols, seq: snap.seq });
  if (snap.limit) $("limit").value = snap.limit;
  renderAll();
}
async function refreshSaved() {
  const saved = (await cacheGet("designer:saved")) || {};
  $("openSel").innerHTML = `<option value="">Open saved…</option>` + Object.keys(saved).sort().map((k) => `<option>${esc(k)}</option>`).join("");
}
$("saveBtn").onclick = async () => {
  if (!S.nodes.length) return status("Nothing to save yet.", true);
  const name = prompt("Name this query:");
  if (!name) return;
  const saved = (await cacheGet("designer:saved")) || {};
  saved[name] = snapshot();
  await cacheSet("designer:saved", saved);
  await refreshSaved();
  status(`Saved "${name}".`);
};
$("openSel").onchange = async (e) => {
  const saved = (await cacheGet("designer:saved")) || {};
  if (saved[e.target.value]) await restore(saved[e.target.value]);
  e.target.value = "";
};
$("clearBtn").onclick = () => { Object.assign(S, { nodes: [], edges: [], cols: [], seq: 0 }); $("results").innerHTML = ""; renderAll(); };

// ---------------- add table ----------------
$("addBtn").onclick = () => { addNode($("tableInput").value); $("tableInput").value = ""; };
$("tableInput").addEventListener("keydown", (e) => { if (e.key === "Enter") $("addBtn").click(); });
$("canvasWrap").addEventListener("scroll", () => drawEdges());
window.addEventListener("resize", () => drawEdges());

// ---------------- start ----------------
(async () => {
  try {
    status("Loading tables from the Records Catalog…");
    await loadTables();
    await refreshSaved();
    await restore(await cacheGet("designer:current"));
    status(`${S.tables.length} tables available.`);
  } catch (e) { status(e.message, true); }
})();
