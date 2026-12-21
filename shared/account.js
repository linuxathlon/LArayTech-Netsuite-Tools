// Which Account a NetSuite page belongs to, read from its hostname, shared by both tools.
// Plain module: no Chrome or NetSuite code, so it loads in extension pages and in Node tests.

// "1234567.app.netsuite.com" -> { id: "1234567", environment: "production" }
// "1234567-sb1.app.netsuite.com" -> { id: "1234567_SB1", environment: "sandbox" }
// "1234567-rp.app.netsuite.com" -> { id: "1234567_RP", environment: "release preview" }
// Any other hostname -> null
export function accountOf(hostname) {
  const match = hostname.match(/^([a-z0-9]+)(?:-(sb\d+|rp))?\.app\.netsuite\.com$/);
  if (!match) return null;
  const [, number, suffix] = match;
  if (!suffix) return { id: number.toUpperCase(), environment: "production" };
  return { id: `${number}_${suffix}`.toUpperCase(), environment: suffix === "rp" ? "release preview" : "sandbox" };
}

// What the header badge shows for an Account: its ID and Environment, in the Environment's colour.
const BADGES = {
  production: { name: "Production", colour: "red" },
  sandbox: { name: "Sandbox", colour: "green" },
  "release preview": { name: "Release Preview", colour: "amber" },
};

export function badgeOf(account) {
  const { name, colour } = BADGES[account.environment];
  return { text: `${account.id} · ${name}`, colour };
}

// The tab a locked tool sends its requests to: the most recently used tab of that Account,
// never another Account's. tabs are Chrome's, with url and lastAccessed. null when none is open.
export function tabOfAccount(tabs, accountId) {
  return tabs
    .filter((tab) => tab.url && accountOf(new URL(tab.url).hostname)?.id === accountId)
    .reduce((best, tab) => (!best || (tab.lastAccessed || 0) > (best.lastAccessed || 0) ? tab : best), null);
}

// Whether a tool that follows the active tab must load again: loadedId is the Account its tables came from
// ("" before the first load), account the active tab's. A tab that is not NetSuite (null) changes nothing.
export function accountChanged(loadedId, account) {
  return Boolean(account) && account.id !== loadedId;
}
