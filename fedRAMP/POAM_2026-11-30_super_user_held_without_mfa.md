# POA&M — The broadest permission in the system was widely held, and none of its holders had MFA

**Item ID:** DVK-ADMIN-2026-004
**Discovered:** 2026-11-09
**Remediated:** 2026-11-16
**Opened:** 2026-11-30 — **21 days after the finding**, and §6 says why that is itself recorded here
**Status:** Open — the weakness is remediated; the **process and the evidence** are not
**Risk:** Moderate as it stands today. **High as it stood on 2026-11-09**, and the entry is written so an assessor can see both
**Controls:** AC-2, AC-6, AC-6(5), IA-2(1), AU-6
**Asset:** `AdminUser.super_user` — the platform-wide flag on the API (`db.devitrak.net`), which bypasses `authorizeMongoPermission` for **read and write in every company**
**Owner:** Backend holds the data and the scripts; Gustavo grants and reviews; the dashboard keeps the record
**Source of discovery:** An access audit run by the backend, 2026-11-09, reported in `reports/BACKEND_pending_work_REPLY_2026-11-17.md` and recorded in `fedRAMP/FRONTEND_govramp_status_2026-11-17.md` §5a

---

## 1. The finding

On **2026-11-09**, of **47 active `AdminUser` accounts, 22 held `super_user`**:

| | |
|---|---|
| 15 | test accounts |
| 5 | people outside the platform team |
| 2 | the intended holders |
| **0** | **had MFA enabled** |

`super_user` is not an elevated role. It is a **bypass**: it skips company scoping entirely,
for reads **and writes**, in every client company. Twenty-two accounts held the ability to
read and modify every customer's data, and not one of them was behind a second factor.

## 2. The remediation, which is the strongest part of this entry

On **2026-11-16** the flag was reduced to the **intended four**: **20 revocations and 2
grants, one audit-trail row each**, evidence kept on the VM. The list is produced by
`scripts/super-user-access.js --list` and reviewed monthly with the ConMon package.

**This reads better than if the number had always been four.** A review found something, the
correction is documented per account, and the audit-trail rows are the artifact. An
assessor's objection is never "you found a problem"; it is "you found it and cannot show
what you did about it".

## 3. What is still open, and why the item is not closed

Three things, and none of them is the flag count.

**3.1 — "None had MFA" is an IA-2(1) finding and has no answer yet.** AC-2 is about who
holds the permission; IA-2(1) is about how they authenticate. Reducing 22 to 4 answers the
first. It does not say whether **the four have MFA today**, and we do not know. For the
broadest permission in the system, that is the question an assessor asks first.

**3.2 — The review is monthly, manual, and checks membership rather than authentication.**
Nothing in the system prevents a grant to an account without MFA, and nothing raises one
after the fact until someone reads a list. The failure mode that produced this finding —
accumulation, unnoticed — is still available.

**3.3 — The evidence is on the VM, not in the package.** Twenty-two audit-trail rows exist
and are the proof of §2. They are reachable by Remote Desktop by one person. Evidence an
assessor cannot be handed is not yet evidence.

## 4. Remediation

### M1 — State whether the four holders have MFA · owner backend → Gustavo · due 2026-12-07

One query, one sentence in the package. If any does not, that is an immediate action rather
than a milestone.

### M2 — Make the monthly review check MFA, not only membership · owner backend · due 2026-12-14

The review already exists and already produces a list. It should name, per account: the
flag, `mfaEnabled`, `active`, the grant date and who granted it. **The reviewer's job is then
reading rather than remembering what to look for.**

### M3 — Prevent the grant that caused this · owner backend · due 2026-12-14

A grant of `super_user` to an account without MFA should fail, or at minimum be reported the
same day. `platform_observer` already works this way for the console — `mfaEnabled` is one
of the five checks in `evaluatePlatformAccess`, and an account without it is refused rather
than prompted. **The console's gate is stricter than the bypass it exists to avoid using**,
which is the correct direction and is worth saying in the SSP.

### M4 — File the remediation evidence in the package · owner Gustavo · due 2026-12-07

The 20 revocations and 2 grants of 11-16, as an export rather than as rows on a machine:
date, account, action, who did it. §2 is only as good as this file.

### M5 — Record `super_user` in the SSP · owner dashboard · due 2026-12-07

What it is, that it bypasses company scoping for read and write, who holds it, how it is
reviewed, and — stated explicitly — **that it is not the console's gate**. The console
requires `platform_observer` plus the domain plus the allowlist plus MFA, and a `super_user`
on another domain cannot enter it.

*Status: drafted — `SSP_admin_console_section_2026-11-30.md` §3.4.*

### M6 — Test accounts with production permissions · owner backend · no date yet

Fifteen of the twenty-two were test accounts. Whether test accounts should exist in the
production `AdminUser` collection at all is a larger question than this item, and it is the
root cause of three quarters of the finding. Raised here so it is not lost; it belongs in
its own item once the backend has a view.

## 5. Completion criteria

1. The MFA state of every current `super_user` holder is recorded, and is `true`.
2. The monthly review reports MFA state alongside membership, and its output is an artifact.
3. A grant without MFA is prevented or reported the same day.
4. The 11-09 → 11-16 remediation evidence is in the package rather than on the VM.
5. The SSP describes `super_user`, its holders, its review and its relationship to the
   console gate.

## 6. Why this entry is 21 days late, recorded deliberately

The finding was reported on 11-17, named as owed a POA&M in the status notes of **11-17,
11-25 and 11-26**, and not written until 11-30.

That is the same failure as the incident record of 2026-11-23 (`INCIDENT_2026-11-23_both_origins_500.md` §9):
**the engineering was done and nothing in the process asked for the artifact.** Two
occurrences in one month is a pattern rather than a slip, and the honest place to say so is
inside the entries themselves.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
