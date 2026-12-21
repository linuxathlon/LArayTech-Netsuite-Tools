// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// Which rows an Excel export writes: the ones on screen, or all of them from a second run.
// Plain module: no Chrome or NetSuite code, so it loads in extension pages and in Node tests.
import { fetchRows } from "./fetch.js";

// rows, stopped: what the last run returned (fetch.js). ask() resolves to "all", "screen", or anything else to
// back out; it is only called when a second run could return more rows.
// Returns { rows, stopped } to export, or null when there is nothing to: a cancelled second run never exports part.
export async function rowsToExport({ rows, stopped, ask, fetchWindow, signal, onProgress }) {
  if (stopped === "finished" || stopped === "ceiling") return { rows, stopped };
  const choice = await ask();
  if (choice === "screen") return { rows, stopped };
  if (choice !== "all") return null;
  const all = await fetchRows({ fetchWindow, limit: "all", signal, onProgress });
  return all.stopped === "cancelled" ? null : all;
}
