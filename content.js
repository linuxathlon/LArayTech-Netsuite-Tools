// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// Bridge: side panel  <->  this content script  <->  page.js (MAIN world)
const pending = new Map();
const TIMEOUT = { RUN_SQL: 180000, CATALOG: 60000 };   // ms: never leave the UI waiting forever
const GOOD_PAGE_KEY = `${location.hostname}:goodPage`;

window.addEventListener("message", (event) => {
  if (event.source !== window || !event.data) return;
  if (event.data.type === "LRT_GOOD_PAGE") {
    chrome.storage.local.set({ [GOOD_PAGE_KEY]: event.data.path });
    return;
  }
  if (event.data.type !== "LRT_RESULT") return;
  const p = pending.get(event.data.id);
  if (p) { pending.delete(event.data.id); clearTimeout(p.timer); p.respond(event.data); }
});

function forward(msg, sendResponse) {
  const id = crypto.randomUUID();
  const timer = setTimeout(() => {
    pending.delete(id);
    sendResponse({ error: msg.type === "RUN_SQL"
      ? "NetSuite didn't answer in time. The query may be too large, or the page is busy. Try a smaller Limit, or reload the NetSuite tab."
      : "NetSuite didn't answer in time. Reload the NetSuite tab and try again." });
  }, TIMEOUT[msg.type]);
  pending.set(id, { respond: sendResponse, timer });
  return id;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "RUN_SQL") {
    chrome.storage.local.get(GOOD_PAGE_KEY).then((s) => {
      const id = forward(msg, sendResponse);
      window.postMessage({ type: "LRT_RUN_SQL", id, sql: msg.sql, preferredPath: s[GOOD_PAGE_KEY] || "" }, location.origin);
    });
    return true;
  }
  if (msg.type === "CATALOG") {
    const id = forward(msg, sendResponse);
    window.postMessage({ type: "LRT_CATALOG", id, action: msg.action, payload: msg.payload }, location.origin);
    return true;
  }
  if (msg.type === "WHERE_AM_I") {
    sendResponse({ host: location.hostname });
  }
});
