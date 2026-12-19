# SheetJS for Excel export

The extension otherwise has no dependencies and no build step, but Excel export uses SheetJS (Community Edition, Apache-2.0) rather than a hand-written .xlsx writer: maintaining our own ZIP-and-XML writer was not worth it. The file ships in `vendor/` with its version and source noted, because the Chrome Web Store forbids code loaded from another site, and it is loaded only in the tools' own pages, never inside NetSuite.

The Community Edition can't write frozen panes (that is a SheetJS Pro feature): its writer always writes a bare sheet view. So the export freezes the header row by opening the .xlsx SheetJS wrote with the zip reader SheetJS ships (`CFB`), adding the pane to the sheet XML, and zipping it again. The vendored file stays unmodified; the XML change is `freezeHeader` in `shared/excel.js`, tested with the other Excel cell type rules.

## Considered Options

- **Our own minimal .xlsx writer** (stored ZIP + CRC32, about 150 lines): keeps the no-dependency promise, but every Excel quirk (date serials, frozen panes, column types) becomes ours to maintain.
