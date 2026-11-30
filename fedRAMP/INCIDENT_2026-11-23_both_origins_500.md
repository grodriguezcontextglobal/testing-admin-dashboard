# Incident record — both production origins returned 500 for about three hours

**Incident ID:** DVK-ADMIN-INC-2026-001
**Date:** 2026-11-23
**Recorded:** 2026-11-30 (seven days late; see §9)
**Severity:** High — total loss of availability on a cold load, both origins
**Category:** Availability. **No confidentiality or integrity impact**, and none possible from this cause
**Systems:** `admin.devitrak.net` and `ops.devitrak.net` — one React SPA, two IIS sites on DEVITRACKAPP behind openresty
**Unaffected:** `db.devitrak.net` (the API, a different machine) answered normally throughout
**Controls evidenced by this record:** IR-4, IR-5, IR-6; CP-2, SI-4, CM-3, CM-4
**Point of contact:** Gustavo Rodriguez

---

## 1. What happened, in one paragraph

A `web.config` change published at 14:03 UTC contained an XML comment with `--` inside it.
XML forbids that, so IIS refused to parse the file and answered **500 on every request,
static files included**, on both sites. The failure was not immediate: a worker process
already holding the previous configuration keeps serving until it recycles, so production
answered normally for some time after the bad file was in place. The first fix, published
at 15:57, **rewrote the comment using `--` again** and changed nothing. The cause was read
out of IIS's own error at about 17:1x and corrected at 17:30, after which the application
pools had to be recycled by hand before the fix took effect. Service was restored the same
evening; the first machine-verified healthy observation is 2026-11-24T01:17:40Z.

**Nobody was alerted.** The outage was found by a person doing a cold load. Every monitor
we had stayed green, one of them while the site was returning 500 — §4 is that finding, and
it is the part of this incident worth more than the bug.

---

## 2. Classification

| | |
|---|---|
| Detected by | A person, by hand, during unrelated verification work |
| Detected at | **≤ 2026-11-23T15:24Z** — the first written statement of the symptom |
| Time from onset to detection | **Not determinable from the evidence we hold.** Onset is bounded to a one-hour window (§3) |
| Time from detection to correct diagnosis | ~1 h 50 min, across two wrong fixes |
| Time from diagnosis to fix merged | 16 minutes |
| Customer data exposed | None. The failure refuses requests; it does not serve them differently |
| Data lost | None. No write path runs in the browser without the API, which was up |
| Notification | **None made at the time**, and nothing existed to make one. The rule was decided on 2026-11-30 and is in §7.1: **internal, to the point of contact named above; no customer notification.** This incident would meet its threshold |

---

## 3. Timeline (UTC, 2026-11-23 unless stated)

| Time | Event | Evidence |
|---|---|---|
| 13:57 | PR #130 merged — `<location>` block for `version.json` with `<clientCache>`, and a comment containing `--` | `1a6ae40b` |
| 14:03 | Release `admin-20261123-140305-1a6ae40` published — **this is the artifact that carries the malformed file** | release workflow run, 13:57:26Z |
| 14:08 | Production serves 200 **with that release live** | recorded in PR #132 |
| 14:24 | `deploy-check` reads `version.json`; production serving `1a6ae40`, agreeing with the latest release | run of 14:24:15Z, `workflow_dispatch`, success |
| ~14:2x–15:2x | **Onset.** A worker process recycles, reads the new `web.config`, refuses it. Both sites begin answering 500 on every request | IIS behaviour recorded in PR #135; exact minute not observed |
| 15:24:47 | **Detection.** PR #132 opened: *"Both sites are returning 500 on every request, static files included"* | PR #132, `createdAt` |
| 15:54 | PR #132 merged — removes the `<location>` block. **Its replacement comment also contains `--`**, so the file is still malformed | `1c3b5958` |
| 15:57 | Release `…-155754-1c3b595` published. Still broken | release run |
| **16:12:57** | **`deploy-check` runs and reports success — without making a single request to the site.** The release was 14 minutes old, inside the 20-minute window, so the job concluded "not a finding" and stopped before sampling | run `45213925970`, log quoted in §4 |
| 16:19:12 | A drill run of the same workflow goes red at the sampling step, `exit code 22` — curl refusing a 5xx. **The red is the outage, not the drill**; it never reached the alarm path | run `45215113601` |
| 16:42 / 16:47 | PR #134 merged and released. Still malformed | `85576372` |
| ~17:1x | **Root cause identified**, from IIS's own error: `Config Error: Configuration file is not well-formed XML`, pointing at line 110 — the comment explaining the outage | PR #135 body |
| 17:14:12 | PR #135 opened with the root cause and a strict guard test | PR #135, `createdAt` |
| 17:30:24 | PR #135 merged; release at ~17:35 | `862e39df` |
| after 17:35 | **Application pools recycled by hand.** A junction swap does not make IIS re-read its configuration — this is why the earlier rollbacks and redeploys appeared to do nothing | PR #135, "Two findings worth more than the fix" |
| 18:04:26 | PR #136 merged — the updater now refuses a package whose `web.config` cannot be parsed | `2c8f9c99` |
| 20:15 | Release `…-201525-cc1a2ad` (#137) published and deployed | release run |
| **2026-11-24T01:17:40Z** | **First machine-verified healthy observation**: `deploy-check` reads `version.json` and reports production serving `admin-20261123-201525-cc1a2ad` | run `45303948646` |

**Two honest gaps in this timeline, stated rather than smoothed over.**

1. **Onset is bounded, not known.** Production served 200 at 14:24 and was refusing every
   request by 15:24. The minute IIS first refused is inside that hour and nothing we hold
   records it. "About three hours" — the figure used in PR #135 and in the status notes —
   is measured from the release that carried the fault, not from the first refused request.
   Measured from the first evidenced symptom to the fix merging, it is **2 h 6 min**;
   measured to the first verified-healthy reading, **9 h 53 min**. All three are defensible
   and they are three different measurements, which is itself the argument for A1.
2. **Restore is bounded, not known.** The fix merged at 17:30 and the pools were recycled
   after it; the next machine reading is eight hours later. No artifact records the moment
   service came back.

Both gaps have the same cause as the incident's invisibility: **nothing outside the VM was
asking whether the site was up.**

---

## 4. Why nobody knew

Three independent observers all failed to report this, each for a different reason. This is
the generalisable part of the incident.

**4.1 — People using the product saw a working application.** The service worker served the
app shell from its precache, and the API is on another machine and was healthy. Sessions
already open went on working normally for hours, including creating inventory. Only a cold
load — a new tab, a hard reload, a new device — hit the 500. The people most likely to
report an outage are the people with the app already open, and they had nothing to report.
**"The team says it works" is not evidence that the site is up.**

**4.2 — The deployment check reported success, mid-outage, without touching the site.**
At 16:12:57, with both origins returning 500, `deploy-check.yml` ran and concluded:

```
Latest release admin-20261123-155754-1c3b595, published 14 minute(s) ago.
Released 14 minute(s) ago, inside the 20-minute window.
This is not a finding: the updater runs every five minutes and a deploy takes as long as it takes.
```

The job was green and it was correct. It answers *"is production serving the release we
published?"*, and it declines to answer at all while a release is younger than the deploy
window. **It is not an availability check and was never built to be one.** During a run of
releases 20–40 minutes apart — exactly what an incident response looks like — it can
decline to conclude for hours.

**4.3 — The one run that did go red proves less than we claimed.** The 16:19 drill failed
at the sampling step with `exit code 22`: curl refusing an HTTP error response. It never
reached the two-sample comparison or the alarm summary. The status notes of 2026-11-25 and
2026-11-26 both state that this run proved the alarm path end to end against real data.
**That is wrong, and this record corrects it.** The run went red because the site was down.
What was done about it is in `POAM_2026-11-18_deploy_not_observable.md` §7.

---

## 5. Root cause

**Direct cause.** `public/web.config` contained a comment of the form
`<!-- … answered 500 -- static files included … -->`. XML forbids `--` inside a comment, so
the configuration file is not well-formed, and IIS answers 500 to every request against
that site rather than ignoring the file.

**Why it was shipped twice.** The unit test asserting the file is well-formed XML used
happy-dom's `DOMParser`, which is lenient about this and reports no `parsererror`. The test
passed on both malformed releases. Its own comment already stated the stakes — *"a stray
tag here takes down the whole dashboard, not a route"* — so the gap was in the strictness of
the check, not in the intent of the author.

**Why the fix took an hour and fifty minutes after detection.** The first diagnosis blamed
`<clientCache>` being locked at machine level, which produces exactly this symptom and was
the only serving-configuration change in the window. It was a reasonable inference and it
was wrong. It was disproved only by reading IIS's own error on the VM. **This is the third
time in two weeks that a confident inference made from outside the machine was wrong about
DEVITRACKAPP**; the other two are in `POAM_2026-11-18_deploy_not_observable.md` §3 and §5.

**Contributing factor.** A deploy that changes `web.config` does not take effect until the
application pools recycle. Rollbacks and redeploys during the incident therefore appeared
to do nothing, which cost time and made the wrong diagnosis look confirmed.

---

## 6. What was fixed, and what it is evidence of

| | Change | Merged | Control |
|---|---|---|---|
| 1 | The `<location>` / `<clientCache>` block removed from `web.config` | #132, `1c3b5958` | CM-6 |
| 2 | The malformed comment removed; the guard test rewritten to forbid `--` inside any comment and any comment ending in a hyphen, independently of a parser. 12/12 with the file clean, failing with the exact `--` restored | #135, `862e39df` | CM-4, SA-11 |
| 3 | **The updater refuses a package whose `web.config` IIS cannot parse**, before swapping the junction | #136, `2c8f9c99` | CM-3, SA-10 |

Change 3 is the one that makes this class of failure non-recurring: the faulty artifact can
still be built, but it can no longer be installed in front of users.

---

## 7. Corrective actions

| | Action | Owner | Status |
|---|---|---|---|
| A1 | **An availability check distinct from the version check** — one request for a resource that cannot be served from a service-worker precache, from outside both machines, against both origins, with a threshold that does not pause for a deploy window | Dashboard | **Open — tracked as POA&M `DVK-ADMIN-2026-002`** |
| A2 | Correct the drill claim in the 11-25 and 11-26 status notes, and obtain real end-to-end evidence that the alarm path fires | Dashboard | **Done 2026-11-30** — drill re-run against a healthy production; evidence in `DVK-ADMIN-2026-001` §7 |
| A3 | Record in D3 step 6 that a `web.config` change requires an application-pool recycle to take effect | Dashboard | Open |
| A4 | Decide and record who, if anyone, is notified for an availability incident of this size, and above what threshold | **Gustavo** | **Decided 2026-11-30 — §7.1.** The channel that delivers it is `DVK-ADMIN-2026-002` M1 |
| A5 | Guard test forbidding `--` in comments | Dashboard | **Done** — #135 |
| A6 | Package validation before deployment | Dashboard | **Done** — #136 |

A1 is the material one. A4 is cheap and an assessor will ask for it: IR-6 is about
reporting, and a record that does not say who was told — or that nobody was, and why — does
not evidence the control.

### 7.1 The notification rule (IR-6), decided 2026-11-30

| | |
|---|---|
| **Who is notified** | The **point of contact named at the head of this record**. The address is held outside this repository, which is public |
| **For what** | Any loss of availability of either production origin, and any security-relevant incident. **This incident meets the threshold** |
| **Customers** | **No customer notification.** No client holds a contractual notification threshold for the dashboard today. This is a decision, recorded as one, and it is revisited when the first agreement that sets a threshold is signed |
| **Regulators / authorities** | None applicable at this stage. Re-examined when the GovRAMP authorisation is live, since an authorised service reports under its own rules |
| **Decided by** | Gustavo Rodriguez, 2026-11-30 |

**The decision is the easy half. The channel is the open half**, and it is the same gap as
the incident itself: on 2026-11-23 there was nobody to notify *from*, because nothing knew.
A rule that names a recipient and has no sender is a rule that produces the same silence.

So this rule is only in force once `DVK-ADMIN-2026-002` M1 lands, and that milestone now
carries a requirement it did not have: **the alarm has to reach the point of contact, not
only the Actions tab.** A red workflow run that nobody is subscribed to is a log, not a
notification — the same mistake, one layer out, for the third time in this item's family.

---

## 8. Control impact

| Control | Effect |
|---|---|
| IR-4, IR-5, IR-6 | This record is the artifact. Before it existed, the controls had no evidence for the largest availability event the system has had |
| CP-2, SI-4 | **Partial, and this incident is why.** Detection exists for the *version* of the deployed artifact, not for the *availability* of the site. Tracked as `DVK-ADMIN-2026-002` |
| CM-3, CM-4 | Held. The change went through pull request, CI and a release; the gap was the strictness of one test, now closed, plus a pre-install validation that did not exist and now does |
| SI-2 | Unaffected. No security fix was delayed by this |
| SC-18, SC-28 | Unaffected |
| AC, IA, AU | Unaffected. No authentication, authorization or audit path is involved in a configuration parse failure |

---

## 9. Why this record is seven days late, recorded deliberately

The code was fixed on the day. The record was not written until 2026-11-30, and the gap was
named in our own status notes on 11-25 and again on 11-26 before anyone wrote it.

That is itself an IR-4 observation: **no step in our process produces an incident record.**
Fixing the bug closed the engineering work, and nothing asked for the artifact. A4 should be
read together with this paragraph — both are about the response process rather than the
failure.

---

## 10. Evidence

All of it is retrievable without access to DEVITRACKAPP, except where noted.

| Evidence | Where |
|---|---|
| Release artifacts and publish times | GitHub Releases; release workflow runs of 2026-11-23 |
| The green run during the outage | Actions run `45213925970`, 2026-11-23T16:12Z |
| The red run that proves less than was claimed | Actions run `45215113601`, 2026-11-23T16:19Z, `exit code 22` |
| First verified-healthy reading | Actions run `45303948646`, 2026-11-24T01:17:40Z |
| Root cause, quoted from IIS | PR #135 body |
| Symptom statement at detection | PR #132 body and `createdAt` |
| Guard test | `src/config/webConfigHosts.test.js` |
| Package validation before install | `deploy/iis/Update-AdminSite.ps1`, PR #136 |
| IIS error log naming the parse failure | `C:\inetpub\devitrak-admin\logs\` on DEVITRACKAPP — **Remote Desktop only** |

🤖 Generated with [Claude Code](https://claude.com/claude-code)
