// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// The guardrail for very large tables: unfiltered runs on them can time out with any run method (ADR 0002).
// Plain module: no Chrome or NetSuite code, so it loads in extension pages and in Node tests.
const LARGE_TABLES = ["transaction", "transactionline"];   // lowercase: names match in any letter case
// Comments, 'text' (with '' inside it) and "quoted names"
const COMMENT_OR_QUOTED = /--.*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|"[^"]*"/g;

// Does any SELECT in the query read a large table with no WHERE of its own? Subqueries and each half of a UNION
// count separately. It is a warning, not a block: a filter can still match every row.
export function needsWarning(sql) {
  const words = sql.toLowerCase()
    .replace(COMMENT_OR_QUOTED, (found) => (/^[-/]/.test(found) ? " " : " x "))
    .match(/[\w.]+|[(),]/g) || [];
  const newSelect = () => ({ inFrom: false, tableNext: false, large: false, filtered: false });
  const unfiltered = (s) => s.large && !s.filtered;
  const outer = [];   // the SELECTs around the one being read
  let current = newSelect();
  for (const word of words) {
    if (word === "(") { current.tableNext = false; outer.push(current); current = newSelect(); }
    else if (word === ")") { if (unfiltered(current)) return true; current = outer.pop() || newSelect(); }
    else if (word === "select") { if (unfiltered(current)) return true; current = newSelect(); }
    else if (word === "where") { current.filtered = true; current.inFrom = false; }
    else if (word === "from") current.inFrom = current.tableNext = true;
    else if (word === "join") current.tableNext = true;
    else if (word === ",") current.tableNext = current.inFrom;
    else if (word === "order" || word === "group") current.inFrom = false;
    else {
      if (current.tableNext && LARGE_TABLES.includes(word)) current.large = true;
      current.tableNext = false;
    }
  }
  return [current, ...outer].some(unfiltered);
}

// What to show when a run fails. NetSuite reports a query that ran out of time (about 2 minutes) as "invalid response".
export function runError(message) {
  return /invalid response/i.test(message)
    ? "The query timed out: it took NetSuite too long to answer. Add a filter to make it faster."
    : message;
}

// Should this run go ahead? ask() resolves to "run", or anything else to go back; it is only called when the query needs the warning.
export async function confirmRun(sql, ask) {
  return !needsWarning(sql) || await ask() === "run";
}
