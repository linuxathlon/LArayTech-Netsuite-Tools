import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Firefox has its own manifest (manifest.firefox.json), which build-zip.ps1 ships as manifest.json.
// Everything the two browsers don't do differently must stay the same in both.
const read = (file) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"));
const chrome = read("manifest.json");
const firefox = read("manifest.firefox.json");

test("the Firefox manifest matches Chrome's outside the browser-specific keys", () => {
  const shared = ({ background, side_panel, sidebar_action, browser_specific_settings, permissions, ...rest }) => rest;
  assert.deepEqual(shared(firefox), shared(chrome));
});

test("both browsers ask for the same permissions, except Chrome's side panel", () => {
  assert.deepEqual(firefox.permissions, chrome.permissions.filter((p) => p !== "sidePanel"));
});

test("both browsers run the same background script and open the same panel", () => {
  assert.deepEqual(firefox.background.scripts, [chrome.background.service_worker]);
  assert.equal(firefox.sidebar_action.default_panel, chrome.side_panel.default_path);
});
