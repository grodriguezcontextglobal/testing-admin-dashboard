/**
 * Single source of truth for the localStorage-backed session/auth headers and
 * the helpers used to persist, clear, and attach them to outgoing requests.
 *
 * Keeping every key and the route-scoping rules in one place avoids the drift
 * that happens when logout/cleanup sites forget about a header.
 */

import { clearOfflineData } from "./offlineData";

// Every localStorage key that belongs to an authenticated session.
export const SESSION_STORAGE_KEYS = [
  "admin-token", // JWT (x-token), while the session is not in a cookie
  "devitrak-csrf", // CSRF token, with the cookie session (sessionCredential.js)
  "devitrak-session", // the session's expiry and sqlStaffId, with the cookie session
  "sqlStaffId", // staff SQL id decoded from the JWT
  "s-token-lq", // retired header (B4); kept so logout clears values from older builds
  "x-company-id", // Mongo ObjectId of the active company
  "s-company-lq", // SQL company_id of the active company
  "devitrak-last-activity", // idle-timeout clock shared by tabs (hooks/idleSession.js)
  "total", // amount of a card payment in progress (consumers' charge flows)
  "devitrak.lostFee.total", // same, lost-device fee (quickGlance lostFee/actions/CreditCard.jsx)
];

/**
 * Persists the company-scoped default headers at login time.
 * Values are coerced to strings; null/undefined/empty values are skipped so a
 * partial login never blanks out a previously stored value.
 *
 * @param {{ companyId?: string|number, companySqlId?: string|number }} values
 */
export const persistCompanyHeaders = ({ companyId, companySqlId } = {}) => {
  if (companyId != null && companyId !== "") {
    localStorage.setItem("x-company-id", String(companyId));
  }
  if (companySqlId != null && companySqlId !== "") {
    localStorage.setItem("s-company-lq", String(companySqlId));
  }
};

/**
 * Backfills the company headers from the persisted session when they are not in
 * localStorage yet, and only then.
 *
 * persistCompanyHeaders runs at login and at the multiple-companies switch —
 * the two moments the active company is chosen. Nothing else wrote these keys,
 * so a session that was already open when they were introduced (redux-persist
 * keeps `admin.status` authenticated across restarts, and nothing re-runs the
 * login flow) kept working while sending every request without them. For
 * /api/nodemailer that is invisible and expensive: the server resolves
 * Company.email_branding from x-company-id, so a missing header silently sends
 * Devitrak-branded mail on the client's behalf.
 *
 * Deliberately fills gaps only. An existing value belongs to whoever chose the
 * active company last, and the switch modal must not be undone by a later boot
 * reading a stale `companyData` out of the persisted session.
 *
 * @param {{ companyData?: { id?: string }, sqlInfo?: { company_id?: number|string } }} user
 *        the Redux `admin.user`
 * @returns {boolean} whether anything was written
 */
export const ensureCompanyHeaders = (user) => {
  const missing = {};
  if (!localStorage.getItem("x-company-id")) {
    missing.companyId = user?.companyData?.id;
  }
  if (!localStorage.getItem("s-company-lq")) {
    missing.companySqlId = user?.sqlInfo?.company_id;
  }
  const before = SESSION_STORAGE_KEYS.map((key) => localStorage.getItem(key)).join("|");
  persistCompanyHeaders(missing);
  return SESSION_STORAGE_KEYS.map((key) => localStorage.getItem(key)).join("|") !== before;
};

/**
 * Removes every session/auth key from localStorage on logout, and starts
 * clearing what the service worker kept (offlineData.js, FedRAMP A3).
 *
 * The keys go synchronously, as before. The returned promise settles once the
 * service-worker data is gone; await it before reloading the page.
 */
export const clearSessionStorage = () => {
  SESSION_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
  return clearOfflineData();
};

/**
 * Builds the effective request path (baseURL pathname + url) used for route
 * matching. Mirrors axios' baseURL + url join (NOT URL resolution), so a
 * leading-slash url does not discard the baseURL suffix (e.g. /api/admin).
 *
 * @param {string} baseURL
 * @param {string} [url]
 * @returns {string}
 */
export const buildRequestPath = (baseURL = "", url = "") => {
  let basePath = "";
  try {
    basePath = new URL(baseURL).pathname;
  } catch {
    basePath = baseURL || "";
  }
  return `${basePath}${url || ""}`.replace(/\/{2,}/g, "/");
};

// x-company-id → /api/staff | /api/admin | /api/company | /api/stripe |
//                 /api/nodemailer | /api/receiver | /api/event | /api/document |
//                 /api/transaction
//
// nodemailer is here so notification emails can wear the company's own
// branding: the server resolves Company.email_branding from this header rather
// than from the payload, which lets all forty-odd notification call sites stay
// as they are. See server nodeMailer/branding.js#resolveBranding.
//
// receiver, event, document and transaction were added on 2026-12-01, asked
// for by the backend on 2026-10-05 and called "a one-line change" then. The
// reason is an audit one rather than a routing one.
//
// Stated precisely, because our first version of this was wrong and a number
// in a package costs more than the finding it describes: without the header
// the audit middleware does not leave the company empty. It falls back to the
// last company it remembers for that actor and marks the row
// `company_source: 'last_seen'` (backend, measured 2026-12-01). So the tenant
// on those rows was INFERRED, not absent.
//
// That is a weaker finding than "the row has no company", and it is still a
// finding: a trail that guesses the tenant is not a trail that records it, and
// it guesses exactly where tenancy is ambiguous -- an author who belongs to
// several companies. With the header the tenant is declared, which is what
// AU-2/AU-12 ask for.
//
// So the cost of leaving these out was never a failed request.
//
// Whole segments, never prefixes. /api/events, /api/documentation and
// /api/transactions-report are different namespaces, and a rule that cannot
// tell them apart would start sending a company header to routes nobody has
// looked at.
const COMPANY_ID_ROUTE =
  /\/api\/(staff|admin|company|stripe|nodemailer|receiver|event|document|transaction)(\/|$)/;
// s-company-lq → any /api/db_* route, and /api/assistant
//
// The assistant is neither: it is its own namespace that resolves the company
// through the server's resolveCompanyContext, which reads s-company-lq
// (BACKEND_assistant_contract_2026-11-24.md §2). Sending only x-company-id is
// a 400 there.
//
// This line is load-bearing in a way that is invisible from the call site:
// before it, /api/assistant matched NEITHER pattern, so the request went out
// with no company header at all and every question would have come back 400 --
// with nothing in our own code looking wrong.
const COMPANY_SQL_ROUTE = /\/api\/(db_|assistant(\/|$))/;

/**
 * Returns the route-scoped headers to merge onto a request, given its path and
 * the stored company values. Empty when nothing applies.
 *
 * @param {string} path                effective request path
 * @param {{ companyId?: string, companySqlId?: string }} values
 * @returns {Record<string,string>}
 */
export const buildRouteScopedHeaders = (
  path = "",
  { companyId, companySqlId } = {},
) => {
  const headers = {};
  if (companyId && COMPANY_ID_ROUTE.test(path)) {
    headers["x-company-id"] = companyId;
  }
  if (companySqlId && COMPANY_SQL_ROUTE.test(path)) {
    headers["s-company-lq"] = companySqlId;
  }
  return headers;
};
