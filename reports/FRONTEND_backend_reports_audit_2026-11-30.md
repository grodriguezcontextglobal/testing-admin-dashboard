# What the backend asked for, and whether the dashboard did it (audit, 2026-11-30)

**Scope:** every `BACKEND_*.md` report in this repository's `reports/` **and** in the
backend's `reports/` folder — 26 distinct documents. **Verified against the code**, not
against our own notes.
**Why:** the suspicion that backend reports had been delivered and never acted on. It is
partly true: **four things were asked for and are not in the code**, and one of them has
been open for 56 days.

---

## 0. The headline

| | Finding | Age | Ours to fix |
|---|---|---|---|
| **A** | **`x-company-id` is still sent on only five route families.** The backend asked for it on all `/api/*` on **2026-10-05** and called it "a one-line change in `COMPANY_ID_ROUTE`" | **56 days** | Yes |
| **B** | **The Stripe Billing Portal route is never called.** Built and documented 2026-11-06 | 24 days | Yes |
| **C** | **Our activity-log action list is hardcoded and short.** The backend's full vocabulary route is never called, and their note says our list "se ha quedado corto" | 56 days | Yes |
| **D** | **11 backend reports exist only in their folder** and were never copied here | up to 74 days | Process |

Everything else checked out. §3 lists what was verified as **done**, because an audit that
only reports failures is not an audit.

---

## 1. Finding A — the company header, and why it is an audit problem rather than a header problem

**What they asked**, `BACKEND_activity_log_REPLY_2026-10-05.md` §4, verbatim:

> *"Mandar `x-company-id` en todas las rutas `/api/*`, no solo en
> `staff|admin|company|stripe|nodemailer`. Hoy `/api/receiver`, `/api/event`,
> `/api/document` y `/api/transaction` no llevan ninguna cabecera de compañía. Para esas
> rutas el servidor deduce la compañía si el autor pertenece a una sola. **Si pertenece a
> varias, el registro queda sin compañía**, y entonces solo lo ve un super_user de
> plataforma en el reporte."*

**What the code says today** — `src/api/sessionHeaders.js:112`:

```js
const COMPANY_ID_ROUTE = /\/api\/(staff|admin|company|stripe|nodemailer)(\/|$)/;
```

The same five families, unchanged. **The ask was never done.**

**Why it matters more than it looks.** This is not a convenience header. The consequence
the backend describes is that **an audit row loses its company** — so for a person who
belongs to more than one company, their actions on receivers, events, documents and
transactions are recorded against no company at all, and become visible only to a platform
`super_user`. That is:

- **AU-2 / AU-12 completeness**: the audit trail is the control, and rows that cannot be
  attributed to a tenant weaken it exactly where a multi-tenant system needs it most.
- **AC-4, in the direction nobody checks**: we spent November making sure every SQL lookup
  *names* its company. These four route families still name nothing.

**It is one line, and it is not a trivial change.** Widening the regex sends a company
header on routes that have never carried one, into a server where `COMPANY_CONTEXT_MODE` is
still `warn` and the Mongo↔SQL company link is still matched by name. **It needs its own
pull request, a guard test, and a word to the backend before it ships** — not a quiet edit.
`CLAUDE.md` documents that table as the route-scoped default, so the documentation moves
with it.

## 2. Findings B and C

### B — `POST /api/company/subscription/portal` is never called

`BACKEND_subscription_plans_REPLY_2026-11-06.md` §6.1 documents the Stripe **Billing
Portal**: `{ ok: true, url }`, same permission as Checkout, 409 when the company has no
subscription.

Measured: the client calls `company/subscription` and `company/subscription/checkout` and
**nothing else**. No reference to `portal` anywhere outside React's `createPortal` and the
family "My Devices" portal.

**Consequence:** a paying company can be charged from our dashboard and cannot manage the
subscription from it — no card update, no invoices, no cancellation. Everything else in that
contract **is** wired (checkout, the subscription read, the 403 cap notice), which is what
makes this one look like an oversight rather than a decision.

### C — the activity-log vocabulary is hardcoded, and stale by construction

`src/pages/Profile/staff_activity/utils/staffActivityLogUtils.js` declares ten actions, from
a document older than the contract:

```
LOGIN LOGOUT FORCE_LOGOUT CREATE UPDATE DELETE ASSIGN UNASSIGN IMPORT EXPORT
```

The backend's reply says the complete list comes from **`GET /api/admin/activity-logs/vocabulary`**,
and says our list had fallen short. It has fallen further since: their 11-06 subscription
contract writes **`PLAN_CHANGE`** and **`PLAN_LIMIT_REACHED`** to the same log. Neither is in
our list, so neither can be filtered for in the staff activity screen.

**A filter built from a constant goes stale silently** — it does not error, it just stops
offering things that exist. Reading the vocabulary is the fix, and it is the same shape as
the CM-6 lesson from this week: a declaration that nothing re-checks.

### One to confirm, not a finding

`POST /api/db_item/inventory-export` appears in their action→route table and is not
referenced in `src/`. Our exports go through the background-job tracker, so this may simply
be a different path for the same thing. **Worth one question rather than a change.**

## 3. What was verified as done

| Report | Ask | Status in code |
|---|---|---|
| A5 MFA reset email, 2026-10-30 §4 | Login gate on `mfaResetEmailRequired`; staff profile on `resetEmailSent` | **Done** — `utils/mfaResetEmail.js`, `staff/detail/utils/mfaReset.js`, both with tests |
| Subscription plans, 2026-11-06 | Checkout, subscription read, 403 cap handling | **Done** — `planLimit.js`, `PlanLimitNotice.jsx`, `SubscriptionPlansPage.jsx` (portal excepted, §2B) |
| Login lockout, 2026-10-21 | Show `attemptsRemaining` | **Done** — `utils/loginLockout.js` |
| Email branding, 2026-10-07 | *"El dashboard no tiene que cambiar nada"* | **Nothing owed** |
| Activity log shape, 2026-10-16 W4 | Actor without a session (`staff_member_id: null`) | **Done** — `logActor` handles it, and cites that report |
| Console contracts, 2026-11-19 → 11-25 | Five exchanges | **Answered**, each with a `FRONTEND_*` reply in this folder |
| Expired document on assign, W7 | 422 on assignment | **Not built on the server**; nothing owed yet |

## 4. Finding D — eleven reports that never reached this repository

`BACKEND_*.md` in the backend's folder but not in ours:

```
activity_log_REPLY_2026-10-05          ← finding A lives here
answers_2026-09-17
backend_pending_REPLY_2026-10-16
consumer_app_preguntas_REPLY_2026-10-15
consumer_token_REPLY_2026-10-22
deploy_readiness_REPLY_2026-09-17
email_branding_devitrak_assets_REPLY_2026-10-07
fedramp_a5_reset_email_step_REPLY_2026-10-30
fedramp_backend_blockers_REPLY_2026-11-04
login_lockout_password_policy_REPLY_2026-10-21
subscription_plans_REPLY_2026-11-06    ← finding B lives here
```

Not being here does not prove nobody read them — A5 and the blockers reply were clearly
acted on. **But both findings with real code consequences come from this list**, and the two
that were fully implemented are the two whose work happened the same week they arrived.
**A report that is not in the repository is a report that cannot be re-read when the context
is gone.**

## 5. How this was done, so it can be run again

Three sweeps, none of which needed judgement to produce the candidates:

```bash
# 1. which backend reports never reached us
comm -13 <(ls reports/ | grep ^BACKEND_ | sort) \
         <(ls ../../server-testing/reports/ | grep ^BACKEND_ | sort)

# 2. every section where a backend report asks the dashboard for work
grep -niE "^#+.*(necesitamos de vosotros|dashboard work|what the dashboard)" BACKEND_*.md

# 3. every endpoint they documented that our client never names
grep -ohE "/api/[a-z0-9_]+(/[a-z0-9_-]+){0,2}" BACKEND_*.md | sed 's#/api/##' | sort -u
# then, for each: grep -rqs "$e" src/
```

Sweep 3 is the one that found the Billing Portal: **64 endpoints documented, 12 never named
in `src/`**, of which most are server-internal, consumer-app or admittedly not built. It is
worth running after every contract report.

**Limit of this audit, stated plainly:** it checks what the **backend asked of us**. It does
not check the other direction — questions we asked that were never answered. That is a
second pass, and the same three sweeps invert cleanly.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
