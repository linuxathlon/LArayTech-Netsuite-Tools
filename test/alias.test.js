import { test } from "node:test";
import assert from "node:assert/strict";
import { newAlias, renameAlias } from "../shared/alias.js";
import { generateSql } from "../shared/sql.js";

test("a one-word table gets its first letter", () => {
  assert.equal(newAlias("transaction", "Transaction", []), "t");
});

test("a table ID in several words gets the initial of each word", () => {
  assert.equal(newAlias("transactionLine", "Transaction Line", []), "tl");
  assert.equal(newAlias("TransactionAccountingLine", "Transaction Accounting Line", []), "tal");
});

test("a table ID in one run of lowercase takes its words from the label", () => {
  assert.equal(newAlias("accountingperiod", "Accounting Period", []), "ap");
  assert.equal(newAlias("accountingperiod", undefined, []), "a");
});

test("a repeated table or clashing initials get a number, starting at 2", () => {
  assert.equal(newAlias("customer", "Customer", ["c"]), "c2");
  assert.equal(newAlias("currency", "Currency", ["c", "c2"]), "c3");
  assert.equal(newAlias("term", "Term", ["t", "tl"]), "t2");
});

test("initials that spell an SQL word take two letters from each word instead", () => {
  const cases = [
    ["Order Note", "orno"], ["Overhead Rate", "ovra"], ["Inventory Number", "innu"], ["Account Subsidiary", "acsu"],
    ["Billing Year", "biye"], ["Tax Override", "taov"], ["Item Status", "itst"],
  ];
  for (const [label, alias] of cases) assert.equal(newAlias(label.replace(" ", "").toLowerCase(), label, []), alias);
});

test("three-word tables whose initials spell an SQL word take two letters too", () => {
  assert.equal(newAlias("accountnexusdetail", "Account Nexus Detail", []), "acnede");
  assert.equal(newAlias("nexusoverridetype", "Nexus Override Type", []), "neovty");
  assert.equal(newAlias("fiscalorderrule", "Fiscal Order Rule", []), "fiorru");
});

test("the longer form still gets a number when it clashes", () => {
  assert.equal(newAlias("ordernote", "Order Note", ["orno"]), "orno2");
});

test("a custom record takes its initials from the words after customrecord_, without a leading company prefix", () => {
  assert.equal(newAlias("customrecord_lt_project_task", "Project Task", []), "pt");
  assert.equal(newAlias("customrecord_project_task", "Task", []), "t");
  assert.equal(newAlias("customrecord_invoice", "Invoice", []), "i");
  assert.equal(newAlias("customrecord_lt_projecttask", "Project Task", []), "pt");
});

test("an old Design's t0/t1 Aliases do not stop a new table getting its initials", () => {
  assert.equal(newAlias("transaction", "Transaction", ["t0", "t1"]), "t");
});

// A Query Designer Design: tables on the canvas, the joins between them, and the grid's columns.
const design = () => ({
  nodes: [
    { alias: "t", table: "transaction", label: "Transaction", x: 0, y: 0 },
    { alias: "c", table: "customer", label: "Customer", x: 300, y: 0 },
  ],
  edges: [{ id: "e1", a: { alias: "t", field: "entity" }, b: { alias: "c", field: "id" }, type: "LEFT", pending: "c" }],
  cols: [
    { alias: "t", field: "tranid", sort: "", show: true, crit: "" },
    { alias: "c", field: "companyname", sort: "ASC", show: true, crit: "" },
  ],
});
const sqlOf = (d) => generateSql({ tables: d.nodes, joins: d.edges, columns: d.cols }).sql;

test("renaming an Alias renames it in the tables, joins and columns, so the SQL follows", () => {
  const { design: renamed } = renameAlias(design(), "c", "cust");
  assert.equal(sqlOf(renamed),
    "SELECT t.tranid,\n       cust.companyname\nFROM transaction t\nLEFT JOIN customer cust ON t.entity = cust.id\nORDER BY cust.companyname ASC");
});

test("renaming to an Alias already in use is refused", () => {
  const result = renameAlias(design(), "c", "t");
  assert.equal(result.design, undefined);
  assert.equal(result.error, "The Alias t is already in use.");
});

test("a new Alias is trimmed and lowercased; one that would break the SQL is refused", () => {
  assert.equal(sqlOf(renameAlias(design(), "c", " Cust ").design).includes("LEFT JOIN customer cust "), true);
  for (const bad of ["", "my cust", "2c", "c-1", "on", "AND"]) {
    const result = renameAlias(design(), "c", bad);
    assert.equal(result.design, undefined, bad);
    assert.match(result.error, /not a valid Alias/, bad);
  }
});
