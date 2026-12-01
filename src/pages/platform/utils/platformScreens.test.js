import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import {
  AUDIT_RANGES,
  PLATFORM_LIST_SCREENS,
  buildListQuery,
  formatDelta,
  overviewTiles,
  revenueByClient,
  revenueUnavailable,
  withReportedMoney,
  withReportedMoneyTiles,
  screenTotalsTiles,
} from "./platformScreens";

describe("PLATFORM_LIST_SCREENS", () => {
  it("has the four cross-client list screens, and no screen about people", () => {
    expect(Object.keys(PLATFORM_LIST_SCREENS).sort()).toEqual([
      "audit",
      "events",
      "inventory",
      "transactions",
    ]);
  });

  it("puts no personal contact detail in any cross-client list", () => {
    // There was a "Members & consumers" screen here: members and consumers of
    // every client, searchable by name and email, exportable. Members are
    // school and club rosters, so it was a vendor-side index of children --
    // the thing our own plan of 2026-11-10 ruled out in §2.4 and the backend
    // refused to build on 2026-11-19. Removed by Gustavo's decision, option
    // B: people are read inside one client's profile, where the request
    // carries a company id.
    //
    // The second half is the one that was nearly missed. The transactions
    // list still showed consumerEmail, with search over it: the same
    // exposure through the screen about money rather than the screen about
    // people. At this scope the column is the name; the address is in the
    // client's own profile.
    for (const [key, screen] of Object.entries(PLATFORM_LIST_SCREENS)) {
      const columns = screen.columns.map((c) => c.key);
      expect(columns, `${key}`).not.toContain("email");
      expect(columns, `${key}`).not.toContain("consumerEmail");
      expect(screen.searchPlaceholder ?? "", `${key}`).not.toMatch(/email/i);
    }
    expect(PLATFORM_LIST_SCREENS.transactions.columns.map((c) => c.key)).toContain("consumerName");
  });

  it("gives every screen a resource, filters with a default, columns and totals", () => {
    for (const screen of Object.values(PLATFORM_LIST_SCREENS)) {
      expect(screen.resource).toBeTruthy();
      expect(screen.filters.map((f) => f.key)).toContain(screen.defaultFilter);
      expect(screen.columns.length).toBeGreaterThan(3);
      expect(screen.totals.length).toBeGreaterThan(0);
    }
  });

  it("keeps the inventory serial as text", () => {
    const serial = PLATFORM_LIST_SCREENS.inventory.columns.find((c) => c.key === "serial");
    expect(serial.format).toBe("text");
  });

  it("links every row that names a client to that client", () => {
    for (const key of ["inventory", "transactions", "events", "audit"]) {
      const company = PLATFORM_LIST_SCREENS[key].columns.find((c) => c.key === "companyName");
      expect(company.format).toBe("company");
    }
  });
});

describe("buildListQuery", () => {
  it("sends the filter under the screen's own param, trimmed search, page and limit", () => {
    expect(
      buildListQuery({ filterParam: "status", filter: "lost", search: "  RX-0001 ", page: 2 }),
    ).toEqual({ status: "lost", search: "RX-0001", page: 2, limit: 25 });
  });

  it("leaves out an 'all' filter and a blank search", () => {
    expect(buildListQuery({ filterParam: "type", filter: "all", search: "  " })).toEqual({
      page: 1,
      limit: 25,
    });
  });
});

describe("screenTotalsTiles", () => {
  it("formats totals and marks a critical one only when above zero", () => {
    const tiles = screenTotalsTiles(PLATFORM_LIST_SCREENS.transactions, {
      count: 1200,
      volumeCents: 1234500,
      refundsCents: 5000,
      failed: 3,
    });
    expect(tiles.map((t) => t.value)).toEqual(["1,200", "$12,345.00", "$50.00", "3"]);
    expect(tiles.filter((t) => t.tone === "critical")).toHaveLength(1);
    const calm = screenTotalsTiles(PLATFORM_LIST_SCREENS.transactions, { failed: 0 });
    expect(calm.filter((t) => t.tone === "critical")).toHaveLength(0);
  });

  it("shows dashes while totals are loading", () => {
    const tiles = screenTotalsTiles(PLATFORM_LIST_SCREENS.audit, null);
    expect(tiles.every((t) => t.value === "—")).toBe(true);
  });
});

describe("formatDelta", () => {
  it("says the change against the previous period", () => {
    expect(formatDelta(120, 100, "30d")).toBe("+20% vs previous 30 days");
    expect(formatDelta(80, 100, "7d")).toBe("−20% vs previous 7 days");
    expect(formatDelta(100, 100, "90d")).toBe("No change vs previous 90 days");
  });

  it("says nothing it cannot compute", () => {
    expect(formatDelta(5, 0, "30d")).toBeNull();
    expect(formatDelta(undefined, 10, "30d")).toBeNull();
  });
});

describe("overviewTiles", () => {
  const summary = {
    range: "30d",
    current: { activeClients: 34, devicesOut: 5000, devicesOverdue: 120, revenueCents: 9000000, transactions: 2400, activeEvents: 9 },
    previous: { activeClients: 32, devicesOut: 4600, devicesOverdue: 80, revenueCents: 8000000, transactions: 2000, activeEvents: 8 },
  };

  it("shows the six platform numbers with their change", () => {
    const tiles = overviewTiles(summary);
    expect(tiles.map((t) => t.label)).toEqual([
      "Active clients",
      "Revenue",
      "Transactions",
      "Devices out",
      "Overdue devices",
      "Live events",
    ]);
    expect(tiles[1].value).toBe("$90,000.00");
    expect(tiles[1].sub).toBe("+13% vs previous 30 days");
  });

  it("makes only overdue critical, and only when there is any", () => {
    expect(overviewTiles(summary).filter((t) => t.tone === "critical").map((t) => t.label)).toEqual([
      "Overdue devices",
    ]);
  });

  it("shows dashes while loading", () => {
    expect(overviewTiles(undefined).every((t) => t.value === "—")).toBe(true);
  });
});

describe("buildListQuery, client scope", () => {
  it("sends the company when one is chosen", () => {
    const q = buildListQuery({ filterParam: "status", filter: "all", company: "cmp_003" });
    expect(q.company).toBe("cmp_003");
  });

  it("leaves the company out when the filter is every client", () => {
    expect(buildListQuery({ company: "all" }).company).toBeUndefined();
    expect(buildListQuery({ company: "" }).company).toBeUndefined();
    expect(buildListQuery({}).company).toBeUndefined();
  });

  it("carries the company alongside the screen filter and the search", () => {
    const q = buildListQuery({
      filterParam: "status",
      filter: "lost",
      search: "RX-1",
      company: "cmp_003",
      page: 2,
      limit: 25,
    });
    expect(q).toEqual({ status: "lost", search: "RX-1", company: "cmp_003", page: 2, limit: 25 });
  });
});

describe("PLATFORM_LIST_SCREENS, client scope and notices", () => {
  it("offers the client filter on every cross-client list", () => {
    for (const [key, screen] of Object.entries(PLATFORM_LIST_SCREENS)) {
      expect(screen.companyFilter, `${key} should filter by client`).toBe(true);
    }
  });

  // Members and consumers are real people. Whoever opens this screen is told,
  // on the screen, that their search is recorded with their name (plan risk
  // "personal data exposure"; design board People).
  it("needs no personal-data warning anywhere, because no screen shows any", () => {
    // The warning lived on the people screen and read well: "every search,
    // profile view and export here is written to the audit log with your
    // name." It was the right instinct and it did not solve the problem --
    // it tells an operator they are watched, which is a different question
    // from whether a district's students are searchable by a vendor at all.
    // The screen went instead of the notice.
    for (const [key, screen] of Object.entries(PLATFORM_LIST_SCREENS)) {
      expect(screen.notice, `${key}`).toBeUndefined();
    }
  });
});

describe("revenueByClient", () => {
  const summary = {
    topClientsByRevenue: [
      { companyId: "cmp_1", companyName: "Harbor Point Events", revenueCents: 4504200 },
      { companyId: "cmp_2", companyName: "Lakeside Academy", revenueCents: 2252100 },
      { companyId: "cmp_3", companyName: "Summit Arena Group", revenueCents: 1126050 },
    ],
  };

  it("measures every bar against the largest, so the top one fills the row", () => {
    const bars = revenueByClient(summary);
    expect(bars.map((b) => b.width)).toEqual([100, 50, 25]);
  });

  it("keeps the client id for the link and formats the money", () => {
    const [first] = revenueByClient(summary);
    expect(first.companyId).toBe("cmp_1");
    expect(first.name).toBe("Harbor Point Events");
    expect(first.amount).toBe("$45,042.00");
  });

  it("gives each bar its share of the total shown", () => {
    const bars = revenueByClient(summary);
    expect(bars[0].share).toBe("57%");
    expect(bars.map((b) => b.share).every((s) => /%$/.test(s))).toBe(true);
  });

  // A client with no revenue still deserves a row rather than a broken bar.
  it("survives a zero and a missing top list", () => {
    const zeroes = revenueByClient({
      topClientsByRevenue: [{ companyId: "a", companyName: "A", revenueCents: 0 }],
    });
    expect(zeroes[0].width).toBe(0);
    expect(zeroes[0].share).toBe("0%");
    expect(revenueByClient(null)).toEqual([]);
    expect(revenueByClient({})).toEqual([]);
  });
});

describe("the audit log screen", () => {
  const audit = PLATFORM_LIST_SCREENS.audit;

  it("counts oversight, not rows", () => {
    expect(audit.totals.map((t) => t.key)).toEqual([
      "activeOperators",
      "profilesOpenedToday",
      "exportsThisWeek",
      "failedSignIns",
    ]);
    expect(audit.totals.find((t) => t.key === "failedSignIns").critical).toBe(true);
  });

  it("says in writing that the log cannot be edited, and who may be here", () => {
    expect(audit.notes).toHaveLength(2);
    expect(audit.notes[0]).toMatch(/cannot be edited or deleted/i);
    expect(audit.notes[0]).toMatch(/120 days/);
    expect(audit.notes[1]).toMatch(/@devitrak\.com/);
  });

  it("names the gate the server actually runs, not a flag it ignores", () => {
    // The server's gate is active -> platform_observer -> domain -> allowlist
    // -> mfaEnabled (helpers/platformAccess.js). This note used to say the
    // console was for "the super users of the Context Global company", which
    // is a flag the gate never reads and deliberately excludes: every client
    // company's owner has super_user: true in their own company. Found by the
    // backend on 2026-11-19 while reading our code.
    //
    // It is a sentence about a control, printed on the screen an assessor is
    // shown, so it has to match the implementation -- being stricter than the
    // description is still a mismatch.
    expect(audit.notes[1]).toMatch(/platform_observer/);
    expect(audit.notes[1]).toMatch(/MFA/);
    expect(audit.notes[1]).toMatch(/denial/i);
  });

  it("counts operators from the log, and never calls them super users", () => {
    // Two different mistakes, one word. The tile was already derived the right
    // way -- distinct actorEmail in the console's own audit rows, never a flag
    // -- so only the name was wrong. The ban is blanket on purpose: "super
    // user" means something else in this product, and on this screen the
    // reader is an assessor who cannot know we meant it loosely.
    const copy = [...audit.notes, ...audit.totals.map((t) => t.label)].join(" ");
    expect(copy).not.toMatch(/super.?users?/i);
    expect(audit.totals[0].key).toBe("activeOperators");
  });

  it("the console's own screens never say super user either", () => {
    // The note was one of three places. The staff filter said "All super
    // users" and the mock answered an activeSuperUsers key, so a reader got
    // the wrong word from the copy, the filter and the data.
    const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    for (const file of ["PlatformListPage.jsx", "utils/mock/platformMockRouter.js"]) {
      const text = fs.readFileSync(path.join(dir, file), "utf8");
      expect(text, file).not.toMatch(/super.?users?/i);
    }
  });

  it("filters by staff member and by date range, and only here", () => {
    expect(audit.staffFilter).toBe(true);
    expect(audit.dateRange).toBe(true);
    const others = Object.entries(PLATFORM_LIST_SCREENS).filter(([key]) => key !== "audit");
    for (const [key, screen] of others) {
      expect(screen.staffFilter, `${key}`).toBeUndefined();
      expect(screen.dateRange, `${key}`).toBeUndefined();
    }
  });
});

describe("buildListQuery, audit scope", () => {
  it("sends the staff member and the range", () => {
    const q = buildListQuery({ staff: "operator1@devitrak.com", range: "30d" });
    expect(q.staff).toBe("operator1@devitrak.com");
    expect(q.range).toBe("30d");
  });

  it("leaves the staff member out when it is everyone", () => {
    expect(buildListQuery({ staff: "all", range: "7d" }).staff).toBeUndefined();
  });
});

describe("AUDIT_RANGES", () => {
  it("offers the three windows the board shows, newest first", () => {
    expect(AUDIT_RANGES.map((r) => r.value)).toEqual(["7d", "30d", "90d"]);
    expect(AUDIT_RANGES[0].label).toBe("Last 7 days");
  });
});

describe("an unknown amount is not an amount of zero", () => {
  // The amounts live in Stripe and not in our database, so until that is
  // resolved every money field arrives null (backend note of 2026-11-20, §2).
  // With topClientsByRevenue empty, the revenue section used to say "No
  // revenue yet -- nothing was charged in this period". That is a statement
  // of fact nobody had: the server was not reporting zero, it was not
  // reporting at all.
  it("tells a server that does not know from a period that earned nothing", () => {
    expect(revenueUnavailable({ current: { revenueCents: null } })).toBe(true);
    expect(revenueUnavailable({ current: {} })).toBe(true);
    expect(revenueUnavailable({})).toBe(true);
    expect(revenueUnavailable(null)).toBe(true);
    // A real zero is an answer, and gets the sentence that says so.
    expect(revenueUnavailable({ current: { revenueCents: 0 } })).toBe(false);
    expect(revenueUnavailable({ current: { revenueCents: 125000 } })).toBe(false);
  });

  it("the revenue section is not rendered while nothing can fill it", () => {
    // Gustavo's decision, 2026-11-20: leave the money out until there is a
    // real source, rather than show a section of dashes. A heading that
    // promises "the six clients that brought in the most" over an empty box
    // reads as a broken product; the honest shape is no section.
    const text = fs.readFileSync(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../PlatformOverviewPage.jsx"),
      "utf8",
    );
    expect(text).toContain("!revenueUnavailable(summary.summary)");
    // The real-zero sentence stays, for the day amounts exist and a period
    // genuinely earned nothing.
    expect(text).toContain("Nothing was charged in this period");
  });
});

describe("money columns while the server has no amounts", () => {
  const columns = [
    { key: "createdAt", title: "Date", format: "datetime" },
    { key: "consumerName", title: "Consumer", format: "text" },
    { key: "amountCents", title: "Amount", format: "cents" },
  ];

  it("drops a money column every row is silent about", () => {
    const rows = [{ amountCents: null }, { amountCents: null }];
    expect(withReportedMoney(columns, rows).map((c) => c.key)).toEqual([
      "createdAt",
      "consumerName",
    ]);
  });

  it("keeps it the moment one row reports a figure, including a real zero", () => {
    // The whole distinction: null is "we do not know", 0 is an answer. A
    // period that genuinely billed nothing still deserves its column.
    expect(withReportedMoney(columns, [{ amountCents: null }, { amountCents: 0 }])).toHaveLength(3);
    expect(withReportedMoney(columns, [{ amountCents: 125000 }])).toHaveLength(3);
  });

  it("leaves a column that is not about money alone, whatever it holds", () => {
    const rows = [{ consumerName: null, amountCents: null }];
    expect(withReportedMoney(columns, rows).map((c) => c.key)).toContain("consumerName");
  });

  it("keeps every column on an empty page, so a search finding nothing does not reshape the table", () => {
    expect(withReportedMoney(columns, [])).toHaveLength(3);
    expect(withReportedMoney(columns, undefined)).toHaveLength(3);
  });

  it("applies the same rule to tiles, which have one value each", () => {
    const tiles = [
      { key: "count", label: "Transactions", format: "number" },
      { key: "volumeCents", label: "Volume", format: "cents" },
    ];
    expect(withReportedMoneyTiles(tiles, { count: 4, volumeCents: null })).toHaveLength(1);
    expect(withReportedMoneyTiles(tiles, { count: 4, volumeCents: 0 })).toHaveLength(2);
    expect(withReportedMoneyTiles(tiles, undefined)).toHaveLength(1);
  });

  it("every screen that shows money routes through it", () => {
    // Four tables and two tile rows show amounts. One that renders its
    // columns directly would keep printing dashes after this decision.
    const pages = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    for (const file of [
      "PlatformListPage.jsx",
      "PlatformClientsPage.jsx",
      "PlatformClientProfilePage.jsx",
    ]) {
      expect(fs.readFileSync(path.join(pages, file), "utf8"), file).toContain("withReportedMoney(");
    }
  });
});

describe("filters a screen must not offer", () => {
  // Both of these were on screen and could never match anything. They are
  // pinned here rather than merely deleted, because the cheapest way for
  // either to come back is somebody restoring a filter list from a design
  // board that still shows four tabs.
  it("inventory does not offer In repair: item_inv records no such state", () => {
    const keys = PLATFORM_LIST_SCREENS.inventory.filters.map((f) => f.key);
    expect(keys).toEqual(["all", "available", "assigned", "lost"]);
  });

  it("events does not offer Upcoming, in the tabs or in the totals", () => {
    const screen = PLATFORM_LIST_SCREENS.events;
    expect(screen.filters.map((f) => f.key)).toEqual(["all", "live", "closed"]);
    expect(screen.totals.map((t) => t.key)).not.toContain("upcoming");
  });
});

/**
 * A column has to be able to read what the server sends.
 *
 * On 2026-11-25 we told the backend which of two names we would read for three
 * fields -- `group` over `deviceName`, `at` over `createdAt`, `deviceCount`
 * over `devicesAssigned` -- and coded ours. The payload kept theirs, and the
 * Device column was empty on `ops.devitrak.net/platform/inventory` while the
 * value sat in the response (reported 2026-12-01).
 *
 * Nothing failed. No error, no warning: a column reading a name the row does
 * not have renders blank, which looks like "no data" and is indistinguishable
 * from it on screen.
 *
 * So each of those three names an alias, and this test is here to say that the
 * pairing is deliberate -- if one is ever dropped because "the server sends the
 * other one now", the other direction stops working silently all over again.
 */
describe("columns read both names where the contract and the client disagree", () => {
  const columnIn = (screen, key) =>
    PLATFORM_LIST_SCREENS[screen].columns.find((column) => column.key === key);

  it.each([
    ["inventory", "group", "deviceName"],
    ["transactions", "at", "createdAt"],
    ["events", "deviceCount", "devicesAssigned"],
  ])("%s reads %s and %s", (screen, key, alias) => {
    expect(columnIn(screen, key)?.aliases).toContain(alias);
  });
});
