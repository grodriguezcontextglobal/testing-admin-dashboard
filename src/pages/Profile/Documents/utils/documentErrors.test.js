import { describe, expect, it } from "vitest";
import { documentErrorMessage } from "./documentErrors";

/**
 * What a document screen says when the server refuses.
 *
 * The 404 copy used to read "This server cannot edit documents yet", written
 * when `PUT /api/document/:id` was believed not to exist. It does exist — it is
 * in the regenerated contract (`api-payloads.md:409`) — so that sentence was
 * already wrong.
 *
 * From 2026-12-01 it is wrong in a second, worse way. The dashboard now sends
 * `x-company-id` on `/api/document` (sessionHeaders.js), and the server gives
 * the header precedence over the body when it resolves the company. A document
 * owned by another company answers **404, not 403**, deliberately, so the reply
 * does not confirm that the id exists (backend, measured 2026-12-01).
 *
 * So a 404 here now has two possible causes and the screen cannot tell them
 * apart: the document is gone, or it belongs to a company other than the one
 * being worked in. The message has to cover both without asserting either, and
 * it has to name the one the person can act on — because they can switch
 * company, and nothing else on that screen hints that company is involved.
 */
describe("documentErrorMessage", () => {
  const error = (status, body) => ({ response: { status, data: body } });

  it("names the company as a possible cause on a 404, and does not pick one", () => {
    const message = documentErrorMessage(error(404));
    expect(message).toMatch(/compan/i);
    expect(message).not.toMatch(/cannot edit documents yet/i);
  });

  it("no longer claims the server has no route for this", () => {
    // The route exists. Saying otherwise sent the last reader to the backend
    // with a bug report about a feature that was already built.
    expect(documentErrorMessage(error(404))).not.toMatch(/server cannot/i);
  });

  it("prefers the server's own message when it sends one", () => {
    expect(documentErrorMessage(error(409, { msg: "Already signed" }))).toBe("Already signed");
    expect(documentErrorMessage(error(400, { message: "Bad title" }))).toBe("Bad title");
  });

  it("does not let a server message override the 404 explanation", () => {
    // "Document not found" is what the cross-company refusal answers, and it
    // is the least useful sentence available to the person reading it.
    const message = documentErrorMessage(error(404, { msg: "Document not found" }));
    expect(message).toMatch(/compan/i);
  });

  it("falls back to the action that failed when there is nothing else", () => {
    expect(documentErrorMessage(error(500), "update")).toMatch(/update/i);
    expect(documentErrorMessage(undefined, "update")).toMatch(/update/i);
  });

  it("never shows the error object to a person", () => {
    const message = documentErrorMessage({ response: { status: 500, data: { stack: "x" } } });
    expect(message).not.toMatch(/\[object|stack|undefined/i);
  });
});
