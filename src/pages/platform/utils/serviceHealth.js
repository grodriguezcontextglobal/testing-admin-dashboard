/**
 * What the Admin Console says about the public service-status document.
 *
 * `useServiceStatus` fetches and normalises it (and is the documented
 * exception to the "never fetch outside devitrakApi" rule, because that client
 * would attach our session token to a third-party origin). This module decides
 * what the console *states* about what came back, which carries two risks the
 * fetch layer cannot address.
 *
 * 1. "We could not reach the status worker" is not "the service is down". The
 *    worker lives outside our infrastructure precisely so it keeps answering
 *    on the day we do not, which also means the likeliest reason a request
 *    from this browser failed is this browser. Reporting an outage because of
 *    our own wifi is worse than reporting nothing.
 *
 * 2. The worker recomputes once a minute. A document from forty minutes ago,
 *    rendered green with no comment, asserts something nobody has checked
 *    recently. Same shape as a blank column reading as "no data": the screen
 *    looks like an answer.
 */

/** Contract statuses → the tones the console already uses in a StatusChip. */
export const STATUS_TONE = {
  operational: "success",
  degraded: "warning",
  down: "critical",
  unknown: "neutral",
};

/** Past this, the document is old enough to say so. The worker runs every minute. */
const STALE_AFTER_MS = 5 * 60_000;

/** Worst first: what the headline should name when several are unhappy. */
const SEVERITY = ["down", "degraded", "unknown", "operational"];

const WORD = { down: "is down", degraded: "is degraded", unknown: "is not reporting" };

/** 90-day uptime as text, or null when the worker has no figure yet. */
export const formatUptime = (uptime90d) => {
  if (typeof uptime90d !== "number" || !Number.isFinite(uptime90d)) return null;
  // A component with no history must never render as 0%.
  return `${uptime90d.toFixed(2).replace(/\.?0+$/, "")}%`;
};

/**
 * Whether the document is too old to present without comment.
 * An unreadable or missing timestamp counts as stale: not knowing when it was
 * produced is not the same as it being fresh.
 */
export const isStale = (generatedAt, now = new Date()) => {
  if (!generatedAt) return true;
  const at = new Date(generatedAt);
  if (Number.isNaN(at.getTime())) return true;
  return now.getTime() - at.getTime() > STALE_AFTER_MS;
};

/**
 * @param {object} status the shape useServiceStatus returns
 * @returns {{ tone, headline, counts, needsAttention, stale }}
 */
export const healthSummary = (status, now = new Date()) => {
  const components = Array.isArray(status?.components) ? status.components : [];

  const counts = { operational: 0, degraded: 0, down: 0, unknown: 0 };
  components.forEach((component) => {
    const key = component?.status in counts ? component.status : "unknown";
    counts[key] += 1;
  });

  const unhappy = components.filter((component) => component?.status !== "operational");
  const stale = isStale(status?.generatedAt, now);

  // Order matters. Both of these mean "do not read the rest as current", and
  // neither is an outage, so they are answered before any component is.
  if (status?.unreachable) {
    return {
      tone: "neutral",
      headline: "Could not reach the status service",
      counts,
      needsAttention: false,
      stale,
    };
  }
  if (stale) {
    return { tone: "neutral", headline: "Status is out of date", counts, needsAttention: false, stale };
  }

  if (unhappy.length === 0) {
    return {
      tone: components.length ? "success" : "neutral",
      headline: components.length ? "All systems operational" : "No components reported",
      counts,
      needsAttention: false,
      stale,
    };
  }

  // Deliberately driven by the components, not by the document's `overall`
  // roll-up: the roll-up is the field most likely to lag, and of the two ways
  // to be wrong, under-reporting is the one that costs something.
  const worst = [...unhappy].sort(
    (a, b) => SEVERITY.indexOf(a?.status) - SEVERITY.indexOf(b?.status),
  )[0];

  return {
    tone: STATUS_TONE[worst?.status] ?? "neutral",
    headline:
      unhappy.length === 1
        ? `${worst?.name || worst?.key} ${WORD[worst?.status] ?? "is not reporting"}`
        : `${unhappy.length} components need attention`,
    counts,
    needsAttention: true,
    stale,
  };
};

export default healthSummary;
