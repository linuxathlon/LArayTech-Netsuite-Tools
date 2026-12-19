// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// Excel cell types: which columns of an export are dates, numbers or text, before the rows go to SheetJS (ADR 0001).
// Plain module: no Chrome or NetSuite code, so it loads in extension pages and in Node tests.

// A Records Catalog field type -> "date", "number" or "text". Unknown types become text.
const CELL_TYPES = {
  DATE: "date", DATETIME: "date",
  INTEGER: "number", FLOAT: "number", CURRENCY: "number", CURRENCY_HIGH_PRECISION: "number", PERCENT: "number", KEY: "number",
};

export function cellTypeOf(fieldType) {
  return CELL_TYPES[fieldType] || "text";
}

// The Records Catalog type of each column a Design shows, named as its SQL names it (sql.js):
// alias_field in the Query Designer, the bare field ID in the SuiteQL Builder.
// typeOf(table, field) gives a field's type from the tool's catalog cache.
export function designFieldTypes(design, typeOf) {
  if (design.selected) {
    return Object.fromEntries(design.selected.map((key) => {
      const [alias, field] = key.split(".");
      return [field, typeOf(design.sources.find((s) => s.alias === alias)?.table, field)];
    }));
  }
  const tableOf = (alias) => design.nodes.find((n) => n.alias === alias)?.table;
  return Object.fromEntries(design.cols.filter((c) => c.show)
    .map((c) => [`${c.alias}_${c.field}`, typeOf(tableOf(c.alias), c.field)]));
}

// The cell type of each column of a run's rows. SuiteQL lowercases column names, so names match in any case.
// A column with no field type (SQL typed by hand) is guessed from its values: a number when every value
// arrived as a number, a date when every value reads as a date in dateFormat, otherwise text.
export function columnTypes(rows, fieldTypes, dateFormat) {
  const known = Object.fromEntries(Object.entries(fieldTypes).map(([name, type]) => [name.toLowerCase(), type]));
  const guess = (col) => {
    const values = rows.map((r) => r[col]).filter((v) => v !== null && v !== undefined);
    if (!values.length) return "text";
    if (values.every((v) => typeof v === "number")) return "number";
    if (values.every((v) => typeof v === "string" && typeof excelValue(v, "date", dateFormat) === "number")) return "date";
    return "text";
  };
  return Object.fromEntries(Object.keys(rows[0]).map((col) => [col, known[col] ? cellTypeOf(known[col]) : guess(col)]));
}

// A worksheet's XML with its first row frozen. SheetJS Community Edition can't write frozen panes and
// always writes this bare sheet view, so the export patches the XML in the file SheetJS wrote.
export function freezeHeader(sheetXml) {
  return sheetXml.replace('<sheetView workbookViewId="0"/>',
    '<sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView>');
}

const DAY = 86400000, EXCEL_EPOCH = Date.UTC(1899, 11, 30);
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const TOKENS = { DD: "D", MM: "M", MON: "M", MONTH: "M" };

// One SuiteQL value as Excel needs it for its cell type. Dates arrive as text in the person's
// date format preference (dateFormat, e.g. "M/D/YYYY") and become Excel date serials.
export function excelValue(value, cellType, dateFormat) {
  if (value === null || value === undefined) return null;
  if (cellType !== "date" || typeof value !== "string") return value;
  const parts = value.split(/[^0-9A-Za-z]+/);
  const tokens = dateFormat.toUpperCase().split(/[^A-Z]+/).map((t) => TOKENS[t] || t);
  const part = (token) => {
    const text = (parts[tokens.indexOf(token)] || "").toLowerCase();
    return /^\d+$/.test(text) ? Number(text) : MONTHS.findIndex((m) => text === m || text === m.slice(0, 3)) + 1;
  };
  const [y, m, d] = [part("YYYY"), part("M"), part("D")];
  const date = new Date(Date.UTC(y, m - 1, d));
  // 2/30 or month 21 would roll over into another date: such a value isn't a date in this format
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return value;
  return (date - EXCEL_EPOCH) / DAY;
}
