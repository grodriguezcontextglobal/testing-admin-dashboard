import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../../../api/devitrakApi", () => ({
  devitrakApi: { post: vi.fn() },
}));

const { devitrakApi } = await import("../../../../api/devitrakApi");
const { fetchSignedDocumentUrl } = await import("./signedDocument");

/**
 * Why a supplier document needs a round trip before it can be shown.
 *
 * The record carries the object's address on S3, and that address is not a
 * readable link: the bucket is private, so opening it answers AWS's own
 * `AccessDenied` XML. Every other document screen in the dashboard already
 * knows this and asks the server to sign one —
 * `POST /document/download/documentUrl` with the stored URL, which answers
 * `{ downloadUrl }` valid for a while (Consumer.jsx, StaffMember.jsx,
 * SignaturesProof.jsx, SignedContractViewHigherLevelPermissions.jsx).
 *
 * The supplier screen was the one that linked the stored URL directly, which
 * is the whole bug: framing it changed where AccessDenied appeared, not that
 * it appeared.
 */
describe("fetchSignedDocumentUrl", () => {
  beforeEach(() => {
    devitrakApi.post.mockReset();
  });

  it("asks the server to sign the stored address, and returns what it signs", async () => {
    devitrakApi.post.mockResolvedValue({ data: { ok: true, downloadUrl: "https://signed/x?sig=1" } });

    const url = await fetchSignedDocumentUrl("https://bucket/raw.pdf");

    expect(devitrakApi.post).toHaveBeenCalledWith("/document/download/documentUrl", {
      documentUrl: "https://bucket/raw.pdf",
    });
    expect(url).toBe("https://signed/x?sig=1");
  });

  it("refuses to hand back the stored address when the server signs nothing", async () => {
    // Falling back to the unsigned URL is how this screen got here. It looks
    // like it worked and ends in AccessDenied inside the frame.
    devitrakApi.post.mockResolvedValue({ data: { ok: true } });
    await expect(fetchSignedDocumentUrl("https://bucket/raw.pdf")).rejects.toThrow(/sign/i);
  });

  it("treats a refusal that answers 200 as a refusal", async () => {
    devitrakApi.post.mockResolvedValue({ data: { ok: false, msg: "not yours" } });
    await expect(fetchSignedDocumentUrl("https://bucket/raw.pdf")).rejects.toThrow(/not yours/);
  });

  it("does not call the server without an address", async () => {
    await expect(fetchSignedDocumentUrl("")).rejects.toThrow();
    expect(devitrakApi.post).not.toHaveBeenCalled();
  });

  it("lets a transport failure through, named", async () => {
    devitrakApi.post.mockRejectedValue(new Error("Network Error"));
    await expect(fetchSignedDocumentUrl("https://bucket/raw.pdf")).rejects.toThrow(/Network Error/);
  });
});
