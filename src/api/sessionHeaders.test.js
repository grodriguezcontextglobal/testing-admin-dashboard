import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SESSION_STORAGE_KEYS,
  buildRequestPath,
  buildRouteScopedHeaders,
  clearSessionStorage,
  ensureCompanyHeaders,
  persistCompanyHeaders,
} from "./sessionHeaders";

afterEach(() => {
  localStorage.clear();
});

describe("buildRequestPath", () => {
  it("joins the baseURL pathname with the request url", () => {
    expect(
      buildRequestPath("https://api.devitrak.net/api", "/db_staff/companies"),
    ).toBe("/api/db_staff/companies");
  });

  it("keeps the /admin suffix from the admin instance baseURL", () => {
    expect(buildRequestPath("https://api.devitrak.net/api/admin", "/login")).toBe(
      "/api/admin/login",
    );
  });

  it("collapses duplicate slashes", () => {
    expect(buildRequestPath("https://api.devitrak.net/api/", "/company")).toBe(
      "/api/company",
    );
  });

  it("falls back to string concatenation when baseURL is not a valid URL", () => {
    expect(buildRequestPath("/api", "/stripe/x")).toBe("/api/stripe/x");
  });

  it("tolerates a missing url", () => {
    expect(buildRequestPath("https://api.devitrak.net/api/admin")).toBe(
      "/api/admin",
    );
  });
});

describe("buildRouteScopedHeaders", () => {
  const values = { companyId: "665f0abc", companySqlId: "42" };

  it.each([
    "/api/staff/list",
    "/api/admin/login",
    "/api/company/search-company",
    "/api/stripe/account",
    // Notification emails resolve the sender's branding from this header, so
    // every /api/nodemailer send has to carry it.
    "/api/nodemailer/member-lease-return-device-notification",
    "/api/nodemailer/confirm-returned-device-notification",
  ])("attaches x-company-id on company/staff/admin/stripe/nodemailer route %s", (path) => {
    const headers = buildRouteScopedHeaders(path, values);
    expect(headers["x-company-id"]).toBe("665f0abc");
    expect(headers).not.toHaveProperty("s-company-lq");
  });

  it.each([
    "/api/db_staff/companies",
    "/api/db_company/consulting-company",
    "/api/db_stripe/consulting-stripe",
    "/api/db_event/events_information",
  ])("attaches s-company-lq on db_ route %s", (path) => {
    const headers = buildRouteScopedHeaders(path, values);
    expect(headers["s-company-lq"]).toBe("42");
    expect(headers).not.toHaveProperty("x-company-id");
  });

  // The assistant's own namespace. It resolves the company through
  // resolveCompanyContext (s-company-lq) and answers 400 on x-company-id
  // alone, so this is the one header it must carry -- and before it was
  // listed, neither pattern matched and it carried none.
  it.each(["/api/assistant/ask", "/api/assistant/catalog"])(
    "attaches s-company-lq, and only that, on assistant route %s",
    (path) => {
      const headers = buildRouteScopedHeaders(path, values);
      expect(headers["s-company-lq"]).toBe("42");
      expect(headers).not.toHaveProperty("x-company-id");
    },
  );

  // Prefix-only matching would make /api/assistantship a company route too.
  it("does not match a route that merely starts with the assistant's name", () => {
    expect(buildRouteScopedHeaders("/api/assistantship/x", values)).toEqual({});
  });

  /**
   * The four families the audit trail was losing.
   *
   * Asked for by the backend on 2026-10-05, in writing, and called "a one-line
   * change in COMPANY_ID_ROUTE": `/api/receiver`, `/api/event`, `/api/document`
   * and `/api/transaction` carried no company header at all. For those routes
   * the server infers the company when the author belongs to exactly one — and
   * when they belong to several, the audit row is written WITH NO COMPANY, and
   * only a platform super_user sees it in the report.
   *
   * That is an AU-2/AU-12 completeness gap produced by the client, in a
   * multi-tenant system, and it is the one direction nobody checked while we
   * spent November making sure every SQL lookup named its company.
   */
  it.each([
    "/api/receiver/receivers-pool",
    "/api/event/event-detail",
    "/api/document/upload",
    "/api/transaction/create",
  ])("attaches x-company-id on %s, so the audit row knows whose it is", (path) => {
    const headers = buildRouteScopedHeaders(path, values);
    expect(headers["x-company-id"]).toBe("665f0abc");
    expect(headers).not.toHaveProperty("s-company-lq");
  });

  // The SQL side of those same names keeps its own header and gains nothing:
  // the server translates s-company-lq for /api/db_* (backend, 2026-10-05).
  it.each(["/api/db_event/events_information", "/api/db_item/item-out-warehouse"])(
    "leaves %s on s-company-lq alone",
    (path) => {
      const headers = buildRouteScopedHeaders(path, values);
      expect(headers["s-company-lq"]).toBe("42");
      expect(headers).not.toHaveProperty("x-company-id");
    },
  );

  // Whole segments, not prefixes: /api/events and /api/documentation are not
  // these routes, and a rule that cannot tell them apart would send a company
  // header to namespaces nobody has reviewed.
  it.each(["/api/events/list", "/api/documentation", "/api/transactions-report"])(
    "does not match %s, which merely starts like one of them",
    (path) => {
      expect(buildRouteScopedHeaders(path, values)).toEqual({});
    },
  );

  it("does not treat /api/db_company as an x-company-id (company) route", () => {
    const headers = buildRouteScopedHeaders("/api/db_company/x", values);
    expect(headers).not.toHaveProperty("x-company-id");
  });

  it("omits headers whose stored value is missing", () => {
    expect(buildRouteScopedHeaders("/api/staff/list", { companyId: null })).toEqual(
      {},
    );
    expect(
      buildRouteScopedHeaders("/api/db_staff/x", { companySqlId: "" }),
    ).toEqual({});
  });

  it("adds nothing for unrelated routes", () => {
    expect(buildRouteScopedHeaders("/api/article/upload", values)).toEqual({});
    expect(buildRouteScopedHeaders("/api/health", values)).toEqual({});
    // `/api/event/event-list` used to be asserted here, as an example of a
    // route that carries nothing. That was the behaviour the backend asked us
    // to change on 2026-10-05: it is one of the four families whose audit rows
    // were losing the company. Moved to the case above, deliberately, so the
    // change reads as a decision and not as a regression.
  });

  // Admin Console (FRONTEND_admin_console_plan_2026-11-11.md, F3): the console
  // reads every client, so the company always travels in the path. A stored
  // company header on these calls would scope them to the viewer's own company.
  it.each([
    "/api/platform/me",
    "/api/platform/companies",
    "/api/platform/companies/665f0abc/transactions",
    "/api/platform/audit",
  ])("adds no company header to the cross-client route %s", (path) => {
    expect(buildRouteScopedHeaders(path, values)).toEqual({});
  });
});

describe("persistCompanyHeaders", () => {
  it("stores both company header values as strings", () => {
    persistCompanyHeaders({ companyId: "665f0abc", companySqlId: 42 });
    expect(localStorage.getItem("x-company-id")).toBe("665f0abc");
    expect(localStorage.getItem("s-company-lq")).toBe("42");
  });

  it("skips null/undefined/empty values without overwriting", () => {
    localStorage.setItem("x-company-id", "existing");
    persistCompanyHeaders({ companyId: null, companySqlId: undefined });
    expect(localStorage.getItem("x-company-id")).toBe("existing");
    expect(localStorage.getItem("s-company-lq")).toBeNull();
  });
});

describe("clearSessionStorage", () => {
  it("removes every session storage key", () => {
    SESSION_STORAGE_KEYS.forEach((key) => localStorage.setItem(key, "x"));
    localStorage.setItem("unrelated", "keep");
    clearSessionStorage();
    SESSION_STORAGE_KEYS.forEach((key) =>
      expect(localStorage.getItem(key)).toBeNull(),
    );
    expect(localStorage.getItem("unrelated")).toBe("keep");
  });

  // fedRAMP/FRONTEND_D1_client_side_data_2026-11-02.md, gap 2: an abandoned
  // payment left the amount behind after logout.
  it("removes a pending payment amount", () => {
    localStorage.setItem("total", "200");
    localStorage.setItem("devitrak.lostFee.total", "50");
    clearSessionStorage();
    expect(localStorage.getItem("total")).toBeNull();
    expect(localStorage.getItem("devitrak.lostFee.total")).toBeNull();
  });

  // FedRAMP A3: the service worker's API cache and write queue go with the session.
  it("also clears what the service worker kept, and returns when it is done", async () => {
    const names = new Set(["devitrak-recent-data", "workbox-precache-v2"]);
    vi.stubGlobal("caches", {
      keys: async () => [...names],
      delete: async (name) => names.delete(name),
    });
    try {
      await clearSessionStorage();
      expect([...names]).toEqual(["workbox-precache-v2"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("ensureCompanyHeaders", () => {
  const session = {
    companyData: { id: "665f0abc" },
    sqlInfo: { company_id: 42 },
  };

  it("backfills both headers for a session that predates them", () => {
    expect(ensureCompanyHeaders(session)).toBe(true);
    expect(localStorage.getItem("x-company-id")).toBe("665f0abc");
    expect(localStorage.getItem("s-company-lq")).toBe("42");
  });

  it("fills only the key that is missing", () => {
    localStorage.setItem("s-company-lq", "42");
    expect(ensureCompanyHeaders(session)).toBe(true);
    expect(localStorage.getItem("x-company-id")).toBe("665f0abc");
  });

  it("never overwrites a stored value — the company switch owns it", () => {
    localStorage.setItem("x-company-id", "the-company-just-switched-to");
    localStorage.setItem("s-company-lq", "99");
    expect(ensureCompanyHeaders(session)).toBe(false);
    expect(localStorage.getItem("x-company-id")).toBe("the-company-just-switched-to");
    expect(localStorage.getItem("s-company-lq")).toBe("99");
  });

  it("does nothing without a session", () => {
    expect(ensureCompanyHeaders(null)).toBe(false);
    expect(localStorage.getItem("x-company-id")).toBeNull();
  });

  it("does nothing when the session carries no company ids", () => {
    expect(ensureCompanyHeaders({ companyData: {}, sqlInfo: {} })).toBe(false);
    expect(localStorage.getItem("x-company-id")).toBeNull();
    expect(localStorage.getItem("s-company-lq")).toBeNull();
  });
});
