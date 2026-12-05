# LAray Tech SuiteQL Builder (Chrome extension, starter)

Click a table, tick fields, add filters, and the SuiteQL writes itself. Runs inside
your logged-in NetSuite session, so no OAuth or integration record is needed.

## Install (developer mode)
1. Unzip this folder.
2. Open `chrome://extensions`, turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this folder.
4. Open any NetSuite page (e.g. the home dashboard), then click the extension icon.
   The builder opens in Chrome's side panel.

## How it works
- `sidepanel.html/js`: the builder UI (tables, fields, filters, live SQL, results).
- `content.js`: relays messages between the side panel and the NetSuite page.
- `page.js`: runs in NetSuite's own page and calls `N/query.runSuiteQL` with the
  user's session and permissions.
- Tables, fields (with data types) and joins come from NetSuite's **Records Catalog**
  endpoint (`/app/recordscatalog/rcendpoint.nl`, actions `getRecordTypes` and
  `getRecordTypeDetail` with `detailType: "SS_ANAL"`), the same API behind
  Setup > Records Catalog. The role needs the **Records Catalog** permission.
- This endpoint is undocumented, so NetSuite could change it. Results are cached per
  account in `chrome.storage.local`; the ↻ button reloads them.
- Click **+ join** to add a related table; its fields then appear in the field list
  (switch between tables with the chips under Joins).

## Query Designer (Access-style)
Click **Open Designer** in the side panel to open a full tab:
- **Add tables** from the search box. Relationships from the Records Catalog are
  drawn automatically as lines between the matching fields.
- **＋** on a table lists its related tables; picking one adds it already joined.
- **Drag a field's ●** onto a field in another table to create a join by hand.
- **Click a join label** to cycle LEFT → INNER → RIGHT; **×** removes it.
- **Tick fields** to add them to the design grid (Sort, Show, Criteria such as
  `> 1000`, `= 'Open'`, `LIKE '%acme%'`, or just a value).
- **Save / Open** named queries; the current design is restored automatically.
- NetSuite must be open in another tab (any page); queries run there.

## Next steps
- Saved queries and templates (AR aging, open POs, RNV).
- Free vs. premium features, checked against your licensing API.

## Notes
- Queries run with the user's NetSuite role, so they can only see what they're allowed to.
- Results are capped by the Limit box; very large queries can be slow in the browser.
