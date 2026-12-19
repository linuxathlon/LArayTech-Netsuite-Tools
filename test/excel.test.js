import { test } from "node:test";
import assert from "node:assert/strict";
import { cellTypeOf, excelValue, designFieldTypes, columnTypes, freezeHeader } from "../shared/excel.js";

// SheetJS Community Edition can't freeze panes: it always writes this sheet view, which the export then patches.
test("the header row is frozen in the sheet XML SheetJS writes", () => {
  const xml = '<worksheet><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetData/></worksheet>';
  assert.equal(freezeHeader(xml),
    '<worksheet><sheetViews><sheetView workbookViewId="0">' +
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
    '</sheetView></sheetViews><sheetData/></worksheet>');
});

// Records Catalog field types of the tables these tests use, as the tools cache them.
const CATALOG = {
  transaction: { tranDate: "DATE", tranId: "STRING", foreignTotal: "CURRENCY" },
  transactionLine: { quantity: "FLOAT", memo: "STRING" },
};
const typeOf = (table, field) => CATALOG[table]?.[field];

// SuiteQL lowercases every column name: a Query Designer column t_tranDate comes back as t_trandate.
test("a Query Designer run's columns take the types of the fields they show", () => {
  const design = {
    nodes: [{ alias: "t", table: "transaction" }, { alias: "tl", table: "transactionLine" }],
    edges: [],
    cols: [
      { alias: "t", field: "tranDate", show: true },
      { alias: "t", field: "tranId", show: true },
      { alias: "tl", field: "quantity", show: true },
      { alias: "t", field: "foreignTotal", show: false, crit: "> 0" },
    ],
  };
  const rows = [{ t_trandate: "9/21/2020", t_tranid: "3828699", tl_quantity: -1 }];
  assert.deepEqual(columnTypes(rows, designFieldTypes(design, typeOf)),
    { t_trandate: "date", t_tranid: "text", tl_quantity: "number" });
});

// The SuiteQL Builder selects alias.field with no AS, so a column comes back as the bare field ID.
test("a SuiteQL Builder run's columns take the types of the fields selected", () => {
  const design = {
    tool: "SuiteQL Builder",
    sources: [{ alias: "t", table: "transaction", link: null },
      { alias: "tl", table: "transactionLine", link: { a: { alias: "tl", field: "transaction" }, b: { alias: "t", field: "id" } } }],
    selected: ["t.tranDate", "t.foreignTotal", "tl.memo"],
    filters: [],
  };
  const rows = [{ trandate: "9/21/2020", foreigntotal: -222.45, memo: "Returned" }];
  assert.deepEqual(columnTypes(rows, designFieldTypes(design, typeOf)),
    { trandate: "date", foreigntotal: "number", memo: "text" });
});

// SQL typed by hand, a Ready-made query, or a Design's SQL edited before the run: no field types to go on.
test("a column with no field type is guessed from its values", () => {
  const rows = [
    { trandate: "9/21/2020", netamount: -222.45, tranid: "3828699", posting: "T", rate: null },
    { trandate: null, netamount: 10, tranid: "3845334", posting: "F", rate: null },
    { trandate: "12/23/2020", netamount: null, tranid: "INV-77", posting: "T", rate: null },
  ];
  assert.deepEqual(columnTypes(rows, {}, "M/D/YYYY"),
    { trandate: "date", netamount: "number", tranid: "text", posting: "text", rate: "text" });
});

test("a column with a field type is never guessed", () => {
  const rows = [{ t_tranid: 3828699 }];
  assert.deepEqual(columnTypes(rows, { t_tranId: "STRING" }, "M/D/YYYY"), { t_tranid: "text" });
});

// SuiteQL returns dates as text in the person's date format preference; an export needs Excel's date serials.
// Expected serials are days since 1899-12-30, worked out outside this code.
test("a date in M/D/YYYY becomes its Excel date serial", () => {
  assert.equal(excelValue("9/21/2020", "date", "M/D/YYYY"), 44095);
  assert.equal(excelValue("12/23/2020", "date", "M/D/YYYY"), 44188);
});

test("a day-first date is read in the person's order, with one- or two-digit parts", () => {
  assert.equal(excelValue("21.09.2020", "date", "DD.MM.YYYY"), 44095);
  assert.equal(excelValue("21/9/2020", "date", "D/M/YYYY"), 44095);
  assert.equal(excelValue("2020-09-21", "date", "YYYY-MM-DD"), 44095);
});

test("a date with an English month name or abbreviation is read too", () => {
  assert.equal(excelValue("21-Sep-2020", "date", "DD-Mon-YYYY"), 44095);
  assert.equal(excelValue("21 September, 2020", "date", "D MONTH, YYYY"), 44095);
  assert.equal(excelValue("23-DECEMBER-2020", "date", "DD-MONTH-YYYY"), 44188);
});

test("a date that can't be read in the person's format stays as the text it was", () => {
  assert.equal(excelValue("21-Septembre-2020", "date", "DD-MONTH-YYYY"), "21-Septembre-2020");
  assert.equal(excelValue("21/9/2020", "date", "M/D/YYYY"), "21/9/2020");   // there is no month 21
  assert.equal(excelValue("2/30/2021", "date", "M/D/YYYY"), "2/30/2021");   // nor a 30 February
  assert.equal(excelValue("soon", "date", "M/D/YYYY"), "soon");
});

test("an empty value stays empty, whatever the cell type", () => {
  for (const type of ["date", "number", "text"]) assert.equal(excelValue(null, type, "M/D/YYYY"), null, type);
});

// Values as a sandbox's SuiteQL returned them: amounts and IDs as numbers, document numbers and T/F as text.
test("numbers stay numbers and text stays text, even text that looks like a number", () => {
  assert.equal(excelValue(-222.45, "number", "M/D/YYYY"), -222.45);
  assert.equal(excelValue("3828699", "text", "M/D/YYYY"), "3828699");
  assert.equal(excelValue("T", "text", "M/D/YYYY"), "T");
});

// The Records Catalog's field types, as a sandbox Account listed them (transaction, transactionLine,
// customer, item, account, employee, inventoryNumber).
test("DATE and DATETIME fields are Excel dates", () => {
  assert.equal(cellTypeOf("DATE"), "date");
  assert.equal(cellTypeOf("DATETIME"), "date");
});

test("INTEGER, FLOAT, CURRENCY, CURRENCY_HIGH_PRECISION, PERCENT and KEY fields are Excel numbers", () => {
  for (const type of ["INTEGER", "FLOAT", "CURRENCY", "CURRENCY_HIGH_PRECISION", "PERCENT", "KEY"]) {
    assert.equal(cellTypeOf(type), "number", type);
  }
});

test("STRING, CLOBTEXT and BOOLEAN fields stay text", () => {
  for (const type of ["STRING", "CLOBTEXT", "BOOLEAN"]) assert.equal(cellTypeOf(type), "text", type);
});

test("a field type the Records Catalog doesn't name, or no type at all, becomes text", () => {
  assert.equal(cellTypeOf("SOMETHING_NEW"), "text");
  assert.equal(cellTypeOf(""), "text");
  assert.equal(cellTypeOf(undefined), "text");
});
