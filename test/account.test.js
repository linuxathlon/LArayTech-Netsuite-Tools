import { test } from "node:test";
import assert from "node:assert/strict";
import { accountOf, accountChanged, badgeOf, tabOfAccount } from "../shared/account.js";

test("a production hostname gives the Account ID and production", () => {
  assert.deepEqual(accountOf("1234567.app.netsuite.com"), { id: "1234567", environment: "production" });
});

test("a sandbox hostname gives the sandbox's Account ID, as NetSuite writes it, and sandbox", () => {
  assert.deepEqual(accountOf("1234567-sb1.app.netsuite.com"), { id: "1234567_SB1", environment: "sandbox" });
  assert.deepEqual(accountOf("1234567-sb2.app.netsuite.com"), { id: "1234567_SB2", environment: "sandbox" });
});

test("a release preview hostname gives its Account ID and release preview", () => {
  assert.deepEqual(accountOf("1234567-rp.app.netsuite.com"), { id: "1234567_RP", environment: "release preview" });
});

test("an Account ID with letters is written in capitals, as NetSuite writes it", () => {
  assert.deepEqual(accountOf("tstdrv1234567.app.netsuite.com"), { id: "TSTDRV1234567", environment: "production" });
  assert.deepEqual(accountOf("tstdrv1234567-sb1.app.netsuite.com"), { id: "TSTDRV1234567_SB1", environment: "sandbox" });
});

test("a hostname that is not a NetSuite Account gives no Account", () => {
  for (const host of ["", "localhost", "www.google.com", "system.netsuite.com", "app.netsuite.com",
    "1234567.app.netsuite.com.example.com", "1234567.suitetalk.api.netsuite.com"]) {
    assert.equal(accountOf(host), null, host);
  }
});

test("a production Account's badge is red and names the Account and its Environment", () => {
  assert.deepEqual(badgeOf(accountOf("1234567.app.netsuite.com")), { text: "1234567 · Production", colour: "red" });
});

test("a sandbox's badge is green and a release preview's is amber", () => {
  assert.deepEqual(badgeOf(accountOf("1234567-sb2.app.netsuite.com")), { text: "1234567_SB2 · Sandbox", colour: "green" });
  assert.deepEqual(badgeOf(accountOf("1234567-rp.app.netsuite.com")), { text: "1234567_RP · Release Preview", colour: "amber" });
});

test("queries go to a tab of the locked Account, even when another Account's tab was used more recently", () => {
  const tabs = [
    { id: 1, url: "https://1234567-sb1.app.netsuite.com/app/center/card.nl", lastAccessed: 100 },
    { id: 2, url: "https://1234567.app.netsuite.com/app/center/card.nl", lastAccessed: 200 },
  ];
  assert.equal(tabOfAccount(tabs, "1234567_SB1").id, 1);
});

test("with several tabs of the locked Account open, queries go to the one used most recently", () => {
  const tabs = [
    { id: 1, url: "https://1234567-sb1.app.netsuite.com/app/center/card.nl", lastAccessed: 100 },
    { id: 2, url: "https://1234567-sb1.app.netsuite.com/app/common/search/searchresults.nl", lastAccessed: 300 },
    { id: 3, url: "https://1234567.app.netsuite.com/app/center/card.nl", lastAccessed: 400 },
  ];
  assert.equal(tabOfAccount(tabs, "1234567_SB1").id, 2);
});

test("with no tab of the locked Account open, there is no tab to run in", () => {
  const tabs = [
    { id: 1, url: "https://1234567.app.netsuite.com/app/center/card.nl", lastAccessed: 100 },
    { id: 2, url: "https://1234567-sb2.app.netsuite.com/app/center/card.nl", lastAccessed: 200 },
    { id: 3, url: "chrome://newtab/", lastAccessed: 300 },
    { id: 4, lastAccessed: 400 },
  ];
  assert.equal(tabOfAccount(tabs, "1234567_SB1"), null);
  assert.equal(tabOfAccount([], "1234567_SB1"), null);
});

test("moving to another Account's tab is a change of Account; another tab of the same Account is not", () => {
  const sandbox = accountOf("1234567-sb1.app.netsuite.com"), production = accountOf("1234567.app.netsuite.com");
  assert.equal(accountChanged("1234567_SB1", production), true);
  assert.equal(accountChanged("1234567_SB1", sandbox), false);
});

test("a tab that is not NetSuite changes nothing; the first NetSuite tab after it does", () => {
  assert.equal(accountChanged("1234567_SB1", null), false);
  assert.equal(accountChanged("", null), false);
  assert.equal(accountChanged("", accountOf("1234567.app.netsuite.com")), true);
});
