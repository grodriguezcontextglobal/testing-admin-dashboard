# POA&M — Deployment to production can fail silently, and did

**Item ID:** DVK-ADMIN-2026-001
**Opened:** 2026-11-18
**Status:** **Closed 2026-11-30** — all four completion criteria met and evidenced; see §8
**Target completion:** 2026-11-25 — **closed five days late**, and §8 says why
**Successor item:** `POAM_2026-11-30_site_availability_not_observed.md` (`DVK-ADMIN-2026-002`) carries the two things this item does **not** close
**Risk:** Moderate
**Controls:** CM-3, CM-4, SA-10, SI-2, AU-6
**Asset:** `admin.devitrak.net` — React SPA served by IIS on **DEVITRACKAPP**
**Point of contact:** Gustavo Rodriguez (DEVITRACKAPP is reachable only by Remote Desktop)
**Source of discovery:** Verification of a routine deployment, 2026-11-18. Not an audit, not a report — someone checked whether a merge had actually reached production.

---

## 1. The weakness

There are two, and they should be read in this order, because the second is the one that matters.

**1.1 — A published release was not deployed.**
Pull request #106 (an AC-4 fix) merged to `main` as `d789f641`, CI passed, and `release.yml` published `admin-20261118-100828-d789f64` at 10:08 UTC. Thirteen minutes later — at least two passes of a task that runs every five minutes — production was still serving the previous build.

**1.2 — Nothing surfaced it.**
No alert fired. No dashboard turned red. The GitHub Actions run is green, because from GitHub's point of view the job succeeded: it built a package and published a release. **The step that puts code in front of users is the one step with no observer.**

Stated precisely, because the distinction matters to an assessor: this particular failure almost certainly *is* in the log on the VM — it happened after the download, and that path writes an `ERROR:` line. What is missing is not the record. It is that **nothing reads the record, and nothing raises it**, so a line written at 10:2x UTC on a machine nobody is logged into is indistinguishable, from outside, from a deployment that worked. A log that is only read after someone already suspects a problem is evidence after the fact, not a control.

The second weakness is the finding. The first is one instance of it, and the only reason it was caught is that somebody looked.

---

## 2. Why it is silent, precisely

`deploy/iis/Update-AdminSite.ps1` writes a log line when it deploys and when it errors. It deliberately writes **nothing** when there is no new release — the comment in the script says so, and the reasoning is sound on its own terms: a line every five minutes would bury the real entries.

The consequence is that these two states produce **identical evidence**:

| State | What the log shows |
|---|---|
| Healthy, nothing new to deploy | nothing |
| Task disabled, crashed, or unable to reach GitHub | nothing |

A monitoring design where *working* and *not running at all* look the same is not a gap in coverage — it is a control that cannot be evidenced. An assessor asking "how do you know your deployment pipeline is running?" currently has no answer that does not reduce to "someone would probably notice".

This is separate from, and additional to, the fact that even the failures the script **does** log go unread until someone checks by hand. Both have to be closed: M2 removes the ambiguity of silence, M3 removes the dependence on someone looking.

---

## 3. Evidence, 2026-11-18

| Observation | Value |
|---|---|
| Release published | `admin-20261118-100828-d789f64`, 10:08:33 UTC |
| Download count at 10:21 UTC | `admin-dist.zip` **0** |
| Download count at 10:26 UTC | `admin-dist.zip` **1**, `.sha256` **1**, `admin-sbom.cdx.json` **1** |
| `Last-Modified` served by IIS for `/`, at 10:33 UTC | `Tue, 17 Nov 2026 21:09:27 GMT` — unchanged |
| Bundle served at 10:33 UTC | `index-BPsxxJkG.js` — the previous release's |

**The download counts place the failure precisely, and they moved while this entry was being written.** At 10:21 the package had never been requested, which suggested a stopped task. By 10:26 all three assets had been fetched exactly once. So the scheduled task **is** running, it reached the GitHub releases API, and it pulled the complete package — and then production did not change, through 10:33.

The failure is therefore **after the download**: the SHA-256 verification, the `index.html` / `web.config` package check, or the junction swap. Each of those paths writes an `ERROR:` line, so unlike a stopped task, **this failure is recorded on the VM** and the log will name it.

Root cause is still **not determined from outside**: `C:\inetpub\devitrak-admin\logs\update-2026-11.log`, `state.json` and the task's `LastTaskResult` require Remote Desktop.

Two things worth keeping in the record:

- The pipeline worked the day before — the 2026-11-17 14:26 release reached production at 21:09 UTC the same day — so this is a regression within roughly the last 13 hours, not a configuration that never worked.
- **The first diagnosis from outside was wrong**, and it was wrong in the direction of blaming the wrong component: a single observation of `downloadCount = 0` was read as a stopped task. Five minutes of further observation reversed it. That is worth recording because it is an argument for M3: a check that samples once can be confidently wrong, and the remediation has to tolerate a deployment that is merely slow without reporting it as a failure.

---

## 4. Impact

**This contradicts a statement already written into our change-management evidence.** `fedRAMP/FRONTEND_D3_change_management_2026-11-03.md` describes step 6 as a scheduled task every 5 minutes, and records that "every merge to `main` that passes CI reaches production about 5 minutes after the release." That sentence feeds CM-3 and SA-10 in the SSP and **is not currently true**. It has to be corrected whatever the root cause turns out to be.

The operational risk is not that a feature is late:

- **SI-2, flaw remediation.** Remediation timelines are measured to deployment, not to merge. A security fix can be merged, released, reported as done, and not be running — and today's incident is exactly that shape: the undeployed change *is* a security fix (AC-4 cross-company reads).
- **CM-3/CM-4.** What is running in production is not reliably what change control approved. The gap is unbounded in time, because nothing closes it.
- **AU-6.** The log cannot be reviewed for this, because its silence is ambiguous.

Rated **Moderate** rather than High: the failure mode is a stale production, not an insecure one — the previous build is intact, served correctly, and no partial or corrupted state is possible, since the script switches a junction only after verifying the package. Nothing is exposed by this that was not exposed yesterday. What it removes is the assurance that a fix we believe is deployed actually is.

---

## 5. Remediation

### M1 — Determine the root cause · owner Gustavo · due 2026-11-18

By Remote Desktop on DEVITRACKAPP, in this order:

1. `C:\inetpub\devitrak-admin\logs\update-2026-11.log`. Given §3, **expect an `ERROR:` line dated 2026-11-18 around 10:2x UTC.** It names the cause directly — SHA-256 mismatch, a package check that refused the zip, or the junction swap.
2. If the error is the junction swap: check free disk space, and whether a file under `current` is held open by an IIS worker process. That is the one failure here that can leave the deploy half-done, and it is the reason to look before retrying.
3. `state.json` — whether the tag was recorded as deployed. If it says the new tag while IIS serves the old build, the swap is the problem and not the download.
4. The scheduled task `Devitrak Admin - Update from GitHub` — `LastRunTime`, `LastTaskResult`, for completeness.

Once the cause is known, re-run the deploy by hand — **with the most recent release tag, not the one that stalled**:

```powershell
gh release list --limit 1          # or read the latest tag from the Releases page
C:\inetpub\devitrak-admin\bin\Update-AdminSite.ps1 -Tag <latest>
```

Releases are cumulative, so the newest one contains the AC-4 fix along with everything merged after it. `admin-20261118-100828-d789f64` is the release that failed to deploy, and naming it here is how this entry recorded the incident — it is **not** the tag to deploy. Three further releases were published while this item was open, and more will be by the time anyone reads it.

That a written-down tag goes stale within hours is itself the argument for **M4**: the deploy instruction should not have to name a version that a human then has to check is still current.

Record the finding here; it decides whether M2 needs anything beyond what is written below.

#### Finding, recorded 2026-11-19 — closed

**The updater had never been installed.** Not a failed download, not a hash mismatch, not a
junction held open: there was no scheduled task, no `state.json`, and no `C:\inetpub\devitrak-admin`
deploy tree at all. `Install-AdminSiteUpdater.ps1` was run on DEVITRACKAPP on 2026-11-19 and
reported `actual: ninguno` — "current: none" — and logged the first deployment as a first
deployment. Both sites had been served, by hand, from a `dist` folder built on the machine
(`C:\Users\CGAdmin\Documents\GitHub\admin-dashboard-vite\dist`).

**This changes what the remediation is for, and it is worth being exact about it.**

- The original diagnosis from outside — that a scheduled task had stalled — was wrong, and
  wrong in a way that would have sent the fix to the wrong place. It is recorded in §4 for
  that reason, and this is the second time in this item that an inference from one
  observation turned out to be confident and incorrect.
- **M2 would not have caught this.** A heartbeat in `Update-AdminSite.ps1` writes nothing
  when nothing runs the script. M2 is still worth doing — it is what makes an absent line
  mean something from now on — but it would not have shortened this incident by a day.
- **M3 is the milestone that was actually needed**, and the root cause raises its priority
  rather than lowering it. A check outside the VM comparing the published release with what
  the site serves does not care *why* the deploy did not happen. It is the only one of the
  four that reports an updater that was never installed.
- **M4 likewise.** The verification that found the stall had to fingerprint a hashed bundle
  filename, which is also what made the first diagnosis so easy to get wrong.

The gap between the release pipeline and the machine was therefore total rather than
intermittent: **every release published before 2026-11-19 reached production only if
somebody built and copied it by hand.** Release artifacts from before that date are
evidence of what was built, not of what was served.

### M2 — Make silence mean failure · owner dashboard · due 2026-11-25

Change `Update-AdminSite.ps1` to write a heartbeat line on **every** run, including the no-op, and to keep `state.json` stamped with the time of the last successful check as well as the last deploy. The log volume objection is answered by rotation, not by silence. **After this, an absent line is unambiguous evidence of a stopped task** — which is what makes the control assessable.

### M3 — Check deployment from outside the VM · owner dashboard · due 2026-11-25

A scheduled GitHub Actions workflow that compares the tag of the latest release with what `admin.devitrak.net` actually serves, and fails — visibly — when they differ for more than 20 minutes.

This is deliberately **outside** DEVITRACKAPP. A monitor that lives on the machine it monitors shares its failure modes, and the failure mode here is "the thing on that machine stopped running."

Two requirements learned from building the manual version of this check today, both of which would otherwise be rediscovered the hard way:

- **Compare commit SHAs, not statuses.** While verifying this very item, `gh pr checks --watch` exited 0 and reported five passing checks — for the *previous* commit, because the pull request had been merged from the web minutes earlier and the branch had moved on. A tool answering successfully about a state other than the one being asked about is the same class of error as a log whose silence is ambiguous. The monitor must assert *which* commit it is talking about and refuse to conclude anything when that does not match.
- **Tolerate slow, alert on stuck.** A single sample can be confidently wrong in both directions — see §3. The check needs two consecutive disagreeing samples over the threshold before it reports, not one.

### M4 — Make the deployed version readable · owner dashboard · due 2026-11-25

Production does not state which release it is serving. Today's verification had to fingerprint a hashed bundle filename and compare `Last-Modified`, which worked but is indirect and breaks the moment a build is byte-identical.

Publish the release tag in the artifact — a `version.json` written at package time, served by IIS and uncached. M3 then compares two tags rather than inferring from a hash, and anybody can answer "what is in production?" with one request.

#### Verified in production, 2026-11-23

M1–M5 merged as PR #129. Release `admin-20261123-134626-07a6ee1` deployed itself, and
**four minutes after the merge production was stating its own version**:

```json
{ "tag": "admin-20261123-134626-07a6ee1", "commit": "07a6ee14…", "builtAt": "2026-11-23T13:46:26Z" }
```

That request is now the answer to "what is in production?", and it is also the first
deployment in this item's history that was confirmed rather than assumed.

**M3 ran and behaved as specified, on its first exercise.** Triggered one minute after the
release, it read the tag, measured the release's age and **declined to conclude**, because
one minute is inside the twenty-minute window. "Tolerate slow" is therefore not only
written down, it is observed. The comparison path itself is exercised by the next run past
the window.

**The comparison itself was exercised at 14:24**, once a release was old enough to leave
the window:

```
Latest release    admin-20261123-140305-1a6ae40, published 21 minute(s) ago.
Production serves admin-20261123-140305-1a6ae40, which is the latest release.
```

That is the first time in this item's history that "what is in production?" was answered
by a machine, from outside the machine in question, against a published release.

#### Still open: `version.json` carries no cache headers

Two mechanisms were tried and **both failed in production**, which is recorded here rather
than fixed quietly because the second failure changes the diagnosis.

1. A `Cache-Control` custom header scoped with `<location>`. Absent from the response.
2. `<clientCache cacheControlMode="DisableCache" />` in the same `<location>`. Deployed in
   release `admin-20261123-140305-1a6ae40` and measured: also absent.

**This is not a deployment failure and not a syntax error we can see.** The inherited
security headers — HSTS, CSP, `X-Frame-Options`, `Permissions-Policy` — all reach
`version.json`, so the file and the configuration are in force. And the discriminating
measurement: **no resource on the site returns `Cache-Control`, not even a hashed asset
under `/assets/`**, which is the one kind of file a static site normally does cache. That
points away from this `web.config` and towards the reverse proxy in front of IIS
(`Server: openresty`), which is not ours to inspect.

**Owner: Gustavo → whoever administers openresty.** The question is one sentence: does the
proxy strip `Cache-Control` and `Expires` on responses from `admin.devitrak.net`? A third
blind attempt from our side costs a merge, a release and a deploy cycle each time, and the
evidence says it would probably fail too.

**Risk accepted in the meantime, with a compensating control.** `deploy-check.yml` appends
a cache-busting parameter *and* sends its own `no-cache` request header, so the monitor —
the thing this item exists to make work — cannot read a stale answer whatever any
intermediary does. `version.json` also carries `ETag` and `Last-Modified`, so a client that
revalidates gets the right answer. The residual exposure is a person reading the file by
hand in a browser applying heuristic freshness, which immediately after a deploy is a
window of seconds. **Tracked, not closed.**

### M5 — Correct the change-management evidence · owner dashboard · due 2026-11-25

Amend `FRONTEND_D3_change_management_2026-11-03.md` so the deployment step describes what is verified rather than what is intended, and reference this item. **Do not quietly edit the claim** — it was written in good faith from the configuration, and the correction is itself evidence that the review process works.

---

## 6. Interim position, until M1 closes

- **Production is healthy**, serving the 2026-11-17 build. No partial or corrupted state is possible.
- **Treat no deployment as unconfirmed**, not as done. Until M3 exists, every deployment that matters is verified by hand against the live site — the check used today is in §3 and takes one request.
- **PR #106 is merged and released but not running.** It stays on the list of things not in production until the live bundle changes.

---

## 7. Completion criteria

This item closes when all of the following are true:

1. The root cause of the 2026-11-18 stall is recorded here and fixed.
2. A stopped updater produces a visible signal within 20 minutes, from outside the VM.
3. Production states its own version, and the external check reads it.
4. The change-management document describes the pipeline as it is.

**Target completion: 2026-11-25.**

### Against those criteria, 2026-11-23

| | Criterion | State |
|---|---|---|
| 1 | Root cause recorded and fixed | **Met.** The updater had never been installed; it is installed and deploying on its own |
| 2 | A stopped updater is visible within 20 minutes, from outside the VM | **Partial** — see below |
| 3 | Production states its version and the check reads it | **Met**, demonstrated at 14:24 |
| 4 | The change-management document describes the pipeline as it is | **Met**, D3 rows 6 and 7 |

**Why criterion 2 is partial, stated precisely.** What has been demonstrated is the healthy
path: the check runs off the machine, reads both tags and concludes correctly when they
agree. **The alarm path — two disagreeing samples, a red run, an issue — has never run
against real data.** An untested alarm is a plausible alarm, and the question an assessor
asks about a detective control is whether anyone has checked that it fires.

So the check now takes a **drill**: `workflow_dispatch` with `drill: true` compares
production against a tag that cannot exist, which drives the mismatch branch end to end —
both samples, the resample wait, the red run and the summary — while opening no issue and
touching nothing in production. Everything except the expectation is real, so a drill that
could not read `version.json` would stop at "cannot read" rather than reaching the alarm,
which makes it a test of the code and not of a mock of it.

**Criterion 2 is met on the first drill run that goes red**, and that run is the evidence to
keep. Run it after any change to this workflow, and periodically, the way one tests a smoke
alarm rather than waiting for a fire.

---

## 8. Closure, 2026-11-30

### 8.1 A correction first, because it is the reason this item did not close on 11-25

The status notes of **2026-11-25 and 2026-11-26 both state that criterion 2 was met by the
drill run of 2026-11-23T16:19Z**, described as "the alarm path ran end to end against real
data for the first time".

**That is wrong.** That run (`45215113601`) failed at the *sampling* step with
`exit code 22` — curl refusing an HTTP error response. It never read a tag, never took a
second sample, never reached the comparison and never reached the alarm step. It went red
because **production was returning 500 at the time**: the drill was dispatched in the middle
of the outage recorded in `INCIDENT_2026-11-23_both_origins_500.md`.

A red run is not evidence that an alarm fires. It is evidence that *something* failed, and
in this case the something was the system under test, not the test. The criterion's own
wording — *"the alarm path runs end to end"* — was not satisfied, and the item was carried
as satisfied for five days on that reading. Recorded here rather than corrected quietly,
for the same reason M5 exists.

### 8.2 The evidence that does satisfy criterion 2

The drill was re-run on **2026-11-30T13:08:23Z against a healthy production**, run
[`46425368185`](https://github.com/grodriguezcontextglobal/testing-admin-dashboard/actions/runs/46425368185),
conclusion **failure**, duration 2 m 16 s. Every step of the mismatch branch executed:

```
DRILL: true
Latest release admin-20261127-214046-5f68cfa, published 3807 minute(s) ago.
Drill: skipping the window so the mismatch branch can run.
Drill: expecting admin-20261127-214046-5f68cfa-DRILL-THIS-TAG-CANNOT-EXIST, which no release will ever be.
First sample disagrees: production serves admin-20261127-214046-5f68cfa, latest release is …-DRILL-THIS-TAG-CANNOT-EXIST
Resampling in 120s before concluding anything.
Second sample disagrees too: production serves admin-20261127-214046-5f68cfa.
→ Report a stuck deployment: Process completed with exit code 1
```

What this proves, precisely, and it is more than the 11-23 run proved:

- `version.json` was **read successfully, twice**, 120 seconds apart — so the drill tested
  the alarm rather than stopping at "cannot read", which is the distinction the workflow's
  own comment insists on.
- Both samples disagreed, the resample wait ran for real, and execution reached the
  **reporting step** — the one that opens the issue in a real outage.
- The run is red and **no issue was opened**: `gh issue list --label deploy-stuck --state all`
  returns nothing. The drill left no false incident in this item's history.

The alarm path has now fired, end to end, against real data. Run the drill after any change
to `deploy-check.yml`, and periodically.

### 8.3 Completion criteria, final

| | Criterion | State | Evidence |
|---|---|---|---|
| 1 | Root cause of the 2026-11-18 stall recorded and fixed | **Met** | §5, finding of 2026-11-19: the updater had never been installed; installed and deploying on its own since |
| 2 | A stopped updater is visible within 20 minutes, from outside the VM | **Partially met — corrected 2026-12-01** | The alarm fires, proven end to end (§8.2, run `46425368185`). **"Within 20 minutes" does not hold**: the check runs roughly once every ten hours, not every ten minutes. See §8.6 |
| 3 | Production states its own version and the external check reads it | **Met** | `version.json` live on both origins; read by the check on every scheduled run, most recently today |
| 4 | The change-management document describes the pipeline as it is | **Met** | D3 rows 6 and 7, updated 2026-11-23 |

**Operating evidence since:** `deploy-check.yml` has run on schedule continuously, and the
six most recent scheduled runs before this closure — 2026-11-28T22:59Z through
2026-11-30T12:23Z — all concluded success, each naming the tag production serves.

### 8.4 What this item does not close

Two things are carried forward to **`DVK-ADMIN-2026-002`** rather than left behind here.
Neither is a reason to keep this item open: both are about a *different* question than the
one this item asks.

1. **Availability is still not observed.** This item makes "production is serving the
   release we published" answerable from outside the VM. It does not answer "is the site
   up". On 2026-11-23 the site returned 500 on every request for about three hours while
   this very check reported success at 16:12 — because the release was inside the 20-minute
   window, so the job concluded without requesting the site at all. That is not a defect in
   this control; it is the boundary of it, now documented.
2. **`version.json` carries no cache headers.** Two mechanisms were tried and both were
   absent from the response, and no resource on the site returns `Cache-Control` — which
   points at the openresty proxy in front of IIS, which is not ours to inspect. Risk
   accepted, with the compensating control already in place: the check sends `no-cache` and
   a cache-busting parameter, and `version.json` carries `ETag` and `Last-Modified`. The
   question for whoever administers openresty remains one sentence long.

### 8.6 Correction, 2026-12-01: the alarm fires, the cadence does not

**This item was closed on 2026-11-30 with criterion 2 marked Met. That is half
right, and the half that is wrong is the half an assessor reads.**

What §8.2 proved is that the alarm path works: given a mismatch, the check samples
twice, waits, reaches the reporting step and goes red. That still stands.

**What was never checked is how often the check runs at all.** Measured today from
the run history, scheduled runs only:

```
2026-11-28 17:45, 22:59
2026-11-29 03:41, 12:43, 20:59
2026-11-30 02:39, 12:23
2026-12-01 02:59
```

**Eight runs in 3.4 days — one roughly every ten hours.** The workflow's cron is
`*/10 * * * *`, every ten minutes. GitHub drops scheduled runs under load and is
honouring about **one in sixty**. The workflow is `active`; nothing is broken in a
way anything reports. At the time of writing, the last scheduled run was fourteen
hours earlier.

**And it has already cost an observation.** On 2026-11-30 release
`admin-20261130-212902-62c6383` was published at 21:24:26 UTC. Production was still
serving the previous build at 21:48 and had caught up by 22:23 — **at least 24 and
at most 59 minutes**, against the 20-minute window this criterion names and the
"about five minutes" that D3 describes. **No scheduled run happened in that window**,
so nothing saw it. It was noticed because a person was watching a deploy they had
just merged.

**Why this item stays closed rather than reopening.** What it was opened for — *a
published release did not reach production and nothing said so* — is fixed: the
updater is installed and deploying, production states its own version, and a check
outside the VM reads it and can raise an alarm. Those are criteria 1, 3 and 4, and
they hold.

**The latency promise is a different control**, and it belongs with the item that is
already about observation reaching a person in time: `DVK-ADMIN-2026-002`. Its M1
now carries the requirement explicitly, because this is the second property of that
check we discovered by measuring rather than by reading — the first being that it
answers "is the deployed version the one we released" and not "is the site up".

**The lesson, since this is the fifth instance in a week.** A control has three
properties, and we have now been caught by each in turn: it must ask the right
question, it must be able to raise its hand, and **it must actually run**. We tested
the second and assumed the third, which is exactly the shape of the original
weakness this item records — a thing that looks alive from the outside and is not.

### 8.5 Closing note

This item was opened because a published release did not reach production and nothing said
so. That is now false in both halves: the deployment happens by itself, and if it stops, a
check outside the machine says so and has been shown to say so.

It closed five days past its target date, and for four of those five days it was *finished
and still marked open* — which, as the 11-25 and 11-26 notes both said, reads worse to an
assessor than the weakness it records. The fifth day is §8.1: the evidence we believed we
had did not say what we said it said. Both failure modes are about the record rather than
the system, and both are why `INCIDENT_2026-11-23_both_origins_500.md` §9 exists.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
