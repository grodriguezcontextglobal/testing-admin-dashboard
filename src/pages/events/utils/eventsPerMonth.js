/**
 * How many events started in each of the last twelve months.
 *
 * A rolling window that ends in the month it is read in, so it stays current
 * without anybody editing a date: December 2026 shows January → December
 * 2026, and May 2027 shows June 2026 → May 2027.
 *
 * It counts over the list the events page already holds. That page fetches
 * every event for the company in one request and does not paginate, so this
 * is arithmetic on data in hand — no request, and the figure is the whole
 * truth rather than a page of it. (The same chart in the cross-client console
 * is a different problem: `eventInfoDetail.dateBegin` has no schema and no
 * index, which is why the Upcoming filter was removed on 2026-11-25, and
 * twelve monthly cuts there would be twelve full scans. That one needs a
 * monthly aggregate from the backend.)
 *
 * Months are bucketed in UTC, matching how the rest of the app formats event
 * dates, and keeping the result the same wherever it runs.
 */

export const MONTHS_SHOWN = 12;

const LABEL = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const monthKey = (year, monthIndex) => `${year}-${String(monthIndex + 1).padStart(2, "0")}`;

/**
 * `dateBegin` is written in two formats: ISO from the server, and
 * `new Date().toString()` from useEventHook. Both parse; anything that does
 * not is skipped, because an unreadable date is not evidence of an event in
 * any particular month.
 */
const monthOf = (event) => {
  const raw = event?.eventInfoDetail?.dateBegin;
  if (!raw) return null;
  const at = new Date(raw);
  if (Number.isNaN(at.getTime())) return null;
  return monthKey(at.getUTCFullYear(), at.getUTCMonth());
};

/**
 * @param {Array} events the company's event list, as the page already holds it
 * @param {Date} now the month the window ends in
 * @returns {Array<{key,label,year,startsYear,count}>} oldest first, always 12
 */
export const eventsPerMonth = (events, now = new Date()) => {
  const endYear = now.getUTCFullYear();
  const endMonth = now.getUTCMonth();

  // Built first and kept whole: a month with no events is a fact, and
  // dropping it would also squeeze the axis so that an uneven year reads as
  // a busy one.
  const buckets = [];
  for (let back = MONTHS_SHOWN - 1; back >= 0; back -= 1) {
    const date = new Date(Date.UTC(endYear, endMonth - back, 1));
    const year = date.getUTCFullYear();
    const monthIndex = date.getUTCMonth();
    buckets.push({
      key: monthKey(year, monthIndex),
      label: LABEL[monthIndex],
      year,
      // Where the axis needs the year spelled out: the first column, and
      // every January after it.
      startsYear: back === MONTHS_SHOWN - 1 || monthIndex === 0,
      count: 0,
    });
  }

  const index = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  (Array.isArray(events) ? events : []).forEach((event) => {
    const key = monthOf(event);
    const bucket = key && index.get(key);
    if (bucket) bucket.count += 1;
  });

  return buckets;
};

export default eventsPerMonth;
