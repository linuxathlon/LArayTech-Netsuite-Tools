// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// Fetches a run's rows in ROWNUM windows (ADR 0002).
export const WINDOW = 5000;
export const CEILING = 100000;

const CANCELLED = Symbol("cancelled");

// limit: a number of rows, or "all". signal: an AbortSignal for Cancel.
// A window NetSuite is still working on can't be stopped, so Cancel stops waiting for it.
// onProgress(rowsFetched) is called after each window; there is no total to report (ADR 0002).
export async function fetchRows({ fetchWindow, limit, ceiling = CEILING, signal, onProgress = () => {} }) {
  const wanted = limit === "all" ? Infinity : limit;
  const max = Math.min(wanted, ceiling);
  const cancelled = new Promise((resolve) => {
    if (signal?.aborted) resolve(CANCELLED);
    signal?.addEventListener("abort", () => resolve(CANCELLED), { once: true });
  });
  const rows = [];
  for (;;) {
    const from = rows.length + 1, to = Math.min(rows.length + WINDOW, max);
    const got = await Promise.race([fetchWindow(from, to), cancelled]);
    if (got === CANCELLED) return { rows, stopped: "cancelled" };
    rows.push(...got);
    onProgress(rows.length);
    if (got.length < to - from + 1) return { rows, stopped: "finished" };
    if (rows.length >= max) return { rows, stopped: wanted > ceiling ? "ceiling" : "limit" };
  }
}

// A fetchWindow for the tools: runs the query exactly as written inside a ROWNUM window
// (ADR 0002) and drops the window's own row-number column from the rows.
// The query sits on lines of its own, so a trailing "-- comment" can't swallow the wrapper.
export function windowFetcher(runSql, sql) {
  return async (from, to) => {
    const rows = await runSql(
      `SELECT * FROM (SELECT ROWNUM AS lrt_rn, q.* FROM (\n${sql}\n) q WHERE ROWNUM <= ${to}) WHERE lrt_rn >= ${from}`);
    return rows.map(({ lrt_rn, ...row }) => row);
  };
}
