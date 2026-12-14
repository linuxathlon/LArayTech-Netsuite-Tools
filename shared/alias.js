// Alias rule: the short lowercase name a query gives one table, shared by both tools.
// Plain module: no Chrome or NetSuite code, so it loads in extension pages and in Node tests.

// "TransactionAccountingLine" -> ["transaction", "accounting", "line"]
const words = (text) => text.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// Aliases that would read as SQL
const SQL_WORDS = new Set(["on", "or", "in", "as", "by", "to", "is", "and", "not", "for", "all", "any", "asc"]);

export function newAlias(tableId, label, used) {
  let parts = words(tableId);
  // customrecord_lt_project_task -> project task: the first word after customrecord_ is the company's prefix
  if (/^customrecord_/i.test(tableId)) {
    parts = parts.slice(1);
    if (parts.length > 1) parts = parts.slice(1);
  }
  if (parts.length === 1 && label && words(label).length > 1) parts = words(label);
  // initials, or more letters from each word while they spell an SQL word
  let base;
  for (let n = 1; ; n++) {
    base = parts.map((w) => w.slice(0, n)).join("");
    if (!SQL_WORDS.has(base) || parts.every((w) => w.length <= n)) break;
  }
  if (!used.includes(base)) return base;
  let n = 2;
  while (used.includes(base + n)) n++;
  return base + n;
}

// Renames one table's Alias in a Query Designer Design ({nodes, edges, cols}).
// Returns { design } with the new Design, or { error } when the new Alias can't be used.
export function renameAlias(design, from, to) {
  to = to.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_]*$/.test(to) || SQL_WORDS.has(to)) return { error: `"${to}" is not a valid Alias: use letters, digits and _, starting with a letter, and not an SQL word.` };
  if (design.nodes.some((n) => n.alias === to)) return { error: `The Alias ${to} is already in use.` };
  const swap = (alias) => (alias === from ? to : alias);
  return {
    design: {
      ...design,
      nodes: design.nodes.map((n) => ({ ...n, alias: swap(n.alias) })),
      edges: design.edges.map((e) => ({ ...e, a: { ...e.a, alias: swap(e.a.alias) }, b: { ...e.b, alias: swap(e.b.alias) },
        ...(e.pending ? { pending: swap(e.pending) } : {}) })),
      cols: design.cols.map((c) => ({ ...c, alias: swap(c.alias) })),
    },
  };
}
