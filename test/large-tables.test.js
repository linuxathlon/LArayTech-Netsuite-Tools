import { test } from "node:test";
import assert from "node:assert/strict";
import { needsWarning, runError, confirmRun } from "../shared/large-tables.js";

test("a large table with no filter needs the warning", () => {
  assert.equal(needsWarning("SELECT * FROM transaction"), true);
  assert.equal(needsWarning("SELECT tl.id\nFROM transactionLine tl\nORDER BY tl.id"), true);
});

test("a large table with a filter runs without the warning", () => {
  assert.equal(needsWarning("SELECT t.id\nFROM transaction t\nWHERE t.trandate >= TO_DATE('2026-01-01', 'YYYY-MM-DD')"), false);
});

test("table names and keywords count in any letter case", () => {
  assert.equal(needsWarning("select * from TRANSACTIONLINE"), true);
  assert.equal(needsWarning("Select * From Transaction t where t.id = 5"), false);
});

test("a large table reached through a join needs the warning", () => {
  assert.equal(needsWarning("SELECT c.id\nFROM customer c\nLEFT JOIN transaction t ON t.entity = c.id"), true);
  assert.equal(needsWarning("SELECT c.id FROM customer c, transaction t"), true);
  assert.equal(needsWarning("SELECT c.id FROM customer c LEFT JOIN transaction t ON t.entity = c.id WHERE c.id = 7"), false);
});

test("an unlisted table runs without the warning, even with a column named like a large table", () => {
  assert.equal(needsWarning("SELECT * FROM customer"), false);
  assert.equal(needsWarning("SELECT * FROM transactionAccountingLine"), false);
  assert.equal(needsWarning("SELECT id, transaction FROM transactionAccountingLine ORDER BY id, transaction"), false);
});

test("comments and quoted text are not read as SQL", () => {
  assert.equal(needsWarning("SELECT * FROM transaction -- WHERE id = 5"), true);
  assert.equal(needsWarning("SELECT 'where' AS w FROM /* the big one,\nWHERE needed */ transaction"), true);
  assert.equal(needsWarning("-- FROM transaction\nSELECT 'it''s from transaction' AS note FROM customer"), false);
  assert.equal(needsWarning('SELECT id AS "where" FROM transaction'), true);
});

test("each SELECT needs a filter of its own", () => {
  // one half of a UNION is filtered, the other isn't
  assert.equal(needsWarning("SELECT id FROM transaction UNION ALL SELECT id FROM customer WHERE id = 7"), true);
  assert.equal(needsWarning("SELECT id FROM customer WHERE id = 7 UNION ALL SELECT id FROM transaction"), true);
  assert.equal(needsWarning("SELECT id FROM transaction WHERE id = 7 UNION SELECT id FROM customer"), false);
  // subqueries, in FROM, WHERE and WITH
  assert.equal(needsWarning("SELECT q.id FROM (SELECT * FROM transaction) q WHERE q.id = 7"), true);
  assert.equal(needsWarning("SELECT q.id FROM (SELECT * FROM transaction WHERE id = 7) q"), false);
  assert.equal(needsWarning("SELECT * FROM transaction WHERE id IN (SELECT transaction FROM transactionLine)"), true);
  assert.equal(needsWarning("SELECT * FROM transaction t WHERE t.id IN (SELECT id FROM customer) ORDER BY t.id"), false);
  assert.equal(needsWarning("SELECT (SELECT MAX(id) FROM customer WHERE id > 1) AS m, t.id FROM transaction t"), true);
  assert.equal(needsWarning("WITH big AS (SELECT id FROM transactionLine) SELECT * FROM big WHERE id = 7"), true);
  // a table after a subquery or a function call in the same FROM
  assert.equal(needsWarning("SELECT * FROM (SELECT id FROM customer) c, transaction t"), true);
  assert.equal(needsWarning("SELECT * FROM customer c JOIN item i ON NVL(c.id, 0) = i.id, transaction"), true);
});

test("a run that times out says so and suggests a filter; other errors stay as NetSuite wrote them", () => {
  const timedOut = "The query timed out: it took NetSuite too long to answer. Add a filter to make it faster.";
  assert.equal(runError("invalid response"), timedOut);
  assert.equal(runError("Error: Invalid Response."), timedOut);
  assert.equal(runError("Search error occurred: Invalid or unsupported search"), "Search error occurred: Invalid or unsupported search");
});

test("an unfiltered run of a large table goes ahead only when the person chooses to run anyway", async () => {
  const sql = "SELECT * FROM transaction";
  assert.equal(await confirmRun(sql, async () => "run"), true);
  assert.equal(await confirmRun(sql, async () => ""), false);   // Go back, or Esc
});

test("a query that needs no warning runs without asking", async () => {
  const ask = () => assert.fail("asked");
  assert.equal(await confirmRun("SELECT * FROM transaction WHERE id = 7", ask), true);
});
