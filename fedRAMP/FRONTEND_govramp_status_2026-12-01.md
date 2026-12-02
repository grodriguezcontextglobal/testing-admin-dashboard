# Admin dashboard: GovRAMP status, and what changed since 2026-11-03

**System:** `admin.devitrak.net` and `ops.devitrak.net` — one React SPA, two origins, IIS on DEVITRACKAPP behind openresty
**Baseline:** GovRAMP / FedRAMP Moderate (NIST SP 800-53 rev. 5). First target: the **Single Security Snapshot**
**As of:** `main` at `60ccad95`; production serving `admin-20261201-172433-da73910`. Everything numeric was measured on **2026-12-01**
**Supersedes:** `FRONTEND_govramp_certification_status_2026-11-26.md`
**Scope:** what the browser client owns. Server-side controls belong to the backend's package; rows that wait on them say so.

---

## 1. The short answer

**The package's blocking items are no longer documents.** On 2026-11-26 the finding was *"four documents that do not exist and two switches nobody has thrown."* All four documents now exist. One switch was thrown and the other is one release away.

What replaced them is smaller and sharper:

| | Blocking the Snapshot | Owner |
|---|---|---|
| 1 | **The session token is still in `localStorage`.** `VITE_APP_COOKIE_SESSION` has never been built into a release | **Gustavo** — one variable |
| 2 | **CSP is still Report-Only**, and until 2026-11-30 its evidence channel had never delivered a single report | Dashboard → shipped, awaiting deploy |
| 3 | **The availability check is not running yet** | Gustavo — one `wrangler deploy` |
| 4 | Four POA&M items open, three of them with milestones that are not ours | Mixed |

**Nothing on that list needs code that does not exist.**

---

## 2. What was done, 2026-11-03 → 2026-12-01

Measured from `main`: **119 pull requests, 267 commits, 433 files, +29,307 / −6,898 lines.** By branch prefix: 34 docs, 25 `fedramp`, 24 `fix`, 21 `feat`, 6 Dependabot, 4 chore, 2 POA&M.

### 2.1 Controls built or closed

| | What | Control |
|---|---|---|
| Admin Console | Built, gated and **put into production on real client data** (11-23), on its own origin with its own session | AC-6, AU-2 |
| Console audit log | Every read of a client's data written before the response; denials carry reasons | AU-2, AU-12 |
| Console revocation | The gate asks `GET /api/platform/me` instead of trusting a `localStorage` copy; revocation no longer waits for sign-out | AC-2 |
| Deployment observability | `version.json`, an external check, a drill that proves its own alarm, and a release refused when its `web.config` cannot be parsed | CM-3, SA-10, AU-6 |
| MFA | Admin reset by email link, recovery codes, exhaustion check | IA-2(1) |
| Supply chain | SBOM on every release, gitleaks over history, CodeQL, secret scanning, Dependabot | SA-10, SR, CM-8 |
| Change control | Ruleset active with required checks; releases built by Actions; the server installs only a zip whose SHA-256 matches | CM-3, CM-4 |

### 2.2 The four package artifacts, all written in the last three days

| Artifact | State |
|---|---|
| `POAM_2026-11-18_deploy_not_observable.md` | **Closed 11-30**, with a correction in §8.1 and a cadence correction in §8.6 |
| `INCIDENT_2026-11-23_both_origins_500.md` | **Written 11-30**, including the IR-6 notification rule |
| `SSP_admin_console_section_2026-11-30.md` | **Written.** Vendor staff reading customer data is now disclosed |
| `POAM_…_site_availability_not_observed` (002), `…_audit_log_grant_limitation` (003), `…_super_user_held_without_mfa` (004) | **Opened 11-30** |

### 2.3 Defects found and fixed in the last two days

Each of these was invisible until something measured it.

- **CSP reports had never arrived.** The policy named `report-to`, so browsers used the Reporting API, which needs a CORS preflight the endpoint does not answer. **21 days, every user, no trace on either side.** Fixed by naming `report-uri` alone (#168).
- **A supplier document could not be opened.** The screen linked the stored S3 address, which is private, so it answered `AccessDenied`. Every other document screen asks the server to sign a link first; this one did not (#171, after #164 moved the error inside a frame without fixing it).
- **Three console columns read names the server does not send** — `group`/`deviceName`, `at`/`createdAt`, `deviceCount`/`devicesAssigned`. A column reading an absent name renders blank, which on screen is indistinguishable from "no data" (#174).
- **The assistant flag could never reach a build.** Read by `src/`, passed by nothing in `.github/`. Second occurrence of that exact failure; now a test fails when a readable flag is not released (#166).
- **The activity-log filter was a ten-item constant** while the server had the full vocabulary, already missing `PLAN_CHANGE` and `PLAN_LIMIT_REACHED` (#175).
- **Subscription cancellation has never worked.** The client POSTs to a path mounted only as GET and DELETE. Not silently: it shows an error and cancels nothing. **Not fixed by switching to DELETE, deliberately** — that handler ignores the body, so "cancel at period end" would become "cancel now" (#177).
- **`x-company-id` reached only five route families**, so audit rows for receiver, event, document and transaction carried an *inferred* tenant rather than a declared one (#170).

### 2.4 Corrections we made to our own findings

Recorded because a package whose numbers do not survive checking is worth less than a smaller one that does.

| Claim | Correction |
|---|---|
| "The 11-23 drill proved the alarm fires end to end" | It died at the sampling step because production was down. Real evidence obtained 11-30 |
| "The audit row is written with no company" | It falls back to the last remembered company, marked `last_seen`. **Inferred, not absent** |
| "A paying company can be charged and cannot manage billing" | Nobody can be charged either — checkout is behind the same unlaunched flag |
| "The plans page has been invisible for 20 days" | Not a finding. The feature is not proposed for launch |
| "Criterion 2 is met: visible within 20 minutes" | The alarm fires, but the check runs ~once every ten hours, not every ten minutes |
| "A data bug lets a device be assigned against a missing verification" | The interceptor rejects and the chain stops. **Retracted the same day** |

### 2.5 Configuration and pipeline

- The `production` environment went from **zero variables to nine**, every one of them stating an intent that was previously indistinguishable from an omission.
- The API contract was **regenerated after 46 days** (513 endpoints, 443 with payloads), and the contract guard's allowlist fell from **eight entries to two**.
- Tests went from **5,005 (11-06)** to **5,681 in 338 files**, all passing. Lint at 0. `npm audit --omit=dev`: 0 critical, 0 high, 0 moderate, 2 low (accepted `quill`, review 2027-02-10).

---

## 3. Control status, measured 2026-12-01

### Met

AC-2, AC-3, AC-6 (console access, five server-side checks), AC-7, AC-11, AC-12, IA-2 recovery codes, IA-5, SC-7, SC-8, SC-13, SC-28, SI-2, SI-10, SI-11, AU-2, AU-12, CM-3, CM-4, CM-7, SA-10, SA-11, SR, CM-8.

### Partial, with the reason

| Control | Why |
|---|---|
| **IA-2(1)** | Enforcement is a browser gate at sign-in. **Every account that has signed in since it shipped on 09-21 has MFA — 11 of 11.** Of the 38 without it, 32 have never signed in and 6 last signed in before the gate. The population cannot shrink by itself because nothing is ever disabled |
| **SC-18** | Report-Only on both origins. The `report-uri` fix is merged and awaits a deploy; until a summary shows rows, this control has no collected evidence |
| **AC-4** | The Mongo company is still matched by name; `COMPANY_CONTEXT_MODE` governs the SQL side and is `warn`. Backend |
| **AC-8** | The system-use notice text is unapproved by legal |
| **CM-3** | Required approvals: 0, by decision of 10-29. The maintainer's merge is the approval |
| **CM-6** | A flag the release cannot pass is now caught by a test; the control is otherwise satisfied |
| **AU-9** | PlanetScale cannot express per-table grants. Compensating control plus `DVK-ADMIN-2026-003` |
| **CP-2, SI-4** | Deployment is observable; **availability is not, and the version check runs ~3 times a day** |
| **IA-5(7)** | A Twilio credential remains in public git history. **Decision 12-01: out of scope** — the code is gone and SendGrid is used; the GitHub alert closes when that account is cancelled |

### Open

**SC-23.** The session token is in `localStorage` and travels as `x-token`. The client half shipped 11-10 and was tested against production 11-17. **No release has been built with the flag on.** This row is ours and nobody else's.

---

## 4. What is left, by owner

### Gustavo

1. **`VITE_APP_COOKIE_SESSION=true`** and a release. SC-23, the only Open row we own. 21 days.
2. **`wrangler deploy`** for the status worker. Until then the availability check watches nothing and `DVK-ADMIN-2026-002` is where it was.
3. **Run `summarize-csp-reports.js --days 1`** once the `report-uri` change deploys. Rows mean three dead weeks are over; zero means the rate limiter is next, not the enforce switch.
4. **`VITE_APP_CSP_ENFORCE`** after that evidence exists.
5. **The console access E2E as a required check.** It runs on every PR and cannot block a merge.
6. **`publish: false`** — whether the dashboard appears on the public status page. Today a customer who cannot open it reads "All systems operational".
7. **The audit trail of 11-16**, which closes `DVK-ADMIN-2026-004` M4 either well or honestly.
8. **Two product decisions** surfaced by the contract: the push-notification button calls a route that does not exist, and subscription cancellation calls a path with no POST.
9. **SA-9:** of nine external services, only Amazon S3 in `us-east-2` sits inside an authorization boundary covering what we run — and only because of where our buckets are.

### Backend

The CSP preflight fix, `COMPANY_CONTEXT_MODE` and the other modes to `enforce`, the Mongo↔SQL company link, the AU-9 engine decision by **2027-02-15**, and MFA enforced server-side for `super_user` (`DVK-ADMIN-2026-004` M8).

### Dashboard

The closing evidence for `DVK-ADMIN-2026-002` once the worker is deployed: an **observed** run history and a drill whose log shows every step. Both are things we assumed last time and will not assume again.

---

## 4b. One thing that must be closed before the first real user

**Deleting a document does not delete the file.** Found 2026-12-01 while tracing why a
supplier document would not open. The server's delete helper does not recover the object key
from a stored URL, so the `DeleteObject` names a key that does not exist — and **S3 answers
`204` either way**, because deleting an absent object is not an error. The record goes from
the database, the API reports success, **and the PDF stays in the bucket.**

Our side carries the end of that: `ViewDocument.jsx` shows *"Document deleted successfully"*
on that response. The client cannot verify a storage deletion, so the sentence is ours to
word more carefully until the helper is fixed.

**Severity today: none, and that is a fact rather than a mitigation.** Gustavo, 2026-12-01:
there are no real users and no real customer data, and the bucket can be emptied. So nothing
is exposed and no retention period is running.

**Why it is written down anyway.** A control is assessed on how the system will operate, not
on how empty it is today, and the mechanism does not improve by itself: on the first day a
real customer deletes a real document, the system will report a deletion that did not happen.
**Emptying the bucket is cleanup, not a fix** — it removes today's files and leaves the
behaviour. This belongs with go-live rather than with this month's package:

- **Blocking the first real customer upload:** the server's key extraction and delete path,
  with tests (owner: backend).
- **Ours, cheap, any time:** stop claiming more than we can verify in the success message.

This note exists because the week's lesson was exactly this shape twice over — a defect
fixed while its record was never written, and a control whose silence looked like success.

---

## 5. The pattern worth carrying into the assessment

Six times in two weeks the same shape appeared, and it is the most useful thing this period produced:

> A log nobody read. A check that asked the wrong question. A report channel nobody could accept. A monitor that does not run on its cadence. A column that renders blank. A flag the release never passes.

**Every one looked alive from the outside and was not, and none of them failed.** They produced no error, no warning and no red run — which is why each was found by measuring rather than by watching.

Two sentences from this period belong in the SSP, and the second is the backend's:

> A control is only as good as the durability and reachability of what it writes.

> A comment that states an assumption inherits all of its credibility and none of its verification.

And a third, added 2026-12-02 after the same shape appeared twice more in two days — a
command answering `0` for a rule that does not exist, a mailbox answering `204` to a report
it never received, and a `DeleteObject` answering `204` for a key that was not there:

> **A response channel that cannot distinguish "no" from "I did not understand the question"
> reports success for both.**

That one is the backend's, and it names why none of these failures produced an error: each
answer was well-formed, affirmative, and about something other than what had been asked.

**The companion lesson, which cost two of us a wrong conclusion this week.** Both of those
traps were already written down — in a note on one side, in a header comment on the other —
and both were walked into anyway. **A rule that is recorded and not applied is
indistinguishable from a rule nobody wrote.**

🤖 Generated with [Claude Code](https://claude.com/claude-code)
