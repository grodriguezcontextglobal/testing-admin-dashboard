/**
 * HTTP security headers for admin.devitrak.net
 * (fedRAMP/FRONTEND_action_plan_2026-10-26.md, A2 · SC-8, SC-7, SI-10).
 *
 * IIS serves them from dist/web.config. vite.config.js writes them there at
 * build time, in place of SECURITY_HEADERS_MARKER in public/web.config,
 * because the CSP has to name the API origins of the environment being built.
 *
 * The CSP ships as Report-Only first: violations are reported without
 * blocking anything. Once a week of real use shows no false positives, build
 * with VITE_APP_CSP_ENFORCE=true to enforce it.
 *
 * Reports go to the API's POST /csp-report (live since the backend's
 * 2026-11-04 batch): anonymous, always 204, kept 30 days and summarized on the
 * server with scripts/summarize-csp-reports.js. That summary is the evidence
 * for switching to enforce.
 *
 * Trusted Types are only ever reported (require-trusted-types-for 'script',
 * SI-10): in the Report-Only policy while it is report-only, and in a
 * separate Report-Only policy once the CSP is enforced, so enforcing the CSP
 * never starts blocking on them. Their reports decide whether they can be
 * enforced too.
 */

export const SECURITY_HEADERS_MARKER = "<!-- SECURITY_HEADERS -->";

const STATUS_ORIGIN = "https://devitrak-status.cacaminero.workers.dev";

// Stripe's documented CSP for Stripe.js and Connect embedded components.
const STRIPE_SCRIPTS = ["https://js.stripe.com", "https://*.js.stripe.com", "https://connect-js.stripe.com"];
const STRIPE_FRAMES = [...STRIPE_SCRIPTS, "https://hooks.stripe.com", "https://connect.stripe.com"];
const STRIPE_CONNECT = ["https://api.stripe.com", "https://connect-js.stripe.com", "https://merchant-ui-api.stripe.com"];

// Document viewers frame 5-minute signed S3 links (server helpers/s3Upload.js).
// A bucket name with dots is signed path-style over https; the virtual-hosted
// form is listed too, and both name this bucket only. The trailing slash makes
// the path a prefix.
const DOCUMENTS_BUCKET = [
  "https://s3.us-east-2.amazonaws.com/devitrak.documents.admin.dashboard/",
  "https://devitrak.documents.admin.dashboard.s3.us-east-2.amazonaws.com",
];

// The API env vars carry a path (https://db.devitrak.net/api). A CSP source
// with a path and no trailing slash matches only that exact URL, so keep the
// origin alone, once.
const toOrigin = (value) => {
  try {
    return new URL(value).origin;
  } catch {
    return value.replace(/\/+$/, "");
  }
};

const cleanOrigins = (origins) => [
  ...new Set(
    (Array.isArray(origins) ? origins : [])
      .map((origin) => String(origin ?? "").trim())
      .filter(Boolean)
      .map(toOrigin)
  ),
];

/**
 * Where the browser sends CSP violations: the primary API, whose env var
 * already carries the /api path (https://db.devitrak.net/api). Null when there
 * is no usable https API URL, so the policy names no endpoint rather than a
 * wrong one.
 */
export const cspReportUri = (apiOrigins) => {
  const primary = (Array.isArray(apiOrigins) ? apiOrigins : [])
    .map((value) => String(value ?? "").trim())
    .find(Boolean);
  if (!primary) return null;
  try {
    const url = new URL(primary);
    if (url.protocol !== "https:") return null;
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}/csp-report`;
  } catch {
    return null;
  }
};


const TRUSTED_TYPES = ["require-trusted-types-for", "'script'"];

const reportingDirectives = (reportUri) =>
  // report-uri alone, deliberately.
  //
  // This used to name report-to as well, "for browsers with the Reporting
  // API". That is exactly the problem: a browser that sees report-to uses the
  // Reporting API and ignores report-uri, and the Reporting API will not
  // deliver to a cross-origin endpoint without a CORS preflight. Ours is
  // cross-origin (admin./ops. -> db.) and that route answers OPTIONS with no
  // Access-Control-* header at all, so every report was dropped by the browser
  // before the server saw it: 21 days, every user, no trace on either side
  // (measured 2026-11-30, reports/FRONTEND_csp_reports_never_arrived_2026-11-30.md).
  //
  // report-uri is the legacy path. The browser posts and never reads the
  // response, so there is no preflight to fail. Deprecated, and worth it for a
  // channel that was dead. Bring report-to back when the endpoint answers a
  // preflight -- with a test that a report actually arrives, not a comment
  // saying it should.
  reportUri ? [["report-uri", reportUri]] : [];

const serialize = (directives) => directives.map((parts) => parts.join(" ")).join("; ");

/**
 * trustedTypes adds require-trusted-types-for 'script'. Only for a policy
 * sent as Report-Only: enforced, it would block every string-to-HTML sink.
 * reporting: false leaves out report-uri (vite preview).
 */
export const buildContentSecurityPolicy = ({ apiOrigins, trustedTypes = false, reporting = true }) => {
  const directives = [
    ["default-src", "'self'"],
    ["script-src", "'self'", ...STRIPE_SCRIPTS],
    // Accepted risk (GovRAMP decision D1, SC-18): 'unsafe-inline' stays for
    // styles because antd, MUI and emotion inject <style> at runtime and React
    // writes style attributes. Injected CSS cannot run script; script-src
    // never allows inline or eval (securityHeaders.test.js keeps it so).
    ["style-src", "'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com"],
    ["font-src", "'self'", "data:", "https://fonts.gstatic.com"],
    // Item, staff and company images come from several hosts (Cloudinary, S3, Stripe).
    ["img-src", "'self'", "data:", "blob:", "https:"],
    ["connect-src", "'self'", ...cleanOrigins(apiOrigins), ...STRIPE_CONNECT, STATUS_ORIGIN],
    ["frame-src", "'self'", "blob:", ...STRIPE_FRAMES, ...DOCUMENTS_BUCKET],
    ["worker-src", "'self'", "blob:"],
    ["manifest-src", "'self'"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'none'"],
  ];
  if (trustedTypes) directives.push(TRUSTED_TYPES);
  const reportUri = reporting ? cspReportUri(apiOrigins) : null;
  return serialize([...directives, ...reportingDirectives(reportUri)]);
};

export const buildSecurityHeaders = ({ apiOrigins, enforceCsp = false, reporting = true }) => {
  const reportUri = reporting ? cspReportUri(apiOrigins) : null;
  return [
    { name: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
    { name: "X-Content-Type-Options", value: "nosniff" },
    { name: "X-Frame-Options", value: "DENY" },
    { name: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { name: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self)" },
    ...(enforceCsp
      ? [
          { name: "Content-Security-Policy", value: buildContentSecurityPolicy({ apiOrigins, reporting }) },
          {
            name: "Content-Security-Policy-Report-Only",
            value: serialize([TRUSTED_TYPES, ...reportingDirectives(reportUri)]),
          },
        ]
      : [
          {
            name: "Content-Security-Policy-Report-Only",
            value: buildContentSecurityPolicy({ apiOrigins, trustedTypes: true, reporting }),
          },
        ]),
  ];
};

/**
 * The headers vite preview serves (GovRAMP #9, SC-18): the policy an
 * enforcing production build would send, so the E2E CSP check
 * (cypress/e2e/csp) sees what enforce would block. Without reporting, so a
 * local preview never mixes its violations into the production reports.
 */
export const previewSecurityHeaders = ({ apiOrigins }) =>
  Object.fromEntries(
    buildSecurityHeaders({ apiOrigins, enforceCsp: true, reporting: false }).map(({ name, value }) => [name, value])
  );

const xmlAttribute = (value) =>
  String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Replaces the marker in a web.config with an IIS <httpProtocol> block. */
export const injectSecurityHeaders = (webConfig, headers) => {
  if (!webConfig.includes(SECURITY_HEADERS_MARKER)) {
    throw new Error(`web.config has no ${SECURITY_HEADERS_MARKER} marker: security headers would be lost`);
  }
  const lines = [
    "<httpProtocol>",
    "      <customHeaders>",
    '        <remove name="X-Powered-By" />',
    ...headers.map(({ name, value }) => `        <add name="${xmlAttribute(name)}" value="${xmlAttribute(value)}" />`),
    "      </customHeaders>",
    "    </httpProtocol>",
  ];
  return webConfig.replace(SECURITY_HEADERS_MARKER, lines.join("\n"));
};
