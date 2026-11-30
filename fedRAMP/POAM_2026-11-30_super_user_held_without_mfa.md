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

**This reads better than if the number had always been four** — *if the artifact exists.* A
review found something and the correction is documented per account; an assessor's objection
is never "you found a problem", it is "you found it and cannot show what you did about it".

**And as of 2026-11-30 we cannot show it. The chain of custody, traced today:**

| Link | State |
|---|---|
| This entry cited `logs\evidence\super-user-cleanup-*.txt` on the VM, one row per revocation | **The backend searched for it today** across six local checkouts, all of `logs/`, and the whole git history: **not there.** `logs/evidence/` holds other artifacts — an activity census and an MFA coverage dump, both 2026-11-27 — but not this one |
| `scripts/super-user-access.js` | **Writes no file at all.** No `writeFile`, no `evidence`, no `.txt`. Whatever that path was, it was a hand-made redirection of terminal output |
| Our source for the claim | `fedRAMP/FRONTEND_govramp_status_2026-11-17.md` §5a, which quotes `reports/BACKEND_pending_work_REPLY_2026-11-17.md` — **a file we do not hold either.** Our own `reports/` has no copy |

**So the strongest part of this entry currently rests on a sentence in our own status note,
quoting a report we did not keep, describing a file nobody can find.** That is not a
suggestion that the remediation did not happen — the account list of today shows exactly the
four intended holders, which is consistent with it — but an assessor is not asked to infer a
remediation from a current state.

**And this one cannot be re-measured, which is what makes it the worst of the week's four.**
The other three — the silent log, the check that asked the wrong question, the report channel
with no CORS — could all be measured again today. The twenty revocations already happened: a
`--list` now shows the end state, not the twenty accounts that changed. **The evidence was
only ever capturable at the time.**

**The better artifact, if it exists:** the backend's hypothesis, offered as a hypothesis, is
that a cleanup performed through an audited path would have written **the twenty revocations
into the production audit trail** — who, what, when, and *not written by the same person who
cites it*, which is strictly better than a terminal dump. Nobody has checked whether that
script writes through a path that records. **Checking means reading production, so it is
Gustavo's**, and it is the first thing to ask before anyone fabricates a replacement `.txt`.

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

**3.4 — What the accounts without MFA are, and why that is not a mitigation.**

> **Gustavo, 2026-11-30:** the accounts without MFA configured are **old accounts with no
> activity, or test accounts**.

That is consistent with the shape of the 11-09 finding — 15 of the 22 were test accounts —
and it is worth having in the record. It does not reduce the risk, and the reason needs to
be in the entry rather than discovered by an assessor:

1. **A dormant account is the better one to compromise, not the safer one.** An account
   nobody uses, still enabled, holding a bypass that reads and writes in every client
   company, with no second factor, has **no baseline activity for anything to stand out
   against**. Nobody notices a login that is the only login.
2. **"No activity" is not "disabled".** AC-2(3) asks that inactive accounts be disabled, and
   the control is about the account's state, not about how much it is used. Until the
   account is disabled or removed, the permission is live.
3. **It does not cover all 22.** The backend's own breakdown counted 15 test accounts and
   **5 people outside the platform team**. Those five are not test accounts and were not
   dormant by description. Either the two characterisations disagree or they are about
   different subsets, and an assessor will read the breakdown rather than the summary.
4. **It does not answer the question M1 asks**, which is about the **four accounts that hold
   the flag today**, not about the 18 that no longer do.

So this moves the finding from "unknown" to "known and still open", which is progress of the
useful kind: the remaining work is now specific. See **M1** and **M7**.

**3.5 — Mandatory enrolment, and the three accounts it cannot reach.**

> **Gustavo, 2026-11-30:** if any of them does not have it, they will have it when they try
> to sign in, because it is mandatory.

**True for the dashboard, and the mechanism is real**: an account without MFA cannot obtain
a dashboard session. It is checked in code rather than taken on trust
(`needsMfaEnrollment`, `MfaEnrollmentModal`, `src/pages/authentication/Login.jsx:396`).

**Where it stops, read out of that same code.** The comment above the check states the shape
of it plainly:

> *"The server only challenges for a code when the account already has `mfaEnabled` … An
> account that never enrolled therefore logs straight in and the server says nothing about
> it — which is why making MFA mandatory cannot be done by reading the answer's status code.
> The client has to look at the account it just authenticated and stop the session before it
> goes anywhere."* — `src/pages/authentication/utils/mfaEnrollment.js`

So **the enforcement is in the browser, after the API has already authenticated the password
and issued a token** — the enrolment calls themselves use that token. Three consequences for
an account that holds `super_user`, and only the first is comfortable:

1. **In the dashboard, the rule holds.** No session, no screens, nothing stored, until MFA
   is on. For a person signing in normally, Gustavo's answer is exactly right.
2. **Nothing outside the browser meets the rule.** `super_user` is an **API-level** bypass:
   it is read by the API's own authorization, not by the dashboard. A request made with
   `curl`, a script, or any non-browser client never passes through the enrolment gate.
   **For those accounts, the password alone is what stands between an attacker and read and
   write access in every client company.** By contrast, the console's gate refuses without
   `mfaEnabled` **on the server**, with a 403 — so the mechanism exists and is already built;
   it is simply not applied to this flag.
3. **The dormant accounts are precisely the ones it can never reach.** §3.4 says the accounts
   without MFA are old and without activity. An account that never signs in never meets a
   gate that fires at sign-in. The two answers together describe a population that keeps the
   flag and never enrols — indefinitely, by construction.

There is also a smaller point worth one line, because it is the kind that is obvious only
afterwards: **enrolment-at-first-sign-in enrols whoever signs in.** If the person holding
the password is not the owner, the flow binds *their* authenticator. It protects every
later session; it does not verify who is standing at the first one.

**What does hold today**, and it is not nothing: passwords are 12–128 characters verified
server-side, sign-in lockout is server-side, and nothing in this paragraph is reachable
without the password. The gap is specific — **an API session for a `super_user` account
requires only a password** — and the fix is **M7** (disable them) plus **M8** (enforce it
where the console already does).

**3.6 — The backend confirmed the reading, line by line, 2026-11-30.** Asked rather than
assumed, and the answer names the two lines:

| | |
|---|---|
| `controller/admin.js:253` | The MFA challenge is built **only when `adminUser.mfaEnabled` is already true**. An account that never enrolled authenticates and the route says nothing about it |
| `middlewares/authorizeMongoPermission.js:41` | `super_user` is a **total bypass, with no MFA condition anywhere in the path** |

Their own summary, kept here because it is the finding in one sentence and it is theirs, not
ours: *"a client that is not a browser, holding only the password of a `super_user` account
that never enrolled, has read and write in every company with no second factor."*

They also state that **M8 is one condition away** at that line, and that they will not
implement it without Gustavo, because conditioning the bypass can lock out a live operator
account mid-session. That is the right call and it is recorded as a decision for him, not as
a blocked milestone.

**3.7 — Measured, 2026-11-30. The population is worse than the flag.**

Gustavo ran `super-user-access.js --list` and `mfa-coverage.js` against production. **No
address, name or client-company name is reproduced here: this repository is public.** The
figures are what the package needs; the identifying output stays where it was produced.

| Measured | Value |
|---|---|
| `super_user` holders | **4**, all `active: true` — the intended number since 11-16 |
| Their email domains | **3 on the corporate domain, 1 on a personal webmail address** |
| Their last sign-ins | 2026-11-25, 2026-11-17, 2026-10-25, **2026-09-28** — two of the four have not signed in for 36 and 63 days |
| Active staff accounts | **49**, and **0 inactive** — nothing in this system has ever been disabled |
| **Accounts with MFA** | **11 of 49 — 22%** |
| **Accounts without MFA** | **38** |
| Accounts with MFA but **no recovery codes** | 8 |

**Three findings come out of that table, and only the first is the one we went looking for.**

**(a) The two dormant holders are now named by date rather than by description.** Sign-ins 36
and 63 days old, in accounts holding a read-and-write bypass across every client company. A
sign-in gate has not reached them and will not until they sign in. This is §3.4 and §3.5
measured instead of described.

**(b) `super_user` is held by an account outside organizational control.** One of the four
is a **personal webmail address**, not a company domain. That is an AC-2 finding independent
of MFA: the organization cannot administer that mailbox, cannot disable it at offboarding,
and does not control its password-reset path — and that mailbox is the recovery route for
the broadest permission in the system. **New milestone M9.**

It also sharpens something already in the console's SSP section: the console demands an
address on a closed `@devitrak.com` allow-list, while the bypass that is strictly more
powerful is held by three addresses on a *different* corporate domain and one on webmail.
**The stricter gate guards the lesser power**, and now there is a measurement saying so.

**(c) 78% of active accounts have no second factor, and that is an IA-2(1) status question
rather than a detail.** Our own notes of 11-25 and 11-26 record IA-2(1) as **Met** on the
strength of mandatory enrolment. Mandatory enrolment is real — but it is a **browser gate at
sign-in**, so what it guarantees is *"no dashboard session without MFA"*, not *"no account
without MFA"*. **38 active accounts can still authenticate to the API with a password
alone.** For the ordinary staff account the blast radius is that account's own company; for
the `super_user` holders it is every company.

**IA-2(1) should read Partial until the number moves**, and the 11-26 review is annotated
accordingly. Stating it before an assessor does is the entire purpose of this document set.

**One field is still missing, and it is one column.** `super-user-access.js --list` prints
`email`, `name`, `active` and `last_login` — **not `mfaEnabled`**. So the question M1 asks is
still formally unanswered for the four. Asking the backend to add that column is cheaper
than cross-referencing two scripts, and it makes the monthly review self-contained (M2).

**3.8 — The inactivity report, and the number that puts §3.7(c) right**

`staff-inactivity.js --report` ran. **Again: no address or name is reproduced here.** Four
things came out of it, and the first one improves the package rather than damaging it.

**(a) Mandatory enrolment is doing exactly what we claim — for every account that has met
it.** Two independently produced numbers match exactly:

| | |
|---|---|
| Accounts that have **never signed in at all** | **32** of 49 |
| Accounts that have signed in at least once | 17 |
| Of those, last sign-in **on or after 2026-09-21** — the day forced enrolment shipped (`11acbfa7`, *"la contraseña ya no alcanza para entrar"*) | **11** |
| Accounts with MFA, from `mfa-coverage.js` | **11** |
| Of the 17, last sign-in **before** 2026-09-21 | **6** |
| Accounts that have signed in and have no MFA | **6** |

**11 and 11. 6 and 6.** Every account that has passed through the gate since it shipped has
MFA; every account without MFA either has never signed in, or last signed in before the gate
existed. **Gustavo's answer of 2026-11-30 — *"no lo tienen configurado porque no han
ingresado"* — is confirmed by measurement, and §3.5's concern narrows from 38 accounts to a
mechanism rather than a population.**

*This is an inference from two matching counts, not a per-account join.* The `mfaEnabled`
column asked for above turns it into proof, and it is the last thing M1 needs.

**(b) So the IA-2(1) correction stands, but for a better reason than the one written in
§3.7(c).** "22% coverage" is a true number that describes the wrong thing. The accurate
statement is:

> Multi-factor is enforced at sign-in and has held for every sign-in since 2026-09-21. It is
> **Partial** because enforcement lives in the browser, the API accepts a password alone, and
> **38 accounts that never pass through the gate are never disabled either** — so the
> population without a second factor cannot shrink by itself.

**(c) The inactivity control is in `enforce` and cannot disable anything.** The report header
reads `STAFF_INACTIVITY_MODE=enforce DAYS=90 SINCE=2026-11-09`, and **every one of the 49
accounts shows `days_inactive: 21` or less** — including accounts created in 2024 that have
never signed in — because usage has only been recorded since 2026-11-09. The footer says it
plainly: **`0 would be disabled`.**

Nothing can be disabled before roughly **2027-02-07**, and until the real dates are seeded
the counter measures the age of the measurement rather than the age of the account.

**The floor is deliberate, and that matters to how this is written down.** The backend
confirmed it from their own code: `scheduler/staffInactivity.js` sets
`TRACKING_SINCE = '2026-11-09'`, with a comment stating that it is *a floor on the
calculation* and that **no date is invented on any account**. Refusing to fabricate a
sign-in date is the correct instinct for something that will be shown to an assessor — the
cost is simply that, until the real history is loaded, the control cannot act.

`node scripts/staff-inactivity.js --backfill [--dry-run]` fills `lastLoginAt` from the real
login history rather than from a constant. **That is the step that turns this control from a
posture into evidence**, and it writes to production, so it is Gustavo's call; the backend
proposes it with `--dry-run` first.

**Until then, "enforce" describes an intent rather than a fact** — the same shape as the
rest of this family, and the third instance this week. The difference worth recording is
that this one is a known price for a good decision, not an oversight.

**(d) 20 of the 49 are plainly not production identities** — test domains, keyboard-mash
local parts, numeric aliases — **and all 20 are `active: true`**, most created in 2024 and
never used. That is M6 with a number.

**One more thing the report shows that nobody is reading.** Several accounts carry a recent
`last_failed` sign-in, **including two of the four `super_user` holders**, within the last
two weeks. Failed attempts against the broadest permission in the system are an AU-6 review
item, and today nothing reviews them.

**And the holder on a personal webmail address is not a dormant account — it is the most
active one**: 34 sign-ins since tracking began, more than any other account bar one. M9 is
therefore not housekeeping.

## 4. Remediation

### M1 — State whether the four holders have MFA · owner backend → Gustavo · due 2026-12-07

One query, one sentence in the package. If any does not, that is an immediate action rather
than a milestone.

**Partially answered 2026-11-30**, twice: the accounts without MFA are old or test accounts
(§3.4), and enrolment is mandatory at sign-in (§3.5). **Neither answer closes the milestone,
and §3.5 explains why the two together are weaker than either alone** — the accounts that
never sign in are the ones a sign-in gate cannot reach.

Two things are still needed to close this, and both are one query:

- **The four current holders, by name, with `mfaEnabled` next to each.** The answer above is
  about the population; this milestone is about the four accounts that hold a platform-wide
  bypass today. If any of those four is itself an old or test account, that is M7's problem
  and a more serious one than the MFA state.
- **Whether any of the 5 "people outside the platform team" from the 11-09 breakdown is
  among the dormant-or-test population**, since by description they are neither.

**Blocked on an authorisation, not on work, as of 2026-11-30.** Both queries are read-only
against production Mongo and **the scripts already exist**: `scripts/super-user-access.js
--list` (the four holders), `scripts/mfa-coverage.js`, `scripts/staff-inactivity.js`. The
backend will not run them against production without Gustavo, which is correct. **Gustavo
runs them, or authorises the backend to.**

On the five people: the backend declined to reconstruct the answer from the repository, and
said so rather than guessing — the evidence is the 11-16 cleanup file on the VM,
`logs\evidence\super-user-cleanup-*.txt`, one row per revocation. **Ask for that file.** It
is also exactly the artifact M4 wants, so one request closes both.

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

### M4 — Establish whether the remediation evidence exists at all · owner Gustavo · due 2026-12-07

**Rewritten 2026-11-30.** This milestone used to say "file the evidence in the package",
which assumed there was a file to put there. §2 now records that there is not one we can
find, so the milestone is a question before it is a task:

1. **Does the production audit trail hold the twenty revocations and two grants of 11-16?**
   That is a read against production and it is Gustavo's to authorise. If it does, export
   those rows — who, what, when — and this milestone closes with a **better** artifact than
   the one we thought we had.
2. **If it does not**, say so in this entry, plainly. A remediation whose only record is a
   current state that happens to be consistent with it is a weaker claim, and the honest
   move is to carry it as such rather than to reconstruct a `.txt` after the fact. **A
   document produced today describing what a terminal printed two weeks ago is not evidence,
   and manufacturing one would be worse than admitting the gap.**
3. Either way, **record where this kind of evidence will live from now on** — not in
   `logs/`, which is ignored by design and correctly so, and not only in a terminal
   scrollback.

### M5 — Record `super_user` in the SSP · owner dashboard · due 2026-12-07

What it is, that it bypasses company scoping for read and write, who holds it, how it is
reviewed, and — stated explicitly — **that it is not the console's gate**. The console
requires `platform_observer` plus the domain plus the allowlist plus MFA, and a `super_user`
on another domain cannot enter it.

*Status: drafted — `SSP_admin_console_section_2026-11-30.md` §3.4.*

### M7 — Disable the dormant accounts, and say when they stopped being used · owner backend → Gustavo · due 2026-12-14

Added 2026-11-30, on the strength of §3.4. "Old with no activity" describes a population
that AC-2(3) expects to be **disabled**, and the fix is cheaper than the explanation:

1. A list of every `AdminUser` account with **last sign-in, `active`, `mfaEnabled` and type
   (real / test)**. This is the artifact M2 and M4 both want anyway, so it is one query for
   three milestones.
2. **Disable** — not delete, so the audit trail keeps its actor — every account that is
   dormant or test and still enabled.
3. A rule that makes it stop recurring: an account with no sign-in for *N* days is disabled
   automatically, with *N* chosen and written down. Manual review already failed once; this
   is the control that does not depend on anyone remembering.

**Measured 2026-11-30: step 3 already exists and cannot act.** `STAFF_INACTIVITY_MODE` is
`enforce` with `DAYS=90`, which is the rule this milestone asked for — but usage has only
been recorded since **2026-11-09**, so every account reports at most 21 days of inactivity,
an account created in 2024 that has never signed in included, and the report ends
`0 would be disabled`. **The first disable it could ever perform is around 2027-02-07.**

`--backfill` seeds the real sign-in dates. Until it runs, the control measures the age of
the measurement rather than the age of the account, and steps 1 and 2 are the only things
that will actually disable anything this quarter.

Until step 2, the honest position in the package is that enabled accounts without a second
factor exist, and the compensating argument is that nobody uses them — which is an
explanation, not a control.

### M8 — Enforce MFA on the server for this flag, where the console already does · owner backend · due 2026-12-14

Added 2026-11-30, from §3.5. **This is not new work, it is the same check in a second
place.** `evaluatePlatformAccess` already refuses a console request when `mfaEnabled` is not
true, with a 403, server-side. The ask is the same rule for the account flag that is
strictly more powerful than console access:

- **A session for an account holding `super_user` requires `mfaEnabled`.** Refuse at the
  login route rather than relying on the browser to stop afterwards.
- Or, if refusing a login is too blunt: **`authorizeMongoPermission` honours the bypass only
  when the account has MFA.** The flag then degrades to ordinary permissions instead of
  opening everything.

Either one makes the dashboard's client-side rule a defence in depth rather than the only
thing enforcing it. State which was chosen, in the SSP (IA-2(1)).

### M9 — The bypass must not be held by an account the organization cannot administer · owner Gustavo · due 2026-12-07

Added 2026-11-30 from §3.7(b). One of the four `super_user` holders uses a **personal
webmail address**. Whatever that person's role, the organization cannot disable that
mailbox, cannot control its reset path, and cannot reach it at offboarding — and it is the
recovery route for read and write access to every client company.

Either:

1. **Move the person to a company-domain account** and revoke the flag from the webmail one;
   or
2. **Record it as an accepted risk with a compensating control** — enforced MFA on that
   account (M8 covers it), the quarterly review naming it explicitly, and a stated
   offboarding procedure that does not depend on mailbox control.

Option 1 is a provisioning task. Option 2 is a paragraph plus M8. **What is not available is
leaving it undescribed**, which is where it has been.

### M10 — Move the MFA number, not only the `super_user` number · owner Gustavo → backend · due 2026-12-21

From §3.7(c): **11 of 49 active accounts have MFA.** The four with the bypass matter most
and are covered by M1, M7 and M8 — but an assessor reads the population figure, and 22% does
not read as "multi-factor is required".

The useful framing is that this is **not one problem**: an account that has never signed in
has never met the gate, and an account that signs in regularly and still has no MFA would
mean the gate is not doing what we say it does. **Those are different findings with
different fixes.**

**Split, 2026-11-30, by `staff-inactivity.js --report` (§3.8).** 32 of the 38 have never
signed in at all; the other 6 last signed in before the gate shipped. **Not one account has
passed the gate and come out without MFA.** So this milestone is no longer about the gate —
it is about the 38 accounts that never meet it and are never disabled, which is M7. What
remains here is to **state the split in the SSP**, because "22% of accounts have MFA" and
"every sign-in for the last ten weeks required MFA" are both true, and only the second
describes the control.

Also surfaced by the same run and belonging to the recovery-code work rather than here:
**8 accounts have MFA and no recovery codes**, which is a lockout waiting to happen.

### M6 — Test accounts with production permissions · owner backend · no date yet

Fifteen of the twenty-two were test accounts. Whether test accounts should exist in the
production `AdminUser` collection at all is a larger question than this item, and it is the
root cause of three quarters of the finding. Raised here so it is not lost; it belongs in
its own item once the backend has a view.

## 5. Completion criteria

1. The MFA state of every current `super_user` holder is recorded, and is `true`.
2. The monthly review reports MFA state alongside membership, and its output is an artifact.
3. A grant without MFA is prevented or reported the same day.
4. The 11-09 → 11-16 remediation evidence is **established one way or the other** (M4):
   either exported from the production audit trail into the package, or recorded here as
   unavailable. Not reconstructed.
5. The SSP describes `super_user`, its holders, its review and its relationship to the
   console gate.
6. **No account that is dormant or a test account is still enabled**, and a stated rule
   disables one that becomes dormant (M7). An account without MFA whose defence is that
   nobody uses it does not satisfy this.
7. **MFA for a `super_user` account is enforced by the API, not only by the browser** (M8).
   Mandatory enrolment at sign-in is the right rule and stays; it cannot be the only one for
   a flag that bypasses company scoping on every API route.
8. **No `super_user` holder uses an account the organization cannot administer** (M9), or the
   exception is written down with its compensating control.
9. **The population figure is explained**: every active account without MFA is either
   disabled, or has never signed in, or is a finding (M10). "22% have MFA" with no breakdown
   is not an answer an assessor accepts.

## 6. Why this entry is 21 days late, recorded deliberately

The finding was reported on 11-17, named as owed a POA&M in the status notes of **11-17,
11-25 and 11-26**, and not written until 11-30.

That is the same failure as the incident record of 2026-11-23 (`INCIDENT_2026-11-23_both_origins_500.md` §9):
**the engineering was done and nothing in the process asked for the artifact.** Two
occurrences in one month is a pattern rather than a slip, and the honest place to say so is
inside the entries themselves.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
