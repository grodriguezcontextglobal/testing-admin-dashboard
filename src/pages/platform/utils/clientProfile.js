// Pure helpers for the Admin Console client profile
// (reports/FRONTEND_admin_console_plan_2026-11-11.md, B3 and F7). No React, no I/O.
//
// Field names below are the dashboard's PROPOSAL for the server's responses.
// If the backend picks other names, this file is the only place to change.

import { formatCents, formatLastActivity } from "./platformClients";

const DEFAULT_LIMIT = 25;

/**
 * Profile places, in the designed order. Each tab except Overview loads its
 * own GET /api/platform/companies/:id/<resource> when it is opened.
 * kind "list" = paginated rows; "record" = one object (Stripe account, plan).
 */
export const CLIENT_PROFILE_TABS = [
  { key: "overview", label: "Overview", resource: null, kind: "overview" },
  { key: "activity", label: "Activity", resource: "activity", kind: "list" },
  { key: "transactions", label: "Transactions", resource: "transactions", kind: "list" },
  { key: "events", label: "Events", resource: "events", kind: "list" },
  { key: "merchant", label: "Merchant", resource: "merchant", kind: "record" },
  { key: "inventory", label: "Inventory", resource: "inventory", kind: "list" },
  { key: "members", label: "Members", resource: "members", kind: "list" },
  { key: "consumers", label: "Consumers", resource: "consumers", kind: "list" },
  { key: "staff", label: "Staff", resource: "staff", kind: "list" },
  { key: "subscription", label: "Subscription", resource: "subscription", kind: "record" },
];

/** Activity filter (plan B3: ?category). */
export const ACTIVITY_CATEGORIES = [
  { key: "all", label: "All" },
  { key: "transaction", label: "Transactions" },
  { key: "event", label: "Events" },
  { key: "inventory", label: "Inventory" },
  { key: "member", label: "Members" },
  { key: "staff", label: "Staff" },
];

/** Table columns per list tab: { key, title, format, align? }. */
export const SECTION_COLUMNS = {
  activity: [
    { key: "at", title: "When", format: "datetime" },
    { key: "category", title: "Category", format: "status" },
    { key: "actorName", title: "Who", format: "text" },
    { key: "summary", title: "What happened", format: "text" },
    { key: "source", title: "Source", format: "status" },
  ],
  transactions: [
    // `at` and `group` below are the server's words for these columns, taken
    // on 2026-11-25 so the console says one thing in both places: this tab
    // and the cross-client list in platformScreens.js.
    { key: "at", title: "Date", format: "datetime" },
    { key: "type", title: "Type", format: "status" },
    { key: "consumerEmail", title: "Consumer", format: "text" },
    { key: "eventName", title: "Event", format: "text" },
    { key: "amountCents", title: "Amount", format: "cents", align: "right" },
    { key: "status", title: "Status", format: "status" },
  ],
  events: [
    { key: "name", title: "Event", format: "text" },
    { key: "status", title: "Status", format: "status" },
    { key: "startsAt", title: "Starts", format: "date" },
    { key: "endsAt", title: "Ends", format: "date" },
    { key: "deviceCount", title: "Assigned", format: "number", align: "right" },
    { key: "devicesNotReturned", title: "Not returned", format: "number", align: "right" },
    { key: "consumersCount", title: "Consumers", format: "number", align: "right" },
    { key: "revenueCents", title: "Revenue", format: "cents", align: "right" },
    { key: "leadName", title: "Lead", format: "text" },
  ],
  inventory: [
    // The response names this `groupName` (reported 2026-12-02: the column was
    // blank on /platform/clients/:id?tab=inventory while the value was in the
    // payload). `group` stays the key, because it is the word the rest of the
    // app uses for `item_inv.item_group`, and the alias keeps the column
    // working whichever name the response carries. Not `deviceName`: the
    // cross-client list in platformScreens.js reads devices, this tab reads
    // inventory groups.
    { key: "group", title: "Group", format: "text", aliases: ["groupName"] },
    { key: "category", title: "Category", format: "text" },
    // Serials are text with a trailing counter: never Number() them.
    { key: "serialRange", title: "Serials", format: "text" },
    { key: "total", title: "Total", format: "number", align: "right" },
    { key: "available", title: "Available", format: "number", align: "right" },
    { key: "out", title: "Out", format: "number", align: "right" },
    { key: "lost", title: "Lost", format: "number", align: "right" },
    { key: "location", title: "Location", format: "text" },
  ],
  members: [
    { key: "name", title: "Member", format: "text" },
    { key: "memberId", title: "Member ID", format: "text" },
    { key: "email", title: "Email", format: "text" },
    { key: "status", title: "Status", format: "status" },
    { key: "devicesOut", title: "Devices out", format: "number", align: "right" },
    { key: "joinedAt", title: "Joined", format: "date" },
  ],
  consumers: [
    { key: "name", title: "Consumer", format: "text" },
    { key: "email", title: "Email", format: "text" },
    { key: "status", title: "Status", format: "status" },
    { key: "devicesOut", title: "Devices out", format: "number", align: "right" },
    { key: "transactionsCount", title: "Transactions", format: "number", align: "right" },
    { key: "lastSeenAt", title: "Last seen", format: "relative" },
  ],
  staff: [
    { key: "name", title: "Staff", format: "text" },
    { key: "email", title: "Email", format: "text" },
    { key: "role", title: "Role", format: "status" },
    { key: "scope", title: "Scope", format: "text" },
    { key: "twoStepEnabled", title: "Two-step", format: "bool" },
    { key: "lastLoginAt", title: "Last sign-in", format: "relative" },
    { key: "actions30d", title: "Actions 30d", format: "number", align: "right" },
  ],
};

/** Fields per record tab, plus the Overview "at a glance" list. */
export const RECORD_FIELDS = {
  overview: [
    { key: "plan", label: "Plan", format: "text" },
    { key: "eventsActive", label: "Active events", format: "number" },
    { key: "membersCount", label: "Members", format: "number" },
    { key: "consumersCount", label: "Consumers", format: "number" },
    { key: "lastActivityAt", label: "Last activity", format: "relative" },
  ],
  merchant: [
    { key: "accountId", label: "Stripe account", format: "text" },
    { key: "chargesEnabled", label: "Charges enabled", format: "bool" },
    { key: "payoutsEnabled", label: "Payouts enabled", format: "bool" },
    { key: "payoutSchedule", label: "Payout schedule", format: "text" },
    // No bankLast4. The support question this tab exists for is "why has this
    // client not been paid out", and payoutsEnabled plus requirementsDue
    // answer it better than the last four digits of their bank account do.
    // Those digits answer nothing here and turn a support screen into
    // something worth photographing. Dropped on 2026-11-19 at the backend's
    // request, agreed by Gustavo.
    { key: "requirementsDue", label: "Requirements due", format: "list" },
    { key: "balanceCents", label: "Balance", format: "cents" },
    { key: "disputesOpen", label: "Open disputes", format: "number" },
    { key: "fees30dCents", label: "Fees, last 30 days", format: "cents" },
    { key: "lastPayoutAt", label: "Last payout", format: "date" },
  ],
  subscription: [
    { key: "plan", label: "Plan", format: "text" },
    { key: "status", label: "Status", format: "status" },
    { key: "startedAt", label: "Started", format: "date" },
    { key: "renewsAt", label: "Renews", format: "date" },
    { key: "priceCents", label: "Price", format: "cents" },
    { key: "paymentMethodLast4", label: "Payment method", format: "text" },
    { key: "seatsUsed", label: "Seats used", format: "number" },
    { key: "seatsLimit", label: "Seat limit", format: "number" },
  ],
};

export const resolveProfileTab = (requested) =>
  CLIENT_PROFILE_TABS.some((tab) => tab.key === requested) ? requested : "overview";

/**
 * Extra query parameters a resource always carries, whatever the operator
 * chose on screen.
 *
 * There is one, and it is `events`. Mongo's `Event` collection does not hold
 * only events, so every read in this app that asks for a *list* carries the
 * discriminator: `/event/event-list-per-company?company=…&type=event`
 * (eventsListQuery.js:16), and the `POST /event/event-list` bodies in home,
 * consumers, staff and posts all send `type: "event"`. The reads that leave it
 * out are the ones fetching a single document by `_id`, where the id already
 * identifies it. Gustavo's instruction of 2026-11-25 extends the same rule to
 * the console, and the backend confirmed the routes read it on 2026-11-26.
 *
 * `transactions` also has a `type`, and it is deliberately not here: it is the
 * operator's own filter (deposit|rental|sale|refund) over a different table.
 *
 * A fresh object each time, so a caller cannot edit the rule for everyone.
 */
export const resourceDiscriminator = (resource) =>
  resource === "events" ? { type: "event" } : {};

export const buildSectionQuery = ({ page, limit, category } = {}) => {
  const query = {
    page: Math.max(1, Number(page) || 1),
    limit: Number(limit) || DEFAULT_LIMIT,
  };
  if (category && category !== "all") query.category = category;
  return query;
};

/**
 * `{ ok, data, totals?, page, limit, total }`. `data` is an array for list
 * tabs and an object for record tabs. Always safe to read while loading.
 */
export const normalizeSectionResponse = (body) => {
  const data = body?.data;
  const rows = Array.isArray(data) ? data : [];
  const record = data && typeof data === "object" && !Array.isArray(data) ? data : null;
  const total = Number(body?.total);
  return {
    rows,
    record,
    totals: body?.totals && typeof body.totals === "object" ? body.totals : null,
    // Options the server supplies for this screen's own dropdowns (the audit
    // log's staff list). Only the server knows the full set; deriving it from
    // the page on screen would offer a short list and read as the whole one.
    filters: body?.filters && typeof body.filters === "object" ? body.filters : null,
    page: Number(body?.page) || 1,
    limit: Number(body?.limit) || DEFAULT_LIMIT,
    total: body?.total !== undefined && Number.isFinite(total) ? total : rows.length,
  };
};

const isEmpty = (value) => value === null || value === undefined || value === "";

/** "past_due" → "Past due". */
export const humanizeStatus = (value) => {
  if (isEmpty(value)) return "—";
  const text = String(value).replace(/[_-]+/g, " ").trim().toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const SUCCESS = new Set(["active", "succeeded", "paid", "enabled", "returned", "completed", "verified", "allowed", "live", "available"]);
const CRITICAL = new Set(["past_due", "failed", "lost", "overdue", "disputed", "unpaid", "canceled", "cancelled", "denied", "restricted"]);
const WARNING = new Set(["pending", "trial", "trialing", "incomplete", "at_risk", "invited", "paused", "in_repair"]);

/** StatusChip tone for a server status: semantic colors only, never action blue. */
export const sectionStatusTone = (value) => {
  const key = String(value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (SUCCESS.has(key)) return "success";
  if (CRITICAL.has(key)) return "critical";
  if (WARNING.has(key)) return "warning";
  return "neutral";
};

const formatDate = (iso, withTime) => {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "—";
  return at.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
    timeZone: "UTC",
  });
};

/** One cell or field as display text. A dash for anything missing. */
/**
 * The value for one cell, given the row and the column config.
 *
 * A column names the field it wants (`key`), and may name others the same
 * value has been seen under (`aliases`). The first one present wins.
 *
 * This exists because of the inventory Device column: it reads `group` -- the
 * SQL column is `item_group`, and on 2026-11-25 we told the backend that is
 * the name we would read -- and production sends `deviceName`. Which name is
 * right is their call and ours to follow; an empty column while that is
 * settled is the worst of both, because the data arrived and the screen threw
 * it away.
 *
 * "Present" excludes blank text, since a missing name arrives as "" as often
 * as it is absent, but keeps `0` and `false`: those are answers.
 */
export const readCell = (row, column) => {
  const present = (value) =>
    value !== undefined && value !== null && !(typeof value === "string" && value.trim() === "");

  const own = row?.[column?.key];
  if (present(own)) return own;

  for (const alias of column?.aliases ?? []) {
    const value = row?.[alias];
    if (present(value)) return value;
  }
  return own;
};

/** Formats whose values are compared down a column, so they line up right. */
const RIGHT_ALIGNED_FORMATS = new Set(["number", "cents"]);

/**
 * Which edge a column's values sit on.
 *
 * Derived from the format rather than left to each column config to remember,
 * because "remember to add align: right next to every number" is a rule that
 * holds the day it is written and erodes after. A date is not in the set: it
 * is read as a word, not compared digit by digit.
 *
 * An explicit `align` still wins, for the column that genuinely needs it.
 */
export const columnAlign = (column) =>
  column?.align ?? (RIGHT_ALIGNED_FORMATS.has(column?.format) ? "right" : undefined);

export const formatSectionValue = (format, value, row = {}) => {
  if (format === "list") {
    if (!Array.isArray(value)) return isEmpty(value) ? "—" : String(value);
    return value.length ? value.join(", ") : "None";
  }
  if (isEmpty(value)) return "—";
  switch (format) {
    case "number": {
      const number = Number(value);
      return Number.isFinite(number) ? number.toLocaleString("en-US") : "—";
    }
    case "cents":
      return formatCents(value, row?.currency || "USD");
    case "bool":
      return value === true ? "Yes" : value === false ? "No" : "—";
    case "date":
      return formatDate(value, false);
    case "datetime":
      return formatDate(value, true);
    case "relative":
      return formatLastActivity(value);
    case "status":
      return humanizeStatus(value);
    default:
      return String(value);
  }
};

/** Identity card facts. Items the server did not send are left out. */
export const companyFactGroups = (company) => {
  const c = company ?? {};
  const owner = [];
  if (!isEmpty(c.ownerName)) owner.push({ value: c.ownerName });
  if (!isEmpty(c.ownerEmail)) owner.push({ value: c.ownerEmail, href: `mailto:${c.ownerEmail}` });
  if (!isEmpty(c.phone)) owner.push({ value: c.phone });

  const account = [];
  const since = isEmpty(c.createdAt) ? "—" : formatDate(c.createdAt, false);
  if (since !== "—") account.push({ value: `Client since ${since}` });
  if (!isEmpty(c.mongoId)) account.push({ value: `Mongo ID ${c.mongoId}`, muted: true });
  if (!isEmpty(c.sqlId)) account.push({ value: `SQL ID ${c.sqlId}`, muted: true });

  return [
    { label: "Owner", items: owner },
    { label: "Account", items: account },
  ];
};

/**
 * Stat tiles above the tabs. Only Overdue may be critical (one at most).
 *
 * A tile whose figure the server does not report is left out rather than
 * shown as a dash. This row is four tiles wide and reads as a summary, so a
 * dash here is not an absence anyone notices -- it is a number people will
 * take for zero.
 *
 * Two of them are unreported today, for different reasons:
 *
 * - Revenue, because no transaction model stores an amount; the money is in
 *   Stripe and nowhere else (backend note of 2026-11-20, §2). Same decision
 *   as every other money column in the console.
 * - Overdue, because `devicesOverdue` comes from the device-lease views and
 *   that query is not wired yet. This one matters more than a missing figure
 *   would suggest: the tile turns critical above zero, so while the value is
 *   null the console shows a red-capable indicator that is physically
 *   incapable of turning red. A reader learns to trust it, and it cannot
 *   earn that. Better absent than quietly reassuring.
 *
 * Driven by the data, so each returns on its own the day the server sends it.
 */
export const companyStatTiles = (company) => {
  const c = company ?? {};
  const overdue = Number(c.devicesOverdue);
  const deviceCount = formatSectionValue("number", c.deviceCount);
  return [
    {
      label: "Devices out",
      value: formatSectionValue("number", c.devicesOut),
      sub: deviceCount === "—" ? null : `of ${deviceCount} devices`,
      testId: "platform-stat-devices-out",
    },
    {
      label: "Overdue",
      value: formatSectionValue("number", c.devicesOverdue),
      tone: overdue > 0 ? "critical" : "neutral",
      sub: overdue > 0 ? "Past their return date" : null,
      testId: "platform-stat-overdue",
      reported: !isEmpty(c.devicesOverdue),
    },
    {
      label: "Revenue 30d",
      value: formatSectionValue("cents", c.revenue30dCents, c),
      testId: "platform-stat-revenue",
      reported: !isEmpty(c.revenue30dCents),
    },
    {
      label: "Staff",
      value: formatSectionValue("number", c.staffCount),
      testId: "platform-stat-staff",
    },
  ].filter((tile) => tile.reported !== false);
};
