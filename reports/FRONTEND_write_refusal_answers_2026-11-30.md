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

## 2. The bug: `ok: true` that does not mean what the chain assumes

**This is theirs by discovery and ours by consequence.** They flagged it unprompted while
answering something else:

> `createMemberVerification` can answer
> `200 { ok: true, msg: "Documents pending for signature", document: [the unsigned ones] }`.
> **`ok: true` here does not mean the document is signed — it means signatures are missing.**

Our guards check `ok === false`. **This passes them.** Verified in both call sites today, and
they behave differently:

| Call site | Reads | Behaviour on "pending signature" |
|---|---|---|
| `AssignmentDevicesToMember.jsx:327` | `verification.data.verificationInfo._id` | **Throws** — `verificationInfo` is absent. Ugly, but the chain stops. Fail-closed by accident |
| **`AssignDeviceDrawer.jsx:211`** | `verification?.data?.verificationInfo?._id` | **`undefined`, and the chain continues** — the very next write is `item-out-warehouse` with `warehouse: 0` |

**So in the drawer, a member with unsigned documents gets the device assigned and taken out
of stock, against a verification that does not exist.** The optional chaining that looks
defensive is what makes it dangerous: it converts a missing record into a silent `undefined`
and walks on.

That call site also does not go through `assertWriteSucceeded` at all — it posts directly.
Its own comment explains that verification is done first *"deliberately"*, precisely so a
failure between the two steps cannot leave a unit missing from stock. **The intent is right
and the check is missing.**

### The fix, which is small and should be tested first

1. A **named reader** for that response: a verification is successful only when
   `verificationInfo._id` is present. `msg: "Documents pending for signature"` with a
   `document` array is a **refusal**, and the operator should be told which documents are
   pending — the list is right there in the body.
2. Apply it at **both** call sites, and route the drawer's call through the same guard as the
   rest of the chain.
3. A test per call site: pending-signature response in, no `item-out-warehouse` out.

**Severity: this is the same class as the walkthrough failure that started the original ask**
— an error shown and the device transferred anyway — except here no error is shown at all.

---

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
about.**

🤖 Generated with [Claude Code](https://claude.com/claude-code)
