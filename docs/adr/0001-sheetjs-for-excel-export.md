# SheetJS for Excel export

The extension otherwise has no dependencies and no build step, but Excel export uses SheetJS (Community Edition, Apache-2.0) rather than a hand-written .xlsx writer: maintaining our own ZIP-and-XML writer was not worth it. The file ships in `vendor/` with its version and source noted, because the Chrome Web Store forbids code loaded from another site, and it is loaded only in the tools' own pages, never inside NetSuite.

## Considered Options

- **Our own minimal .xlsx writer** (stored ZIP + CRC32, about 150 lines): keeps the no-dependency promise, but every Excel quirk (date serials, frozen panes, column types) becomes ours to maintain.
