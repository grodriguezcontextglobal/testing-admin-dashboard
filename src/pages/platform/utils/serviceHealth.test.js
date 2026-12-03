import { describe, expect, it } from "vitest";
import {
  STATUS_TONE,
  formatUptime,
  healthSummary,
  isStale,
} from "./serviceHealth";

/**
 * The console's reading of the public status document.
 *
 * `useServiceStatus` already fetches and normalises it, and already keeps the
 * one rule that matters: a request we could not make is `unknown`, never
 * `operational`. This is the layer above — what the console *says* about that
 * document, which has two failure modes of its own.
 *
 * The first is the one the hook warns about and nothing enforced: "we could not
 * reach the status worker" and "the service is down" are different sentences,
 * and the likeliest cause of the first is this browser's own network. Saying
 * the second when we mean the first turns our own wifi into an outage report.
 *
 * The second is staleness. The worker recomputes once a minute. A document
 * from forty minutes ago rendered without comment is a green screen asserting
 * something nobody has checked recently — the same shape as a blank column
 * reading as "no data".
 */

const AT = "2026-12-03T19:06:37.844Z";
const NOW = new Date("2026-12-03T19:07:30.000Z");

const doc = (over = {}) => ({
  overall: "operational",
  components: [
    { key: "application", name: "Application", status: "operational", since: AT, uptime90d: 99.59 },
    { key: "core_services", name: "Core services", status: "operational", since: AT, uptime90d: 99.48 },
    { key: "background_jobs", name: "Background jobs", status: "operational", since: AT, uptime90d: null },
  ],
  incident: null,
  generatedAt: AT,
  unreachable: false,
  ...over,
});

describe("STATUS_TONE", () => {
  it("maps each contract status to a tone the console already uses", () => {
    expect(STATUS_TONE).toEqual({
      operational: "success",
      degraded: "warning",
      down: "critical",
      unknown: "neutral",
    });
  });

  it("does not give an unrecognised status a colour of its own", () => {
    // The hook normalises anything unfamiliar to "unknown" before it reaches
    // here. This is the belt to that braces: a status with no tone must not
    // fall through to green.
    expect(STATUS_TONE.maintenance).toBeUndefined();
  });
});

describe("formatUptime", () => {
  it("prints a percentage with two decimals", () => {
    expect(formatUptime(99.59)).toBe("99.59%");
  });

  it("drops a trailing .00 rather than printing 100.00%", () => {
    expect(formatUptime(100)).toBe("100%");
  });

  it("returns null when the worker has no figure yet", () => {
    // background_jobs answers `uptime90d: null` today. A component with no
    // history must not read as 0% uptime, which is the worst possible number
    // to invent.
    expect(formatUptime(null)).toBeNull();
    expect(formatUptime(undefined)).toBeNull();
  });

  it("reports a real zero", () => {
    expect(formatUptime(0)).toBe("0%");
  });
});

describe("isStale", () => {
  it("is false for a document the worker just produced", () => {
    expect(isStale(AT, NOW)).toBe(false);
  });

  it("is true once the document is older than five minutes", () => {
    expect(isStale("2026-12-03T18:55:00.000Z", NOW)).toBe(true);
  });

  it("treats a missing or unreadable timestamp as stale", () => {
    // Not knowing when a document was produced is not the same as it being
    // fresh, and only one of the two is safe to assume.
    expect(isStale(null, NOW)).toBe(true);
    expect(isStale("not a date", NOW)).toBe(true);
  });

  it("does not call a clock-skewed future timestamp stale", () => {
    expect(isStale("2026-12-03T19:09:00.000Z", NOW)).toBe(false);
  });
});

describe("healthSummary", () => {
  it("is quiet when every component is operational", () => {
    const summary = healthSummary(doc(), NOW);
    expect(summary).toMatchObject({
      tone: "success",
      headline: "All systems operational",
      needsAttention: false,
      stale: false,
    });
    expect(summary.counts).toEqual({ operational: 3, degraded: 0, down: 0, unknown: 0 });
  });

  it("names the worst thing, not the overall field, when they disagree", () => {
    // `overall` is the worker's own roll-up. If a component says down while
    // overall still says operational, the console reports down: the roll-up is
    // the thing most likely to lag, and under-reporting is the dangerous side.
    const summary = healthSummary(
      doc({
        overall: "operational",
        components: [
          { key: "application", name: "Application", status: "operational", uptime90d: 99 },
          { key: "core_services", name: "Core services", status: "down", uptime90d: 80 },
        ],
      }),
      NOW,
    );
    expect(summary.tone).toBe("critical");
    expect(summary.needsAttention).toBe(true);
    expect(summary.headline).toBe("Core services is down");
  });

  it("names the count when more than one component is unhappy", () => {
    const summary = healthSummary(
      doc({
        components: [
          { key: "a", name: "Application", status: "degraded", uptime90d: 99 },
          { key: "b", name: "Core services", status: "down", uptime90d: 80 },
        ],
      }),
      NOW,
    );
    expect(summary.headline).toBe("2 components need attention");
  });

  it("says we could not reach the worker, and does not call that an outage", () => {
    const summary = healthSummary(doc({ unreachable: true }), NOW);
    expect(summary.tone).toBe("neutral");
    expect(summary.headline).toBe("Could not reach the status service");
    // The distinction the whole section exists to keep.
    expect(summary.headline).not.toMatch(/down|outage/i);
    expect(summary.needsAttention).toBe(false);
  });

  it("flags a stale document even when everything in it reads green", () => {
    const summary = healthSummary(doc({ generatedAt: "2026-12-03T18:30:00.000Z" }), NOW);
    expect(summary.stale).toBe(true);
    expect(summary.tone).toBe("neutral");
    expect(summary.headline).toBe("Status is out of date");
  });

  it("survives a document with no components at all", () => {
    const summary = healthSummary(doc({ components: [], overall: "unknown" }), NOW);
    expect(summary.tone).toBe("neutral");
    expect(summary.needsAttention).toBe(false);
    expect(summary.counts).toEqual({ operational: 0, degraded: 0, down: 0, unknown: 0 });
  });

  it("counts a component key it has never seen before", () => {
    // The contract says the component list will grow and that a new one must
    // not need a release from us.
    const summary = healthSummary(
      doc({
        components: [
          ...doc().components,
          { key: "search_index", name: "Search index", status: "degraded", uptime90d: 97 },
        ],
      }),
      NOW,
    );
    expect(summary.counts).toEqual({ operational: 3, degraded: 1, down: 0, unknown: 0 });
    expect(summary.headline).toBe("Search index is degraded");
  });
});
