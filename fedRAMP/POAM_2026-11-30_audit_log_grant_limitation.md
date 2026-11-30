# POA&M — The audit log cannot be protected by a database grant

**Item ID:** DVK-ADMIN-2026-003
**Opened:** 2026-11-30
**Status:** Open
**Risk:** Moderate
**Controls:** AU-9 (protection of audit information), AU-2, AU-12, AC-6(9)
**Asset:** `platform_audit_log` — the Admin Console's audit trail, PlanetScale (`8.4.11-Vitess`)
**Owner of the remediation:** Backend (`server-testing`). **Recorded here because the package needs it**, and because the console it protects is described in `SSP_admin_console_section_2026-11-30.md`
**Point of contact:** Gustavo Rodriguez
**Source of discovery:** The backend's answer to **DC2**, 2026-11-19, repeated in the status notes of 11-25 (§AU) and 11-26 (§3.5). Not a finding by an assessor — a limitation the engineer who built it reported before anyone asked
**Target:** M1 by **2026-12-07**. The engine decision by **2027-02-15** — the backend's own clock, confirmed 2026-11-30 (§4 M2)
**Counterpart entry:** `APP-2026-015` in the backend's `docs/POAM.md`. **One date, not two**

---

## 1. The weakness

**DC2 asked that the application's database user hold `INSERT` and `SELECT` only on
`platform_audit_log`** — the standard AU-9 shape: the process that writes audit records
cannot alter or remove them.

**The engine cannot express it.** PlanetScale grants permissions *per password with scope
roles*, not per table. "Insert and select on this one table, nothing else" is not something
that can be written there.

So the credential the API uses to write audit rows is, at the database level, a credential
that could also update or delete them. Nothing in the engine prevents it.

## 2. Why this is a real control gap and not a formality

AU-9 exists because audit records are the evidence everything else is checked against. For
this log specifically:

- It is the **only** record of Devitrak staff reading a client's data. There is no second
  copy, no append-only mirror, no external sink.
- The console is **live in production on real client data** since 2026-11-23. The log is
  load-bearing from that date, not from whenever an assessment happens.
- The compensating control (below) is good engineering and it is **preventive by review**:
  it stops a developer adding a destructive statement. It does nothing about a leaked or
  misused credential, which is the threat AU-9 is written for.

**Rated Moderate, not High**, and the reason is worth stating so it can be argued with: the
credential is not broadly held, the application's own code contains no destructive statement
against the table (and cannot acquire one without failing a test), and the retention job
that does delete is scoped and currently runs in `warn` — it computes what it would delete
and deletes nothing. The exposure is a path that exists rather than a path that is used.

## 3. The compensating control that exists today

**A test walks the source tree and fails if an `UPDATE` or `DELETE` against
`platform_audit_log` appears anywhere except the retention job.** Backend-side, in their CI.

Also in place, from the same exchange:

- Console rows live in `platform_audit_log`, **separate from the staff activity trail**, so
  an operator's cross-client reads cannot be confused with their own company activity.
- The **retention job runs in `warn`**: it logs what it would delete and deletes nothing.
  The backend's own position, quoted: *"We will not move it to `enforce` on the strength of
  the rule being agreed."*
- The deletion it would eventually perform is scoped `WHERE company_id IS NULL AND
  actor_user_id = ?`. Rows that carry a company are the **client's** data and fall under the
  client retention rule instead — the scope is the limit of the permission, not an
  optimisation.

## 4. Remediation

### M1 — Record the limitation in the SSP, not in a report · owner dashboard · due 2026-12-07

An AU-9 narrative that states the limitation, the compensating control and the decision
date, in the console's SSP section. **A documented, accepted deviation with no paperwork is
the most assessor-visible kind of gap**, which is the whole reason this item exists.

*Status: drafted — `SSP_admin_console_section_2026-11-30.md` §7.2. Closes when the SSP
section is accepted rather than merely written.*

### M2 — Confirm the decision date · **Done 2026-11-30**

Asked and answered the same day. **The backend's entry is `APP-2026-015` and it records
detection on 2026-11-18** — the day the retention migration was written, not the day the DC2
answer went out. Ninety days from there is **2027-02-15**.

We had read it as 90 days from the answer (2027-02-17). **Their clock wins**, for the reason
they gave: two entries describing one limitation must not quietly differ by two days. The
package carries **2027-02-15**, and this paragraph is why, so nobody re-derives the other
date from our side later.

### M3 — Decide the engine question before that date · owner backend

Two outcomes, and both are acceptable to an assessor if they are written down:

1. **Move the log where the grant can be enforced** — a separate database or credential with
   per-table grants, an append-only store, or a managed audit sink — and state the migration
   and the cutover.
2. **Keep it and justify the limitation**, with the compensating control, the threat it does
   and does not cover, and the monitoring that substitutes for the grant.

What is not acceptable is the date passing with neither.

### M4 — Make the compensating control produce evidence · **Done 2026-11-30**

Supplied by the backend the same day. **The package now cites an artifact rather than a
sentence in a report:**

| | |
|---|---|
| Test | `test/platformConsoleM1.test.js`, describe block *"platform_audit_log es de solo inserción (control compensatorio)"*, line 602 |
| The assertion that matters | Line 630 — walks the source and fails on `UPDATE platform_audit_log` or `DELETE FROM platform_audit_log` outside the retention job |
| Green run to cite | `grodriguezcontextglobal/server-testing` Actions run **46440666440**, `main` at `aeb2aac`, 2026-11-30 14:35 UTC, job `test` passed |

Re-cite a more recent run at assessment time; the point of this row is that the control is
named and observable, not that this particular run is the evidence forever.

### M5 — Before the retention job moves to `enforce` · owner backend, no date

When the 120-day operator-anchored deletion stops running in `warn`, that is a change to
how long privileged-access records are kept. It needs a line in the SSP (AU-11) and a note
here, **before** it happens rather than after.

**Confirmed 2026-11-30.** The switch is `PLATFORM_AUDIT_RETENTION_MODE`, default `warn`
(`scheduler/platformAuditRetention.js:80`), and it is in `warn` in production today: it
computes what it would delete and deletes nothing. The backend will tell us before it flips.

**One improvement they shipped today that changes what the flip will mean.**
`Company.offboardedAt` landed in their `main` (`4d5f6b2`, their `APP-2026-016`), so when the
job does enforce, the 120 days count **from a real offboarding date** rather than from the
day the job first noticed a company was gone. That removes the approximation recorded in
§6 of the console's SSP section — update that paragraph when it deploys, not before.

## 5. Completion criteria

1. The limitation, the compensating control and the decision date are in the SSP.
2. The decision date is confirmed by the backend and recorded here.
3. On or before that date, outcome 1 or outcome 2 of M3 is recorded, with its reasoning.
4. The compensating control can be cited as an artifact — a named test and a run.

## 6. Interim position

The log is being written and read, it is separate from the staff activity trail, nothing in
the application can destroy it without failing a test, and the retention job deletes
nothing today. **What is missing is enforcement by the engine and paperwork for its
absence.** Of those two, only the second is ours, and this item plus M1 is it.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
