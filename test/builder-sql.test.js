import { test } from "node:test";
import assert from "node:assert/strict";
import { builderSql } from "../shared/sql.js";

// A SuiteQL Builder Design, as the Builder saves it: its sources (the table first, then its joins),
// the fields ticked, and the filter rows.
const design = {
  tool: "SuiteQL Builder",
  sources: [
    { alias: "t", table: "transaction", label: "Transaction", link: null },
    { alias: "c", table: "customer", label: "Customer", link: { a: { alias: "t", field: "entity" }, b: { alias: "c", field: "id" } } },
  ],
  selected: ["t.tranid", "c.companyname"],
  filters: [
    { field: "t.status", op: "=", value: "B" },
    { field: "c.email", op: "IS NOT NULL", value: "" },
  ],
};

test("a SuiteQL Builder Design gives the SQL the Builder shows: its joins are LEFT and its filters hidden", () => {
  assert.equal(builderSql(design),
    "SELECT t.tranid,\n       c.companyname\n" +
    "FROM transaction t\nLEFT JOIN customer c ON t.entity = c.id\n" +
    "WHERE t.status = 'B'\n  AND c.email IS NOT NULL");
});

test("a SuiteQL Builder Design with only a table and nothing ticked selects every field", () => {
  assert.equal(builderSql({ tool: "SuiteQL Builder", sources: [design.sources[0]], selected: [], filters: [] }),
    "SELECT t.*\nFROM transaction t");
});
