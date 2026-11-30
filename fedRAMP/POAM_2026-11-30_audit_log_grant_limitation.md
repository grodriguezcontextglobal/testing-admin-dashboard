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
**Target:** M1–M2 by **2026-12-07**. The engine decision by **2027-02-17** (90 days from the DC2 answer; **to be confirmed with the backend**, §4 M2)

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

### M2 — Confirm the decision date · owner Gustavo → backend · due 2026-12-07

The backend recorded an open decision at **90 days**. The start date is not written down on
our side; we have read it as 90 days from the DC2 answer of 2026-11-19, giving
**2027-02-17**. One question, one answer, and then it is a date in the package rather than a
number in a report.

### M3 — Decide the engine question before that date · owner backend

Two outcomes, and both are acceptable to an assessor if they are written down:

1. **Move the log where the grant can be enforced** — a separate database or credential with
   per-table grants, an append-only store, or a managed audit sink — and state the migration
   and the cutover.
2. **Keep it and justify the limitation**, with the compensating control, the threat it does
   and does not cover, and the monitoring that substitutes for the grant.

What is not acceptable is the date passing with neither.

### M4 — Make the compensating control produce evidence · owner backend · due 2026-12-07

The source-walking test protects the control; an assessor asks to see it holding. Ask for
the test's name and a CI run that shows it passing, so the package can cite an artifact
rather than a sentence in a report. **It is the cheapest milestone here and the one that
turns "they told us" into evidence.**

### M5 — Before the retention job moves to `enforce` · owner backend, no date

When the 120-day operator-anchored deletion stops running in `warn`, that is a change to
how long privileged-access records are kept. It needs a line in the SSP (AU-11) and a note
here, **before** it happens rather than after.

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
