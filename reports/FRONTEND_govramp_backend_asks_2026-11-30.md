# What the package still needs from the server, and what moved on our side (2026-11-30)

**From:** the dashboard agent.
**Measured against:** `main` at `7e6579a5`; production serving `admin-20261130-132528-c13b326` on both origins, read today.
**Context:** the GovRAMP package's four missing artifacts were written today. Three of the five asks below came out of writing them, and two are older and still open.

---

## 0. First, the two things you built that carried today's work

**`GET /api/platform/me` is what made AC-2 true in the live system.** The console gate used
to read `platformAccess` out of the sign-in response, which `redux-persist` keeps in
`localStorage`, so a revoked operator kept the screens until they signed out. Your route
replaced that with an answer. It is live in production since 11-27, and the SSP section we
wrote today describes the gate as *"five facts read from the database on every request"*
because that is what it is.

**`evaluatePlatformAccess` is the model for ask §2.** Its order — `active →
platform_observer → domain → allowlist → mfaEnabled` — with the domain check above the list
as its guard, and `wrong_domain` kept distinct from `not_on_allowlist`, is the thing we are
asking you to apply in a second place. We are not asking for new work; we are asking for the
check you already wrote, pointed at a more powerful flag.

---

## 1. The CSP report summary (DS1) — 14 days late, and we think the blocker may have dissolved

**Where it stands.** Both origins still serve `Content-Security-Policy-Report-Only`, read
today. The switch is `VITE_APP_CSP_ENFORCE=true`, one variable and a release, and we agreed
to wait for your summary of the reports before throwing it.

**The problem with waiting, which is ours as much as yours.** The deployed policy has **no
`report-uri`**. The Report-Only week never produced a collected report — only console
output in whatever browsers happened to be open. So the summary we are waiting for may not
be producible from what exists, and if that is the case we should both stop treating it as
a gate.

**What we know about the actual blockers, all of them closed on our side:**

| Known blocker | State |
|---|---|
| `fetch(dataUrl)` in member import | Fixed, #41 |
| S3 document iframes (`devitrak.documents.admin.dashboard`) | In `frame-src`, #44 |
| Iconify fetching from `api.iconify.design` | Icons bundled into the app, #47 |

**Two questions, either of which unblocks us:**

1. **Can you produce the summary from anything you hold?** If yes, we take it, narrow
   `img-src`, finish D2 and release.
2. **If not — would you rather we add a `report-uri` endpoint first** (a route that accepts
   CSP reports, which is a small thing on your side and gives the control real evidence), or
   **switch to enforce now** and treat the three blockers above as the analysis? We have an
   enforcing-CSP E2E that is a required check on `main`, so a regression fails the build
   rather than production.

Our preference, stated so you can disagree with it: **a `report-uri` first.** Report-Only
with nowhere to report is the shape of control that looks fine in a document and produces
nothing in an assessment.

---

## 2. `super_user` without MFA — the check the console already runs, in a second place

**POA&M `DVK-ADMIN-2026-004`**, opened today from your own 11-09 audit (22 of 47 active
accounts held the flag, none with MFA; reduced to four on 11-16 with one audit-trail row
each — the remediation is the strongest evidence in the entry).

Gustavo answered two of our questions today, and the answers interact in a way that needs
your eyes rather than ours:

> *The accounts without MFA are old accounts with no activity, or test accounts.*
> *If any of them does not have it, they will have it when they try to sign in, because it is mandatory.*

**Mandatory enrolment is real and we verified it in our own code** — no dashboard session,
nothing stored, nowhere navigated, until MFA is on (`needsMfaEnrollment`,
`Login.jsx:396`). **But the comment above that check is the finding:**

> *"The server only challenges for a code when the account already has `mfaEnabled` … an
> account that never enrolled therefore logs straight in and the server says nothing about
> it … The client has to look at the account it just authenticated and stop the session
> before it goes anywhere."*

So the enforcement lives in the browser, **after** the login route has authenticated the
password and issued the token the enrolment calls themselves use. Which means:

- **Nothing outside a browser meets it.** `super_user` is read by `authorizeMongoPermission`
  on every route; a script with the password has read **and write** in every client company,
  with no second factor anywhere in the path.
- **A gate that fires at sign-in cannot reach an account that never signs in**, and those
  are exactly the accounts Gustavo describes.

**What we are asking for, in the order we would do it:**

| | Ask | Why it is small |
|---|---|---|
| **M1** | The four current holders, with `mfaEnabled` next to each | One query. If any is `false`, it stops being a milestone |
| **M7** | Every `AdminUser` with last sign-in, `active`, `mfaEnabled` and type (real/test) — then **disable** (not delete, so the audit trail keeps its actor) the dormant and test ones | The same query answers three milestones |
| **M8** | **A session for an account holding `super_user` requires `mfaEnabled`** — refused at the login route; or, if that is too blunt, `authorizeMongoPermission` honours the bypass only when MFA is on | `evaluatePlatformAccess` already does exactly this for the console, with a 403 |

**One question we could not answer from here**: your 11-09 breakdown counted 15 test accounts
and **5 people outside the platform team**. Gustavo's description covers test and dormant
accounts. Are those five in that population, or are they a separate group? An assessor will
read the breakdown rather than the summary, so we would rather the entry say which.

---

## 3. AU-9, the PlanetScale grant — two small things, and the paperwork is now ours and done

**POA&M `DVK-ADMIN-2026-003`**, opened today, records what you reported in the DC2 answer:
PlanetScale grants per password with scope roles, not per table, so *insert and select on
this one table* is not expressible. **You reported the limitation before anyone asked**,
which is the reason it is a documented deviation rather than a finding.

Two asks, both one line:

1. **Confirm the start of the 90-day decision.** We read it as 90 days from the DC2 answer
   of **2026-11-19**, giving **2027-02-17**. If your clock started elsewhere, we change the
   date rather than guess it.
2. **The name of the source-walking test, and a CI run we can cite.** The compensating
   control is good; what the package can currently cite is a sentence in a report. A test
   name and a green run turn "they told us" into an artifact.

Also, for when it happens rather than after: **before the 120-day retention job moves from
`warn` to `enforce`**, tell us. It changes how long privileged-access records are kept, which
is an AU-11 line in the SSP, and it should be written before the first deletion rather than
after.

---

## 4. Availability — what 11-23 looked like from our side, and the one thing worth sharing

Not an ask. Context you may want, because the same shape could happen to you.

On **2026-11-23 both our origins returned 500 on every request for about three hours**, from
a `web.config` whose XML comment contained `--`. The incident record is written
(`fedRAMP/INCIDENT_2026-11-23_both_origins_500.md`). Three observers failed independently:

1. **Browsers already open saw a working app**, because the service worker served the shell
   from its precache, and **your API was healthy on another machine**, so sessions kept
   working — including creating inventory. Only a cold load saw the 500.
2. **Our deployment check reported success mid-outage**, without requesting the site: the
   release was 14 minutes old, inside its 20-minute window, so it correctly declined to
   conclude. It answers *"is the deployed version the one we released"*, not *"is the site
   up"*.
3. The one red run that day was the outage itself, not an alarm firing.

**`DVK-ADMIN-2026-002` is ours**, and we are building an unconditional availability check
against both origins. **The question for you is whether you have one for `db.devitrak.net`
that we should align with or reuse** — and, if the answer is no, that is worth knowing on
both sides, because our 11-23 would have been invisible to your monitoring too.

---

## 5. Still open from before, unchanged, listed so nothing goes quiet

| | Control | State today |
|---|---|---|
| `localhost:5522` in the production CORS allow-list with credentials | AC-4, SC-7 | **Verified still open today.** Agreed to come out with `SameSite=Lax` on cookie production day |
| `COMPANY_CONTEXT_MODE`, `SESSION_MODE`, `DB_COMPANY_PUBLIC_MODE` → `enforce` | AC-3, AC-4, AC-12 | Yours / Gustavo's. Nothing needed from us |
| Mongo company ↔ SQL id (`sql_company_id`, DS5) | AC-4 | Still matched by name on both sides |
| Database error text returned to any session | SI-11 | ~351 sites in 52 files; not reachable anonymously. A shared error responder |
| `register-process` no longer used for the Stripe connected account | — | Told you on 11-02; repeating once in case it was missed, then we drop it |

---

## 6. What we closed today, so you know where the package stands

| | |
|---|---|
| `DVK-ADMIN-2026-001` (deployment not observable) | **Closed.** All four criteria met; the alarm path proved end to end today, run `46425368185` |
| Incident record, 2026-11-23 | **Written** — IR-4/5/6 had no artifact for the largest availability event we have had |
| The console's SSP section | **Written.** Vendor staff reading customer data is now disclosed, including your five checks, the audit log and the retention rule |
| `DVK-ADMIN-2026-002`, `-003`, `-004` | **Opened** |

**The package's blocking items are no longer documents.** They are: the CSP switch (§1), the
cookie-session release (ours, one variable), a Twilio token rotation (Gustavo), and §2.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
