// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// Bridge: side panel  <->  this content script  <->  page.js (MAIN world)
const pending = new Map();

window.addEventListener("message", (event) => {
  if (event.source !== window || !event.data || event.data.type !== "LRT_RESULT") return;
  const cb = pending.get(event.data.id);
  if (cb) { pending.delete(event.data.id); cb(event.data); }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const id = crypto.randomUUID();
  if (msg.type === "RUN_SQL") {
    pending.set(id, sendResponse);
    window.postMessage({ type: "LRT_RUN_SQL", id, sql: msg.sql }, "*");
    return true;
  }
  if (msg.type === "CATALOG") {
    pending.set(id, sendResponse);
    window.postMessage({ type: "LRT_CATALOG", id, action: msg.action, payload: msg.payload }, "*");
    return true;
  }
  if (msg.type === "WHERE_AM_I") {
    sendResponse({ host: location.hostname });
  }
});
