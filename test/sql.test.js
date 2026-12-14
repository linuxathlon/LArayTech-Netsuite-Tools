import { test } from "node:test";
import assert from "node:assert/strict";
import { generateSql } from "../shared/sql.js";

const transaction = { table: "transaction", alias: "t0", label: "Transaction" };
const line = { table: "transactionLine", alias: "t1", label: "Transaction Line" };
const customer = { table: "customer", alias: "t2", label: "Customer" };
const item = { table: "item", alias: "t3", label: "Item" };
const link = (a, b, type = "LEFT") => {
  const [aa, af] = a.split("."), [ba, bf] = b.split(".");
  return { a: { alias: aa, field: af }, b: { alias: ba, field: bf }, type };
};

test("a table with no shown columns selects all of its columns", () => {
  const { sql, notJoined } = generateSql({ tables: [transaction], joins: [], columns: [] });
  assert.equal(sql, "SELECT t0.*\nFROM transaction t0");
  assert.deepEqual(notJoined, []);
});

test("shown columns are selected in order, named with AS when they carry a name", () => {
  const { sql } = generateSql({
    tables: [transaction],
    joins: [],
    columns: [
      { alias: "t0", field: "tranid", show: true, sort: "", criteria: "", as: "t0_tranid" },
      { alias: "t0", field: "memo", show: false, sort: "", criteria: "" },
      { alias: "t0", field: "trandate", show: true, sort: "", criteria: "" },
    ],
  });
  assert.equal(sql, "SELECT t0.tranid AS t0_tranid,\n       t0.trandate\nFROM transaction t0");
});

test("criteria on shown and hidden columns are all required in the WHERE clause", () => {
  const { sql } = generateSql({
    tables: [transaction],
    joins: [],
    columns: [
      { alias: "t0", field: "tranid", show: true, sort: "", criteria: "" },
      { alias: "t0", field: "type", show: false, sort: "", criteria: "SalesOrd" },
      { alias: "t0", field: "foreigntotal", show: true, sort: "", criteria: ">= 500" },
    ],
  });
  assert.equal(sql,
    "SELECT t0.tranid,\n       t0.foreigntotal\nFROM transaction t0\n" +
    "WHERE t0.type = 'SalesOrd'\n  AND t0.foreigntotal >= 500");
});

test("sorted columns, shown or not, order the rows after the WHERE clause", () => {
  const { sql } = generateSql({
    tables: [transaction],
    joins: [],
    columns: [
      { alias: "t0", field: "trandate", show: false, sort: "DESC", criteria: "" },
      { alias: "t0", field: "tranid", show: true, sort: "ASC", criteria: "" },
      { alias: "t0", field: "type", show: false, sort: "", criteria: "SalesOrd" },
    ],
  });
  assert.equal(sql,
    "SELECT t0.tranid\nFROM transaction t0\n" +
    "WHERE t0.type = 'SalesOrd'\nORDER BY t0.trandate DESC, t0.tranid ASC");
});

test("a joined table uses its join type and every link to the tables before it", () => {
  const { sql } = generateSql({
    tables: [transaction, line],
    joins: [link("t1.transaction", "t0.id", "INNER"), link("t0.subsidiary", "t1.subsidiary", "INNER")],
    columns: [],
  });
  assert.equal(sql,
    "SELECT t0.*\nFROM transaction t0\n" +
    "INNER JOIN transactionLine t1 ON t1.transaction = t0.id AND t0.subsidiary = t1.subsidiary");
});

test("tables join in the order their links reach them from the first table", () => {
  const { sql } = generateSql({
    tables: [transaction, item, line],
    joins: [link("t1.item", "t3.id", "RIGHT"), link("t1.transaction", "t0.id")],
    columns: [],
  });
  assert.equal(sql,
    "SELECT t0.*\nFROM transaction t0\n" +
    "LEFT JOIN transactionLine t1 ON t1.transaction = t0.id\n" +
    "RIGHT JOIN item t3 ON t1.item = t3.id");
});

test("tables no link reaches are left out with their columns, and reported as not joined", () => {
  const { sql, notJoined } = generateSql({
    tables: [transaction, customer, line],
    joins: [link("t1.transaction", "t0.id")],
    columns: [
      { alias: "t0", field: "tranid", show: true, sort: "", criteria: "", as: "t0_tranid" },
      { alias: "t2", field: "companyname", show: true, sort: "ASC", criteria: "Acme" },
    ],
  });
  assert.equal(sql,
    "SELECT t0.tranid AS t0_tranid\nFROM transaction t0\n" +
    "LEFT JOIN transactionLine t1 ON t1.transaction = t0.id");
  assert.deepEqual(notJoined, ["Customer"]);
});

test("a SuiteQL Builder Design: plain columns, a LEFT JOIN on a pair, filters as operator criteria", () => {
  const { sql } = generateSql({
    tables: [transaction, { table: "customer", alias: "j1", label: "Customer" }],
    joins: [link("t0.entity", "j1.id")],
    columns: [
      { alias: "t0", field: "tranid", show: true },
      { alias: "j1", field: "companyname", show: true },
      { alias: "t0", field: "trandate", show: false, criteria: ">= TO_DATE('2026-01-01', 'YYYY-MM-DD')" },
      { alias: "t0", field: "memo", show: false, criteria: "IS NOT NULL" },
    ],
  });
  assert.equal(sql,
    "SELECT t0.tranid,\n       j1.companyname\nFROM transaction t0\n" +
    "LEFT JOIN customer j1 ON t0.entity = j1.id\n" +
    "WHERE t0.trandate >= TO_DATE('2026-01-01', 'YYYY-MM-DD')\n  AND t0.memo IS NOT NULL");
});

test("a Query Designer Design: named columns, joins, sort and criteria, and never a row limit", () => {
  const { sql, notJoined } = generateSql({
    tables: [transaction, line, customer],
    joins: [link("t1.transaction", "t0.id", "INNER"), link("t0.entity", "t2.id")],
    columns: [
      { alias: "t0", field: "tranid", show: true, sort: "", criteria: "", as: "t0_tranid" },
      { alias: "t2", field: "companyname", show: true, sort: "ASC", criteria: "", as: "t2_companyname" },
      { alias: "t1", field: "quantity", show: true, sort: "", criteria: "> 10", as: "t1_quantity" },
      { alias: "t0", field: "trandate", show: false, sort: "DESC", criteria: "2026-03-31" },
    ],
  });
  assert.equal(sql,
    "SELECT t0.tranid AS t0_tranid,\n       t2.companyname AS t2_companyname,\n       t1.quantity AS t1_quantity\n" +
    "FROM transaction t0\n" +
    "INNER JOIN transactionLine t1 ON t1.transaction = t0.id\n" +
    "LEFT JOIN customer t2 ON t0.entity = t2.id\n" +
    "WHERE t1.quantity > 10\n  AND t0.trandate = TO_DATE('2026-03-31', 'YYYY-MM-DD')\n" +
    "ORDER BY t2.companyname ASC, t0.trandate DESC");
  assert.doesNotMatch(sql, /ROWNUM|FETCH\s+FIRST|\bLIMIT\b/i);
  assert.deepEqual(notJoined, []);
});
