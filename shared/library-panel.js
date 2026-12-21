// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// The Query Library panel both tools open: Folders, search by name, and rename, duplicate, delete,
// move and "all Accounts" for each Saved query; the read-only LArayTech folder, whose Ready-made queries
// can be opened or copied; and the backup: export, import and its reminder.
// All the rules live in library.js; this only draws and asks.
import {
  emptyLibrary, libraryView, renameQuery, duplicateQuery, deleteQuery, moveQuery, setAllAccounts,
  openQuery, addFolder, renameFolder, deleteFolder,
  exportLibrary, importLibrary, markExported, backupDue,
  readyMadeQueries, copyReadyMade,
} from "./library.js";

const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export async function libraryGet() { return (await chrome.storage.local.get("library")).library || emptyLibrary(); }
export async function librarySet(library) { await chrome.storage.local.set({ library }); }

// The Ready-made queries ship inside the extension, so they are read from it, never from storage.
async function readyMadeGet() { return readyMadeQueries(await (await fetch(new URL("./ready-made.json", import.meta.url))).json()); }

const STYLE = `
  dialog.lrt-lib { width: min(560px, 94vw); max-height: 82vh; border: 0; border-radius: 10px; padding: 0;
    box-shadow: 0 10px 40px rgba(19,21,71,.35); color: #131547; font: 13px/1.4 system-ui, sans-serif; }
  dialog.lrt-lib::backdrop { background: rgba(19,21,71,.35); }
  .lrt-lib .top { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px; background: #131547; position: sticky; top: 0; }
  .lrt-lib .top input[type=search] { flex: 1 1 140px; min-width: 0; padding: 5px 8px; border-radius: 6px; border: 0; font: inherit; }
  .lrt-lib .body { padding: 4px 10px 10px; overflow: auto; max-height: calc(82vh - 90px); }
  .lrt-lib .fold { display: flex; align-items: center; gap: 6px; margin-top: 10px; padding: 4px 6px; background: #eef0fb; border-radius: 6px; font-weight: 700; }
  .lrt-lib .fold span { flex: 1; }
  .lrt-lib .q { display: flex; align-items: center; gap: 4px; padding: 3px 6px; border-bottom: 1px solid #e5e6f2; }
  .lrt-lib .q .n { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
  .lrt-lib .q .n:hover { text-decoration: underline; }
  .lrt-lib .q select { max-width: 110px; font: inherit; font-size: 11px; }
  .lrt-lib .q label { font-size: 11px; white-space: nowrap; }
  .lrt-lib button { font: inherit; font-size: 11px; background: #eef0fb; color: #131547; border: 0; padding: 3px 7px; border-radius: 5px; cursor: pointer; }
  .lrt-lib .top button { font-size: 13px; padding: 5px 10px; }
  .lrt-lib .msg { padding: 6px 10px; color: #c62828; min-height: 1em; }
  .lrt-lib .remind { display: flex; align-items: center; gap: 8px; padding: 8px 10px; background: #fff4d6; }
  .lrt-lib .remind[hidden] { display: none; }
  .lrt-lib .remind span { flex: 1; }
  .lrt-lib .none { color: #8a8cb0; padding: 4px 6px; font-size: 12px; }
`;

function downloadJson(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  Object.assign(document.createElement("a"), { href: url, download: `${name}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Opens the panel for the Account the tool is in. onOpen(query) opens a Saved query the way that tool
// does; onChange() runs after every change, so the tool can refresh its own Open list.
export async function openLibraryPanel({ accountId, onOpen, onChange = () => {} }) {
  if (!document.getElementById("lrt-lib-style")) {
    document.head.insertAdjacentHTML("beforeend", `<style id="lrt-lib-style">${STYLE}</style>`);
  }
  const readyMade = await readyMadeGet();
  const dialog = document.createElement("dialog");
  dialog.className = "lrt-lib";
  dialog.innerHTML = `
    <div class="top"><input type="search" placeholder="Search by name…">
      <button data-act="newFolder">+ Folder</button>
      <button data-act="export" title="Download every Account's Saved queries as a JSON file">Export</button>
      <button data-act="import" title="Add the Saved queries of an exported file">Import</button>
      <button data-act="close">Close</button><input type="file" accept=".json,application/json" hidden></div>
    <div class="remind" hidden><span>Your Query Library hasn't been exported in the last 30 days. Export it, so you have a backup if the browser's storage is lost.</span>
      <button data-act="export">Export now</button></div>
    <div class="msg"></div><div class="body"></div>`;
  document.body.appendChild(dialog);
  const search = dialog.querySelector("input[type=search]");
  const file = dialog.querySelector("input[type=file]");
  const say = (text) => { dialog.querySelector(".msg").textContent = text; };

  async function draw() {
    const library = await libraryGet();
    const view = libraryView(library, accountId, search.value, readyMade);
    const folders = libraryView(library, accountId).map((f) => f.folder);
    dialog.querySelector(".remind").hidden = !backupDue(library, new Date());
    const options = (chosen) => folders.map((f) => `<option ${f === chosen ? "selected" : ""}>${esc(f)}</option>`).join("");
    dialog.querySelector(".body").innerHTML = view.map(({ folder, queries, readOnly }) => (readOnly ? `
      <div class="fold"><span>🔒 ${esc(folder)}</span></div>
      ${queries.map((q) => `
        <div class="q" data-ready-made="${esc(q.name)}">
          <span class="n" data-act="open" title="Open">${esc(q.name)}</span>
          <select title="Folder to copy it to">${options("My queries")}</select>
          <button data-act="copy">Copy to my library</button>
        </div>`).join("")}` : `
      <div class="fold" data-folder="${esc(folder)}"><span>📁 ${esc(folder)}</span>
        <button data-act="renameFolder">Rename</button><button data-act="deleteFolder">Delete</button></div>
      ${queries.length ? "" : `<div class="none">No Saved queries.</div>`}
      ${queries.map((q) => `
        <div class="q" data-name="${esc(q.name)}">
          <span class="n" data-act="open" title="Open">${esc(q.name)}</span>
          <label title="Show this query in every Account's library"><input type="checkbox" data-act="all" ${q.account === "all" ? "checked" : ""}> All Accounts</label>
          <select data-act="move" title="Move to Folder">${options(folder)}</select>
          <button data-act="rename">Rename</button><button data-act="duplicate">Duplicate</button><button data-act="delete">Delete</button>
        </div>`).join("")}`)).join("") || `<div class="none">No query matches "${esc(search.value)}".</div>`;
  }

  // Applies one library change; a refused one (a name already taken, a Folder not empty) is shown, and nothing changes.
  async function apply(change, done) {
    try {
      await librarySet(change(await libraryGet()));
      say(done || "");
      onChange();
    } catch (e) { say(e.message); }
    await draw();
  }

  dialog.addEventListener("click", async (e) => {
    const act = e.target.dataset.act;
    const name = e.target.closest(".q")?.dataset.name;
    const folder = e.target.closest(".fold")?.dataset.folder;
    const row = e.target.closest("[data-ready-made]");
    const original = row && readyMade.find((q) => q.name === row.dataset.readyMade);
    if (act === "close") return dialog.close();
    if (act === "open") {
      const query = original || openQuery(await libraryGet(), accountId, name);
      dialog.close();
      return query && onOpen(query);
    }
    if (act === "copy") {
      const to = row.querySelector("select").value;
      await apply((l) => copyReadyMade(l, accountId, original, to), `Copied "${original.name}" to the Folder "${to}".`);
    }
    if (act === "export") {
      await apply((l) => {
        const now = new Date();
        downloadJson(exportLibrary(l), `Query Library ${now.toISOString().slice(0, 10)}`);
        return markExported(l, now);
      }, "Exported the Query Library.");
    }
    if (act === "import") file.click();
    if (act === "newFolder") {
      const newName = prompt("Name the new Folder:")?.trim();
      if (newName) await apply((l) => addFolder(l, newName));
    }
    if (act === "renameFolder") {
      const newName = prompt(`Rename the Folder "${folder}" to:`, folder)?.trim();
      if (newName && newName !== folder) await apply((l) => renameFolder(l, folder, newName));
    }
    if (act === "deleteFolder" && confirm(`Delete the Folder "${folder}"?`)) {
      await apply((l) => deleteFolder(l, folder), `Deleted the Folder "${folder}".`);
    }
    if (act === "rename") {
      const newName = prompt(`Rename "${name}" to:`, name)?.trim();
      if (newName && newName !== name) await apply((l) => renameQuery(l, accountId, name, newName));
    }
    if (act === "duplicate") await apply((l) => duplicateQuery(l, accountId, name), `Duplicated "${name}".`);
    if (act === "delete" && confirm(`Delete the Saved query "${name}"? This can't be undone.`)) {
      await apply((l) => deleteQuery(l, accountId, name), `Deleted "${name}".`);
    }
  });
  dialog.addEventListener("change", async (e) => {
    const name = e.target.closest(".q")?.dataset.name;
    if (e.target.dataset.act === "move") await apply((l) => moveQuery(l, accountId, name, e.target.value));
    if (e.target.dataset.act === "all") {
      const on = e.target.checked;
      await apply((l) => setAllAccounts(l, accountId, name, on),
        on ? `"${name}" now shows in every Account.` : `"${name}" now shows only in this Account.`);
    }
  });
  file.addEventListener("change", async () => {
    const text = await file.files[0]?.text();
    file.value = "";   // so the same file can be chosen again
    if (text === undefined) return;
    const before = (await libraryGet()).queries.length;
    await apply((l) => importLibrary(l, text));
    const added = (await libraryGet()).queries.length - before;
    if (added) say(`Imported ${added} Saved ${added === 1 ? "query" : "queries"}. Those of another Account show in that Account's library.`);
  });
  search.addEventListener("input", draw);
  dialog.addEventListener("close", () => dialog.remove());

  await draw();
  dialog.showModal();
  search.focus();
}
