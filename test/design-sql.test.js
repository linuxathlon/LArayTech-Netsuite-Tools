import { test } from "node:test";
import assert from "node:assert/strict";
import { designSql } from "../shared/sql.js";

// A Query Designer Design, as the Designer saves it: nodes, edges and cols.
test("a Query Designer Design gives the SQL the Designer shows, with each column named alias_field", () => {
  const design = {
    nodes: [
      { alias: "t", table: "transaction", label: "Transaction", x: 0, y: 0 },
      { alias: "tl", table: "transactionLine", label: "Transaction Line", x: 300, y: 0 },
    ],
    edges: [{ id: "e1", a: { alias: "tl", field: "transaction" }, b: { alias: "t", field: "id" }, type: "INNER" }],
    cols: [
      { alias: "t", field: "tranid", sort: "ASC", show: true, crit: "" },
      { alias: "tl", field: "item", sort: "", show: true, crit: "42" },
    ],
  };
  assert.equal(designSql(design),
    "SELECT t.tranid AS t_tranid,\n       tl.item AS tl_item\n" +
    "FROM transaction t\nINNER JOIN transactionLine tl ON tl.transaction = t.id\n" +
    "WHERE tl.item = 42\nORDER BY t.tranid ASC");
});

test("a table left out of the joins is named in a comment above the SQL, as the Designer shows it", () => {
  const design = {
    nodes: [
      { alias: "t", table: "transaction", label: "Transaction", x: 0, y: 0 },
      { alias: "c", table: "customer", label: "Customer", x: 300, y: 0 },
    ],
    edges: [],
    cols: [],
  };
  assert.equal(designSql(design), "-- Not joined (left out): Customer\nSELECT t.*\nFROM transaction t");
});
