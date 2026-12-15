# LArayTech NetSuite Tools

A browser extension that builds and runs SuiteQL queries inside NetSuite, using the person's logged-in NetSuite session instead of any separate authentication.

## Accounts

**Account**:
One NetSuite account, identified by its account ID (`1234567`, `1234567_SB1`). Every query runs in exactly one Account.
_Avoid_: host, instance, company, tenant

**Environment**:
Whether an **Account** is production, sandbox or release preview.
_Avoid_: instance type, prod flag

## Tools

**SuiteQL Builder**:
The tool in the browser's side panel for quick queries on one table and a few joins.
_Avoid_: builder (on its own: the file `builder.js` is the **Query Designer**), side panel

**Query Designer**:
The tool in its own tab that lays out several tables on a canvas, as in Microsoft Access.
_Avoid_: designer canvas, builder

**Alias**:
The short name a query gives one table, built from the table's initials (`t`, `tl`, `tal`).
_Avoid_: table prefix

**Limit**:
The most rows a run fetches. It never changes the SQL a person sees or saves: only the run wraps the query in `ROWNUM` windows (ADR 0002).
_Avoid_: ROWNUM, max rows, row cap

## Library

**Query Library**:
The person's collection of **Saved queries**, kept per **Account** by default.
_Avoid_: saved designs, favourites

**Saved query**:
A query stored in the **Query Library**. It always holds its SQL, plus its **Design** when it was built in one of the tools.
_Avoid_: saved design, saved search

**Design**:
What a tool needs to reopen a **Saved query** as it was built: the **Query Designer** canvas or the **SuiteQL Builder** selections.
_Avoid_: layout, snapshot

**Folder**:
A named group of **Saved queries** in the **Query Library**, one level deep. Each **Saved query** sits in exactly one Folder.
_Avoid_: tag, category

**LArayTech folder**:
The one read-only **Folder**, holding the **Ready-made queries**.
_Avoid_: system folder, built-in library

**Ready-made query**:
A read-only query shipped with the extension in the **LArayTech folder**. Copying it makes a **Saved query**.
_Avoid_: template, preset, report

## NetSuite terms

**Saved search**:
NetSuite's own stored search. It is not a **Saved query**.
