// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// Query Library: pure operations on library data. The caller reads and writes it in storage.
// Plain module: no Chrome or NetSuite code, so it loads in extension pages and in Node tests.
import { accountOf } from "./account.js";
import { designSql } from "./sql.js";

export function emptyLibrary() {
  return { queries: [] };
}

// Adds a Saved query. One already saved under that name for that Account is replaced, as Save always did.
// Only these are stored: never results or credentials. The Design is left out when there is none.
export function addQuery(library, { name, folder, account, sql, design }) {
  const query = { name, folder, account, sql, ...(design ? { design } : {}) };
  const others = library.queries.filter((q) => !(q.name === name && q.account === account));
  return { ...library, queries: [...others, query] };
}

// What one Account sees: its own Saved queries and the ones for all Accounts, sorted by name.
export function queriesFor(library, accountId) {
  return library.queries
    .filter((q) => q.account === accountId || q.account === "all")
    .sort((a, b) => a.name.localeCompare(b.name));
}

// The Saved query an Account opens by name, or null when that Account can't see one by that name.
export function openQuery(library, accountId, name) {
  return queriesFor(library, accountId).find((q) => q.name === name) || null;
}

// Moves the Query Designer saves of 0.3, kept per host under "<host>:designer:saved", into the library.
// storage is everything in chrome.storage.local. Each save becomes a Saved query for its host's Account.
// It runs once: the library remembers it, and the old keys are left in place as a fallback.
export function moveOldSaves(library, storage) {
  if (library.movedOldSaves) return library;
  for (const [key, saves] of Object.entries(storage)) {
    const host = key.match(/^(.+):designer:saved$/)?.[1];
    const account = host && accountOf(host);
    if (!account) continue;
    for (const [name, design] of Object.entries(saves)) {
      library = addQuery(library, {
        name, folder: "Imported designs", account: account.id, sql: designSql(design),
        design: { tool: "Query Designer", ...design },
      });
    }
  }
  return { ...library, movedOldSaves: true };
}
