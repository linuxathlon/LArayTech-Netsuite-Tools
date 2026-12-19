import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchRows, windowFetcher } from "../shared/fetch.js";

// A fake query result of `total` rows, served in ROWNUM windows (1-based, inclusive).
function source(total) {
  const asked = [];
  const fetchWindow = async (from, to) => {
    asked.push([from, to]);
    const rows = [];
    for (let n = from; n <= Math.min(to, total); n++) rows.push({ id: n });
    return rows;
  };
  return { fetchWindow, asked };
}

test("a query shorter than one window is finished after that window", async () => {
  const { fetchWindow, asked } = source(42);
  const { rows, stopped } = await fetchRows({ fetchWindow, limit: "all" });
  assert.equal(rows.length, 42);
  assert.deepEqual(rows[41], { id: 42 });
  assert.equal(stopped, "finished");
  assert.deepEqual(asked, [[1, 5000]]);
});

test("a query with no rows is finished with none", async () => {
  const { fetchWindow, asked } = source(0);
  const reported = [];
  const { rows, stopped } = await fetchRows({ fetchWindow, limit: 100, onProgress: (n) => reported.push(n) });
  assert.deepEqual(rows, []);
  assert.equal(stopped, "finished");
  assert.deepEqual(asked, [[1, 100]]);
  assert.deepEqual(reported, [0]);
});

test("full windows keep coming until one is short", async () => {
  const { fetchWindow, asked } = source(12345);
  const { rows, stopped } = await fetchRows({ fetchWindow, limit: "all" });
  assert.equal(rows.length, 12345);
  assert.deepEqual(rows[5000], { id: 5001 });
  assert.equal(stopped, "finished");
  assert.deepEqual(asked, [[1, 5000], [5001, 10000], [10001, 15000]]);
});

test("progress reports the rows fetched after each window", async () => {
  const { fetchWindow } = source(12345);
  const reported = [];
  await fetchRows({ fetchWindow, limit: "all", onProgress: (n) => reported.push(n) });
  assert.deepEqual(reported, [5000, 10000, 12345]);
});

test("a Limit of 100 asks for one window of 100 rows", async () => {
  const { fetchWindow, asked } = source(12345);
  const { rows, stopped } = await fetchRows({ fetchWindow, limit: 100 });
  assert.equal(rows.length, 100);
  assert.equal(stopped, "limit");
  assert.deepEqual(asked, [[1, 100]]);
});

test("a Limit partway through a window stops there", async () => {
  const { fetchWindow, asked } = source(12345);
  const { rows, stopped } = await fetchRows({ fetchWindow, limit: 7500 });
  assert.equal(rows.length, 7500);
  assert.deepEqual(rows.at(-1), { id: 7500 });
  assert.equal(stopped, "limit");
  assert.deepEqual(asked, [[1, 5000], [5001, 7500]]);
});

test("All rows stops at the 100,000 ceiling", async () => {
  const { fetchWindow, asked } = source(250000);
  const { rows, stopped } = await fetchRows({ fetchWindow, limit: "all" });
  assert.equal(rows.length, 100000);
  assert.equal(stopped, "ceiling");
  assert.deepEqual(asked.at(-1), [95001, 100000]);
});

test("Cancel during a window keeps the rows already fetched, without waiting for that window", { timeout: 2000 }, async () => {
  const { fetchWindow: real } = source(12345);
  const cancel = new AbortController();
  const fetchWindow = (from, to) => {
    if (from === 1) return real(from, to);
    cancel.abort();
    return new Promise(() => {});   // NetSuite never answers this window
  };
  const { rows, stopped } = await fetchRows({ fetchWindow, limit: "all", signal: cancel.signal });
  assert.equal(rows.length, 5000);
  assert.equal(stopped, "cancelled");
});

test("a Limit above the ceiling stops at the ceiling", async () => {
  const { fetchWindow } = source(250000);
  const { rows, stopped } = await fetchRows({ fetchWindow, limit: 150000 });
  assert.equal(rows.length, 100000);
  assert.equal(stopped, "ceiling");
});

test("a window runs the query as written inside a ROWNUM window, and drops the window's row number", async () => {
  const sent = [];
  const runSql = async (sql) => {
    sent.push(sql);
    return [{ lrt_rn: 5001, id: 7, tranid: "SO7" }, { lrt_rn: 5002, id: 8, tranid: "SO8" }];
  };
  const fetchWindow = windowFetcher(runSql, "SELECT t.id, t.tranid\nFROM transaction t\nORDER BY t.id");
  const rows = await fetchWindow(5001, 10000);
  assert.deepEqual(sent, [
    "SELECT * FROM (SELECT ROWNUM AS lrt_rn, q.* FROM (\n" +
    "SELECT t.id, t.tranid\nFROM transaction t\nORDER BY t.id\n" +
    ") q WHERE ROWNUM <= 10000) WHERE lrt_rn >= 5001",
  ]);
  assert.deepEqual(rows, [{ id: 7, tranid: "SO7" }, { id: 8, tranid: "SO8" }]);
});
