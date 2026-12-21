// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// Query Library: pure operations on library data. The caller reads and writes it in storage.
// Plain module: no Chrome or NetSuite code, so it loads in extension pages and in Node tests.
import { accountOf } from "./account.js";
import { designSql, builderSql } from "./sql.js";

// The one read-only Folder. It holds the Ready-made queries that ship with the extension, so neither
// it nor they are ever stored in the library: an extension update is all it takes to change them.
const LARAYTECH = "LArayTech";
function refuseReadOnly(...folders) {
  if (folders.includes(LARAYTECH)) throw new Error("The LArayTech folder is read-only.");
}

// The Ready-made queries from the contents of ready-made.json, where each SQL is a list of lines.
export function readyMadeQueries(file) {
  return file.map(({ name, sql }) => ({ name, folder: LARAYTECH, sql: sql.join("\n") }));
}

// Folders are stored, so one can be empty; "My queries", where Save puts a query, is always there.
export function emptyLibrary() {
  return { folders: ["My queries"], queries: [] };
}

// Adds a Saved query. One the Account already sees by that name is replaced, as Save always did,
// and the new one stays where that one was filed: its Folder, and "all Accounts" if it was.
// Only these are stored: never results or credentials. The Design is kept only while the SQL is
// still what it gives: SQL edited by hand, or typed with no Design, is saved as SQL alone.
const SQL_OF = { "Query Designer": designSql, "SuiteQL Builder": builderSql };
export function addQuery(library, { name, folder, account, sql, design }) {
  refuseReadOnly(folder);
  const keep = design && SQL_OF[design.tool]?.(design) === sql;
  const old = openQuery(library, account, name);
  const query = { name, folder: old?.folder ?? folder, account: old?.account ?? account, sql, ...(keep ? { design } : {}) };
  return { ...library, queries: [...library.queries.filter((q) => q !== old), query] };
}

// What one Account sees: its own Saved queries and the ones for all Accounts, sorted by name.
export function queriesFor(library, accountId) {
  return library.queries
    .filter((q) => q.account === accountId || q.account === "all")
    .sort((a, b) => a.name.localeCompare(b.name));
}

// What one Account's library shows: every Folder, sorted by name, each with the Saved queries that
// Account sees in it. A library from before Folders were stored still shows the Folders its queries use.
// With search text, only the Saved queries whose name holds it (case ignored), in the Folders that hold them.
// The LArayTech folder comes last, marked readOnly, with the Ready-made queries the caller passes in.
export function libraryView(library, accountId, search = "", readyMade = []) {
  const text = search.trim().toLowerCase();
  const matches = (q) => q.name.toLowerCase().includes(text);
  const queries = queriesFor(library, accountId).filter(matches);
  const view = foldersOf(library).map((folder) => ({ folder, queries: queries.filter((q) => q.folder === folder) }));
  if (readyMade.length) view.push({ folder: LARAYTECH, queries: readyMade.filter(matches), readOnly: true });
  return view.filter((f) => !text || f.queries.length);
}

// Every Folder, sorted by name: the stored ones and any a Saved query sits in, as Imported designs does.
function foldersOf(library) {
  const folders = new Set([...(library.folders || ["My queries"]), ...library.queries.map((q) => q.folder)]);
  return [...folders].sort((a, b) => a.localeCompare(b));
}

// The Saved query an Account opens by name, or null when that Account can't see one by that name.
export function openQuery(library, accountId, name) {
  return queriesFor(library, accountId).find((q) => q.name === name) || null;
}

// How a tool opens a Saved query: "design" when that tool built it, so it restores the Design;
// "sql" for any other, whose SQL goes into the tool's SQL box, ready to run.
export function openAs(query, tool) {
  return query.design?.tool === tool ? "design" : "sql";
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

// Changes the Saved query an Account sees by that name.
function change(library, accountId, name, edit) {
  const target = openQuery(library, accountId, name);
  return { ...library, queries: library.queries.map((q) => (q === target ? edit(q) : q)) };
}

// Whether a Saved query for account (an Account's ID, or "all") could take this name: it must be free
// in every Account that would see it, so each name opens one Saved query.
// The Saved query being changed (except) doesn't count against itself.
function nameTaken(library, account, name, except) {
  return library.queries.some((q) => q !== except && q.name === name
    && (account === "all" || q.account === "all" || q.account === account));
}
function refuseTaken(library, account, name, except) {
  if (nameTaken(library, account, name, except)) throw new Error(`There is already a Saved query named "${name}".`);
}

export function renameQuery(library, accountId, name, newName) {
  refuseTaken(library, openQuery(library, accountId, name).account, newName);
  return change(library, accountId, name, (q) => ({ ...q, name: newName }));
}

// A copy named "<name> (copy)", or "(copy 2)" and on when that is taken, beside the original.
export function duplicateQuery(library, accountId, name) {
  const original = openQuery(library, accountId, name);
  const copy = freeName(library, original.account, name, "copy");
  return { ...library, queries: [...library.queries, { ...original, name: copy }] };
}

// "<name> (<word>)", or "(<word> 2)" and on: the first one free for account (an Account's ID, or "all").
function freeName(library, account, name, word) {
  let free = `${name} (${word})`;
  for (let n = 2; nameTaken(library, account, free); n++) free = `${name} (${word} ${n})`;
  return free;
}

// The tool asks the person to confirm before it calls this.
export function deleteQuery(library, accountId, name) {
  const target = openQuery(library, accountId, name);
  return { ...library, queries: library.queries.filter((q) => q !== target) };
}

function refuseMissing(library, folder) {
  refuseReadOnly(folder);
  if (!foldersOf(library).includes(folder)) throw new Error(`There is no Folder named "${folder}".`);
}
export function moveQuery(library, accountId, name, folder) {
  refuseMissing(library, folder);
  return change(library, accountId, name, (q) => ({ ...q, folder }));
}

// "Copy to my library": a Ready-made query becomes a Saved query of this Account, in the Folder the
// person chose. Nothing is overwritten: when its name is taken it is added as "<name> (copy)".
export function copyReadyMade(library, accountId, { name, sql }, folder) {
  refuseMissing(library, folder);
  const free = nameTaken(library, accountId, name) ? freeName(library, accountId, name, "copy") : name;
  return addQuery(library, { name: free, folder, account: accountId, sql });
}

// "all Accounts" or "this Account": switched back, it belongs to the Account the tool is in.
export function setAllAccounts(library, accountId, name, on) {
  refuseTaken(library, on ? "all" : accountId, name, openQuery(library, accountId, name));
  return change(library, accountId, name, (q) => ({ ...q, account: on ? "all" : accountId }));
}

// Folders are one level deep and shared by every Account: a Folder holds Saved queries, never Folders.
export function addFolder(library, folder) {
  refuseReadOnly(folder);
  if (foldersOf(library).includes(folder)) throw new Error(`There is already a Folder named "${folder}".`);
  return { ...library, folders: [...foldersOf(library), folder] };
}

export function renameFolder(library, folder, newName) {
  refuseReadOnly(folder, newName);
  if (foldersOf(library).includes(newName)) throw new Error(`There is already a Folder named "${newName}".`);
  return {
    ...library,
    folders: foldersOf(library).map((f) => (f === folder ? newName : f)),
    queries: library.queries.map((q) => (q.folder === folder ? { ...q, folder: newName } : q)),
  };
}

// Only an empty Folder goes, so every Saved query still sits in one. Another Account's queries count too.
export function deleteFolder(library, folder) {
  refuseReadOnly(folder);
  if (library.queries.some((q) => q.folder === folder)) {
    throw new Error(`The Folder "${folder}" still holds Saved queries: move or delete them first.`);
  }
  return { ...library, folders: foldersOf(library).filter((f) => f !== folder) };
}

// Backup: the whole library as the text of one JSON file, every Account's Saved queries and every Folder.
const BACKUP = { type: "LArayTech Query Library", version: 1 };
export function exportLibrary(library) {
  // field by field, so nothing else that may be in storage reaches the file
  const queries = library.queries.map(({ name, folder, account, sql, design }) => ({ name, folder, account, sql, design }));
  return JSON.stringify({ ...BACKUP, folders: foldersOf(library), queries }, null, 2);
}

// Adds a backup's Folders and Saved queries to the library. Nothing is overwritten: one whose name is
// taken is added as "<name> (imported)", or "(imported 2)" and on. A file that isn't a whole backup is refused.
export function importLibrary(library, text) {
  try {
    const backup = JSON.parse(text);
    checkBackup(backup);
    refuseReadOnly(...backup.folders);
    const folders = [...new Set([...foldersOf(library), ...backup.folders])];
    return backup.queries.reduce((lib, q) => addQuery(lib, {
      ...q, name: nameTaken(lib, q.account, q.name) ? freeName(lib, q.account, q.name, "imported") : q.name,
    }), { ...library, folders });
  } catch {   // not JSON, not a backup, or a Design its tool can't read
    throw new Error("This file isn't a Query Library backup this version can read. Nothing was imported.");
  }
}

function checkBackup({ type, version, folders, queries }) {
  const filled = (v) => typeof v === "string" && v.trim() !== "";
  if (type !== BACKUP.type || version !== BACKUP.version || !folders.every(filled)
    || !queries.every((q) => [q.name, q.folder, q.account, q.sql].every(filled))) throw new Error("Not a backup");
}

// The library remembers when it was last exported, as ISO text, which chrome.storage keeps as it is.
export function markExported(library, now) {
  return { ...library, lastExported: now.toISOString() };
}

// Whether to remind the person to export: more than 5 Saved queries, in all Accounts together,
// and nothing exported for 30 days.
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;
export function backupDue(library, now) {
  return library.queries.length > 5
    && (!library.lastExported || now - new Date(library.lastExported) >= THIRTY_DAYS);
}
