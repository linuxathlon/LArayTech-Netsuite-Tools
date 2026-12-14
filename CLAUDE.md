## Working on a ticket

There is no `dev` branch. `main` is the only long-lived branch; releases are tags (`v0.4.0`) on `main`.

1. **Branch from an up-to-date `main`, one branch per ticket**, before writing any code:
   `git switch main && git pull && gh issue develop <n> --name <n>-<short-slug> --base main --checkout`
   (for example `2-shared-sql`). This links the branch to the issue.
2. **Build it test-first with the `tdd` skill**: red, green, refactor, through the shared modules' public functions, run with `node --test`. Behaviour that can't be tested there (NetSuite bridge, Chrome storage, UI) is checked by hand in a sandbox Account; list what was checked in the PR.
3. **Open one pull request per ticket** into `main`, with `Closes #<n>` in the description. Don't merge it: the maintainer reviews and squash-merges, then the branch is deleted.
4. **Stay on the ticket.** Work outside its acceptance criteria gets its own issue, not a bigger branch.

Work that isn't a ticket uses a prefix: `docs/…`, `fix/…`, `chore/…`. A fix for a released version branches from its tag (e.g. `v0.3.6`), ships as the next patch tag, and is then brought into `main`.

## Agent skills

### Issue tracker

Issues live in GitHub Issues for linuxathlon/LArayTech-Netsuite-Tools (via the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the five default labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
