// Today's Limit, kept as it was until the paged-fetching ticket replaces it:
// a ROWNUM condition, wrapped around the query when it is sorted so the limit applies after sorting.
// SQL generation never adds a limit itself; only the tools call this, on the SQL they run.
export function withRownumLimit(sql, limit) {
  if (!(limit > 0)) return sql;
  if (/\nORDER BY /.test(sql)) return `SELECT * FROM (\n${sql}\n) WHERE ROWNUM <= ${limit}`;
  return sql + (/\nWHERE /.test(sql) ? `\n  AND ROWNUM <= ${limit}` : `\nWHERE ROWNUM <= ${limit}`);
}
