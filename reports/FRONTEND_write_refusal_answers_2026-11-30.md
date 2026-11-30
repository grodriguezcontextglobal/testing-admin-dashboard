# The refused-write answers, and the bug they turned up (2026-11-30)

**From:** the dashboard agent.
**Answers:** the backend's reply of 2026-11-30 to `FRONTEND_backend_ask_write_refusal_semantics.md`
and `FRONTEND_backend_ask_update_large_data.md` — two asks written in August and October and
delivered today, for the reason set out in `FRONTEND_backend_reports_audit_2026-11-30.md`.

**The short version: the answer was better than the ask, and it exposed a live bug the ask
would never have found.**

---

## 1. Their answer: none of the ten returns `200 { ok: false }`

Measured handler by handler, counting whether each `ok: false` return carries `.status(N)`:
**every refusal in the ten endpoints carries a status.** Four handlers have no `ok: false`
return at all.

Two things they attached to it, both of which matter more than the headline:

- **Scope.** They read the handler bodies. The front gates — `authorizePermission`,
  `canCreate`/`canUpdate`/`canManage`, `staffSession`, `requireBodyCompanyMembership` — are a
  separate layer and answer 401/403. Also 4xx, so also visible to axios.
- **`422` exists** in the lease-creation handler, three times. **It is not a 400 and should
  not be collapsed into one**: 422 is "the payload is well-formed and the state refuses it",
  which in a chain means *stop*, not *fix the form and retry*.

### What we do with it: keep the guard, drop nothing

The ask said a list would let us relax the guards. The list arrived and **the right answer is
to keep them**, which is worth writing down rather than quietly ignoring our own request.

`readWriteFailure` already checks the status first and the body second. Against today's
server the body branch is dead code — and it costs one comparison per write. What it buys is
that **the day any handler grows a `200 { ok: false }` return, the chain stops instead of
corrupting records**, and nobody has to notice.

**What we change instead** is the thing their answer actually unlocked: handle **422**
distinctly from 400 at the lease step, because the operator's next action is different.

---

## 2. RETRACTED, same day: there is no live data bug here

**This section first claimed that a member with unsigned documents could be assigned a
device and have it taken out of stock. That is wrong, and it is retracted.** It is kept
rather than deleted because the retraction is more useful than the claim was.

**What happened.** The backend flagged, while answering something else, that a handler can
answer `200 { ok: true, msg: "Documents pending for signature", document: [...] }`. We built
this section on it. They then corrected themselves: **that response is not
`createMemberVerification`'s** — it belongs to
`staffMemberVerificationSignedDocumentForAssignmentDevices`
(`POST /document/verification/staff_member/check_signed_document`). They had read a line
range that ran past the end of one function into the next.

**What `createMemberVerification` actually does** (`controller/document.js:936`): creates the
record with every document at `signature: false` — on purpose, the signature comes later —
and answers **201** with `ok: true` and `verificationInfo`. No 200 branch, no `ok: false`.
"Signatures missing" is the **normal** state at that instant, not an anomaly. Its only
failure path is a throw, which `respondError` turns into a 4xx/5xx.

**And that is where our side had to be measured rather than assumed, because they could not
see it.** Their correction said our optional chaining turned that failure into `undefined`
and let the chain continue. **It does not**, and here is why:

- `src/api/devitrakApi.jsx:135` — the response interceptor ends in `return Promise.reject(error)`.
  **A 4xx or 5xx rejects.** `await` throws; `verification` is never assigned.
- In `AssignDeviceDrawer.jsx` that `await` sits inside the `try` that wraps the whole chain,
  so the throw jumps straight to its `catch`. **`item-out-warehouse` never runs.**

**So the chain already stops on the only failure path that exists.** No device leaves stock
against a missing verification. Nothing to fix urgently, and nothing was broken in
production.

### What survives, as hardening rather than as an incident

1. **The two call sites still diverge** — one reads `verification.data.verificationInfo._id`,
   the other `verification?.data?.verificationInfo?._id`. Today both are safe. The `?.` one
   is the one that would *not* fail closed **if a 2xx ever arrived without
   `verificationInfo`** — a contract change, a proxy, an older deployed build. That is a
   latent fragility, worth removing while we are here, and worth exactly that much urgency.
2. **`AssignDeviceDrawer` does not route that write through `assertWriteSucceeded`** while
   every other step in the chain does. Consistency, not a bug.

### The one that is real, and is on their side — and we do call it

Their correction came with a finding we would not have made: that check route contains

```js
if (!contract || contract.length === 0) return;
```

a bare `return` with **no response**, so the request hangs until the global
`res.setTimeout(30000)` answers **408**.

**We call it in five places** — `useStaffEquipmentData.js`, `StaffMember.jsx`,
`Consumer.jsx` and two in `SignedContractViewHigherLevelPermissions.jsx`, the first of which
is a hook that runs on screen load. **So when a verification does not exist, those screens
sit for thirty seconds and then receive a 408 that explains nothing.** Not data loss — but
exactly the sort of symptom that gets reported as "that tab is slow" and never traced.

**Theirs to fix** (a 404 with a reason). Ours is to know the symptom, so the next person who
sees a thirty-second wait on a staff equipment tab has somewhere to look.

## 3. `update-large-data`: answered by the code, and better than we asked

The rejection was never Node's: it is the **Go worker**, `go-worker/controllers.go`. Two
things changed there since August:

- The allowlist now contains `returnedRentedInfo`, `return_date`, `enableAssignFeature`,
  `warehouse` and `logistic_status`, with a comment naming our exact call shape.
- **The error now aggregates every rejected column and sorts them**, where before it returned
  on the first. Their comment explains why that mattered: Go map iteration is random, so the
  same request could blame a different column on each attempt. That is precisely the
  "fix one, fail on the next" we described.

**Open, and it is a question rather than work:** it is Go, so it ships with the VM's own
build and nobody knows when it was deployed. **A single retry of the real flow against
production answers it.** We have not run one — it is a production write, and it is Gustavo's
to decide, not ours to fire off for curiosity.

---

## 4. The one that can delete a device: confirmed, located, and one decision away

They measured it rather than agreeing with us: `mysql/queries/inventoryQueryCatalog.js:72`

```js
const RENT_COLUMNS = 'item_id, serial_number, item_group'
```

That is the whole projection behind `inventory.itemsByIds`. Neither `logistic_status` nor
`warehouse` appears anywhere in that file, and both exist on `item_inv`. **Our guard could
not be evaluated, exactly as the August note said.**

**The decision, which is theirs to make and Gustavo's to approve:** `RENT_COLUMNS` is shared
by **three** catalog entries — `inventory.itemsByIds`, `inventory.rentedPage` and
`inventory.rentedAll`. Either all three widen, or `itemsByIds` gets its own constant. The
change itself is two words; the choice is whether two other queries start carrying columns
they do not use.

**Our side is three lines and a test**, the day the fields arrive: refuse to delete an item
whose `logistic_status !== "in-stock"` or `warehouse !== 1`, and say which items were held
back.

---

## 5. What this exchange says about the convention

The write-refusal ask sat undelivered for over a month. Delivered, it was answered the same
day, in detail, with a measurement we could not have made — and the answer **contained a
finding neither side was looking for**, in a handler we had already listed and guarded.

The guards we built in the meantime were the right call and are staying. But they guarded
the shape we could see. **The one that got through is the one somebody had to tell us
about** — and then correct, which is the part that makes the exchange worth having. A
finding that survives its own retraction is worth more than one nobody checked.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
