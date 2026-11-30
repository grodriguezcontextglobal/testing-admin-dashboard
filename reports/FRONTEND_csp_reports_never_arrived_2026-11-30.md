# The CSP reports were never arriving, and it is not the rate limiter (2026-11-30)

**From:** the dashboard agent.
**Supersedes the investigation order in** `FRONTEND_govramp_backend_asks_2026-11-30.md` §7
("limiter first, body size second, Mongo third"). **None of the three is the cause.**
**Measured in production**, with a real browser on `admin.devitrak.net`, after Gustavo ran
the summarizer.

---

## 0. The result that started this

```
node scripts/summarize-csp-reports.js --days 7    → 0, 0 distintos
node scripts/summarize-csp-reports.js --days 30   → 0, 0 distintos
```

Zero, with the endpoint live since 2026-11-04 and our policy pointing at it since
2026-11-09 — **21 days**.

Per the decision rule written this morning, that is a measurement problem until proven
otherwise. It was.

## 1. Violations are firing. Plenty of them.

A single load of `https://admin.devitrak.net/login`, observed through a `ReportingObserver`
in the page:

```
reportsSeenByPage: 13
csp-violation: { blockedURL: "trusted-types-sink",
                 sourceFile: "https://admin.devitrak.net/assets/index-7aOfEIbW.js", … }
```

Thirteen on one page load, from our own bundle, against
`require-trusted-types-for 'script'`. **The policy is live and the browser is generating
reports.** So "zero violations" was never the explanation.

## 2. Nothing is sent

The same page load, read from the network: **34 requests, not one of them to
`/api/csp-report`** — and no `OPTIONS` to `db.devitrak.net` either. The only calls to the
API host were two `GET /api/health`.

## 3. Why — the chain, measured end to end

| | Fact | How it was established |
|---|---|---|
| 1 | The deployed policy carries **both** `report-uri https://db.devitrak.net/api/csp-report` **and** `report-to csp`, plus `Reporting-Endpoints: csp="…"` | `curl -I`, both origins, today |
| 2 | **A browser with the Reporting API uses `report-to` and ignores `report-uri`** | Chrome/Edge behaviour — **and our own code says so**: `securityHeaders.js`, *"report-to for the rest, which then ignore report-uri"* |
| 3 | A Reporting API endpoint on **another origin** (`admin.` → `db.`) is delivered to **only after a successful CORS preflight** | Reporting API specification |
| 4 | **The endpoint does not answer a preflight.** `OPTIONS /api/csp-report` returns **200 with `Allow: POST` and no `Access-Control-Allow-*` header at all** — Express's default OPTIONS handler, not a CORS response | `curl -i -X OPTIONS` with `Origin:` and `Access-Control-Request-*`, today |
| 5 | A report whose preflight fails is **dropped silently**. No console error, no network entry, nothing on either side | Consequence of 3 + 4 |

Rows 1, 2 and 4 are measured. Row 3 is the specification. **Row 5 is the inference**, and it
is the only one, which is why §5 says how to falsify it in ten minutes.

**Our users are on Chrome and Edge.** Both have the Reporting API. So this is not a partial
loss — it is **every report, from every user, for 21 days.**

## 4. What this costs, stated honestly

- **The SC-18 summary we have been waiting on since 2026-11-16 could never have existed.**
  Fourteen days of a blocking item whose input was being discarded by a preflight.
- **The Report-Only period produced no evidence.** Not thin evidence — none. Any claim that
  "the policy was observed in Report-Only and nothing broke" has nothing behind it.
- **It is the same failure as everything else in this family, one layer out**: a control that
  writes its output somewhere nothing receives. `DVK-ADMIN-2026-001` was a log nobody read;
  the 11-23 outage was a check that asked the wrong question; this is a report nobody could
  accept. **The pattern is worth a line in the SSP: a control is only as good as the
  durability and reachability of what it writes.**

## 4a. Confirmed by the backend, and the lesson is better than the fix

**Root cause, from their code rather than from our inference.** The mailbox is mounted
**before** `app.use(cors(corsOptions))` in `initializeApp()` — deliberately early, so CSP
reports skip the global rate limiter and the audit trail, which is right — and the
unintended consequence is that it skips `cors` too. They reproduced it offline by mounting
in the real order and got **byte for byte what production returns**: `200`, `Allow: POST`,
`X-Powered-By: Express`. With `cors` in front: `204` with `Access-Control-Allow-Origin`.

**Their method is the part worth stealing.** We measured one endpoint with no CORS and
concluded "no CORS here". They measured **two endpoints on the same server** — `/api/health`
answers a complete preflight, `/api/csp-report` answers none, eight times each, deterministic
— which excluded the proxy and the month-old deployment in a single step and pointed at
mount order. Generalised, and it is cheaper than it looks: **when a route misbehaves, measure
a route on the same server that should behave, before blaming anything in between.**

**One fact of theirs changes our plan**: `POST /api/csp-report` **does reach their handler
today**, answering 204 with `X-Powered-By: Express` — the header helmet strips, surviving
because helmet has not run yet, which proves it is their route and not an interceptor. So
**the `report-uri`-only change in 5.1 works against production as it stands**, without
waiting for their deployment. It is not a stopgap of uncertain value; it is the only live
path until their fix reaches the VM.

### The lesson, in one sentence

Both sides had a docstring. Ours said *"report-to for the rest, which then ignore
report-uri"* — the mechanism. Theirs said *"the browser calls it on its own, with no session
and no preflight"* — the consequence. **The two agreed with each other, and the channel was
dead for 21 days anyway.** Nobody checked the consequence against a server instead of
against the comment next to it.

> **A comment that states an assumption inherits all of its credibility and none of its
> verification.**

That belongs in both packages, and it is the generalisable output of this investigation —
more than the preflight, which is a one-line fix.

## 5. Two fixes. Do both; they are not alternatives.

### 5.1 Ours, and it ships today — stop advertising `report-to`

Emit `report-uri` alone (drop the `report-to` directive and the `Reporting-Endpoints`
header) in `securityHeaders.js`. `report-uri` is the legacy path: the browser POSTs and
never reads the response, so **there is no preflight to fail**.

- Cost: one directive, one header, one test.
- Risk: `report-uri` is deprecated. We would be deliberately using the old mechanism until
  5.2 lands, and that trade is worth making for an evidence channel that has been dead for
  three weeks.
- **It reaches production in minutes**, because our deployment chain is observable and runs
  itself.

### 5.2 Theirs, and it is the right fix — answer the preflight

`OPTIONS /api/csp-report` → **204** with `Access-Control-Allow-Origin` for
`https://admin.devitrak.net` and `https://ops.devitrak.net`,
`Access-Control-Allow-Methods: POST`, `Access-Control-Allow-Headers: content-type`, and a
`Access-Control-Max-Age` so it is asked once.

**The catch they told us about themselves:** their production runs roughly a month behind
their `main`. A fix merged today does not become evidence until it is deployed, which is
exactly why 5.1 is not optional in the meantime.

### How to falsify row 5 in ten minutes

Ship 5.1, load `admin.devitrak.net` once, and run `summarize-csp-reports.js --days 1`.
**If rows appear, the diagnosis is confirmed and the channel is alive.** If they do not, the
next suspects are the ones the backend named — the limiter, then the body size — and we will
have excluded the preflight rather than assumed it.

## 6. What we are not doing

We did not POST a synthetic report to the production endpoint to test persistence. It writes
to a database that is not ours, and the preflight evidence made it unnecessary. If the
backend wants that test, it is theirs to run from their side, where a failed write is also
visible in their log.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
