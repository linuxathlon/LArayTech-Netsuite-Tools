# ROWNUM windows for every run

Every run goes through `runSuiteQL` with the query wrapped in a `ROWNUM` window, 5,000 rows at a time, until the Limit is reached: `SELECT * FROM (SELECT ROWNUM AS lrt_rn, q.* FROM (<query>) q WHERE ROWNUM <= <to>) WHERE lrt_rn >= <from>`. The tools never use `runSuiteQLPaged`. The wrapper exists only in the run: the SQL box, the **Query Library** and every copy show the query exactly as written, so the **Limit** never changes the SQL a person sees or saves.

We timed both methods in a sandbox **Account** (ticket #6), and neither works on every table. `runSuiteQLPaged` fails or crawls on `transactionLine`, `ROWNUM` is slow on `transaction`; filtered queries split the same way. `ROWNUM` has the smaller worst case on realistic filtered queries (13 s against 51 s), goes past 5,000 rows in windows of about 3 s each, and has no count to get wrong. Unfiltered runs on the very large tables fail with either method, so they get a warning before they run (#22) instead of a different method.

The cost: there is no total row count, so a run's progress shows rows fetched, not rows fetched out of a total.

## Timings

Sandbox, from the browser console, December 2026. Times are for one call; "failed" is NetSuite's "invalid response" after about 2 minutes.

| Query | `ROWNUM` | `runSuiteQLPaged` (first page) |
|---|---|---|
| `SELECT * FROM transactionLine`, 100 rows, 3 runs | 0.6 – 4.2 s | failed, 3 of 3 (page size 1,000 and 100) |
| `SELECT * FROM transaction`, 100 rows, 3 runs | 86 – 120 s, 1 of 3 failed | 6.3 – 10.8 s |
| `transaction`, 90 days, 100 rows, 2 runs | 12.0 – 12.9 s | 2.1 – 2.4 s |
| `transactionLine` joined to `transaction`, 90 days, 100 rows, 2 runs | 0.55 – 0.6 s | 45.8 – 50.6 s |
| `SELECT * FROM transactionLine`, windows of 5,000 up to 15,000 rows | 2.8 – 3.5 s per window, no row repeated | not measured |
| `SELECT * FROM transaction`, first window of 5,000 rows | failed | not measured |

Running either method first made no difference. `runSuiteQLPaged`'s count stopped at exactly 1,000 pages (1,000,000 rows with pages of 1,000, 100,000 with pages of 100) on both tables, so it is not the real total for large tables.

## Considered Options

- **`runSuiteQLPaged` only, no `ROWNUM`** (what spec #1 first planned): the SQL run is the SQL written, and there is a progress total. Rejected: a 100-row preview of `transactionLine` failed every time, whatever the page size, and the total stops at 1,000 pages.
- **`ROWNUM` as a hidden fallback for Limits up to 1,000, `runSuiteQLPaged` beyond**: keeps previews fast on `transactionLine`, but sends large fetches there to the method that fails on it.
- **Choose the method by table** (`runSuiteQLPaged` for `transaction`, `ROWNUM` for the rest): fastest on everything measured, but rests on a hand-kept list of tables from two measurements.
