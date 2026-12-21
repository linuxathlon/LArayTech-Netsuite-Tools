# LArayTech NetSuite Tools

**Website:** [laraytech.com/tools/netsuite](https://laraytech.com/tools/netsuite)

A free, open-source Chrome and Firefox extension for building and running **SuiteQL** queries inside NetSuite, without
writing SQL by hand. It uses your logged-in NetSuite session, so there is no OAuth setup,
no integration record and no tokens to manage.

It includes two tools:

| Tool | Where it opens | Best for |
|---|---|---|
| **SuiteQL Builder** | The browser's side panel (Firefox's sidebar), next to NetSuite | Quick queries on one table and a few joins |
| **Query Designer** | Its own browser tab | Multi-table queries laid out visually, like Microsoft Access |

---

## Requirements

- Google Chrome (or another Chromium browser that supports side panels, version 114+), or Firefox 140+ on a computer.
- A NetSuite account at `*.app.netsuite.com`.
- A NetSuite role with:
  - **SuiteAnalytics Workbook** (to run SuiteQL), and
  - **Records Catalog** (to list tables, fields and relationships).

## Installation

### Chrome

1. Download or unzip this folder to a permanent location (Chrome loads it from there).
2. Go to `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose this folder.
4. Optional: pin the extension using the puzzle-piece icon in the toolbar.

**Updating:** replace the files, then click the reload icon on the extension's card in
`chrome://extensions`, and reload any open NetSuite tabs.

### Firefox

Firefox only keeps add-ons that Mozilla has signed. To try an unsigned build:

1. Get the Firefox ZIP (`laraytech-netsuite-tools-firefox-v<version>.zip`).
2. Go to `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on…** and choose the ZIP.
   Firefox removes it when it closes.
3. Reload any open NetSuite tabs, then click the extension icon to open or close the sidebar.

If the tools say to open a NetSuite tab when one is open, go to `about:addons`, open the extension's
**Permissions** tab and allow access to `app.netsuite.com`.

---

## SuiteQL Builder (side panel)

1. Open any NetSuite page (the home dashboard works) and click the extension icon.
2. **Table:** search for a table (e.g. `transaction`, `customer`, `customrecord_…`) and click it.
3. **Fields:** tick the fields you want. If none are ticked, all columns are returned.
4. **Joins:** click **+ join** next to a related table. Its fields replace the list above;
   use the buttons under *Joins* to switch between tables.
5. **Filters:** click **+ filter**, choose a field and an operator, and enter a value.
6. Set the **Limit** (100 rows by default, or tick **All rows**) and click **Run**.
   The rows fetched so far show while it runs; **Cancel** stops and keeps them.

The SQL updates as you click. You can also edit it by hand before running.
**Copy SQL** copies the query; **Copy as CSV** copies the results, ready to paste into Excel.
The results show 100 rows at a time: use **‹ Prev** and **Next ›** to page through them.
**Copy as CSV** always copies every row fetched, not only the page on screen.
**Export to Excel** downloads the results as an .xlsx file. If the **Limit** cut them short (or you cancelled the
run), it asks first: export all rows, which runs the query again and may take a few minutes, or only the rows
on screen. **Cancel** during that run downloads nothing.

> The side panel works with the NetSuite tab that is currently active.

## Query Designer (full tab)

Click **Open Designer ⤢** in the side panel.

| To… | Do this |
|---|---|
| Add a table | Type in **Add a table…** and press **Enter** or **+ Add** |
| Add a related table | Click **＋** on a table and pick one; it is added already joined |
| Join two tables by hand | Drag a field's **●** onto a field in another table |
| Change the join type | Click the yellow join label to switch **LEFT → INNER → RIGHT** |
| Remove a join | Click **×** on the join label |
| Move a table | Drag its title bar |
| Resize a table | Drag its bottom-right corner to see more fields at once |
| Reset a table's size | Double-click its title bar |
| Find a field | Type in the table's **filter fields…** box |
| Remove a table | Click **✕** on its title bar |

When you add a table, the Designer looks up its relationships in NetSuite's Records Catalog
and connects it automatically when it can. If it can't, the status bar says so, and you can
draw the join yourself.

A join added automatically is shown as a **faint dashed line** until you tick at least one
field in the new table; then it turns solid. Joins you draw by hand are solid straight away.

### The design grid

Ticked fields appear in the grid below the canvas:

- **Sort:** `ASC` or `DESC`.
- **Show:** untick to filter or sort on a field without returning it.
- **Criteria:** a condition for that field. Examples:

| You type | SuiteQL produced |
|---|---|
| `1000` | `= 1000` |
| `> 1000` | `> 1000` |
| `Open` | `= 'Open'` |
| `2026-01-31` | `= TO_DATE('2026-01-31', 'YYYY-MM-DD')` |
| `LIKE '%acme%'` | `LIKE '%acme%'` |
| `IN (1, 2, 3)` | `IN (1, 2, 3)` |
| `IS NULL` | `IS NULL` |

Criteria on different fields are combined with `AND`.

### Saving

- **Save** stores the query in the Query Library under a name, for this Account; **Open saved…** brings it back.
  The SuiteQL Builder has the same two controls under its SQL box.
- A query reopens in the tool that built it, with its tables, joins, fields and filters. SQL edited or
  typed by hand is saved as SQL only. It opens in the SQL box, ready to run, and so does a query built
  in the other tool.
- **Library → Export** downloads the whole Query Library, every Account's, as one JSON file: the queries
  and Folders, never results or credentials. **Import** adds a file's queries to the library. Nothing is
  overwritten: a query whose name is taken is added as "Name (imported)". With more than 5 Saved queries
  and no export in 30 days, the library reminds you to export.
- **Library → LArayTech** is a read-only folder of ready-made queries: AR aging, open purchase orders,
  received-not-billed, inventory by location and GL detail. Click one to open and run it. Each starts with
  a comment saying which values to change. **Copy to my library** makes your own copy, in the Folder you
  choose, to edit and save. They update with the extension.
- The design you are working on is kept automatically and restored next time.
- **Clear** empties the canvas (Saved queries are not affected).

Designs are stored per NetSuite account, so sandbox and production keep separate lists.

> The Designer runs queries in the NetSuite tab you used most recently. If you have more
> than one account open (for example sandbox and production), check the account name
> at the top right before running.

---

## Good to know

- **Permissions:** queries run as your NetSuite role. You only see data your role can see.
- **Row limit:** results arrive 5,000 rows at a time, up to 100,000 rows per run. A run
  that reaches 100,000 rows stops with a message that its results are incomplete; for bigger
  extracts, use a saved search or a script. The **Limit** never changes the SQL you see,
  copy or save: only the run is wrapped in `ROWNUM` windows (ADR 0002).
- **Works from any NetSuite page:** NetSuite only loads its query engine on record pages.
  Elsewhere (dashboard, lists, reports) the extension opens a blank new-record form in a
  hidden frame and runs queries there; the form is never saved. The first query on such a
  page takes a few extra seconds.
- **Very large tables:** a query that reads `transaction` or `transactionLine` with no `WHERE` can time out
  after about 2 minutes, whatever the **Limit**, so both tools ask before running it. Add a filter, or choose
  **Run anyway**. Subqueries and each half of a `UNION` need a `WHERE` of their own.
- **Long queries:** a query that takes more than 3 minutes is stopped with a message.
- **The SuiteQL Builder follows the active tab's account:** move to another account's tab and its
  tables load, while the query you are building stays, so you can build in sandbox and run in
  production. A field that doesn't exist there gives NetSuite's own error.
- **Table list is cached:** tables and fields are cached per account for speed. After
  adding custom records or fields in NetSuite, click **↻** in the side panel to refresh.
- **Records Catalog:** table and relationship data come from the endpoint behind
  *Setup > Records Catalog*. It isn't an official NetSuite API, so a NetSuite release
  could change it.

## Troubleshooting

| Message | What to do |
|---|---|
| *Open a NetSuite tab first* / *Open NetSuite in another tab first* | Open any page in NetSuite and try again |
| *No answer from NetSuite / the page* | Reload the NetSuite tab (needed after installing or updating the extension) |
| *Records Catalog returned HTTP 403* | Ask your administrator to add the **Records Catalog** permission to your role |
| *Couldn't load NetSuite's query module* | Open any record in the NetSuite tab (for example a customer or a sales order), then run the query again |
| A table was added but not joined | Drag a field's **●** onto the matching field in the other table |
| SQL error when running | Read the error in the status bar; the SQL box can be edited by hand |

---

## For developers

No build step and no dependencies: plain JavaScript, HTML and CSS (Manifest V3).

```
side panel / Designer tab ── chrome.tabs.sendMessage ──▶ content.js
                                                            │ window.postMessage
                                                            ▼
                                                       page.js  (runs in NetSuite's page)
                                                       ├─ N/query.runSuiteQL      → result rows
                                                       └─ Records Catalog endpoint → tables, fields, joins
```

| File | Purpose |
|---|---|
| `manifest.json` | Extension definition, permissions, content scripts, icons (Chrome) |
| `manifest.firefox.json` | The same for Firefox; the Firefox ZIP ships it as `manifest.json`. Change the version in both: a test checks they match |
| `background.js` | Opens the side panel (Firefox: the sidebar) when the toolbar icon is clicked |
| `sidepanel.html` / `sidepanel.js` | SuiteQL Builder |
| `builder.html` / `builder.js` | Query Designer |
| `shared/` | Plain ES modules both tools use, with no Chrome or NetSuite code: `sql.js` (SQL generation), `criteria.js` (criteria parser), `catalog.js` (an Account's tables, fields and joins, cached per Account; SuiteQL Builder only), `fetch.js` (fetching a run's rows in `ROWNUM` windows), `results.js` (results pages and CSV), `export-rows.js` (which rows an Excel export writes), `large-tables.js` (the warning before unfiltered runs of very large tables), `library.js` (the Query Library's Saved queries), `ready-made.json` (the LArayTech folder's Ready-made queries) |
| `test/` | Tests for `shared/`, run with `node --test` from the project folder (no dependencies; tested with Node 24) |
| `content.js` | Relays messages between the extension and the NetSuite page |
| `page.js` | Runs inside NetSuite's page: SuiteQL via `N/query`, metadata via `/app/recordscatalog/rcendpoint.nl` (`getRecordTypes`, `getRecordTypeDetail` with `detailType: "SS_ANAL"`) |
| `icons/` | `logo.svg` (source) and the PNG icons made from it |
| `store/` | Chrome Web Store kit: `build-zip.ps1` (builds the Chrome and Firefox upload ZIPs), listing texts, privacy policy, promo images |

The Query Library is one `library` key in `chrome.storage.local`, shared by every Account: each
Saved query names its Account (or `all`), and `lastExported` is when it was last exported. The other keys are prefixed with the NetSuite host, for example
`1234567.app.netsuite.com:tables`, `…:detail:<table>`, `…:designer:current`. Before 0.4 the Query Designer
saved under `…:designer:saved`; those saves move into the library once, and the old key is left in place.

**Privacy:** the extension talks only to the NetSuite account you are logged into. It sends
no data anywhere else.

## Roadmap

Plans can change; ideas and votes from users help decide what comes first.

### Next version (0.4)

- [ ] **Sandbox / production badge:** a coloured badge showing which NetSuite account
      you are connected to, so queries never run in the wrong one.
- [ ] **Show names instead of IDs:** a *Display name* option per field (uses `BUILTIN.DF()`),
      so results show "Acme Corp" instead of `1234`.
- [ ] **Export to Excel (.xlsx):** a real Excel file with dates and numbers typed correctly
      and the header row frozen.
- [ ] **Ready-made queries with parameters:** AR aging, open purchase orders,
      received-not-billed, inventory by location, GL detail and more. Each asks for inputs
      such as a date range or subsidiary before running.
- [ ] **Clickable IDs:** click a record ID in the results to open that record in NetSuite.

### Later

**Results and export**
- [ ] Sort and filter the results grid without running the query again.
- [ ] Download results as CSV or JSON files.

**Building queries**
- [ ] Totals row: Group by, Sum, Count, Average.
- [ ] "Or" criteria rows, as in Microsoft Access.
- [ ] Date shortcuts in Criteria: `this month`, `last 30 days`, `last FY`.
- [ ] SQL editor with syntax colours, autocomplete and a Format button.
- [ ] Query history: re-run any of your recent queries.

**Sharing**
- [ ] Shared query library, updated online without updating the extension.
- [ ] Generate a ready-to-paste SuiteScript (`N/query`) snippet from a query.

**More NetSuite tools**
- [ ] Field ID viewer: show each field's internal ID on any record page.
- [ ] Quick record lookup: open a record by type and ID.
- [ ] Records Catalog diagram: browse tables and their relationships visually.

Ideas, bug reports and pull requests are welcome. Open an issue on GitHub or visit
[laraytech.com/tools/netsuite](https://laraytech.com/tools/netsuite).

## License

LArayTech NetSuite Tools is free and open-source software, licensed under the
**GNU General Public License v3.0 or later** (GPL-3.0-or-later). See [LICENSE](LICENSE).

You may use, study, share and modify it. If you distribute a modified version, it must
also be released under the GPL with its source code.

Copyright (C) 2026 [LArayTech](https://laraytech.com/tools/netsuite)

*NetSuite and SuiteQL are trademarks of Oracle. This project is not affiliated with or
endorsed by Oracle.*
