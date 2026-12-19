// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// Writes a run's rows as an .xlsx file with SheetJS (ADR 0001) and downloads it.
// Only the tools' own pages import this, so SheetJS never loads inside NetSuite.
// What each column is and how each value converts live in excel.js; this only builds the file.
import * as XLSX from "../vendor/xlsx.mjs";
import { columnTypes, excelValue, freezeHeader } from "./excel.js";

// SheetJS writes Excel's built-in short date (format 14) for this pattern: Excel shows it in the person's own date style.
const SHORT_DATE = XLSX.SSF.get_table()[14];
const SHEET = "/xl/worksheets/sheet1.xml";

// rows: the rows on screen. fieldTypes: the Records Catalog type of each column the Design names ({} for SQL
// typed by hand). dateFormat: the person's NetSuite date format, which SuiteQL writes dates in.
export function xlsxBytes(rows, fieldTypes, dateFormat) {
  const cols = Object.keys(rows[0]);
  const types = columnTypes(rows, fieldTypes, dateFormat);
  const ws = XLSX.utils.aoa_to_sheet([cols, ...rows.map((r) => cols.map((c) => excelValue(r[c], types[c], dateFormat)))]);
  cols.forEach((c, i) => {
    if (types[c] !== "date") return;
    for (let r = 1; r <= rows.length; r++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c: i })];
      if (cell?.t === "n") cell.z = SHORT_DATE;   // a date that couldn't be read stays text
    }
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Results");
  // SheetJS Community Edition can't freeze panes: open the file it wrote and freeze the header row
  const zip = XLSX.CFB.read(new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })), { type: "array" });
  const sheet = XLSX.CFB.find(zip, SHEET);
  sheet.content = new TextEncoder().encode(freezeHeader(new TextDecoder().decode(sheet.content)));
  return XLSX.CFB.write(zip, { fileType: "zip", type: "array" });
}

// Downloads the rows as name.xlsx.
export function downloadXlsx(rows, fieldTypes, dateFormat, name) {
  const blob = new Blob([xlsxBytes(rows, fieldTypes, dateFormat)],
    { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${name}.xlsx` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
