/**
 * What a document screen tells a person when the server refuses.
 *
 * A 404 on `/api/document/:id` has two causes and the screen cannot tell them
 * apart:
 *
 *  - the document is gone, or the id was never real;
 *  - it belongs to a company other than the one being worked in.
 *
 * The second one started existing on 2026-12-01, when the dashboard began
 * sending `x-company-id` on `/api/document` (`src/api/sessionHeaders.js`). The
 * server gives that header precedence when it resolves the company, and a
 * document owned by someone else answers **404 rather than 403**, deliberately,
 * so the reply does not confirm that the id exists.
 *
 * That makes the company the one cause the reader can act on — they can switch
 * company — and nothing else on the screen suggests company has anything to do
 * with it. A deep link is how they get here: the list is already scoped
 * (`Documents.jsx` asks for `?company_id=`), so this is a bookmark, a shared
 * URL, or the back button after a company switch.
 *
 * The message this replaced said "This server cannot edit documents yet",
 * written when `PUT /api/document/:id` was thought not to exist. It does
 * exist — `api-payloads.md:409` — so that sentence was already wrong before it
 * became misleading.
 */

const text = (value) => String(value ?? "").trim();

const NOT_HERE =
  "That document is not available in the company you are working in. " +
  "It may belong to another company — switch company and open it from there — " +
  "or it may no longer exist.";

/**
 * @param {object} error an axios error, or anything
 * @param {string} action what was being attempted, for the last-resort message
 * @returns {string} a sentence for a person, never carrying the error object
 */
export const documentErrorMessage = (error, action = "complete that") => {
  const status = error?.response?.status;

  // Deliberately above the server's own message: the cross-company refusal
  // answers "Document not found", which is both true and useless here.
  if (status === 404) return NOT_HERE;

  const fromServer = text(error?.response?.data?.msg) || text(error?.response?.data?.message);
  if (fromServer) return fromServer;

  return `Could not ${text(action) || "complete that"}. Please try again.`;
};
