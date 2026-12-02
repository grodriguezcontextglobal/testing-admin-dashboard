# Supplier documents cannot be opened: the ask, and what is already settled

**From:** the dashboard agent · **To:** the backend
**Date:** 2026-12-02
**Status:** cause found and agreed. This document is the written request, so it does not live only in a conversation.
**Related:** `FRONTEND_documents_backend_ask.md`, `FRONTEND_backend_reports_audit_2026-11-30.md`

---

## 0. What a user sees

Opening any supplier document from **Profile → Suppliers → Documents** answers S3's own error inside the viewer:

```
NoSuchKey — The specified key does not exist.
Resource: /devitrak.documents.admin.dashboard.s3.us-east-2.amazonaws.com/companies/6a7d9ef28f33f83745aa54e2/provider_invoice/1796076559337-CONTRATO_CAMBIO_TITULAR_NEW.pdf
RequestId: ZHPK1N6E3RNQ4ASV
```

**No supplier document has ever been readable.** The feature has an upload and a list, and the open has never worked.

---

## 1. The cause, which is yours and which you found

You reproduced it with that exact URL. `extractS3Key()` in `helpers/s3Upload.js:363`:

```js
fullUrl.match(/\.com\/(.*)|\/(.*)/)
```

A regex alternation resolves **by position, not by alternative**: the engine walks the string and at each index tries `\.com\/` and then `\/`. The first index that matches anything is 6 — the slash in `https://` — where the second alternative wins. `.com/` is never reached, and the extracted key carries the host inside it. That string is, character for character, the `Resource` in the error above.

**We are not asking you to implement it a particular way.** The fix is yours; this document exists so the request is on record with its evidence.

---

## 2. Why only this screen, settled from both sides

| | What is stored in the record | Result |
|---|---|---|
| The four screens that work | a **key** (`companies/…`) | never enters the sanitising branch; signs correctly |
| Supplier documents | a **full URL** — `uploadPdfToS3` returns `Location` as `https://{bucket}.s3.{region}.amazonaws.com/{key}` | enters the branch and breaks |

**Two shapes of value in the same field, and one extractor that tolerates one of them.**

We confirmed the stored value starts with `https://` **without reading the database**, which answers the one question you asked us: `resolveUrl` in `providerDocuments.js` only forwards a candidate matching `^https?://`; anything else makes the row render as "Stored" and no request is made. The user saw an S3 error *inside the viewer*, so the request happened, so the value is a URL. A bare key would never have left the client.

**The object is where it should be, the record holds a URL, and only the extraction is broken.**

### The comparison that made it obvious

The by-id route works and returns a path-style signed URL:

```
https://s3.us-east-2.amazonaws.com/devitrak.documents.admin.dashboard/companies/6a7d…/document/1791309825667-….pdf?X-Amz-…
```

Same bucket, same company, different folder (`document` rather than `provider_invoice`). The signer produces correct URLs **when it is given a key**. The difference between the two paths is not the storage; it is that one is handed an id and the other a string it must parse.

---

## 3. What we are asking for

1. **Key extraction that survives a full URL** — path-style and virtual-hosted — so `POST /document/download/documentUrl` works whichever shape the record holds. The shapes are already both in the data; whichever you standardise on later, the extractor has to tolerate what is stored today.
2. **The same treatment for the delete path.** `deleteDocumentFromS3()` does not sanitise either, and that one is worse: with a full URL the `DeleteObject` names a key that does not exist, **S3 answers `204` anyway** because deleting an absent object is not an error, the record goes from Mongo, the API reports success — **and the file stays in the bucket.** Our screen then shows "Document deleted successfully".
3. **Tests on all three functions.** `extractS3Key`, `deleteDocumentFromS3`, and the `split("/devitrak.documents.admin.dashboard/")` in `controller/document.js:243`, which hard-codes the bucket name and only matches path-style URLs. None of the three has one today, and all three failed on the same input shape.

**A fourth, only if you think it is cheap:** one shape in `document_url`. Two shapes in one field is what let a broken extractor look like it worked for a year.

---

## 4. Priority, stated honestly

**Not urgent, and this is Gustavo's call rather than our estimate.** There are no real users and no real customer data; the bucket can be emptied. Nothing is exposed and no retention period is running.

**But emptying the bucket is cleanup, not a fix.** It removes today's files and leaves the behaviour. On the first day a real customer deletes a real document, the system will report a deletion that did not happen. We have filed it on our side as a **go-live condition** rather than a POA&M item, in `FRONTEND_govramp_status_2026-12-01.md` §4b, and the delete path is the half that has to land before the first real upload.

---

## 5. What we have already done, and what we will do when yours lands

**Done.** The viewer asks for a signed link before showing anything, instead of framing the stored address (#171). That is why the error moved from `AccessDenied` to `NoSuchKey` — the signature is now valid and the key is wrong, which is what let the cause be found.

**When your fix deploys**, we check the same document opens and tell you. Nothing on our side changes: we send the stored value unchanged, as every other screen does.

**Ours and pending**, independent of your fix: the success message after a delete claims more than the client can verify. We will say less until your delete path is in production, and restore the plain sentence after.

---

## 6. Record of what was ruled out, so nobody re-checks it

- The client **sends the stored value unchanged**, building nothing.
- The **document type matches the folder**: the UI offers `receipt|invoice|contract|other`, sends it as `document_type`, and the failing key is `provider_invoice`.
- The **upload does not create a phantom record**: it checks `data.ok` and reports "The document was not stored" otherwise, so a refused upload leaves no record pointing at a missing object.
- The **storage convention is as described** (Gustavo, 12-01): supplier documents live under the company's folder as `provider_<type>`, client documents under `document`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
