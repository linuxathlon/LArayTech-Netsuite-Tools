import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

// A script that doesn't parse never loads in the browser, and nothing on the page says why.
// The extension's own scripts can't run in Node (they need Chrome and NetSuite), so they are only parsed here,
// as the browser loads them: the two tools as ES modules, the rest as plain scripts.
const SCRIPTS = {
  "builder.js": "module",
  "sidepanel.js": "module",
  "background.js": "commonjs",
  "content.js": "commonjs",
  "page.js": "commonjs",
  "shared/library-panel.js": "module",
  "shared/excel-file.js": "module",
  "shared/export-dialog.js": "module",
};

for (const [file, type] of Object.entries(SCRIPTS)) {
  test(`${file} parses`, () => {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    const { status, stderr } = spawnSync(process.execPath, [`--input-type=${type}`, "--check"], { input: source, encoding: "utf8" });
    assert.equal(status, 0, stderr);
  });
}
