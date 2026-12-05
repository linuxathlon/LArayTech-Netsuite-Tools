// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// Runs in NetSuite's own page (MAIN world), so it uses the user's logged-in session.
//  - LRT_RUN_SQL: runs SuiteQL through N/query
//  - LRT_CATALOG: calls the Records Catalog endpoint (the API behind Setup > Records Catalog)
window.addEventListener("message", async (event) => {
  if (event.source !== window || !event.data) return;
  const { type, id } = event.data;
  const reply = (payload) => window.postMessage({ type: "LRT_RESULT", id, ...payload }, "*");

  if (type === "LRT_RUN_SQL") {
    if (typeof require !== "function") {
      return reply({ error: "NetSuite's script loader isn't available on this page. Open a regular NetSuite page (e.g. the home dashboard) and try again." });
    }
    try {
      require(["N/query"], (query) => {
        try {
          reply({ rows: query.runSuiteQL({ query: event.data.sql }).asMappedResults() });
        } catch (e) { reply({ error: e.message || String(e) }); }
      });
    } catch (e) { reply({ error: e.message || String(e) }); }
  }

  if (type === "LRT_CATALOG") {
    // Undocumented endpoint used by NetSuite's own Records Catalog page.
    // Needs the "Records Catalog" permission on the user's role.
    try {
      const url = "/app/recordscatalog/rcendpoint.nl?action=" + encodeURIComponent(event.data.action) +
                  "&data=" + encodeURIComponent(JSON.stringify(event.data.payload || {}));
      const res = await fetch(url, { credentials: "same-origin" });
      if (!res.ok) throw new Error(`Records Catalog returned HTTP ${res.status}. Does your role have the Records Catalog permission?`);
      const json = await res.json();
      reply({ data: json.data !== undefined ? json.data : json });
    } catch (e) { reply({ error: e.message || String(e) }); }
  }
});
