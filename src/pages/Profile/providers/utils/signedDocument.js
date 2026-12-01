import { devitrakApi } from "../../../../api/devitrakApi";

/**
 * A readable link for a document that is stored privately.
 *
 * The record keeps the object's address on S3, and that address is not a link
 * anyone can open: the bucket is private, so a browser pointed at it gets AWS's
 * own `AccessDenied` XML back. Every other document screen in the dashboard
 * already asks the server to sign one first — Consumer.jsx, StaffMember.jsx,
 * SignaturesProof.jsx and SignedContractViewHigherLevelPermissions.jsx all post
 * the stored URL to this route and use what comes back.
 *
 * The supplier screen was the exception: it linked the stored address straight
 * from the record. That is why opening a supplier document answered
 * AccessDenied, and why framing it only moved where the error appeared.
 *
 * The signed URL expires. That is the server's business and we do not try to
 * guess the window: the viewer asks for a fresh one each time a document is
 * opened, and says plainly that a link can expire if one is left open.
 *
 * @param {string} documentUrl the address stored on the record
 * @returns {Promise<string>} a signed, openable URL
 */
export const fetchSignedDocumentUrl = async (documentUrl) => {
  const stored = String(documentUrl ?? "").trim();
  if (!stored) throw new Error("That document has no address on record.");

  const { data } = await devitrakApi.post("/document/download/documentUrl", {
    documentUrl: stored,
  });

  // A refused write that answers 200 is the shape this API uses in places
  // (utils/assignmentWrites.js). Read the body, not just the status.
  if (data?.ok === false) {
    throw new Error(String(data?.msg ?? data?.message ?? "").trim() || "The server refused it.");
  }

  const signed = String(data?.downloadUrl ?? "").trim();
  if (!signed) {
    // Never fall back to the stored address: that is what this function
    // exists to stop. It looks like it worked and ends in AccessDenied.
    throw new Error("The server did not sign a link for that document.");
  }
  return signed;
};
