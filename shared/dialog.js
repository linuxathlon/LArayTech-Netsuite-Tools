// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// The questions both tools ask before running a query.
const STYLE = `
  dialog.lrt-ask { width: min(380px, 90vw); border: 0; border-radius: 10px; padding: 14px;
    box-shadow: 0 10px 40px rgba(19,21,71,.35); color: #131547; font: 13px/1.4 system-ui, sans-serif; }
  dialog.lrt-ask::backdrop { background: rgba(19,21,71,.35); }
  .lrt-ask p { margin: 0 0 12px; }
  .lrt-ask form { display: flex; flex-wrap: wrap; gap: 6px; }
  .lrt-ask button { font: inherit; background: #eef0fb; color: #131547; border: 0; padding: 5px 10px; border-radius: 6px; cursor: pointer; }
  .lrt-ask button:first-child { background: #131547; color: #fff; }
`;

// message: HTML. choices: [value, label] pairs; the first is the highlighted one, and the one Enter picks.
// Resolves to the value chosen, or "" when the person backs out (Esc).
function askDialog(message, choices) {
  if (!document.getElementById("lrt-ask-style")) {
    document.head.insertAdjacentHTML("beforeend", `<style id="lrt-ask-style">${STYLE}</style>`);
  }
  const dialog = document.createElement("dialog");
  dialog.className = "lrt-ask";
  dialog.innerHTML = `
    <p>${message}</p>
    <form method="dialog">${choices.map(([value, label]) => `<button value="${value}">${label}</button>`).join("")}</form>`;
  document.body.appendChild(dialog);
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => { dialog.remove(); resolve(dialog.returnValue); });
    dialog.showModal();
  });
}

// Before an Excel export runs the query again. Resolves to "all", "screen", or "" to back out.
export const askExport = (rowsOnScreen) => askDialog(
  "<b>Export all rows?</b> This runs the query again and may take a few minutes.",
  [["all", "Export all rows"], ["screen", `Only the ${rowsOnScreen.toLocaleString()} rows on screen`], ["", "Cancel"]]);

// Before an unfiltered run of a very large table. Resolves to "run", or "" to go back.
export const askLargeTable = () => askDialog(
  "<b>This table is very large.</b> Without filters this query will probably time out. Add a filter to make it faster.",
  [["", "Go back"], ["run", "Run anyway"]]);
