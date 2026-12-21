import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { emptyLibrary, addQuery, queriesFor, openQuery, openAs, moveOldSaves, libraryView, renameQuery, duplicateQuery, deleteQuery, moveQuery, setAllAccounts, addFolder, renameFolder, deleteFolder, exportLibrary, importLibrary, markExported, backupDue, copyReadyMade, readyMadeQueries } from "../shared/library.js";

const design = { tool: "Query Designer", nodes: [{ alias: "t", table: "transaction", label: "Transaction", x: 0, y: 0 }], edges: [], cols: [] };
const open = { name: "Open orders", folder: "My queries", account: "1234567", sql: "SELECT t.*\nFROM transaction t", design };

test("a query saved for an Account is listed for that Account", () => {
  const library = addQuery(emptyLibrary(), open);
  assert.deepEqual(queriesFor(library, "1234567"), [open]);
});

test("an Account sees its own Saved queries and the all-Accounts ones, by name, never another Account's", () => {
  const sandbox = { ...open, name: "Sandbox test", account: "1234567_SB1" };
  const everywhere = { ...open, name: "GL lines", account: "all" };
  const aging = { ...open, name: "AR aging" };
  let library = emptyLibrary();
  for (const q of [open, sandbox, everywhere, aging]) library = addQuery(library, q);
  assert.deepEqual(queriesFor(library, "1234567").map((q) => q.name), ["AR aging", "GL lines", "Open orders"]);
  assert.deepEqual(queriesFor(library, "1234567_SB1").map((q) => q.name), ["GL lines", "Sandbox test"]);
});

test("saving again under a name the Account already has replaces that Saved query", () => {
  const typed = { name: "Typed", folder: "My queries", account: "1234567", sql: "SELECT 1 FROM dual" };
  const changed = { ...typed, sql: "SELECT 2 FROM dual" };
  const sandboxCopy = { ...typed, account: "1234567_SB1" };
  let library = emptyLibrary();
  for (const q of [typed, sandboxCopy, changed]) library = addQuery(library, q);
  assert.deepEqual(queriesFor(library, "1234567"), [changed]);
  assert.deepEqual(queriesFor(library, "1234567_SB1"), [sandboxCopy]);
});

test("saving again keeps where the Saved query was filed: its Folder, and all Accounts", () => {
  let library = addFolder(libraryOf(open, q("GL lines", "My queries", "all")), "Finance");
  library = moveQuery(library, "1234567", "Open orders", "Finance");
  library = addQuery(library, open);
  library = addQuery(library, q("GL lines", "My queries", "1234567_SB1"));
  assert.deepEqual(queriesFor(library, "1234567"), [q("GL lines", "My queries", "all"), { ...open, folder: "Finance" }]);
  assert.deepEqual(queriesFor(library, "1234567_SB1"), [q("GL lines", "My queries", "all")]);
});

test("a Saved query keeps only its name, Folder, Account, SQL and Design: never results or credentials", () => {
  const library = addQuery(emptyLibrary(), { ...open, rows: [{ id: 1 }], token: "secret" });
  assert.deepEqual(queriesFor(library, "1234567"), [open]);
});

test("a hand-typed Saved query has no Design", () => {
  const typed = { name: "Typed", folder: "My queries", account: "1234567", sql: "SELECT 1 FROM dual" };
  const library = addQuery(emptyLibrary(), typed);
  assert.deepEqual(queriesFor(library, "1234567"), [typed]);
});

test("an Account opens its own and all-Accounts Saved queries by name, never another Account's", () => {
  const everywhere = { ...open, name: "GL lines", account: "all" };
  let library = emptyLibrary();
  for (const q of [open, everywhere]) library = addQuery(library, q);
  assert.deepEqual(openQuery(library, "1234567", "Open orders"), open);
  assert.deepEqual(openQuery(library, "1234567_SB1", "GL lines"), everywhere);
  assert.equal(openQuery(library, "1234567_SB1", "Open orders"), null);
  assert.equal(openQuery(library, "1234567", "Missing"), null);
});

// An old Designer save, as 0.3 stored it under "<host>:designer:saved": no SQL, no tool.
const oldSave = {
  nodes: [{ alias: "t0", table: "transaction", label: "Transaction", x: 10, y: 20 }],
  edges: [],
  cols: [{ alias: "t0", field: "tranid", sort: "", show: true, crit: "" }],
  limit: "100",
};

test("each old Designer save becomes a Saved query for its host's Account, in the Imported designs Folder, with its SQL", () => {
  const storage = {
    "1234567.app.netsuite.com:designer:saved": { "Orders": oldSave },
    "1234567-sb1.app.netsuite.com:designer:saved": { "Sandbox orders": oldSave },
  };
  const library = moveOldSaves(emptyLibrary(), storage);
  assert.deepEqual(queriesFor(library, "1234567"), [{
    name: "Orders",
    folder: "Imported designs",
    account: "1234567",
    sql: "SELECT t0.tranid AS t0_tranid\nFROM transaction t0",
    design: { tool: "Query Designer", ...oldSave },
  }]);
  assert.deepEqual(queriesFor(library, "1234567_SB1").map((q) => q.name), ["Sandbox orders"]);
});

test("only old Designer saves move over: caches, the current design and hosts that aren't an Account stay out", () => {
  const storage = {
    "1234567.app.netsuite.com:designer:current": oldSave,
    "1234567.app.netsuite.com:detail2:transaction": { fields: [], joins: [] },
    "localhost:designer:saved": { "Stray": oldSave },
    "library": emptyLibrary(),
  };
  assert.deepEqual(moveOldSaves(emptyLibrary(), storage).queries, []);
});

test("old saves move over only once, so a later Save under the same name is never put back to the old one", () => {
  const storage = { "1234567.app.netsuite.com:designer:saved": { "Orders": oldSave } };
  const moved = moveOldSaves(emptyLibrary(), storage);
  const resaved = addQuery(moved, { ...open, name: "Orders", folder: "Imported designs" });
  assert.deepEqual(moveOldSaves(resaved, storage), resaved);
});

// A SuiteQL Builder Design and the SQL the Builder shows for it.
const builderDesign = {
  tool: "SuiteQL Builder",
  sources: [{ alias: "c", table: "customer", label: "Customer", link: null }],
  selected: ["c.companyname"],
  filters: [{ field: "c.isinactive", op: "=", value: "F" }],
};
const customers = {
  name: "Active customers", folder: "My queries", account: "1234567",
  sql: "SELECT c.companyname\nFROM customer c\nWHERE c.isinactive = 'F'", design: builderDesign,
};

test("a SuiteQL Builder query is saved and listed with its Design", () => {
  const library = addQuery(emptyLibrary(), customers);
  assert.deepEqual(queriesFor(library, "1234567"), [customers]);
});

test("SQL edited by hand in either tool's SQL box is saved as SQL with no Design", () => {
  const editedBuilder = { ...customers, sql: customers.sql + "\nORDER BY c.companyname" };
  const editedDesigner = { ...open, name: "Edited", sql: "SELECT t.id\nFROM transaction t" };
  let library = emptyLibrary();
  for (const q of [editedBuilder, editedDesigner]) library = addQuery(library, q);
  assert.deepEqual(queriesFor(library, "1234567"), [
    { name: "Active customers", folder: "My queries", account: "1234567", sql: editedBuilder.sql },
    { name: "Edited", folder: "My queries", account: "1234567", sql: editedDesigner.sql },
  ]);
});

test("a tool reopens its own Designs with their selections; any other Saved query goes into its SQL box", () => {
  const typed = { name: "Typed", folder: "My queries", account: "1234567", sql: "SELECT 1 FROM dual" };
  assert.equal(openAs(customers, "SuiteQL Builder"), "design");
  assert.equal(openAs(open, "Query Designer"), "design");
  assert.equal(openAs(open, "SuiteQL Builder"), "sql");
  assert.equal(openAs(customers, "Query Designer"), "sql");
  assert.equal(openAs(typed, "SuiteQL Builder"), "sql");
  assert.equal(openAs(typed, "Query Designer"), "sql");
});

// Organising the library (#11).
const q = (name, folder, account = "1234567") => ({ name, folder, account, sql: `SELECT '${name}' FROM dual` });
const libraryOf = (...queries) => queries.reduce(addQuery, emptyLibrary());

test("an Account's library view lists its Folders by name, each with its own and all-Accounts Saved queries by name", () => {
  const library = libraryOf(
    q("Open orders", "Sales"), q("AR aging", "Finance"), q("GL lines", "Finance", "all"),
    q("Backorders", "Sales"), q("Sandbox test", "Sales", "1234567_SB1"),
  );
  assert.deepEqual(libraryView(library, "1234567", "").map((f) => [f.folder, f.queries.map((x) => x.name)]), [
    ["Finance", ["AR aging", "GL lines"]],
    ["My queries", []],
    ["Sales", ["Backorders", "Open orders"]],
  ]);
});

test("searching by name keeps the Saved queries whose name holds the text, case ignored, in the Folders that hold them", () => {
  const library = libraryOf(q("Open orders", "Sales"), q("Sales orders by rep", "Sales"), q("AR aging", "Finance"));
  assert.deepEqual(libraryView(library, "1234567", "ORDERS").map((f) => [f.folder, f.queries.map((x) => x.name)]), [
    ["Sales", ["Open orders", "Sales orders by rep"]],
  ]);
});

test("renaming a Saved query keeps its Folder, Account, SQL and Design", () => {
  const library = renameQuery(libraryOf(open), "1234567", "Open orders", "Orders to ship");
  assert.deepEqual(queriesFor(library, "1234567"), [{ ...open, name: "Orders to ship" }]);
});

test("a rename to a name the Account already sees is refused, and the library is left as it was", () => {
  const library = libraryOf(open, q("GL lines", "Finance", "all"));
  assert.throws(() => renameQuery(library, "1234567", "Open orders", "GL lines"),
    { message: 'There is already a Saved query named "GL lines".' });
  assert.deepEqual(queriesFor(library, "1234567").map((x) => x.name), ["GL lines", "Open orders"]);
});

test("an all-Accounts Saved query can't be renamed to a name any Account already has", () => {
  const library = libraryOf(q("GL lines", "Finance", "all"), q("Sandbox test", "Sales", "1234567_SB1"));
  assert.throws(() => renameQuery(library, "1234567", "GL lines", "Sandbox test"),
    { message: 'There is already a Saved query named "Sandbox test".' });
});

test("duplicating a Saved query adds a copy with the next free name, in the same Folder and Account", () => {
  let library = libraryOf(open);
  library = duplicateQuery(library, "1234567", "Open orders");
  library = duplicateQuery(library, "1234567", "Open orders");
  assert.equal(queriesFor(library, "1234567").length, 3);
  assert.deepEqual(openQuery(library, "1234567", "Open orders"), open);
  assert.deepEqual(openQuery(library, "1234567", "Open orders (copy)"), { ...open, name: "Open orders (copy)" });
  assert.deepEqual(openQuery(library, "1234567", "Open orders (copy 2)"), { ...open, name: "Open orders (copy 2)" });
});

test("deleting removes only the Saved query the Account sees by that name, never another Account's", () => {
  const sandboxCopy = { ...open, account: "1234567_SB1" };
  const library = deleteQuery(libraryOf(open, sandboxCopy, q("GL lines", "Finance", "all")), "1234567", "Open orders");
  assert.deepEqual(queriesFor(library, "1234567").map((x) => x.name), ["GL lines"]);
  assert.deepEqual(queriesFor(library, "1234567_SB1"), [q("GL lines", "Finance", "all"), sandboxCopy]);
});

test("moving a Saved query puts it in the other Folder and leaves it in no other", () => {
  const library = moveQuery(libraryOf(open, q("AR aging", "Finance")), "1234567", "Open orders", "Finance");
  assert.deepEqual(libraryView(library, "1234567").map((f) => [f.folder, f.queries.map((x) => x.name)]), [
    ["Finance", ["AR aging", "Open orders"]],
    ["My queries", []],
  ]);
});

test("a Saved query can't be moved to a Folder that doesn't exist", () => {
  assert.throws(() => moveQuery(libraryOf(open), "1234567", "Open orders", "Nowhere"),
    { message: 'There is no Folder named "Nowhere".' });
});

test("a Saved query switched to all Accounts appears in every Account's library, and switched back only in the Account that did it", () => {
  let library = setAllAccounts(libraryOf(open), "1234567", "Open orders", true);
  assert.deepEqual(queriesFor(library, "1234567_SB1"), [{ ...open, account: "all" }]);
  assert.deepEqual(queriesFor(library, "1234567"), [{ ...open, account: "all" }]);
  library = setAllAccounts(library, "1234567_SB1", "Open orders", false);
  assert.deepEqual(queriesFor(library, "1234567_SB1"), [{ ...open, account: "1234567_SB1" }]);
  assert.deepEqual(queriesFor(library, "1234567"), []);
});

test("a Saved query can't switch to all Accounts while another Account has one by the same name", () => {
  const library = libraryOf(open, { ...open, account: "1234567_SB1" });
  assert.throws(() => setAllAccounts(library, "1234567", "Open orders", true),
    { message: 'There is already a Saved query named "Open orders".' });
});

test("a new Folder shows empty in every Account's library, and a Saved query can be moved into it", () => {
  let library = addFolder(libraryOf(open), "Month end");
  assert.deepEqual(libraryView(library, "1234567_SB1").map((f) => [f.folder, f.queries.length]), [["Month end", 0], ["My queries", 0]]);
  library = moveQuery(library, "1234567", "Open orders", "Month end");
  assert.deepEqual(libraryView(library, "1234567").map((f) => [f.folder, f.queries.length]), [["Month end", 1], ["My queries", 0]]);
});

test("a Folder can't be added under a name a Folder already has", () => {
  assert.throws(() => addFolder(libraryOf(q("AR aging", "Finance")), "Finance"),
    { message: 'There is already a Folder named "Finance".' });
});

test("renaming a Folder keeps every Account's Saved queries in it", () => {
  const library = renameFolder(libraryOf(q("AR aging", "Finance"), q("Sandbox AR", "Finance", "1234567_SB1")), "Finance", "Accounting");
  assert.deepEqual(libraryView(library, "1234567").map((f) => [f.folder, f.queries.map((x) => x.name)]),
    [["Accounting", ["AR aging"]], ["My queries", []]]);
  assert.deepEqual(libraryView(library, "1234567_SB1").map((f) => [f.folder, f.queries.map((x) => x.name)]),
    [["Accounting", ["Sandbox AR"]], ["My queries", []]]);
});

test("a Folder can't be renamed to a name another Folder has", () => {
  assert.throws(() => renameFolder(libraryOf(q("AR aging", "Finance")), "Finance", "My queries"),
    { message: 'There is already a Folder named "My queries".' });
});

test("an empty Folder can be deleted", () => {
  const library = deleteFolder(addFolder(libraryOf(open), "Month end"), "Month end");
  assert.deepEqual(libraryView(library, "1234567").map((f) => f.folder), ["My queries"]);
});

test("a Folder that holds a Saved query, in any Account, can't be deleted", () => {
  const library = libraryOf(q("Sandbox AR", "Finance", "1234567_SB1"));
  assert.throws(() => deleteFolder(library, "Finance"),
    { message: 'The Folder "Finance" still holds Saved queries: move or delete them first.' });
});

// Backup (#12).
test("a library exported and imported into an empty one has every Account's Saved queries, their Designs and every Folder", () => {
  const library = addFolder(libraryOf(open, customers, q("GL lines", "Finance", "all"), q("Sandbox test", "Sales", "1234567_SB1")), "Month end");
  const restored = importLibrary(emptyLibrary(), exportLibrary(library));
  for (const account of ["1234567", "1234567_SB1"]) {
    assert.deepEqual(libraryView(restored, account), libraryView(library, account));
  }
  assert.deepEqual(libraryView(restored, "1234567").map((f) => [f.folder, f.queries.map((x) => x.name)]), [
    ["Finance", ["GL lines"]],
    ["Month end", []],
    ["My queries", ["Active customers", "Open orders"]],
    ["Sales", []],
  ]);
  assert.deepEqual(openQuery(restored, "1234567", "Open orders"), open);
});

test("a backup holds only each Saved query's name, Folder, Account, SQL and Design: never results or credentials", () => {
  const stored = { ...libraryOf(open), queries: [{ ...open, rows: [{ id: 1 }], token: "secret" }], session: "secret" };
  const backup = JSON.parse(exportLibrary(stored));
  assert.deepEqual(backup, { type: "LArayTech Query Library", version: 1, folders: ["My queries"], queries: [open] });
});

test("an imported Saved query whose name is taken is added as \"<name> (imported)\", and the one already there is untouched", () => {
  const mine = { ...open, sql: "SELECT t.id\nFROM transaction t", design: undefined };
  const backup = exportLibrary(libraryOf(open));
  let library = importLibrary(libraryOf(mine), backup);
  const { design: _, ...mineAsSaved } = mine;
  assert.deepEqual(queriesFor(library, "1234567"), [mineAsSaved, { ...open, name: "Open orders (imported)" }]);
  library = importLibrary(library, backup);
  assert.deepEqual(queriesFor(library, "1234567").map((x) => x.name),
    ["Open orders", "Open orders (imported 2)", "Open orders (imported)"]);
});

test("on import a name clashes only where an Account would see both: all-Accounts Saved queries clash with any Account's", () => {
  const names = (library, account) => queriesFor(library, account).map((x) => x.name);
  const otherAccount = importLibrary(libraryOf(open), exportLibrary(libraryOf({ ...open, account: "1234567_SB1" })));
  assert.deepEqual([names(otherAccount, "1234567"), names(otherAccount, "1234567_SB1")], [["Open orders"], ["Open orders"]]);
  const everywhere = importLibrary(libraryOf(open), exportLibrary(libraryOf({ ...open, account: "all" })));
  assert.deepEqual(names(everywhere, "1234567"), ["Open orders", "Open orders (imported)"]);
  assert.deepEqual(names(everywhere, "1234567_SB1"), ["Open orders (imported)"]);
});

test("a file that isn't a whole Query Library backup is refused, and the library is left as it was", () => {
  const library = libraryOf(open);
  const before = structuredClone(library);
  const backup = JSON.parse(exportLibrary(libraryOf(customers, q("AR aging", "Finance"))));
  const second = (edit) => ({ ...backup, queries: [backup.queries[0], { ...backup.queries[1], ...edit }] });
  const invalid = {
    "not JSON": "name,sql\nOpen orders,SELECT 1",
    "empty": "",
    "null": "null",
    "some other JSON": "{\"name\":\"package\",\"version\":1}",
    "a later backup format": JSON.stringify({ ...backup, version: 2 }),
    "no Saved queries list": JSON.stringify({ ...backup, queries: undefined }),
    "no Folders list": JSON.stringify({ ...backup, folders: undefined }),
    "a Folder that isn't a name": JSON.stringify({ ...backup, folders: [{}] }),
    "a Saved query that isn't one": JSON.stringify({ ...backup, queries: [null] }),
    "a Saved query with no SQL": JSON.stringify(second({ sql: undefined })),
    "a Saved query with an empty name": JSON.stringify(second({ name: " " })),
    "a Saved query with no Account": JSON.stringify(second({ account: undefined })),
    "a Saved query with no Folder": JSON.stringify(second({ folder: 7 })),
    "a Design its tool can't read": JSON.stringify(second({ design: { tool: "Query Designer" } })),
  };
  for (const [what, text] of Object.entries(invalid)) {
    assert.throws(() => importLibrary(library, text),
      { message: "This file isn't a Query Library backup this version can read. Nothing was imported." }, what);
  }
  assert.deepEqual(library, before);
});

const sixQueries = () => libraryOf(...["A", "B", "C", "D", "E"].map((n) => q(n, "Finance")), q("F", "Finance", "1234567_SB1"));

test("a backup is due with more than 5 Saved queries, in all Accounts together, when none was ever exported", () => {
  const now = new Date("2026-12-20T09:00:00Z");
  assert.equal(backupDue(sixQueries(), now), true);
  assert.equal(backupDue(deleteQuery(sixQueries(), "1234567", "A"), now), false);
});

test("an export puts the backup reminder off for 30 days, and later changes to the library keep that", () => {
  let library = markExported(sixQueries(), new Date("2026-12-01T09:00:00Z"));
  library = renameQuery(library, "1234567", "A", "A2");
  assert.equal(backupDue(library, new Date("2026-12-01T09:00:01Z")), false);
  assert.equal(backupDue(library, new Date("2026-12-31T08:59:59Z")), false);
  assert.equal(backupDue(library, new Date("2026-12-31T09:00:00Z")), true);
});

test("the last export is remembered after the library goes through storage, and importing doesn't count as one", () => {
  const exported = markExported(sixQueries(), new Date("2026-12-01T09:00:00Z"));
  const now = new Date("2026-12-02T09:00:00Z");
  assert.equal(backupDue(JSON.parse(JSON.stringify(exported)), now), false);
  assert.equal(backupDue(importLibrary(emptyLibrary(), exportLibrary(exported)), now), true);
});

// Ready-made queries (#13).
const readyMade = [
  { name: "AR aging", folder: "LArayTech", sql: "-- Values to change: none\nSELECT 1 FROM dual" },
  { name: "GL detail", folder: "LArayTech", sql: "-- Values to change: none\nSELECT 2 FROM dual" },
];

test("every Account's library view ends with the read-only LArayTech folder, holding the Ready-made queries", () => {
  const library = libraryOf(open, q("Zero stock", "Zebra"));
  for (const account of ["1234567", "1234567_SB1"]) {
    const view = libraryView(library, account, "", readyMade);
    assert.deepEqual(view.at(-1), { folder: "LArayTech", queries: readyMade, readOnly: true });
    assert.deepEqual(view.map((f) => [f.folder, !!f.readOnly]), [["My queries", false], ["Zebra", false], ["LArayTech", true]]);
  }
});

test("searching by name finds Ready-made queries too, and leaves the LArayTech folder out when none match", () => {
  const found = (text) => libraryView(libraryOf(open), "1234567", text, readyMade).map((f) => [f.folder, f.queries.map((x) => x.name)]);
  assert.deepEqual(found("aging"), [["LArayTech", ["AR aging"]]]);
  assert.deepEqual(found("orders"), [["My queries", ["Open orders"]]]);
});

test("the LArayTech folder can't be renamed, deleted, added again, or hold a Saved query", () => {
  const library = libraryOf(open);
  const readOnly = { message: "The LArayTech folder is read-only." };
  assert.throws(() => renameFolder(library, "LArayTech", "Reports"), readOnly);
  assert.throws(() => renameFolder(library, "My queries", "LArayTech"), readOnly);
  assert.throws(() => deleteFolder(library, "LArayTech"), readOnly);
  assert.throws(() => addFolder(library, "LArayTech"), readOnly);
  assert.throws(() => moveQuery(library, "1234567", "Open orders", "LArayTech"), readOnly);
  assert.throws(() => addQuery(library, q("Mine", "LArayTech")), readOnly);
});

test("a backup that would add to the LArayTech folder is refused", () => {
  const backup = JSON.parse(exportLibrary(libraryOf(open)));
  const refused = { message: "This file isn't a Query Library backup this version can read. Nothing was imported." };
  assert.throws(() => importLibrary(emptyLibrary(), JSON.stringify({ ...backup, folders: ["LArayTech"] })), refused);
  assert.throws(() => importLibrary(emptyLibrary(), JSON.stringify({ ...backup, queries: [q("Mine", "LArayTech")] })), refused);
});

test("\"Copy to my library\" makes a Saved query in the chosen Folder, for that Account, that then changes like any other", () => {
  let library = copyReadyMade(addFolder(emptyLibrary(), "Finance"), "1234567", readyMade[0], "Finance");
  assert.deepEqual(queriesFor(library, "1234567"), [{ name: "AR aging", folder: "Finance", account: "1234567", sql: readyMade[0].sql }]);
  assert.deepEqual(queriesFor(library, "1234567_SB1"), []);
  library = addQuery(library, { ...q("AR aging", "My queries"), sql: "SELECT 3 FROM dual" });
  library = renameQuery(library, "1234567", "AR aging", "My aging");
  assert.deepEqual(libraryView(library, "1234567", "aging", readyMade), [
    { folder: "Finance", queries: [{ name: "My aging", folder: "Finance", account: "1234567", sql: "SELECT 3 FROM dual" }] },
    { folder: "LArayTech", queries: [readyMade[0]], readOnly: true },
  ]);
});

test("copying a Ready-made query never overwrites: when its name is taken the copy is named \"<name> (copy)\"", () => {
  const mine = q("AR aging", "My queries");
  let library = copyReadyMade(libraryOf(mine), "1234567", readyMade[0], "My queries");
  library = copyReadyMade(library, "1234567", readyMade[0], "My queries");
  assert.deepEqual(queriesFor(library, "1234567").map((x) => x.name), ["AR aging", "AR aging (copy 2)", "AR aging (copy)"]);
  assert.deepEqual(openQuery(library, "1234567", "AR aging"), mine);
});

test("a Ready-made query can't be copied to a Folder that doesn't exist, or to the LArayTech folder", () => {
  assert.throws(() => copyReadyMade(emptyLibrary(), "1234567", readyMade[0], "Nowhere"), { message: 'There is no Folder named "Nowhere".' });
  assert.throws(() => copyReadyMade(emptyLibrary(), "1234567", readyMade[0], "LArayTech"), { message: "The LArayTech folder is read-only." });
});

test("the extension ships five Ready-made queries, each plain SQL after a comment naming the values to change", () => {
  const shipped = readyMadeQueries(JSON.parse(readFileSync(new URL("../shared/ready-made.json", import.meta.url), "utf8")));
  assert.deepEqual(shipped.map((x) => x.name),
    ["AR aging", "GL detail", "Inventory by location", "Open purchase orders", "Received, not billed"]);
  for (const { name, folder, sql } of shipped) {
    assert.equal(folder, "LArayTech", name);
    assert.match(sql, /^(--.*\n)*-- Values to change:\n(--   \S.*\n)+SELECT /, name);
    assert.doesNotMatch(sql, /ROWNUM/i, name);   // the Limit is applied by the run (ADR 0002)
  }
});
