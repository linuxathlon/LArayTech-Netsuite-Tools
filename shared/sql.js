// SQL generation: turns a query (tables, joins, columns) into SuiteQL.
// Both tools convert their Design into this shape. Plain module: no Chrome or NetSuite code.
// It never adds a row limit: the Limit is applied when the query runs, not in its SQL.
import { criteriaSql, sqlValue } from "./criteria.js";

export function generateSql({ tables, joins, columns }) {
  const [first, ...rest] = tables;
  const col = (c) => `${c.alias}.${c.field}`;
  const done = new Set([first.alias]), joined = [];
  // walk the links out from the first table, until no more tables can be reached
  for (let progress = true; progress;) {
    progress = false;
    for (const t of rest) {
      if (done.has(t.alias)) continue;
      const links = joins.filter((j) => (j.a.alias === t.alias && done.has(j.b.alias)) || (j.b.alias === t.alias && done.has(j.a.alias)));
      if (!links.length) continue;
      joined.push(`\n${links[0].type} JOIN ${t.table} ${t.alias} ON ` + links.map((j) => `${col(j.a)} = ${col(j.b)}`).join(" AND "));
      done.add(t.alias); progress = true;
    }
  }
  const notJoined = rest.filter((t) => !done.has(t.alias)).map((t) => t.label);
  const used = columns.filter((c) => done.has(c.alias));
  const shown = used.filter((c) => c.show).map((c) => col(c) + (c.as ? ` AS ${c.as}` : ""));
  const where = used.map((c) => criteriaSql(col(c), c.criteria || "")).filter(Boolean);
  const sort = used.filter((c) => c.sort).map((c) => `${col(c)} ${c.sort}`);
  const select = shown.length ? shown.join(",\n       ") : `${first.alias}.*`;
  const sql = `SELECT ${select}\nFROM ${first.table} ${first.alias}` + joined.join("") +
    (where.length ? `\nWHERE ${where.join("\n  AND ")}` : "") +
    (sort.length ? `\nORDER BY ${sort.join(", ")}` : "");
  return { sql, notJoined };
}

// The SQL a Query Designer Design gives, exactly as the Designer shows it: each column is named alias_field.
export function designSql({ nodes, edges, cols }) {
  const { sql, notJoined } = generateSql({
    tables: nodes,
    joins: edges,
    columns: cols.map((c) => ({ ...c, criteria: c.crit, as: `${c.alias}_${c.field}` })),
  });
  return (notJoined.length ? `-- Not joined (left out): ${notJoined.join(", ")}\n` : "") + sql;
}

// The SQL a SuiteQL Builder Design gives, exactly as the Builder shows it.
// sources: the table first, then its joins (all LEFT); selected: "alias.field" keys;
// filters: hidden columns whose criteria start with the chosen operator.
export function builderSql({ sources, selected, filters }) {
  const fieldOf = (key) => { const [alias, field] = key.split("."); return { alias, field }; };
  const { sql } = generateSql({
    tables: sources,
    joins: sources.slice(1).map((s) => ({ ...s.link, type: "LEFT" })),
    columns: [
      ...selected.map((k) => ({ ...fieldOf(k), show: true })),
      ...filters.map((f) => ({ ...fieldOf(f.field), show: false, criteria: f.op.startsWith("IS") ? f.op : `${f.op} ${sqlValue(f.value)}` })),
    ],
  });
  return sql;
}
