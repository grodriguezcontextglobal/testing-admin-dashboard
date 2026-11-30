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

## 1. The CSP report summary (DS1) — **we were wrong about why it was stuck, and it corrects in our favour**

**Correction, same day, before you act on the first version of this section.** It said the
deployed policy has no `report-uri` and that the Report-Only period therefore collected
nothing. **That is false, and the mistake was ours.** Measured on both origins today:

```
Content-Security-Policy-Report-Only: … report-uri https://db.devitrak.net/api/csp-report; report-to csp
Reporting-Endpoints: csp="https://db.devitrak.net/api/csp-report"
```

It has been there since **2026-11-09 21:04 UTC** (our PR #78, `f89366f4`), four days after
you shipped the mailbox — and our own status note of **11-10** says so in plain words. The
claim that it was missing was true on 2026-11-02, and it survived in our working notes
from that date into this report without once being re-measured. Checked while correcting
it: **the published status notes never repeated it** — 11-10 records the endpoint going
live, and the 11-17, 11-25 and 11-26 reviews say only that the summary is owed. The error
was confined to this report, and it is corrected here.

**So the position is the opposite of the one we sent you.** There is no missing endpoint and
nothing to build. **Roughly three weeks of real reports should be sitting in `CspReport`**,
and `node scripts/summarize-csp-reports.js --days 7` should return rows rather than the zero
you reasonably predicted from what we told you. Please do not treat zero as the working
assumption — if it *is* zero with the endpoint live for 21 days, that is a different and
more interesting finding (reports not arriving at all), and we would want to know.

**What we are asking for now is one command's output**, not a design decision: the summary,
grouped as your reader groups it. The run is a query against production, so it is Gustavo's
to authorise — we are asking him in the same breath as this.

**What we do with it the moment it lands:** narrow `img-src` (today it is `https:`, which is
the one genuinely loose directive), finish D2, set `VITE_APP_CSP_ENFORCE=true`, release.

**The known blockers are closed on our side already**, so unless the summary shows something
new, that path is short:

| Known blocker | State |
|---|---|
| `fetch(dataUrl)` in member import | Fixed, #41 |
| S3 document iframes (`devitrak.documents.admin.dashboard`) | In `frame-src`, #44 |
| Iconify fetching from `api.iconify.design` | Icons bundled into the app, #47 |

**One thing worth saying about the 14 days.** The summary was late, and we spent part of
that time waiting on a blocker that did not exist and that our own notes had already
refuted. The lesson belongs on our side of the table: a status note repeated for three
weeks is not a measurement.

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

---

## 7. Answered the same day — what came back, and what it lands on

Every ask above was answered by the backend on 2026-11-30, some hours after it was sent.
Recorded here so this file is the whole exchange rather than half of it.

| Ask | Answer | Where it now lives |
|---|---|---|
| §1 CSP | **The mailbox has existed since 11-04** (`POST /api/csp-report`, `routes/cspReport.js`, mounted before the global middleware, own 16 kb parser, no session, per-IP limit, always 204, rows in `CspReport` expiring at 30 days). The reader is `node scripts/summarize-csp-reports.js --days 7 [--json]`. **And our policy has been pointing at it since 11-09** — see the correction at the head of §1 | Nothing to build on either side. Gustavo authorises the run |
| §2 `super_user` | **Our reading confirmed line by line** (`controller/admin.js:253`, `middlewares/authorizeMongoPermission.js:41`). M8 is one condition away; they will not implement it without Gustavo, because conditioning the bypass can lock out a live operator mid-session | `DVK-ADMIN-2026-004` §3.6 |
| §2 M1 / M7 | Scripts exist: `scripts/super-user-access.js --list`, `scripts/mfa-coverage.js`, `scripts/staff-inactivity.js`. Read-only production queries — **Gustavo runs them or authorises it** | `DVK-ADMIN-2026-004` M1 |
| §2, the five people | Not reconstructable from the repository, and they declined to guess. The evidence is `logs\evidence\super-user-cleanup-*.txt` on the VM, one row per revocation | **Ask for that file** — it is also M4's artifact |
| §3 the 90-day clock | Their entry `APP-2026-015` dates detection **2026-11-18**, so **2027-02-15**, not our 2027-02-17. Theirs wins: two entries for one limitation must not differ silently | `DVK-ADMIN-2026-003` header and M2 |
| §3 the test | `test/platformConsoleM1.test.js` line 602, assertion at 630; green run `46440666440`, `main` at `aeb2aac` | `DVK-ADMIN-2026-003` M4, **done** |
| §3 retention | `PLATFORM_AUDIT_RETENTION_MODE`, default `warn`, in `warn` in production. They will tell us before it flips. New today: `Company.offboardedAt` (`4d5f6b2`) so the 120 days will count from a real offboarding date | `DVK-ADMIN-2026-003` M5 |
| §4 availability | **They have one** — `cloudflare/status-worker`, one-minute cron, D1 history, Teams webhook, status page, unconditional. It watches **one** origin via `TARGET_ORIGIN` and **would not have caught our 11-23** | `DVK-ADMIN-2026-002` M1, with a recommendation to extend it rather than build a second one |

**Corrections they made to our §5 list, which we take as given:**

- **SI-11 is much smaller than we said.** Measured on their `main` today: **0**
  `JSON.stringify(error)` and **14** raw `msg: error` across 13 files — of which ~6 are their
  own `error.message`, 2 are axios `error.response.data` and 2 are comments. The shared
  responder exists: `helpers/errorResponder.js`. **Caveat that matters to us: it is in
  `main` and not deployed**, so production still answers the old way.
- **Twilio code is gone** as of today (their PR #133 — controller, route and the four
  `TWILIO_*` out of `.env.example`). **The rotation is still owed**: deleting the code does
  not invalidate the key. Our IA-5(7) row does not move.
- **`localhost` is still in the production CORS allow-list** — `:5522`, `:5523` and `:3791`,
  with a test pinning the count at three, so the day it drops to zero it shows in a diff.

### Three clarifications from their second reply, 2026-11-30

**1. Nothing on their side ever recorded "zero rows".** They checked rather than assumed:
the four documents they touched today — `POAM.md`, `SA9_external_services.md` and both
`GOVRAMP_status` files — mention CSP nowhere. The prediction lived only in the message to
us, and it is withdrawn. What they passed to Gustavo is the inverted expectation: ~21 days
of real reports, window starting 2026-11-09, **both `--days 7` and `--days 30`**.

**2. A near-zero result would be ambiguous — and the ambiguity is not where either of us
first thought.** We wrote, from their header comment, that a Mongo write failure would be
indistinguishable from "no violations". **They read the route instead of trusting the
comment, and corrected it**: the catch logs `CSP report could not be stored` with the error
message and *then* returns 204 (`routes/cspReport.js`, `createCspReportHandler`). For that
path, "stored" and "not stored" are distinguishable, and the package can say so.

**The two paths that are genuinely silent are the ones that matter more**, and the first is
the likely suspect for us specifically:

| Drop path | Trace | Why it matters here |
|---|---|---|
| **Rate limiter** — default **60 reports per minute per IP** (`CSP_REPORT_RATE_MAX`) | **None at all** | One page load that violates a policy in a loop — a sprite, a retry, a widget — burns that in seconds. **And behind one corporate NAT, many of our users share an IP**, so a single busy client can silently consume the budget for everyone at that site |
| **Malformed or oversized body** (>16 kb) | **None** | Same shape, smaller population |
| Mongo write failure | **Logged** (`warn`) | The one we assumed was silent, and is not |

**Their order to investigate a thin result: limiter first, body size second, Mongo third** —
because the third one would have told us.

**Two caveats they attached to the logging that does exist**, and the second is the sharper
one: it is `warn` rather than `error`, so it does not stand out in a scan; and it goes to
the application log that is the subject of their `APP-2026-002` — **per-process rotation was
overwriting its own recent entries**, and the fix is not deployed. *A line that was written
and then lost is not evidence either.* That is the `DVK-ADMIN-2026-001` shape for the third
time in one afternoon, and at this point the pattern deserves a name in both packages: **a
control is only as good as the durability of the thing it writes.**

### The decision rule this gives us, which is the useful output

**A thin CSP summary is not permission to switch to enforce.** The three drop paths above
mean under-reporting is the expected failure direction, and the consequence of acting on an
incomplete report is asymmetric:

- A summary with findings → we fix them, narrow `img-src`, enforce. Evidence used correctly.
- A summary that is **empty or implausibly small** → that is a measurement problem until
  proven otherwise, and enforcing on it means **enforcing blind on exactly the violations we
  failed to collect**. In a browser, that is a blank screen for whoever hits the directive
  we never saw.

So when the run happens: if it returns findings, we proceed. If it returns little or
nothing, the next step is the limiter, not the switch. Written here so the decision is made
now, while nobody is impatient, rather than on the day the number comes back small and the
switch looks one click away.

**3. Their production is roughly a month behind their `main`, and that bounds what we can
cite.** The SI-11 sweep, `errorResponder.js`, the Twilio removal and everything else merged
today are **in `main` and not deployed**.

For this particular artifact it cuts in our favour: a CSP summary read from production is
evidence **about production**, collected by the system that is actually serving users, which
is exactly what an assessor wants. But the general rule has to stay sharp in both packages:
**"merged" is not "running", and a control evidenced from `main` is evidenced about a system
nobody is using.** We learned our own version of that on 2026-11-18 and it cost us a POA&M.

---

### One finding of theirs that lands on our package

Their `docs/SA9_external_services.md` §5, filled today: **of the nine external services, only
one — Amazon S3, `us-east-2` — sits inside an authorization boundary that covers the
offering we actually run.** MongoDB and Cloudflare are authorized only for their separate
government products, and Microsoft 365 Commercial is on the GovRAMP list at status **Core,
not Authorized**.

That is an SA-9 question rather than a dashboard control, and it is bigger than anything in
this file. It belongs in front of Gustavo before it belongs in D2, because the answer may be
a procurement decision rather than an engineering one. Their `docs/POAM.md` carries 25 open
findings today, and `docs/GOVRAMP_status_2026-11-30.md` is the counterpart to our own.

**Two caveats they asked us to keep attached to that headline, and they are right that a
one-line summary loses both:**

- **S3 is inside the boundary because of our configuration, not because of the service.**
  The buckets happen to be in `us-east-2`, one of the four regions AWS names in that
  perimeter. **A bucket created elsewhere would end that**, which makes it a property worth
  a guard rather than a sentence — and our document bucket,
  `devitrak.documents.admin.dashboard`, is in `us-east-2` today, which we can confirm only
  as far as our own evidence goes: it is the host allowed in the deployed CSP's `frame-src`,
  read today. The authoritative statement about where buckets are created is theirs.
- **The GovRAMP product list was read only in part**, because it paginates. An absence in
  their table means *"not in the rows we could read"*, **not "confirmed absent"**. Cite it as
  an open question about MongoDB, Cloudflare and Microsoft 365, not as a finding against
  them.

Both are in §5 and §5.1 of their document. Quote the caveats with the headline or do not
quote the headline.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
