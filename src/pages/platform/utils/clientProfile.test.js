import { describe, it, expect } from "vitest";
import {
  CLIENT_PROFILE_TABS,
  RECORD_FIELDS,
  SECTION_COLUMNS,
  columnAlign,
  buildSectionQuery,
  companyFactGroups,
  companyStatTiles,
  formatSectionValue,
  humanizeStatus,
  normalizeSectionResponse,
  resolveProfileTab,
  resourceDiscriminator,
  sectionStatusTone,
  readCell,
} from "./clientProfile";

describe("CLIENT_PROFILE_TABS", () => {
  it("lists the profile places in the designed order", () => {
    expect(CLIENT_PROFILE_TABS.map((tab) => tab.key)).toEqual([
      "overview",
      "activity",
      "transactions",
      "events",
      "merchant",
      "inventory",
      "members",
      "consumers",
      "staff",
      "subscription",
    ]);
  });

  it("gives every tab except Overview its own server resource", () => {
    for (const tab of CLIENT_PROFILE_TABS) {
      if (tab.key === "overview") expect(tab.resource).toBeNull();
      else expect(tab.resource).toBe(tab.key);
    }
  });

  it("has columns for every list tab and fields for every record tab", () => {
    for (const tab of CLIENT_PROFILE_TABS) {
      if (tab.kind === "list") expect(SECTION_COLUMNS[tab.key]?.length).toBeGreaterThan(0);
      if (tab.kind === "record") expect(RECORD_FIELDS[tab.key]?.length).toBeGreaterThan(0);
    }
  });

  it("keeps serial ranges as text, never as numbers", () => {
    const serial = SECTION_COLUMNS.inventory.find((column) => column.key === "serialRange");
    expect(serial.format).toBe("text");
  });
});

describe("resolveProfileTab", () => {
  it("returns a known tab as is", () => {
    expect(resolveProfileTab("merchant")).toBe("merchant");
  });

  it("falls back to overview for a missing or unknown tab", () => {
    expect(resolveProfileTab(null)).toBe("overview");
    expect(resolveProfileTab("billing")).toBe("overview");
  });
});

describe("buildSectionQuery", () => {
  it("sends page and limit, and leaves out a category of all", () => {
    expect(buildSectionQuery({ page: 3, category: "all" })).toEqual({ page: 3, limit: 25 });
  });

  it("sends a real category", () => {
    expect(buildSectionQuery({ category: "inventory" })).toEqual({
      page: 1,
      limit: 25,
      category: "inventory",
    });
  });
});

describe("normalizeSectionResponse", () => {
  it("reads a list body: rows, totals and total", () => {
    const body = { ok: true, data: [{ id: 1 }], totals: { amountCents: 500 }, page: 2, limit: 25, total: 26 };
    expect(normalizeSectionResponse(body)).toEqual({
      rows: [{ id: 1 }],
      record: null,
      totals: { amountCents: 500 },
      filters: null,
      page: 2,
      limit: 25,
      total: 26,
    });
  });

  it("reads a record body (merchant, subscription) as record, rows empty", () => {
    const result = normalizeSectionResponse({ ok: true, data: { chargesEnabled: true } });
    expect(result.record).toEqual({ chargesEnabled: true });
    expect(result.rows).toEqual([]);
  });

  it("is safe while loading", () => {
    expect(normalizeSectionResponse(undefined)).toEqual({
      rows: [],
      record: null,
      totals: null,
      filters: null,
      page: 1,
      limit: 25,
      total: 0,
    });
  });
});

describe("formatSectionValue", () => {
  it("shows a dash for empty values", () => {
    expect(formatSectionValue("text", null)).toBe("—");
    expect(formatSectionValue("number", undefined)).toBe("—");
    expect(formatSectionValue("date", "")).toBe("—");
  });

  it("keeps text as written, including serials with leading zeros", () => {
    expect(formatSectionValue("text", "000120-000180")).toBe("000120-000180");
  });

  it("formats numbers, cents and booleans", () => {
    expect(formatSectionValue("number", 1234)).toBe("1,234");
    expect(formatSectionValue("cents", 151000, { currency: "USD" })).toBe("$1,510.00");
    expect(formatSectionValue("bool", true)).toBe("Yes");
    expect(formatSectionValue("bool", false)).toBe("No");
  });

  it("formats dates in UTC", () => {
    expect(formatSectionValue("date", "2026-11-11T02:00:00Z")).toBe("Nov 11, 2026");
    expect(formatSectionValue("date", "not a date")).toBe("—");
  });

  it("joins lists, and says None for an empty one", () => {
    expect(formatSectionValue("list", ["Bank account", "Tax ID"])).toBe("Bank account, Tax ID");
    expect(formatSectionValue("list", [])).toBe("None");
  });

  it("humanizes statuses", () => {
    expect(formatSectionValue("status", "past_due")).toBe("Past due");
  });
});

describe("statuses", () => {
  it("humanizes snake case", () => {
    expect(humanizeStatus("not_returned")).toBe("Not returned");
    expect(humanizeStatus("")).toBe("—");
  });

  it("maps statuses to the semantic tones only", () => {
    expect(sectionStatusTone("active")).toBe("success");
    expect(sectionStatusTone("Paid")).toBe("success");
    expect(sectionStatusTone("past_due")).toBe("critical");
    expect(sectionStatusTone("lost")).toBe("critical");
    expect(sectionStatusTone("pending")).toBe("warning");
    expect(sectionStatusTone("archived")).toBe("neutral");
    expect(sectionStatusTone("allowed")).toBe("success");
    expect(sectionStatusTone("denied")).toBe("critical");
    expect(sectionStatusTone("live")).toBe("success");
    expect(sectionStatusTone("in_repair")).toBe("warning");
    expect(sectionStatusTone("assigned")).toBe("neutral");
    expect(sectionStatusTone(undefined)).toBe("neutral");
  });
});

describe("companyFactGroups", () => {
  it("shows owner and account facts", () => {
    const groups = companyFactGroups({
      ownerName: "Ana Ruiz",
      ownerEmail: "ana@client.example",
      phone: "+1 305 555 0100",
      createdAt: "2024-03-02T00:00:00Z",
      mongoId: "65f0c0ffee",
      sqlId: 42,
    });
    expect(groups[0]).toEqual({
      label: "Owner",
      items: [
        { value: "Ana Ruiz" },
        { value: "ana@client.example", href: "mailto:ana@client.example" },
        { value: "+1 305 555 0100" },
      ],
    });
    expect(groups[1]).toEqual({
      label: "Account",
      items: [
        { value: "Client since Mar 2, 2024" },
        { value: "Mongo ID 65f0c0ffee", muted: true },
        { value: "SQL ID 42", muted: true },
      ],
    });
  });

  it("leaves out what the server did not send", () => {
    const groups = companyFactGroups({ ownerEmail: "ana@client.example" });
    expect(groups[0].items).toEqual([
      { value: "ana@client.example", href: "mailto:ana@client.example" },
    ]);
    expect(groups[1].items).toEqual([]);
  });

  it("is safe with no company", () => {
    expect(companyFactGroups(undefined)).toEqual([
      { label: "Owner", items: [] },
      { label: "Account", items: [] },
    ]);
  });
});

describe("companyStatTiles", () => {
  const company = {
    staffCount: 12,
    deviceCount: 900,
    devicesOut: 140,
    devicesOverdue: 3,
    revenue30dCents: 1510000,
    currency: "USD",
  };

  it("shows staff, devices out, overdue and revenue", () => {
    const tiles = companyStatTiles(company);
    expect(tiles.map((tile) => tile.label)).toEqual([
      "Devices out",
      "Overdue",
      "Revenue 30d",
      "Staff",
    ]);
    expect(tiles[0]).toMatchObject({ value: "140", sub: "of 900 devices" });
    expect(tiles[2].value).toBe("$15,100.00");
  });

  it("marks overdue critical only when there is any, and nothing else", () => {
    expect(companyStatTiles(company).filter((tile) => tile.tone === "critical")).toHaveLength(1);
    const none = companyStatTiles({ ...company, devicesOverdue: 0 });
    expect(none.filter((tile) => tile.tone === "critical")).toHaveLength(0);
  });

  it("shows dashes while there is no company", () => {
    const tiles = companyStatTiles(undefined);
    expect(tiles.every((tile) => tile.value === "—")).toBe(true);
  });
});

describe("normalizeSectionResponse, screen filter options", () => {
  it("passes the server's filter options through", () => {
    const body = { ok: true, data: [], filters: { staff: [{ value: "a@b.c", label: "a@b.c" }] } };
    expect(normalizeSectionResponse(body).filters.staff).toHaveLength(1);
  });

  it("is null when the server sent none, or sent something that is not an object", () => {
    expect(normalizeSectionResponse({ ok: true, data: [] }).filters).toBeNull();
    expect(normalizeSectionResponse({ ok: true, data: [], filters: "staff" }).filters).toBeNull();
  });
});

describe("a stat tile the server cannot fill", () => {
  const full = {
    devicesOut: 31, deviceCount: 240, devicesOverdue: 4,
    revenue30dCents: 125000, currency: "USD", staffCount: 7,
  };

  it("shows all four when every figure is reported", () => {
    expect(companyStatTiles(full).map((t) => t.label)).toEqual([
      "Devices out",
      "Overdue",
      "Revenue 30d",
      "Staff",
    ]);
  });

  it("leaves out Overdue rather than showing a red tile that cannot go red", () => {
    // devicesOverdue comes from the device-lease views, not wired yet, and
    // Gustavo chose /companies/:id ahead of it on 2026-11-20 -- so this page
    // ships before the figure does. The tile turns critical above zero, so a
    // null value means a red-capable indicator physically incapable of
    // turning red. A reader learns to trust it and it cannot earn that.
    const tiles = companyStatTiles({ ...full, devicesOverdue: null });
    expect(tiles.map((t) => t.label)).not.toContain("Overdue");
    expect(tiles.map((t) => t.label)).toContain("Devices out");
  });

  it("leaves out Revenue while no transaction stores an amount", () => {
    // Same rule as every other money column in the console: the money is in
    // Stripe and nowhere else, so the figure is null, and this row reads as
    // a summary where a dash is taken for a zero.
    const tiles = companyStatTiles({ ...full, revenue30dCents: null });
    expect(tiles.map((t) => t.label)).not.toContain("Revenue 30d");
  });

  it("keeps a real zero, which is an answer and not a silence", () => {
    const tiles = companyStatTiles({ ...full, devicesOverdue: 0, revenue30dCents: 0 });
    expect(tiles.map((t) => t.label)).toContain("Overdue");
    expect(tiles.map((t) => t.label)).toContain("Revenue 30d");
    expect(tiles.find((t) => t.label === "Overdue").tone).toBe("neutral");
  });

  it("never drops a tile the server always sends", () => {
    const tiles = companyStatTiles({});
    expect(tiles.map((t) => t.label)).toEqual(["Devices out", "Staff"]);
  });
});

describe("resourceDiscriminator", () => {
  it("marks every events read with type: 'event'", () => {
    expect(resourceDiscriminator("events")).toEqual({ type: "event" });
  });

  it("marks nothing else", () => {
    // `transactions` has a `type` of its own (deposit|rental|sale|refund) on a
    // different table, and it is the operator's filter, not a discriminator.
    for (const resource of ["inventory", "transactions", "activity", "audit", "members", "staff"]) {
      expect(resourceDiscriminator(resource), resource).toEqual({});
    }
  });

  it("survives a resource that is missing or unknown", () => {
    expect(resourceDiscriminator(undefined)).toEqual({});
    expect(resourceDiscriminator(null)).toEqual({});
    expect(resourceDiscriminator("something_new")).toEqual({});
  });

  it("hands out a fresh object, so a caller cannot mutate the rule", () => {
    const first = resourceDiscriminator("events");
    first.type = "tampered";
    expect(resourceDiscriminator("events")).toEqual({ type: "event" });
  });
});

/**
 * Reading a cell when the server's field name is not the column's key.
 *
 * The inventory table showed an empty Device column: it reads `group`, because
 * the SQL column is `item_group` and that is the word the rest of the app uses,
 * and on 2026-11-25 we told the backend we would read it. Production sends
 * `deviceName`.
 *
 * Which name is right is their decision and ours to follow, but an empty column
 * while that is settled is the worst of both: the data arrived and the screen
 * dropped it. A column may therefore name aliases, and the first one present
 * wins -- so the table keeps working whichever name the response carries, and
 * keeps working on the day the other one appears.
 */
describe("readCell", () => {
  it("reads the column's own key when the row has it", () => {
    expect(readCell({ group: "Radio" }, { key: "group" })).toBe("Radio");
  });

  it("falls back to an alias when the key is absent", () => {
    expect(readCell({ deviceName: "Radio" }, { key: "group", aliases: ["deviceName"] })).toBe("Radio");
  });

  it("prefers the key over an alias when both are present", () => {
    const row = { group: "Radio", deviceName: "Walkie" };
    expect(readCell(row, { key: "group", aliases: ["deviceName"] })).toBe("Radio");
  });

  it("does not treat an empty string as present, because that is what a missing name looks like", () => {
    expect(readCell({ group: "   ", deviceName: "Radio" }, { key: "group", aliases: ["deviceName"] })).toBe("Radio");
  });

  it("keeps a falsy value that means something", () => {
    // 0 and false are answers. Only null, undefined and blank text are not.
    expect(readCell({ total: 0 }, { key: "total", aliases: ["count"] })).toBe(0);
    expect(readCell({ active: false }, { key: "active" })).toBe(false);
  });

  it("returns undefined when neither the key nor any alias is there", () => {
    expect(readCell({}, { key: "group", aliases: ["deviceName"] })).toBeUndefined();
    expect(readCell(undefined, { key: "group" })).toBeUndefined();
  });
});

/**
 * The client profile's own tables have to read what the server sends too.
 *
 * On 2026-12-01 three columns on the cross-client screens were fixed for
 * exactly this (`group`/`deviceName`, `at`/`createdAt`,
 * `deviceCount`/`devicesAssigned`) and the sibling table one level down was
 * missed: `SECTION_COLUMNS` carried no aliases at all.
 *
 * Reported 2026-12-02: on `/platform/clients/:id?tab=inventory` the Group
 * column is empty while the response carries `groupName`. Same failure as
 * before, and just as quiet -- a column reading a name the row does not have
 * renders blank, which on screen is indistinguishable from "no data".
 *
 * Note this is not the same alias as the cross-client inventory list. That
 * screen lists devices and reads `deviceName`; this tab lists inventory
 * groups, and the name of a group is `groupName`.
 */
describe("the client profile inventory tab reads the group name the server sends", () => {
  const groupColumn = SECTION_COLUMNS.inventory.find((column) => column.key === "group");

  it("names `groupName` as an alias of the Group column", () => {
    expect(groupColumn.aliases).toContain("groupName");
  });

  it("shows the value when the row only has `groupName`", () => {
    expect(readCell({ groupName: "Radio" }, groupColumn)).toBe("Radio");
  });

  it("still prefers `group` on the day the server sends that name", () => {
    expect(readCell({ group: "Radio", groupName: "Walkie" }, groupColumn)).toBe("Radio");
  });

  it("does not borrow the device alias: this tab lists groups, not devices", () => {
    expect(groupColumn.aliases).not.toContain("deviceName");
  });
});

/**
 * Which way a column is aligned, decided by what it holds.
 *
 * Numbers line up on their last digit or they cannot be compared down a
 * column, and that was left to each column config to remember. It is the kind
 * of thing that is right the day it is written and drifts afterwards: of the
 * console's own definitions, the money and count columns in SECTION_COLUMNS
 * say `align: "right"` and several number columns elsewhere do not, so the
 * same kind of value sits on a different edge depending on the screen.
 *
 * Deriving it from `format` makes that impossible, and an explicit `align`
 * still wins for the rare column that needs it.
 */
describe("columnAlign", () => {
  it("puts numbers and money on the right, where digits line up", () => {
    expect(columnAlign({ key: "total", format: "number" })).toBe("right");
    expect(columnAlign({ key: "revenueCents", format: "cents" })).toBe("right");
  });

  it("leaves text alone", () => {
    expect(columnAlign({ key: "name", format: "text" })).toBeUndefined();
    expect(columnAlign({ key: "status", format: "status" })).toBeUndefined();
  });

  it("does not right-align a date, which reads as text", () => {
    expect(columnAlign({ key: "at", format: "datetime" })).toBeUndefined();
    expect(columnAlign({ key: "joinedAt", format: "date" })).toBeUndefined();
  });

  it("lets an explicit align win, including one that overrides a number", () => {
    expect(columnAlign({ key: "total", format: "number", align: "center" })).toBe("center");
    expect(columnAlign({ key: "name", format: "text", align: "right" })).toBe("right");
  });

  it("survives a column with no format at all", () => {
    expect(columnAlign({ key: "x" })).toBeUndefined();
    expect(columnAlign(undefined)).toBeUndefined();
  });
});
