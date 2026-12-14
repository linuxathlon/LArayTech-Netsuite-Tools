import { test } from "node:test";
import assert from "node:assert/strict";
import { criteriaSql } from "../shared/criteria.js";

test("criteria that start with an operator keep the operator text as typed", () => {
  assert.equal(criteriaSql("t.amount", "> 1000"), "t.amount > 1000");
  assert.equal(criteriaSql("c.email", "like '%@laraytech.com'"), "c.email like '%@laraytech.com'");
  assert.equal(criteriaSql("t.memo", "IS NULL"), "t.memo IS NULL");
});

test("a word that merely starts like an operator is a value, not an operator", () => {
  assert.equal(criteriaSql("c.country", "India"), "c.country = 'India'");
  assert.equal(criteriaSql("c.name", "Island Co"), "c.name = 'Island Co'");
});

test("a plain number is compared with =", () => {
  assert.equal(criteriaSql("t.id", "42"), "t.id = 42");
  assert.equal(criteriaSql("t.amount", "-12.5"), "t.amount = -12.5");
});

test("a YYYY-MM-DD date is compared as a date", () => {
  assert.equal(criteriaSql("t.trandate", "2026-03-31"), "t.trandate = TO_DATE('2026-03-31', 'YYYY-MM-DD')");
});

test("any other text is compared as a quoted string, with single quotes doubled", () => {
  assert.equal(criteriaSql("c.companyname", "O'Brien & Sons"), "c.companyname = 'O''Brien & Sons'");
});

test("blank criteria give no condition, and spaces around criteria are ignored", () => {
  assert.equal(criteriaSql("t.id", "   "), "");
  assert.equal(criteriaSql("t.id", "  42 "), "t.id = 42");
});
