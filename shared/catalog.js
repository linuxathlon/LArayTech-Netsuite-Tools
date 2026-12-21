// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// An Account's tables, fields and joins, from NetSuite's Records Catalog or from the cache.
// Plain module: the NetSuite tab and Chrome's storage are passed in.
import { accountOf } from "./account.js";

// connect() -> { host, request(action, payload) }, bound to one NetSuite tab.
// storage: an area of chrome.storage.
// Each call connects once, and reads, asks and saves under that tab's Account, even when the person
// moves to another Account's tab before NetSuite answers. The answer says which Account it belongs to.
export function recordsCatalog({ connect, storage }) {
  async function cached(name, ask, force = false) {
    const { host, request } = await connect();
    const key = `${host}:${name}`;   // the Query Designer reads the same keys
    let value = force ? null : (await storage.get(key))[key];
    if (!value) {
      value = await ask(request);
      await storage.set({ [key]: value });
    }
    return { account: accountOf(host), value };
  }

  return {
    async tables({ force } = {}) {
      const { account, value } = await cached("tables", async (request) => {
        const data = await request("getRecordTypes", { structureType: "FLAT" });
        const list = Array.isArray(data) ? data : (data.recordTypes || data.items || []);
        return list
          .map((t) => ({ id: t.id || t.scriptId, label: t.label || t.name || t.id }))
          .filter((t) => t.id)
          .sort((a, b) => a.label.localeCompare(b.label));
      }, force);
      return { account, tables: value };
    },

    async detail(tableId) {
      // detail2: older caches saved joins without their field pair
      const { account, value } = await cached(`detail2:${tableId}`, async (request) => {
        const data = await request("getRecordTypeDetail", { scriptId: tableId, detailType: "SS_ANAL" });
        const fields = (data.fields || [])
          .filter((f) => f.isColumn !== false)
          .map((f) => ({ id: f.id, label: f.label || f.id, type: f.dataType || f.type || "" }))
          .sort((a, b) => a.label.localeCompare(b.label));
        const joins = (data.joins || []).map((j) => {
          const target = j.sourceTargetType || {};
          return {
            label: j.label || target.label || target.id,
            target: target.id,
            targetLabel: target.label || target.id,
            cardinality: j.cardinality || "",
            pair: findPair(j),   // e.g. "transaction.entity = customer.id"
          };
        }).filter((j) => j.target);
        return { fields, joins };
      });
      return { account, detail: value };
    },
  };
}

// The Records Catalog doesn't always put the pair ("transactionLine.transaction = transaction.id")
// in the same place, so look for it anywhere in the join entry.
export const PAIR_RE = /^\s*(\w+)\.(\w+)\s*=\s*(\w+)\.(\w+)\s*$/;
function findPair(obj, depth = 0) {
  if (typeof obj === "string") return PAIR_RE.test(obj) ? obj.trim() : "";
  if (!obj || typeof obj !== "object" || depth > 5) return "";
  for (const v of Object.values(obj)) { const p = findPair(v, depth + 1); if (p) return p; }
  return "";
}
