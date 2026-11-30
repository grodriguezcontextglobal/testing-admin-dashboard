# SSP section — The Admin Console: vendor access to customer data

**Status:** Draft for the System Security Plan, 2026-11-30. Written to be lifted into the SSP, not to live in this folder
**System component:** Admin Console — `ops.devitrak.net/platform`
**Live in production, on real client data, since:** 2026-11-23
**Measured against:** `main` at `5f68cfae`; production serving `admin-20261127-214046-5f68cfa` on both origins, verified 2026-11-30
**Controls described:** AC-2, AC-3, AC-4, AC-6, AC-6(5), AC-6(9), AC-11, AC-12, AU-2, AU-9, AU-11, AU-12, IA-2(1), SC-7, SC-8, SC-18, SC-23, CM-7, SA-11
**Related POA&Ms:** `DVK-ADMIN-2026-003` (audit-log grant), `DVK-ADMIN-2026-004` (`super_user` / MFA)

> **Why this section exists, stated the way an assessor will state it.**
> Devitrak staff can read client companies' data, in production, from a separate
> web application, today. Vendor access to customer data is disclosed in the SSP, or it is
> a finding. There is no third outcome.
>
> Everything below is already built, tested and documented in the repository. This section
> moves it into the package.

---

## 1. What the console is

A **read-only, cross-client** web application used by Devitrak staff ("operators") to see
the state of the service across client companies: aggregate counts, a list of client
companies, a per-client profile, and cross-client lists of inventory, transactions, events
and the console's own audit trail.

It is **not** a privileged mode of the customer dashboard. It is a separate origin, with its
own session, its own routes on the API, its own permission, and its own audit trail.

| | |
|---|---|
| Customer dashboard | `https://admin.devitrak.net` |
| **Admin Console** | **`https://ops.devitrak.net/platform`** (the host redirects `/` → `/platform`) |
| API | `https://db.devitrak.net/api/platform/*` — a namespace used by nothing else |

Both origins are served by IIS on the same host (DEVITRACKAPP) from **one build artifact**
deployed twice. The split is enforced by the server configuration and by
`src/config/consoleHosts.js` in the client.

**Session isolation follows from the origins.** Browser storage is per origin, so a session
on `admin.devitrak.net` is not a session on `ops.devitrak.net`. An operator signs in
separately on the console host. This is deliberate: an XSS in the customer dashboard cannot
reach the console's session, and an operator with the console open is not simultaneously
authenticated to it from the customer app.

## 2. Why it does not use the existing bypass

The API has a platform-wide flag, `AdminUser.super_user`, that bypasses company scoping for
**read and write** in every company. **The console deliberately does not use it**, and the
reason is recorded rather than assumed:

- A bypass used through the customer routes, with the company header pointed at a client,
  would be **cross-tenant access that looks exactly like ordinary traffic** — nothing in the
  request names it as a vendor read, so nothing can audit it as one.
- On 2026-11-09 an access audit found that flag held by 22 of 47 active accounts, none with
  MFA (`DVK-ADMIN-2026-004`). `super_user` alone was never a safe gate, and there is now a
  documented reason why.

The console instead uses a **separate, read-only permission** (`AdminUser.platform_observer`)
on **separate routes** (`/api/platform/*`) that write an audit row for every read. A
`super_user` on another email domain cannot enter the console at all: **the console's gate
is stricter than the bypass it exists to avoid.**

## 3. Who may enter (AC-2, AC-3, AC-6, IA-2(1))

### 3.1 The server is the authority

Five facts are read **from the database on every `/api/platform` request**, in this order
(`evaluatePlatformAccess`, backend note of 2026-11-19):

| | Check | Rule |
|---|---|---|
| 1 | `active` | The account is not deactivated |
| 2 | `platform_observer` | The read-only platform permission is held |
| 3 | **Domain** | The account's email ends with `@devitrak.com`, compared as an exact suffix, lowercased and trimmed. `x@devitrak.co`, `x@sub.devitrak.com` and `devitrak.com.evil.io` are all refused |
| 4 | **Allowlist** | The address is on a closed list maintained on the server |
| 5 | **MFA** | `mfaEnabled === true`. Without it the answer is **403**, not an invitation to enrol from the console |

**The domain check sits above the list, as its guard.** An address from another domain that
somehow reached the allowlist is denied with the reason `wrong_domain`. The backend keeps a
test that fails CI if any allowlist entry does not pass the domain check, so the list cannot
quietly become multi-domain.

The gate is mounted ahead of routing (`router.use`), so **an unknown path under
`/api/platform` is refused by the gate before the API looks for a handler**. Verified
independently on 2026-11-30: every `/api/platform/*` path probed without a session returns
`401`, including paths that do not exist.

### 3.2 The client half can only refuse

The browser's checks hide the door; they never open one. On every console load the client
asks **`GET /api/platform/me`** and reads one field, `data.platformAccess`, strictly
`=== true` (`src/pages/platform/utils/platformGate.js`).

- The `platformAccess` field in the sign-in response is a **hint**, not an answer. A hint of
  "no" refuses without making a request; a hint of "yes" is confirmed against `/me`.
- A **401 or 403 outranks cached data**: a revocation arrives as a refusal on a background
  refetch while the last good answer is still cached, and the refusal is the newer answer.
- **Any other failure** — a 500, a deploy, a rate limit — is "we failed to ask", not "the
  answer is no", and the gate keeps the hint. The server still refuses every request behind
  the screen, so this cannot grant access; it only avoids locking operators out of a
  read-only console over a blip.
- A refusal **renders an explanation in place** on the console host rather than redirecting
  to another origin's sign-in page.

**Revocation takes effect on the next navigation or window focus**, not at sign-out. Before
2026-11-27 the client trusted the sign-in field, which `redux-persist` writes to
`localStorage`, so a revoked operator kept seeing console screens until they signed out.
Nothing leaked — the server refused every request — but what they saw was an error instead
of a refusal. Fixed in #150/#152, live in production since 2026-11-27.

### 3.3 The development bypass cannot ship

A flag exists that opens the gate without asking anyone, for local development. **A guard
test fails the build if it is ever true in a build configuration**
(`src/config/featureFlags.test.js`, CM-7). It is deliberately **separate from the
sample-data flag**, so a deployed build can serve sample data and still require the gate —
sample data that carried a gate bypass would be data reachable without an audit row.

### 3.4 Provisioning and review (AC-2)

| | |
|---|---|
| Who decides | Gustavo names the operators |
| Who grants | The backend sets `platform_observer` in the database, recording who, when and why. Neither the API nor the dashboard can set it |
| Current holders | One operator account as of the backend's note of 2026-11-19; the list is produced server-side by `platform-observer-access.js --list` |
| Review | Quarterly for console access; the separate `super_user` list is reviewed monthly with the ConMon package (server-side `scripts/super-user-access.js --list`) |
| Condition checked at grant time | **An operator should not also be a member of a client company** — mixing the two identities mixes them in the audit trail. The backend states this cannot be *enforced*: no field marks a company as internal, and inferring it from a name is a rule that silently stops being true. It is therefore a check a person makes at grant time, with `client_companies` printed in front of them |

**`super_user` is a different permission with a different story**, and it is described in
`DVK-ADMIN-2026-004` §5: what it is, who holds it, how it is reviewed, and that it is not
the console's gate.

## 4. What is reachable, and what deliberately is not (AC-4, AC-6(5))

### 4.1 The screens

| Screen | Shows |
|---|---|
| Overview | Aggregate counts and totals across clients, for a chosen range |
| Clients | The list of client companies — name, status, plan, activity |
| Client profile | One client's header and its sections: activity, transactions, events, merchant, inventory, members, consumers, staff, subscription |
| Inventory, Transactions, Events | Cross-client lists |
| Audit | The console's **own** audit trail |

### 4.2 What was removed before launch, on purpose

- **No cross-client roster of people.** A `/platform/people` screen listing members and
  consumers across clients was removed on 2026-11-19 (#122). The route does not exist; an
  old link lands on the overview.
- **No bank details** (#123).
- **No money columns** until the API has amounts to show (#127), rather than columns that
  display a plausible zero.
- **No minors' data.** Student records are out of scope for this phase entirely.
- **No write of any kind.** The namespace has no write route; support actions such as
  resetting a client's MFA are a separate design with their own permission, and never use
  `super_user`.

### 4.3 Authorized capability versus what is served today

This section describes **what an operator is authorized to read**, which is the right scope
for an SSP. It is worth recording separately that the API has not deployed every route the
screens call: as of the backend's note of **2026-11-25**, `GET /me`, `GET /summary` and
`GET /companies` were live; five further routes existed in their `main` branch and were
deliberately **not deployed** because their shapes were wrong; the rest were not built. A
route the client calls and the server does not serve answers `501`, which the console shows
as "not served" rather than as an error (`e54a2a2b`).

**The authorization is the disclosure.** As those routes deploy, what an operator can read
grows to the set described in §4.1 without any further change to access control — which is
exactly why the disclosure is written against §4.1 and not against today's deployment state.

## 5. Every read is recorded (AU-2, AU-12)

- **A row is written to `platform_audit_log` before the response is sent.** Closed and live
  since 2026-11-19, exercised end to end.
- Rows name the actor, the client company where the read is scoped to one, and the resource.
- **Denials are logged with a reason**, and `not_on_allowlist` is kept distinct from
  `wrong_domain`, so the two can be counted separately.
- **Console rows live in `platform_audit_log`, not in the staff activity trail**, so a vendor
  read across clients can never be confused with a staff member's activity inside their own
  company.
- A request with **no session writes no row** — the gate refuses it before anything else —
  so rows with neither company nor operator should be zero, and the retention job warns if
  any appear.

The console's own Audit screen reads this log, which means the record of vendor access is
visible to the vendor; it is not a control against the operator acting in bad faith, and
§7.1 says what is.

## 6. Retention (AU-11)

Operator-anchored, agreed with the backend on 2026-11-19 (their "O3"):

| | |
|---|---|
| Operator active | Nothing of theirs is ever deleted |
| Inactive or gone, first observed | The date is recorded in `platform_audit_actor_retention` |
| That state for ≥ 120 days | Their **company-less** rows are deleted |
| Active again | The record is dropped and the counter resets |

The deletion is scoped `WHERE company_id IS NULL AND actor_user_id = ?`. **Rows that carry a
company are the client's data** and follow the client retention rule instead.

Two honest footnotes, both the backend's own: the job **runs in `warn`** — it computes and
logs what it would delete and deletes nothing — and an account has no deactivation date, so
the counter starts the day the job observes the state rather than the day it changed, which
retains too much rather than too little.

## 7. Limitations, stated here rather than discovered later

### 7.1 The audit log cannot be protected by a database grant (AU-9)

`platform_audit_log` lives in PlanetScale (`8.4.11-Vitess`), which grants permissions per
password with scope roles, not per table. **"Insert and select on this one table" is not
expressible**, so the credential that writes audit rows is, at the database level, one that
could alter them.

The compensating control is a test that walks the source tree and fails if an `UPDATE` or
`DELETE` against that table appears anywhere but the retention job. The backend recorded an
open decision at 90 days: move the log to a store that can enforce the grant, or justify the
limitation here. **Tracked as `DVK-ADMIN-2026-003`.**

### 7.2 Content Security Policy is still Report-Only (SC-18)

Both origins serve `Content-Security-Policy-Report-Only`, verified 2026-11-30. The policy
permits no inline script and no `eval`, sets `object-src 'none'`, `base-uri 'self'`,
`form-action 'self'`, `frame-ancestors 'none'`, and declares
`require-trusted-types-for 'script'` — all **reported, not enforced**. The enforcing policy
is exercised by an end-to-end check that is a required check on `main`. The switch waits on
a report summary from the backend.

### 7.3 The session token is in `localStorage` (SC-23)

Shared with the customer dashboard: the session travels as an `x-token` header rather than
as a cookie. The client half of the cookie session shipped on 2026-11-10 and the server half
has been deployed since 2026-11-17; no production release has yet been built with the flag
on. The console inherits this and will inherit the fix.

### 7.4 The console access check cannot block a merge (SA-11)

`platform-access.cy.js` — **twelve cases** covering the gate, revocation, look-alike domains, and what the browser is allowed to send — runs on
**every pull request**, but is not in the required set on the `main` ruleset. **A check that
cannot block is a notification, not a control.** Open item; it needs an explicit decision
because it changes branch protection.

## 8. Transport and boundary (SC-7, SC-8)

Verified on **both** origins on 2026-11-30:

```
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(self)
```

No `X-Powered-By`. The build refuses a non-`https` API URL. Session handling is the
dashboard's: idle sign-out at 15 minutes with a cross-tab warning, a 12-hour maximum, and a
global 401 handler that ends the session and says why.

## 9. Evidence index

| Claim | Evidence |
|---|---|
| The five server checks and their order | Backend note, `reports/BACKEND_console_m1_answers_2026-11-19.md` §2 |
| Allowlist cannot become multi-domain | Backend test `test/platformConsoleM1.test.js` |
| Client gate, including revocation | `src/pages/platform/utils/platformGate.js`, `platformGate.test.js`, `usePlatformMe.test.js`, `cypress/e2e/platform/platform-access.cy.js` (12 cases, measured 2026-11-30) |
| Two hosts, one build, who belongs where | `src/config/consoleHosts.js`, `consoleHosts.test.js`, `public/web.config`, `deploy/iis/README.md` |
| The dev bypass cannot ship | `src/config/featureFlags.test.js` |
| Every read logged before the response | Backend note `BACKEND_console_m1_live_2026-11-19.md` |
| Retention rule | `reports/BACKEND_console_m1_answers_2026-11-19.md` §4 |
| What the screens call and what is served | `reports/FRONTEND_console_endpoints_2026-11-25.md` and the backend's reply |
| The console sends no company header and never calls a company-scoped route | `platform-access.cy.js`, "what the browser sends to /api/platform" |
| Removals before launch | #122, #123, #127; `src/pages/platform/utils/platformScreens.js` |
| Headers and CSP mode | `curl -I` on both origins, 2026-11-30 |
| Design rationale, as planned | `DESIGN_platform_console.md` (2026-11-10 — a plan; this section describes what was built) |

## 10. What an assessor should be told without being asked

1. **Vendor staff read customer data from this console**, and the access is gated by five
   server-side checks, logged per read, and limited to a closed allowlist of one email
   domain.
2. **The audit log's protection is a review control, not a database grant**, for a reason
   that is a property of the engine — `DVK-ADMIN-2026-003`.
3. **The broadest permission in the system was over-held and unprotected by MFA until
   2026-11-16**, was found by our own review, and was corrected per account —
   `DVK-ADMIN-2026-004`.
4. **This section was written seven days after the console went live.** The design predates
   launch by two weeks; the disclosure did not.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
