import { test } from "node:test";
import assert from "node:assert/strict";
import { rowsToExport } from "../shared/export-rows.js";

// `total` result rows, numbered from 1.
const rowsOf = (total) => Array.from({ length: total }, (_, i) => ({ id: i + 1 }));
// A fake NetSuite holding `total` rows, served in ROWNUM windows (1-based, inclusive).
const source = (total) => async (from, to) => rowsOf(Math.min(to, total)).slice(from - 1);
const never = (what) => () => assert.fail(`${what} when it shouldn't`);

test("when every row is on screen, they are exported without asking or running again", async () => {
  const got = await rowsToExport({
    rows: rowsOf(42), stopped: "finished", ask: never("asked"), fetchWindow: never("ran the query"),
  });
  assert.deepEqual(got, { rows: rowsOf(42), stopped: "finished" });
});

test("results cut by the Limit are fetched again in full when the person chooses all rows", async () => {
  const reported = [];
  const got = await rowsToExport({
    rows: rowsOf(100), stopped: "limit", ask: async () => "all", fetchWindow: source(12345),
    onProgress: (n) => reported.push(n),
  });
  assert.equal(got.rows.length, 12345);
  assert.deepEqual(got.rows.at(-1), { id: 12345 });
  assert.equal(got.stopped, "finished");
  assert.deepEqual(reported, [5000, 10000, 12345]);
});

test("results cut by the Limit are exported as they are when the person chooses the rows on screen", async () => {
  const got = await rowsToExport({
    rows: rowsOf(100), stopped: "limit", ask: async () => "screen", fetchWindow: never("ran the query"),
  });
  assert.deepEqual(got, { rows: rowsOf(100), stopped: "limit" });
});

test("nothing is exported or run when the person backs out of the question", async () => {
  const got = await rowsToExport({
    rows: rowsOf(100), stopped: "limit", ask: async () => null, fetchWindow: never("ran the query"),
  });
  assert.equal(got, null);
});

test("Cancel during the second run exports nothing, not a partial file", { timeout: 2000 }, async () => {
  const cancel = new AbortController();
  const fetchWindow = (from, to) => {
    if (from === 1) return source(12345)(from, to);
    cancel.abort();
    return new Promise(() => {});   // NetSuite never answers this window
  };
  const got = await rowsToExport({
    rows: rowsOf(100), stopped: "limit", ask: async () => "all", fetchWindow, signal: cancel.signal,
  });
  assert.equal(got, null);
});

// Running again would stop at the same ceiling, so there is nothing more to offer.
test("results that already reached the 100,000 ceiling are exported without asking, still marked incomplete", async () => {
  const got = await rowsToExport({
    rows: rowsOf(100000), stopped: "ceiling", ask: never("asked"), fetchWindow: never("ran the query"),
  });
  assert.equal(got.rows.length, 100000);
  assert.equal(got.stopped, "ceiling");
});

test("a second run that reaches the 100,000 ceiling still exports, marked incomplete", async () => {
  const got = await rowsToExport({
    rows: rowsOf(100), stopped: "limit", ask: async () => "all", fetchWindow: source(250000),
  });
  assert.equal(got.rows.length, 100000);
  assert.equal(got.stopped, "ceiling");
});

test("a run the person cancelled also asks, since its rows are not all of them", async () => {
  const got = await rowsToExport({
    rows: rowsOf(5000), stopped: "cancelled", ask: async () => "all", fetchWindow: source(12345),
  });
  assert.equal(got.rows.length, 12345);
});
