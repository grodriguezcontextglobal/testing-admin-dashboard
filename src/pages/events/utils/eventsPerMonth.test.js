import { describe, expect, it } from "vitest";
import { MONTHS_SHOWN, eventsPerMonth } from "./eventsPerMonth";

/**
 * Events per month, for the bar chart on the events page.
 *
 * A rolling window: twelve months ending in the month you are looking at it,
 * so it never needs a release to stay current. Opened in December 2026 it
 * runs January → December 2026; opened in May 2027 it runs June 2026 → May
 * 2027.
 *
 * Two things this has to get right and neither is obvious.
 *
 * **Every month is present, including the empty ones.** A month with no
 * events is a fact about the business, and dropping it would also squeeze the
 * axis so that twelve months of uneven activity read as twelve busy ones.
 *
 * **`dateBegin` holds two different formats.** The server writes ISO
 * (`2026-10-02T15:00:00.000Z`) and `useEventHook` writes
 * `new Date().toString()` (`Wed Oct 02 2026 …`). Both parse with `new Date`,
 * which is what the rest of the events code already relies on. Anything that
 * does not parse is skipped rather than counted somewhere — an unreadable
 * date is not evidence that an event happened this month.
 *
 * Months are bucketed in UTC. The repo already formats event dates in UTC,
 * and it makes this deterministic wherever CI happens to run.
 */

const at = (iso) => ({ eventInfoDetail: { dateBegin: iso } });
const DEC_2026 = new Date("2026-12-03T19:00:00.000Z");

describe("eventsPerMonth", () => {
  it("always returns twelve months", () => {
    expect(MONTHS_SHOWN).toBe(12);
    expect(eventsPerMonth([], DEC_2026)).toHaveLength(12);
  });

  it("ends in the current month and runs eleven months back", () => {
    const buckets = eventsPerMonth([], DEC_2026);
    expect(buckets[0].key).toBe("2026-01");
    expect(buckets[11].key).toBe("2026-12");
  });

  it("crosses the year boundary when opened in May 2027", () => {
    // The case named in the request.
    const buckets = eventsPerMonth([], new Date("2027-05-14T10:00:00.000Z"));
    expect(buckets[0].key).toBe("2026-06");
    expect(buckets[11].key).toBe("2027-05");
    expect(buckets.map((b) => b.label).slice(0, 3)).toEqual(["Jun", "Jul", "Aug"]);
  });

  it("counts an event into the month its dateBegin falls in", () => {
    const buckets = eventsPerMonth(
      [at("2026-03-04T12:00:00.000Z"), at("2026-03-28T12:00:00.000Z"), at("2026-11-01T12:00:00.000Z")],
      DEC_2026,
    );
    const count = (key) => buckets.find((b) => b.key === key).count;
    expect(count("2026-03")).toBe(2);
    expect(count("2026-11")).toBe(1);
  });

  it("keeps a month with no events instead of dropping it", () => {
    const buckets = eventsPerMonth([at("2026-03-04T12:00:00.000Z")], DEC_2026);
    expect(buckets.filter((b) => b.count === 0)).toHaveLength(11);
    expect(buckets).toHaveLength(12);
  });

  it("reads the other date format the field is written in", () => {
    // useEventHook writes new Date().toString(), not ISO.
    const buckets = eventsPerMonth([at("Wed Oct 07 2026 10:30:00 GMT+0000")], DEC_2026);
    expect(buckets.find((b) => b.key === "2026-10").count).toBe(1);
  });

  it("ignores an event outside the window, on either side", () => {
    const buckets = eventsPerMonth(
      [at("2025-12-31T23:00:00.000Z"), at("2027-01-02T00:00:00.000Z")],
      DEC_2026,
    );
    expect(buckets.reduce((sum, b) => sum + b.count, 0)).toBe(0);
  });

  it("includes an event in the first and last hour of the window", () => {
    const buckets = eventsPerMonth(
      [at("2026-01-01T00:00:00.000Z"), at("2026-12-31T23:59:59.000Z")],
      DEC_2026,
    );
    expect(buckets[0].count).toBe(1);
    expect(buckets[11].count).toBe(1);
  });

  it("skips an event whose date cannot be read, rather than counting it", () => {
    const buckets = eventsPerMonth(
      [at(null), at(undefined), at(""), at("not a date"), {}, null],
      DEC_2026,
    );
    expect(buckets.reduce((sum, b) => sum + b.count, 0)).toBe(0);
  });

  it("survives a list that is not a list", () => {
    expect(eventsPerMonth(undefined, DEC_2026)).toHaveLength(12);
    expect(eventsPerMonth(null, DEC_2026)).toHaveLength(12);
  });

  it("labels a month, and marks where the year changes", () => {
    const buckets = eventsPerMonth([], new Date("2027-02-10T00:00:00.000Z"));
    expect(buckets[0]).toMatchObject({ key: "2026-03", label: "Mar", year: 2026 });
    expect(buckets[11]).toMatchObject({ key: "2027-02", label: "Feb", year: 2027 });
    // The axis needs the year spelled out in two places: the first column,
    // whatever month it lands on, and every January after it. Without the
    // first, a window opening in March reads as if it began in January.
    expect(buckets.filter((b) => b.startsYear).map((b) => b.key)).toEqual([
      "2026-03",
      "2027-01",
    ]);
  });

  it("marks the first bucket as starting its year when the window opens mid-year", () => {
    const buckets = eventsPerMonth([], DEC_2026);
    expect(buckets[0].startsYear).toBe(true);
  });
});
