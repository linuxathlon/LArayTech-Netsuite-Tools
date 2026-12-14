// Criteria parser: turns what a person types as a criterion into a SQL condition.
// Plain module: no Chrome or NetSuite code, so it loads in extension pages and in Node tests.

// A value as SQL: a plain number as is, YYYY-MM-DD as a date, anything else quoted.
export function sqlValue(value) {
  if (/^-?\d+(\.\d+)?$/.test(value)) return value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `TO_DATE('${value}', 'YYYY-MM-DD')`;
  return `'${value.replace(/'/g, "''")}'`;
}

// Criteria that start with an operator are used as typed; otherwise the column must equal the value.
export function criteriaSql(column, text) {
  text = text.trim();
  if (!text) return "";
  if (/^(=|!=|<>|<|>|LIKE\b|NOT\b|IN\b|IS\b|BETWEEN\b)/i.test(text)) return `${column} ${text}`;
  return `${column} = ${sqlValue(text)}`;
}
