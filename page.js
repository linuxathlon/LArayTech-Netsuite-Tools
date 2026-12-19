// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// Runs in NetSuite's own page (MAIN world), so it uses the user's logged-in session.
//  - LRT_RUN_SQL: runs SuiteQL through N/query, and says the person's date format (N/runtime) for Excel export
//  - LRT_CATALOG: calls the Records Catalog endpoint (the API behind Setup > Records Catalog)
(() => {
  // NetSuite only loads its SuiteScript module loader (require + N/query) on record pages.
  // On other pages (dashboard, lists, reports) we load a blank "new record" form in a hidden
  // iframe and borrow its loader. The form is never saved.
  const FORMS = [
    "/app/crm/calendar/task.nl",              // new Task: available to most roles
    "/app/common/entity/contact.nl",          // new Contact
    "/app/common/entity/custjob.nl",          // new Customer
    "/app/accounting/transactions/salesord.nl",
  ];
  const LOAD_TIMEOUT = 25000, REQUIRE_TIMEOUT = 8000;
  let queryModule = null;   // cached once found
  let loaderWindow = null;  // the window whose loader gave queryModule
  let finding = null;       // the search in progress, shared by concurrent queries
  let dateFormat = null;    // the person's date format preference, cached once read

  // ask a window's AMD loader for N/query; resolves null if it can't
  function loadQuery(win) {
    return new Promise((resolve) => {
      let req;
      try { req = win.require; } catch (_) { return resolve(null); }   // cross-origin (login page etc.)
      if (typeof req !== "function") return resolve(null);
      const timer = setTimeout(() => resolve(null), REQUIRE_TIMEOUT);
      const done = (q) => {
        clearTimeout(timer);
        const ok = q && typeof q.runSuiteQL === "function";
        if (ok) loaderWindow = win;
        resolve(ok ? q : null);
      };
      try { req(["N/query"], done, () => done(null)); } catch (_) { done(null); }
    });
  }

  function loadFrame(path) {
    return new Promise((resolve) => {
      const f = document.createElement("iframe");
      f.src = path;
      f.setAttribute("aria-hidden", "true");
      f.tabIndex = -1;
      f.style.cssText = "position:fixed;width:1px;height:1px;left:-9999px;top:-9999px;border:0;visibility:hidden";
      const timer = setTimeout(() => resolve(f), LOAD_TIMEOUT);
      f.addEventListener("load", () => { clearTimeout(timer); resolve(f); }, { once: true });
      document.body.appendChild(f);
    });
  }

  async function getQuery(preferredPath) {
    if (queryModule) return queryModule;
    if (finding) return finding;
    finding = (async () => {
      const here = await loadQuery(window);
      if (here) return here;
      const paths = [...new Set([preferredPath, ...FORMS].filter(Boolean))];
      for (const path of paths) {
        const f = await loadFrame(path);
        const q = await loadQuery(f.contentWindow);
        if (q) return q;   // keep this iframe: its loader stays usable
        f.remove();
      }
      throw new Error("Couldn't load NetSuite's query module. Open any record in this tab (for example a customer or a sales order) and try again.");
    })();
    try { return (queryModule = await finding); } finally { finding = null; }
  }

  // The person's date format preference ("M/D/YYYY", "DD.MM.YYYY"...): SuiteQL returns dates as text in it,
  // and Excel export reads them back with it. "" when it can't be read: dates then export as text.
  function getDateFormat() {
    if (dateFormat !== null) return Promise.resolve(dateFormat);
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(""), REQUIRE_TIMEOUT);
      const done = (format) => { clearTimeout(timer); resolve(format); };
      try {
        loaderWindow.require(["N/runtime"],
          (runtime) => done((dateFormat = String(runtime.getCurrentUser().getPreference({ name: "DATEFORMAT" }) || ""))),
          () => done(""));
      } catch (_) { done(""); }
    });
  }

  // remember record pages where the loader works, so the hidden form can use one the role can open
  // (this script starts after the page has loaded, so just check a moment later)
  setTimeout(async () => {
    if (/\.nl$/.test(location.pathname) && !/recordscatalog/.test(location.pathname) && await loadQuery(window)) {
      window.postMessage({ type: "LRT_GOOD_PAGE", path: location.pathname }, location.origin);
    }
  }, 2000);

  window.addEventListener("message", async (event) => {
    if (event.source !== window || !event.data) return;
    const { type, id } = event.data;
    const reply = (payload) => window.postMessage({ type: "LRT_RESULT", id, ...payload }, location.origin);

    if (type === "LRT_RUN_SQL") {
      try {
        const query = await getQuery(event.data.preferredPath);
        // the .promise form keeps the NetSuite tab responsive while the query runs
        const result = typeof query.runSuiteQL.promise === "function"
          ? await query.runSuiteQL.promise({ query: event.data.sql })
          : query.runSuiteQL({ query: event.data.sql });
        reply({ rows: result.asMappedResults(), dateFormat: await getDateFormat() });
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
})();
