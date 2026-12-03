import { describe, expect, it } from "vitest";
import {
  CLIENT_STATUS_SLICES,
  clientsByStatus,
} from "./clientsByStatus";

/**
 * The donut on the console Overview: how the total number of client companies
 * splits between active, at risk, trial and paused.
 *
 * The whole reason this is a pure function with its own tests is the number in
 * the middle. `GET /api/platform/companies` answers one page -- 25 rows -- plus
 * a `total`. A donut drawn from the rows on screen would describe 25 of N
 * companies while looking exactly like the whole book of business, and nobody
 * would be able to tell by looking. That is the mistake the console already
 * made with the money columns and the Overdue tile, and the rule it settled
 * on: a number goes on screen when the server reported it, and otherwise the
 * screen says so.
 *
 * So the counts come from asking the server once per status with `limit=1` and
 * reading the `total` it computes for that filter, and `reported` is false the
 * moment any one of them is missing. A partial donut is not a smaller truth,
 * it is a wrong one: the slices would still add up to something and still draw
 * a full circle.
 */
describe("clientsByStatus", () => {
  const counts = { active: 98, at_risk: 21, trial: 15, paused: 8 };

  it("keeps the four statuses the Clients page filters by, in that order", () => {
    expect(CLIENT_STATUS_SLICES.map((slice) => slice.key)).toEqual([
      "active",
      "at_risk",
      "trial",
      "paused",
    ]);
  });

  it("gives every slice a tone the console already uses for that status", () => {
    // Not a palette of its own: the donut has to agree with the chips in the
    // tables, or the same word means two colours on two screens.
    expect(CLIENT_STATUS_SLICES.map((slice) => slice.tone)).toEqual([
      "success",
      "warning",
      "action",
      "neutral",
    ]);
  });

  it("totals the counts and gives each slice its share", () => {
    const result = clientsByStatus(counts);
    expect(result.reported).toBe(true);
    expect(result.total).toBe(142);
    expect(result.slices.map((slice) => slice.value)).toEqual([98, 21, 15, 8]);
    expect(result.slices[0].share).toBeCloseTo(98 / 142, 5);
  });

  it("carries the label and tone through to each slice", () => {
    const [active] = clientsByStatus(counts).slices;
    expect(active).toMatchObject({ key: "active", label: "Active", tone: "success" });
  });

  it("is not reported when any one status is missing", () => {
    // The dangerous case: three of four arrive, the circle still closes, and
    // the centre reads 134 as if that were every client.
    expect(clientsByStatus({ active: 98, at_risk: 21, trial: 15 }).reported).toBe(false);
    expect(clientsByStatus({}).reported).toBe(false);
    expect(clientsByStatus(undefined).reported).toBe(false);
  });

  it("is not reported when a count is not a finite number", () => {
    expect(clientsByStatus({ ...counts, paused: null }).reported).toBe(false);
    expect(clientsByStatus({ ...counts, paused: "8" }).reported).toBe(false);
    expect(clientsByStatus({ ...counts, paused: Number.NaN }).reported).toBe(false);
  });

  it("reports a real zero, because none is an answer", () => {
    const result = clientsByStatus({ active: 10, at_risk: 0, trial: 0, paused: 0 });
    expect(result.reported).toBe(true);
    expect(result.total).toBe(10);
    expect(result.slices[1].share).toBe(0);
  });

  it("does not divide by zero when a client company does not exist yet", () => {
    const result = clientsByStatus({ active: 0, at_risk: 0, trial: 0, paused: 0 });
    expect(result.reported).toBe(true);
    expect(result.total).toBe(0);
    expect(result.slices.every((slice) => slice.share === 0)).toBe(true);
  });

  it("drops nothing: a zero slice stays in the legend so the reader sees it is zero", () => {
    // An absent row and a row saying 0 read differently, and the second is the
    // one the operator needs: "no client is paused" is information.
    const result = clientsByStatus({ active: 10, at_risk: 0, trial: 0, paused: 0 });
    expect(result.slices).toHaveLength(4);
  });
});
