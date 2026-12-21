import { test } from "node:test";
import assert from "node:assert/strict";
import { recordsCatalog } from "../shared/catalog.js";

const SANDBOX = "1234567-sb1.app.netsuite.com", PRODUCTION = "1234567.app.netsuite.com";

// The browser as the catalog sees it: an active tab that can change, what each Account's Records Catalog
// answers, and Chrome's storage. asked lists the requests that reached NetSuite.
function browser(answers) {
  const stored = {}, asked = [];
  const b = {
    active: SANDBOX, stored, asked,
    connect: async () => {
      const host = b.active;
      return {
        host,
        request: async (action, payload) => {
          asked.push(`${host} ${payload.scriptId || action}`);
          return answers[host][payload.scriptId || "tables"];
        },
      };
    },
    storage: {
      get: async (key) => (key in stored ? { [key]: structuredClone(stored[key]) } : {}),
      set: async (values) => { Object.assign(stored, structuredClone(values)); },
    },
  };
  return b;
}

test("an Account's tables are listed by label, and come from its cache the second time", async () => {
  const b = browser({ [SANDBOX]: { tables: [{ id: "transaction", label: "Transaction" }, { id: "customer", label: "Customer" }] } });
  const catalog = recordsCatalog(b);
  const expected = [{ id: "customer", label: "Customer" }, { id: "transaction", label: "Transaction" }];

  const first = await catalog.tables();
  assert.equal(first.account.id, "1234567_SB1");
  assert.deepEqual(first.tables, expected);
  assert.deepEqual((await catalog.tables()).tables, expected);
  assert.equal(b.asked.length, 1);
});

test("reloading the tables asks NetSuite again and keeps the new list", async () => {
  const answers = { [SANDBOX]: { tables: [{ id: "customer", label: "Customer" }] } };
  const b = browser(answers);
  const catalog = recordsCatalog(b);
  await catalog.tables();

  answers[SANDBOX].tables = [{ id: "customer", label: "Customer" }, { id: "customrecord_new", label: "New record" }];
  const withNew = [{ id: "customer", label: "Customer" }, { id: "customrecord_new", label: "New record" }];
  assert.deepEqual((await catalog.tables({ force: true })).tables, withNew);
  assert.deepEqual((await catalog.tables()).tables, withNew);
});

test("a table's fields and joins are listed by label, with the pair of fields each join links on", async () => {
  const b = browser({ [SANDBOX]: { transaction: {
    fields: [
      { id: "tranid", label: "Document Number", dataType: "STRING" },
      { id: "entity", label: "Customer", dataType: "KEY" },
      { id: "notacolumn", label: "Hidden", isColumn: false },
    ],
    joins: [{ label: "Customer", cardinality: "N:1", sourceTargetType: { id: "customer", label: "Customer" },
      joinPairs: [{ label: "transaction.entity = customer.id" }] }],
  } } });
  const catalog = recordsCatalog(b);
  const expected = {
    fields: [{ id: "entity", label: "Customer", type: "KEY" }, { id: "tranid", label: "Document Number", type: "STRING" }],
    joins: [{ label: "Customer", target: "customer", targetLabel: "Customer", cardinality: "N:1", pair: "transaction.entity = customer.id" }],
  };

  const first = await catalog.detail("transaction");
  assert.equal(first.account.id, "1234567_SB1");
  assert.deepEqual(first.detail, expected);
  assert.deepEqual((await catalog.detail("transaction")).detail, expected);
  assert.equal(b.asked.length, 1);
});

const oneField = (id) => ({ fields: [{ id, label: id, dataType: "STRING" }], joins: [] });

test("switching to another Account's tab before NetSuite answers never saves one Account's fields under the other", async () => {
  const b = browser({
    [SANDBOX]: { customrecord_job: oneField("custrecord_sandbox") },
    [PRODUCTION]: { customrecord_job: oneField("custrecord_production") },
  });
  const catalog = recordsCatalog({
    ...b,
    connect: async () => {
      const { host, request } = await b.connect();
      return { host, request: async (...args) => { const data = await request(...args); b.active = PRODUCTION; return data; } };
    },
  });

  const asked = await catalog.detail("customrecord_job");   // asked in sandbox; the person then moves to production
  assert.equal(asked.account.id, "1234567_SB1");
  const now = await catalog.detail("customrecord_job");
  assert.equal(now.account.id, "1234567");
  assert.deepEqual(now.detail.fields.map((f) => f.id), ["custrecord_production"]);
  b.active = SANDBOX;
  const back = await catalog.detail("customrecord_job");
  assert.deepEqual(back.detail.fields.map((f) => f.id), ["custrecord_sandbox"]);
});

test("each Account's tables come from its own cache", async () => {
  const b = browser({
    [SANDBOX]: { tables: [{ id: "customrecord_sandbox", label: "Sandbox only" }] },
    [PRODUCTION]: { tables: [{ id: "customrecord_production", label: "Production only" }] },
  });
  const catalog = recordsCatalog(b);
  const seen = [];
  for (const host of [SANDBOX, PRODUCTION, SANDBOX, PRODUCTION]) {
    b.active = host;
    const { account, tables } = await catalog.tables();
    seen.push(`${account.id} ${tables[0].id}`);
  }
  assert.deepEqual(seen, ["1234567_SB1 customrecord_sandbox", "1234567 customrecord_production",
    "1234567_SB1 customrecord_sandbox", "1234567 customrecord_production"]);
  assert.equal(b.asked.length, 2);
});
