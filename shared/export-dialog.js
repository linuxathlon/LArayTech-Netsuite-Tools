// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 LArayTech. Part of LArayTech NetSuite Tools. See LICENSE.
// The question both tools ask before an Excel export runs the query again.
const STYLE = `
  dialog.lrt-export { width: min(380px, 90vw); border: 0; border-radius: 10px; padding: 14px;
    box-shadow: 0 10px 40px rgba(19,21,71,.35); color: #131547; font: 13px/1.4 system-ui, sans-serif; }
  dialog.lrt-export::backdrop { background: rgba(19,21,71,.35); }
  .lrt-export p { margin: 0 0 12px; }
  .lrt-export form { display: flex; flex-wrap: wrap; gap: 6px; }
  .lrt-export button { font: inherit; background: #eef0fb; color: #131547; border: 0; padding: 5px 10px; border-radius: 6px; cursor: pointer; }
  .lrt-export button[value=all] { background: #131547; color: #fff; }
`;

// Resolves to "all", "screen", or "" when the person backs out (Cancel or Esc).
export function askExport(rowsOnScreen) {
  if (!document.getElementById("lrt-export-style")) {
    document.head.insertAdjacentHTML("beforeend", `<style id="lrt-export-style">${STYLE}</style>`);
  }
  const dialog = document.createElement("dialog");
  dialog.className = "lrt-export";
  dialog.innerHTML = `
    <p><b>Export all rows?</b> This runs the query again and may take a few minutes.</p>
    <form method="dialog">
      <button value="all">Export all rows</button>
      <button value="screen">Only the ${rowsOnScreen.toLocaleString()} rows on screen</button>
      <button value="">Cancel</button>
    </form>`;
  document.body.appendChild(dialog);
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => { dialog.remove(); resolve(dialog.returnValue); });
    dialog.showModal();
  });
}
