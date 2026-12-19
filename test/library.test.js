import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyLibrary, addQuery, queriesFor, openQuery, openAs, moveOldSaves } from "../shared/library.js";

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
  const changed = { ...open, folder: "Archive" };
  const sandboxCopy = { ...open, account: "1234567_SB1" };
  let library = emptyLibrary();
  for (const q of [open, sandboxCopy, changed]) library = addQuery(library, q);
  assert.deepEqual(queriesFor(library, "1234567"), [changed]);
  assert.deepEqual(queriesFor(library, "1234567_SB1"), [sandboxCopy]);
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
