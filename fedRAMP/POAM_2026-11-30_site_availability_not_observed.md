# POA&M — Nothing observes whether the site is up

**Item ID:** DVK-ADMIN-2026-002
**Opened:** 2026-11-30
**Status:** Open
**Risk:** Moderate
**Controls:** CP-2, SI-4, IR-4, IR-5, AU-6
**Asset:** `admin.devitrak.net` and `ops.devitrak.net` — one React SPA, two IIS sites on DEVITRACKAPP behind openresty
**Point of contact:** Gustavo Rodriguez (DEVITRACKAPP is reachable only by Remote Desktop)
**Predecessor:** `POAM_2026-11-18_deploy_not_observable.md` (`DVK-ADMIN-2026-001`), closed 2026-11-30. Same weakness class, one layer further out
**Source of discovery:** The incident of 2026-11-23 — `INCIDENT_2026-11-23_both_origins_500.md`
**Target completion:** **2026-12-07** (proposed; one working week)

---

## 1. The weakness

**No check anywhere asks whether the site answers.** Both production origins returned 500 on
every request for about three hours on 2026-11-23, and the first thing to notice was a
person doing a cold load, roughly an hour after it began.

The predecessor item built a monitor that lives outside DEVITRACKAPP and reports when the
deployed version is not the released one. That monitor worked, stayed green throughout, and
was right to: **it answers a different question.** Stated as an assessor would:

| Question | Answered by | State |
|---|---|---|
| Is production serving the release we published? | `deploy-check.yml` | **Yes**, since 2026-11-23, alarm proven 2026-11-30 |
| **Is production answering at all?** | — | **Nothing** |

## 2. Why the gap is not obvious, and therefore worth writing down

Three observers failed independently on 2026-11-23, which is what makes this a control gap
rather than an unlucky day.

**2.1 — A browser already open cannot see it.** The service worker serves the app shell
from its precache, and the API is on a different machine and was healthy. Every session
already open went on working for hours. **Any availability check that runs through a
warm browser measures the cache, not the server**, and so do all the people best placed to
report an outage.

**2.2 — The version check declined to conclude, correctly.** At 16:12:57, mid-outage, it
ran and reported success without requesting the site once: the latest release was 14
minutes old, inside the 20-minute deploy window, so the job stopped before sampling. That
tolerance is deliberate and right for its own question. But **an incident response produces
a run of releases 20–40 minutes apart**, which is exactly when this check is most likely to
be inside its window — so the one monitor we had was at its least able to notice precisely
when it mattered most.

**2.3 — A red run is not an alarm.** The 16:19 drill went red at the sampling step because
the site was down, and that red was read for five days as proof that the alarm path worked.
See `DVK-ADMIN-2026-001` §8.1.

## 3. Impact

**Availability only**, and the honest rating is Moderate rather than High: the failure mode
refuses requests, it does not serve them wrongly. No data was exposed, altered or lost on
2026-11-23 and none could be by this cause.

What the gap costs an assessment:

- **CP-2 / SI-4.** "How do you know production is up?" currently reduces to "someone would
  open it". The system has one measured counter-example, three hours long.
- **IR-4 / IR-5.** Detection time is an incident-response metric. Ours for the only
  incident on record is *not determinable* — bounded to a one-hour window, by hand.
- **Anyone new to the site is the whole exposed population.** A cold load is a new user, a
  new device, a signed-out session, or a client opening the link for the first time. The
  outage was invisible to existing users and total for everyone else.

## 4. Remediation

### M1 — An availability check, outside both machines · owner dashboard · due 2026-12-07

A scheduled workflow, in GitHub Actions rather than on DEVITRACKAPP, that requests **both
origins** and asserts an HTTP 200 with the expected content type. Design constraints, each
one learned from 2026-11-23 rather than invented:

- **Unconditional.** No deploy window, no release-age gating, no skipping. Availability has
  no "slow but fine" state that looks like a 500.
- **Both origins.** `ops.devitrak.net` is a separate IIS site. It went down with the other
  one, and the console on it is now the subject of an SSP section.
- **Server-side request, no browser, no cache.** `curl` has no service worker, which is the
  whole point; send `no-store` and a cache-busting parameter anyway, because openresty sits
  in front and is not ours.
- **Two consecutive failures before alarming**, the same "tolerate slow, alert on stuck"
  rule as the predecessor — a single sample can be confidently wrong.
- **Alarm the same way:** a red run plus an issue that outlives the run's retention, closing
  itself when the site answers again.
- **It has to actually run, at the stated interval, and that has to be checked.**
  Added 2026-12-01 from `DVK-ADMIN-2026-001` §8.6: the existing deployment check
  declares `*/10 * * * *` and GitHub honours about **one run in sixty** — eight
  scheduled runs in 3.4 days, one every ten hours. **A monitor's cadence is a
  property to measure, not to declare**, and a check that runs three times a day
  cannot answer a question whose threshold is twenty minutes. Whatever this
  milestone builds, its closing evidence must include the observed run history, not
  the cron line.
- **It has to reach a person.** Added 2026-11-30, with the notification rule in
  `INCIDENT_2026-11-23_both_origins_500.md` §7.1: the alarm is delivered to the point of
  contact named there, by a route that does not require anyone to be looking at the Actions
  tab. **A red run nobody is subscribed to is a log, not a notification** — which is the
  mistake this whole family of items keeps making one layer further out.

#### Build it, or extend the one that already exists? — decided when Gustavo says

**Asked the backend on 2026-11-30, and the answer changes the cheapest path.** They run
`cloudflare/status-worker`: a Cloudflare Worker on a **one-minute cron** that probes an
origin, keeps history in **D1**, **posts state changes to a Teams webhook**, and serves a
status page. It is unconditional — it fetches, it does not reason about deploy windows,
which is precisely the property this milestone needs.

Two facts about it, both from them:

- **It watches one origin**, `https://db.devitrak.net`, through a single `TARGET_ORIGIN`
  variable. Covering `admin.devitrak.net` and `ops.devitrak.net` means a second deployment
  or turning that variable into a list.
- **It would not have caught our 2026-11-23.** It never looks at our origins. Their
  monitoring was blind to our outage exactly as ours was — the conclusion holds in both
  directions, and it belongs in this item rather than in a conversation.

**DECIDED 2026-12-01 by Gustavo: extend their worker.** The rest of this section is kept as
the reasoning behind that decision rather than as an open question, and §4b says what it
leaves us owing.

**The recommendation, as it was put:** extend their worker rather than build a
second mechanism in GitHub Actions. **Strengthened 2026-12-01**: the argument is no longer
only that their worker already has history, a status page and a channel that reaches a
person — it is that **GitHub Actions does not run scheduled workers on time**, measured at
one run in sixty, while their worker is on a one-minute cron that does. Building ours in
Actions would reproduce the defect we are trying to fix. It already has a one-minute cadence we would not match,
history, a status page, and — the part this item keeps rediscovering — **a delivery channel
that reaches a person.** A check of ours in Actions would need all four built, and the
fourth is the one that failed on 11-23.

The argument against, stated fairly: it puts the dashboard's availability monitoring in a
repository the dashboard does not own, and a Worker watching three origins is a single point
whose own failure is silent. If that decides it, we build ours and the requirement above
stands unchanged.

### 4a bis. How it was built, and the measurement that narrows what it buys

Reported by the backend on 2026-12-01. **Written down rather than paraphrased, because one
of their findings makes this item claim less than it did.**

| | |
|---|---|
| Shape | One deployment, two more components in `COMPONENTS`, one origin variable each (`ADMIN_ORIGIN`, `OPS_ORIGIN`) |
| Cadence | Four probes a minute instead of two |
| The requirement | Met from the path that already existed: unconditional, `fetch` from the Worker, two consecutive failures, Teams card on a state change |
| Added by them | `cache-control: no-cache` on the probe — `cf.cacheTtl: 0` only disables Cloudflare's cache, not a CDN in front of the origin, and without it the probe could read green over an origin answering 500 |
| `ops.devitrak.net/` | Answers **302 to `/platform`**; `fetch` follows it and the destination is what is judged |

**The measurement that narrows the claim.** `admin`, `ops` and `db` all resolve to
**108.18.55.2** and are served by the same `openresty`. **They are not three independent
paths.** A proxy failure takes all three at once, and that case was already covered by their
`/health` probe.

**So this entry must not promise route independence, and no longer does.** What these two
rows genuinely add is the **application** failure: the cold 500 of 2026-11-23, which the
API's `/health` cannot see because it is not the same application. That is the failure this
item was opened for, so the value stands — it is the breadth that was overstated. If the
dashboard ever moves behind its own CDN, these rows start covering considerably more.

### 4a ter. A decision for Gustavo that came out of building it

The two components ship with **`publish: false`**: watched and alerted on, but absent from
the public status page, from `/api/status.json`, and from the headline. The backend made
that call deliberately — publishing "Admin dashboard" changes what a customer sees, and they
judged it a separate decision rather than a side effect of adding a probe. **That is the
right instinct and the decision is still owed.**

Their observation, which belongs in front of Gustavo rather than in a thread: **today a
customer who cannot open the dashboard reads "All systems operational."**

### 4b. What the decision leaves on each side

**Theirs, because the worker is their code:** how the second origin is carried — a list in
`TARGET_ORIGIN` or a second deployment — and everything inside it. We do not design it and
do not review it; the requirement is the list above and nothing in it names an
implementation.

**Ours, and it does not shrink:**

1. **The requirement, stated once and in writing** (the list above): unconditional, both
   origins, a server-side request, two consecutive failures before alarming, and delivery
   that reaches a person.
2. **The closing evidence.** This item does not close on a merge in a repository we do not
   own. It closes on an **observed run history** showing the cadence actually honoured, plus
   a drill whose log shows every step of the alarm path — the two things
   `DVK-ADMIN-2026-001` §8.6 found missing when we assumed them.

   **Where both come from**, supplied by the backend: the history is the `checks` table in
   D1, one row per round per component (≈1,440 a day each), with `daily_uptime` as the same
   count summarised. The drill is pointing `ADMIN_ORIGIN` at a URL that answers 500 and
   following it with `wrangler tail`: round one `failures=1`, silent; round two `down`, a
   row in `events`, and the card. **Their warning travels with it: that alarm is real and
   reaches the channel people read**, so whoever reads it is told first.

   **And the clock has not started.** As of 2026-12-01 this is a branch — four files, 25/25
   in their worker tests, six of which fail without the change — **not committed, no pull
   request, not deployed**. Until `wrangler deploy` runs, nothing is being watched and this
   item is exactly where it was.
3. ~~**A replay against 2026-11-23.**~~ **Withdrawn 2026-12-01, and the reason is better
   than the task.** The backend said plainly that it cannot be done: the Worker stores
   states, not responses, and it was not watching these origins that day. Asking for it
   anyway is how an item grows a step nobody can ever complete, and then stalls on it.
   **What replaces it** is what they do have under test: a 500 on `/` becomes `down` after
   two rounds, and that fires the card. The claim this item needs is that the mechanism
   catches the 11-23 shape — which a test can show and a replay cannot.
4. **Saying what happens to our own check.** `deploy-check.yml` stays: it answers *is
   production serving the release we published*, which the worker does not and should not.
   What it stops carrying is the latency promise it could never keep.

### M2 — Prove this alarm fires · owner dashboard · due 2026-12-07

A drill input on the same pattern: assert against a condition that cannot hold, so the
mismatch branch runs end to end, open no issue, leave the red run as the evidence.

**Do not accept a red run as proof of an alarm unless the log shows every step of the alarm
path executing.** That mistake is recorded in `DVK-ADMIN-2026-001` §8.1 and this milestone
exists in this form because of it.

### M3 — Carried from DVK-ADMIN-2026-001: `version.json` has no cache headers · owner Gustavo → openresty admin

Two mechanisms were tried; both were absent from the response, and **no resource on the
site returns `Cache-Control`**, which points past IIS to the proxy. **Risk accepted with a
compensating control**: both checks send `no-cache` and a cache-busting parameter, and the
file carries `ETag` and `Last-Modified`. The question is one sentence: does openresty strip
`Cache-Control` and `Expires` on responses from these origins? Tracked, not closed.

### M4 — Record the recycle requirement · owner dashboard · due 2026-12-07

`FRONTEND_D3_change_management_2026-11-03.md`, step 6: **a deploy that changes `web.config`
does not take effect until the application pools recycle.** This cost an hour of apparently
ineffective rollbacks during the incident. It is incident corrective action A3.

## 4a. Measured since this item was opened

| 2026-11-30 | |
|---|---|
| Release `admin-20261130-212902-62c6383` published | 21:24:26 UTC |
| Production still serving the previous build | 21:48 (24 min) |
| Production serving it | by 22:23 (≤ 59 min) |
| Scheduled checks in that window | **none** |

Against a 20-minute alarm window and the "about five minutes" D3 describes. **Nothing
observed it**; it is recorded because a person was watching a deployment they had just
merged. This is the kind of event this item exists to catch, and the only reason it has a
timeline at all is that it was caught by hand.

## 5. Interim position

- **Production is healthy**, verified today: both origins serve `admin-20261127-214046-5f68cfa`,
  200 with the full security header set.
- **Treat "the team has it open and it works" as no evidence at all** until M1 exists. A
  cold load from a device with no service worker is the only check a person can run today,
  and it is one request.
- The version check keeps running and keeps being useful for its own question.

## 6. Completion criteria

This item closes when all of the following are true:

1. A check outside both machines requests **both origins unconditionally** and fails
   visibly when either does not answer 200.
2. Its alarm path has run **end to end** in a drill, with the log showing every step, and
   that run is linked here.
3. Replayed against the 2026-11-23 timeline, the check would have reported within 20
   minutes of onset — stated with the reasoning, not asserted.
4. `INCIDENT_2026-11-23_both_origins_500.md` A1 is marked done and references the run.

M3 is explicitly **not** a completion criterion: it is a risk accepted with a compensating
control, and it closes when someone with access to openresty answers, not when we ship
something.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
