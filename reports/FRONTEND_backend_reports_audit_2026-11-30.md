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

**Corrected 2026-12-01, before anyone quotes it.** This section said the audit row is written
with **no company**. It is not. The backend measured their own middleware on 2026-12-01: with
no header, the row falls back to the last company remembered for that actor and is marked
**`company_source: 'last_seen'`**. The tenant was **inferred, not absent**.

That is a weaker finding than the one published here, and it survives as one: **a trail that
guesses the tenant is not a trail that records it**, and it guesses precisely where tenancy
is ambiguous. With the header the tenant is declared, which is what AU-2/AU-12 ask for. The
fix shipped on 2026-12-01; the sentence below is kept so the correction has something to
correct.

**Why it matters more than it looks.** This is not a convenience header. The consequence
the backend described in 2026-10 is that **an audit row loses its company** — so for a person who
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

**Consequence — corrected 2026-12-01, and the first version overstated it.** This said *a
paying company can be charged from our dashboard and cannot manage the subscription from
it*. Nobody can be charged from the dashboard either: **checkout lives on the same screen,
behind the same `FEATURE_SUBSCRIPTION_PLANS` flag**, which is off in production because the
feature is not proposed for launch (Gustavo, 2026-12-01).

So the finding is not "people are stuck". It is that **the feature was one merge away from
launching without the half that matters after the first payment** — card update, invoices,
cancellation — and nothing in the repository would have said so. Fixed on 2026-12-01: the
page now has a *Manage billing* button, so whenever the flag is turned on, both halves
arrive together. Everything else in that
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

---

# Part 2 — the inverse pass: what we asked and never got back

Run the same day, with the three sweeps inverted. **Six of our asks have no answer, and four
of them because the backend never received the question** — the document was written,
committed here, and never placed in their folder.

It also killed **two pending items that were not pending at all**, which is the other half of
an audit's job.

## 6. The asks with no answer

| Our document | Delivered to them? | Answered? | Still live in the code? |
|---|---|---|---|
| **`FRONTEND_backend_ask_write_refusal_semantics.md`** | **No** | **No** | **Yes — §7** |
| **`FRONTEND_backend_ask_update_large_data.md`** (second ask) | **No** | **No** | **Yes — §8** |
| `FRONTEND_email_wrapper_ask.md` | **No** | **No** | Yes, cosmetic — §9 |
| `FRONTEND_documents_backend_ask.md` | **No** | Partly, elsewhere | **No — §10, resolved** |
| `FRONTEND_school_backend_asks.md` | Yes | **No** | Unassessed — school vertical |
| `FRONTEND_task_queue_changes.md` | Yes | **No** | **No — §10, fixed** |

`FRONTEND_numeric_role_backend_ask_2026-10-14.md` was never delivered either, but was
answered through `BACKEND_fedramp_server_tasks_REPLY_2026-10-19.md`. It is the exception that
shows the channel works when something else carries the question.

## 7. The one that matters: a refused write answers `200`

**Never sent. 212 lines, with the evidence already in it.**

Several write endpoints answer **`200` with `{ ok: false, msg }`** when they decline. Axios
treats `200` as success, so a refusal is indistinguishable from a completed write unless every
call site opens the body. **These writes are chains**, so when step 2 of 6 is refused, steps 3
to 6 run against a state that does not exist and the UI reports success.

Not hypothetical — the document records a user hitting it during a walkthrough:

> *"if you are going to give an error message, it should not be transferred."*

**What we did instead of getting an answer:** guarded all ten endpoints by hand. Verified
today — `src/utils/assignmentWrites.js` plus **eight call sites**, across member assignment,
staff assignment, returns, supplier returns and item deletion.

**The question we never asked** is the one that would let us stop: *which of those ten
actually use `200 { ok: false }`, and which already return a real status?* We guarded all of
them because the client cannot tell the two apart. **A permanent workaround is being carried
for want of one list.**

## 8. The one that can delete a device that is out with somebody

Same document family, second ask, raised 2026-08-27, never sent.

The rule we wanted on the supplier-return flow: **an item that is out with somebody must not
be deleted** — `logistic_status !== "in-stock"` and `warehouse !== 1`. It was built and then
**removed deliberately**, because the data to evaluate it is not in the response: the return
reads from the `inventory.itemsByIds` catalog entry, whose projection returns neither column.
Verified today — `returnToSupplier.js` still carries the comment explaining why the guard is
gone and what would bring it back.

**The consequence, in the document's own words:** *returning items to a supplier can delete an
item that is still assigned to somebody.* The item record goes, the assignment behind it
stays, and nothing on the client can tell.

**The ask is two fields on an existing projection** — `logistic_status` and `warehouse`, both
already rendered by the main inventory table — plus three lines of client code the day they
arrive. **It has never been asked.**

## 9. The email wrapper

Three requests from a meeting, never sent: the company's logo rather than Devitrak's at the
top, *"powered by Devitrak"* at the foot, and the white logo on dark backgrounds. Cosmetic,
customer-visible, and cheap while the template is already being edited. Branding resolves
server-side from `x-company-id`, so the dashboard has nothing to build either way.

## 10. Two items that were pending only in our notes

**Both were carried as open and are not.** Checked because an audit that only adds to the list
is doing half the job.

- **PDF document upload** — recorded as *"NOT DONE / BROKEN"* in the queue-migration audit of
  2026-07-20: a `202 { jobId }` read as a synchronous `data.ok`, so every successful upload
  showed an error. **Fixed.** The component now lives at
  `src/components/documents/DocumentUpload.jsx` and polls `/jobs/owned/:jobId`, calling
  `pollJobStatus(outcome.jobId)`.
- **`PUT /api/document/:id`** — the October ask said the route was undocumented and therefore
  *"el botón de guardar de Edit document falla hoy"*. **The route exists**: `api-payloads.md`
  line 409, `controller/document.js:364`, behind `canManage`. The regenerated contract (W3 of
  the 10-16 reply) answered it without anyone noticing it had been a question.

## 11. What both passes have in common

Part 1's two findings came from reports that never reached **our** repository. Part 2's come
from asks that never reached **theirs**. The same failure, pointing both ways: **a document
that is written and not delivered is indistinguishable, from the other side, from a document
that was never written.**

Neither side was ignoring the other. The channel just has no receipt.

**The cheapest fix is a convention, not a tool:** a report that asks for something is placed in
the other repository's `reports/` the same day it is committed here, and an ask with no reply
after a week is repeated rather than assumed read. Everything in §6 would have been caught by
that.
