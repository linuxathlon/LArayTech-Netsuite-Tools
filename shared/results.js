// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// A run's results: the grid draws one page at a time, Copy as CSV takes every row.

export const PAGE_SIZE = 100;

const count = (n) => n.toLocaleString("en-US");
const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// The rows of one page (counted from 1) and what to call it: "Rows 101–200 of 5,000".
// A page before the first or past the last shows the nearest real one.
export function resultsPage(rows, page) {
  const pages = Math.max(Math.ceil(rows.length / PAGE_SIZE), 1);
  page = Math.min(Math.max(page, 1), pages);
  const first = (page - 1) * PAGE_SIZE;
  const shown = rows.slice(first, first + PAGE_SIZE);
  return {
    rows: shown,
    page,
    pages,
    label: rows.length
      ? `Rows ${count(first + 1)}–${count(first + shown.length)} of ${count(rows.length)}`
      : "No rows.",
  };
}

// The grid's HTML: the header and only the rows of one page. Columns come from the first row.
export function resultsTable(rows, page) {
  const cols = Object.keys(rows[0]);
  return `<table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>` +
    resultsPage(rows, page).rows.map((r) => `<tr>${cols.map((c) => `<td>${esc(r[c])}</td>`).join("")}</tr>`).join("") +
    `</tbody></table>`;
}

// Every row as CSV, columns from the first row, every value quoted for Excel.
export function toCsv(rows) {
  const cols = Object.keys(rows[0]);
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [cols.map(q).join(","), ...rows.map((r) => cols.map((c) => q(r[c])).join(","))].join("\n");
}
