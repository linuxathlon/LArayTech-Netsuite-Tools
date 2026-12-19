import { test } from "node:test";
import assert from "node:assert/strict";
import { toCsv, resultsPage, resultsTable } from "../shared/results.js";

// `total` result rows, numbered from 1.
const rowsOf = (total) => Array.from({ length: total }, (_, i) => ({ id: i + 1, name: `R${i + 1}` }));

test("CSV has a header and every row, not only the rows drawn", () => {
  const lines = toCsv(rowsOf(250)).split("\n");
  assert.equal(lines.length, 251);
  assert.equal(lines[0], '"id","name"');
  assert.equal(lines[1], '"1","R1"');
  assert.equal(lines[250], '"250","R250"');
});

test("CSV doubles quotes and leaves empty values empty", () => {
  const csv = toCsv([{ memo: 'He said "hi", then left', amount: null, item: undefined }]);
  assert.equal(csv, '"memo","amount","item"\n"He said ""hi"", then left","",""');
});

test("page 2 of 5,000 rows holds rows 101 to 200", () => {
  const p = resultsPage(rowsOf(5000), 2);
  assert.equal(p.rows.length, 100);
  assert.deepEqual(p.rows[0], { id: 101, name: "R101" });
  assert.deepEqual(p.rows[99], { id: 200, name: "R200" });
  assert.equal(p.page, 2);
  assert.equal(p.pages, 50);
  assert.equal(p.label, "Rows 101–200 of 5,000");
});

test("the last page holds what is left", () => {
  const p = resultsPage(rowsOf(250), 3);
  assert.equal(p.rows.length, 50);
  assert.equal(p.pages, 3);
  assert.equal(p.label, "Rows 201–250 of 250");
});

test("a page past either end shows the nearest real page", () => {
  assert.equal(resultsPage(rowsOf(250), 0).label, "Rows 1–100 of 250");
  const past = resultsPage(rowsOf(250), 9);
  assert.equal(past.page, 3);
  assert.equal(past.label, "Rows 201–250 of 250");
});

test("no rows is one empty page", () => {
  const p = resultsPage([], 1);
  assert.deepEqual(p.rows, []);
  assert.equal(p.page, 1);
  assert.equal(p.pages, 1);
  assert.equal(p.label, "No rows.");
});

test("the table draws the header and only the rows of its page", () => {
  const html = resultsTable(rowsOf(5000), 2);
  assert.equal(html.match(/<tr>/g).length, 101);
  assert.match(html, /<thead><tr><th>id<\/th><th>name<\/th><\/tr><\/thead>/);
  assert.match(html, /<tbody><tr><td>101<\/td><td>R101<\/td><\/tr>/);
  assert.match(html, /<tr><td>200<\/td><td>R200<\/td><\/tr><\/tbody>/);
});

test("the table escapes values and column names, and leaves empty values blank", () => {
  const html = resultsTable([{ "a<b": '<img src=x> & "q"', memo: null }], 1);
  assert.equal(html,
    "<table><thead><tr><th>a&lt;b</th><th>memo</th></tr></thead><tbody>" +
    "<tr><td>&lt;img src=x&gt; &amp; &quot;q&quot;</td><td></td></tr></tbody></table>");
});
