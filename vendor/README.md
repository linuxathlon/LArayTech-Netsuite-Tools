# Vendored code

Third-party files shipped inside the extension, unmodified. The Chrome Web Store forbids code loaded from another site, so they live here (ADR 0001).

## SheetJS Community Edition

- **File:** `xlsx.mjs` (the ES module build), licence in `xlsx.LICENSE`
- **Version:** 0.20.3
- **Source:** https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs
- **Licence:** Apache-2.0
- **SHA-256:** `1a0fb062ee9781b13f6687371b202aaefc53b6ce55b530c027e01f9c087b77db`
- **Used by:** `shared/excel-file.js`, imported only by the tools' own pages (`sidepanel.js`, `builder.js`), never by the scripts that run inside NetSuite (`page.js`, `content.js`).

The Community Edition can't write frozen panes, so the export freezes the header row by patching the sheet XML in the file SheetJS wrote (`freezeHeader` in `shared/excel.js`).

To upgrade: download the new version's `xlsx.mjs` and `LICENSE` from `https://cdn.sheetjs.com/xlsx-<version>/package/`, update the version and SHA-256 here, run `node --test`, and open an export in Excel to check the header row is still frozen.
