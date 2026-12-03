/**
 * How the total number of client companies splits by status, for the donut on
 * the Admin Console Overview.
 *
 * The four statuses are the ones the Clients page already filters by, in the
 * same order, and each carries the tone the console already gives that word in
 * a StatusChip. The donut is not allowed a palette of its own: the same status
 * has to be the same colour in a chart and in a table, or the reader learns
 * two vocabularies for one thing.
 *
 * `reported` is the important part. The counts come from asking
 * GET /api/platform/companies once per status with `limit=1` and reading the
 * `total` the server computes for that filter -- never from counting the rows
 * on screen, which are one page of 25. If any single count is missing,
 * `reported` is false and the caller shows that instead of a chart: three
 * statuses out of four still close a circle and still print a total in the
 * middle, and nothing about the picture would say it was short a slice.
 */

/** The four statuses, in the order the Clients page lists them. */
export const CLIENT_STATUS_SLICES = [
  { key: "active", label: "Active", tone: "success" },
  { key: "at_risk", label: "At risk", tone: "warning" },
  { key: "trial", label: "Trial", tone: "action" },
  { key: "paused", label: "Paused", tone: "neutral" },
];

/** A count the server actually reported: a finite number, and really a number. */
const reportedCount = (value) => typeof value === "number" && Number.isFinite(value);

/**
 * @param {Record<string, number>} counts one total per status key
 * @returns {{ reported: boolean, total: number, slices: Array }}
 */
export const clientsByStatus = (counts) => {
  const values = CLIENT_STATUS_SLICES.map((slice) => counts?.[slice.key]);
  const reported = values.every(reportedCount);

  if (!reported) return { reported: false, total: 0, slices: [] };

  const total = values.reduce((sum, value) => sum + value, 0);

  return {
    reported: true,
    total,
    slices: CLIENT_STATUS_SLICES.map((slice, index) => ({
      ...slice,
      value: values[index],
      // No clients at all is a real state, not a missing one. Guard the
      // division rather than the state.
      share: total === 0 ? 0 : values[index] / total,
    })),
  };
};

export default clientsByStatus;
