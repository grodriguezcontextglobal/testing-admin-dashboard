import { describe, expect, it } from "vitest";
import {
  assertWriteSucceeded,
  readVerificationId,
  readWriteFailure,
  strandedAfterRollback,
} from "./assignmentWrites";

/**
 * Assigning inventory to a staff member is six writes in a row: the lease
 * event, taking the units out of the warehouse, the signed-document
 * verification, one lease per device, the NoSQL event, and the event links.
 *
 * Only the first checked its answer. The rest of these endpoints reply HTTP 200
 * with `{ ok: false, msg }` when they refuse a write, so a refusal read as
 * success: the chain carried on, and the modal announced the devices assigned
 * while, say, the units were still sitting in the warehouse.
 */

describe("readWriteFailure", () => {
  it("is null when the server accepted the write", () => {
    expect(readWriteFailure({ data: { ok: true } })).toBeNull();
    expect(readWriteFailure({ status: 200, data: { result: [] } })).toBeNull();
  });

  it("reports the server's own reason for a refusal", () => {
    expect(
      readWriteFailure({ data: { ok: false, msg: "serial already leased" } })
    ).toBe("serial already leased");
  });

  it("says something rather than nothing when the refusal carries no reason", () => {
    expect(readWriteFailure({ data: { ok: false } })).toBe(
      "the server refused it and gave no reason"
    );
  });

  it("reads the other spellings a refusal arrives under", () => {
    expect(readWriteFailure({ data: { ok: false, message: "nope" } })).toBe("nope");
    expect(readWriteFailure({ data: { ok: false, error: "nope" } })).toBe("nope");
  });

  it("treats a missing response as a failure, not as a pass", () => {
    // An awaited call that resolved to nothing has not written anything.
    expect(readWriteFailure(undefined)).toBe("the server did not answer");
    expect(readWriteFailure(null)).toBe("the server did not answer");
  });

  it("catches a non-2xx that did not throw", () => {
    expect(readWriteFailure({ status: 500, data: {} })).toBe(
      "the server answered 500"
    );
  });

  it("does not read `ok: false` out of an unrelated field", () => {
    expect(readWriteFailure({ data: { ok: true, result: { ok: false } } })).toBeNull();
  });
});

describe("assertWriteSucceeded", () => {
  it("passes a good answer straight through", () => {
    const response = { data: { ok: true, id: 4 } };
    expect(assertWriteSucceeded(response, "Taking the units out of the warehouse")).toBe(
      response
    );
  });

  it("throws, naming the step and the reason", () => {
    expect(() =>
      assertWriteSucceeded(
        { data: { ok: false, msg: "serial already leased" } },
        "Taking the units out of the warehouse"
      )
    ).toThrow(
      "Taking the units out of the warehouse failed: serial already leased. Nothing else was written."
    );
  });

  it("throws on a response that never arrived", () => {
    expect(() => assertWriteSucceeded(null, "Recording the lease")).toThrow(
      /Recording the lease failed/
    );
  });
});

/**
 * The undo has the same problem as the writes it undoes. Putting a device back
 * on the shelf is itself one of these endpoints, so a refused restock resolves
 * rather than throwing — and a rollback that reports success it did not have is
 * worse than no rollback at all, because nobody goes looking for the device.
 */
describe("strandedAfterRollback", () => {
  const serials = ["SN-1", "SN-2"];

  it("strands nothing when the units really went back", () => {
    expect(strandedAfterRollback({ data: { ok: true } }, serials)).toEqual([]);
  });

  it("strands every serial when the restock was refused with a 200", () => {
    expect(
      strandedAfterRollback({ status: 200, data: { ok: false, msg: "no" } }, serials)
    ).toEqual(serials);
  });

  it("strands every serial when the restock never answered", () => {
    expect(strandedAfterRollback(null, serials)).toEqual(serials);
    expect(strandedAfterRollback(undefined, serials)).toEqual(serials);
  });

  it("strands every serial on a non-2xx that did not throw", () => {
    expect(strandedAfterRollback({ status: 500, data: {} }, serials)).toEqual(
      serials
    );
  });

  it("has nothing to strand when no serial was moved", () => {
    expect(strandedAfterRollback({ data: { ok: false } }, [])).toEqual([]);
    expect(strandedAfterRollback({ data: { ok: false } }, undefined)).toEqual([]);
  });
});

/**
 * The verification step, read by name.
 *
 * `createMemberVerification` answers 201 with the saved record, so a successful
 * verification always carries `verificationInfo._id`. Its failure path is a
 * throw the server turns into a 4xx, which axios rejects, so the chain stops on
 * its own — measured 2026-11-30, and the reason the earlier claim of a data bug
 * here was retracted.
 *
 * What this guards is the case that is not supposed to happen and would be
 * silent if it did: a 2xx whose body has no record in it. One call site read
 * that with optional chaining and carried an `undefined` id into the next
 * write; the other threw a TypeError that named nothing. Neither is an answer.
 */
describe("readVerificationId", () => {
  it("returns the id the verification was created with", () => {
    const response = { status: 201, data: { ok: true, verificationInfo: { _id: "ver-1" } } };
    expect(readVerificationId(response, "Recording the signed document")).toBe("ver-1");
  });

  it("throws, naming the step, when a 2xx carries no record", () => {
    const response = { status: 200, data: { ok: true, msg: "Documents pending for signature" } };
    expect(() => readVerificationId(response, "Recording the signed document")).toThrow(
      /Recording the signed document/
    );
  });

  it("does not hand on an empty id", () => {
    expect(() =>
      readVerificationId({ status: 201, data: { verificationInfo: { _id: "  " } } }, "step")
    ).toThrow();
    expect(() =>
      readVerificationId({ status: 201, data: { verificationInfo: {} } }, "step")
    ).toThrow();
  });

  it("reports a refusal with its own reason rather than a missing id", () => {
    const response = { status: 200, data: { ok: false, msg: "the member is not in this company" } };
    expect(() => readVerificationId(response, "Recording the signed document")).toThrow(
      /the member is not in this company/
    );
  });

  it("says the server did not answer when there is no response at all", () => {
    expect(() => readVerificationId(undefined, "Recording the signed document")).toThrow(
      /did not answer/
    );
  });
});
