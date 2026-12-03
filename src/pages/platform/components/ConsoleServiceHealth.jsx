import { ExternalLink } from "lucide-react";
import { StatusChip } from "../../../components/UX/profile";
import { STATUS_PAGE_URL, useServiceStatus } from "../../../hooks/useServiceStatus";
import { STATUS_TONE, formatUptime, healthSummary } from "../utils/serviceHealth";
import "./consoleServiceHealth.css";

/**
 * Servers and background workers, as the public status worker reports them.
 *
 * The figures are the worker's, not ours, and that is the point: it runs
 * outside our infrastructure, so it still answers on the day we do not. What
 * this screen owns is the sentence it puts over them, which is why the
 * headline comes from `healthSummary` and not from the document's own
 * `overall` field.
 *
 * Note the two neutral cases. "Could not reach the status service" and
 * "Status is out of date" both mean *do not read the rows below as current*,
 * and neither of them is an outage. Painting either one red would report our
 * own network as a Devitrak incident.
 */
const formatWhen = (iso) => {
  if (!iso) return null;
  const at = new Date(iso);
  return Number.isNaN(at.getTime())
    ? null
    : at.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
};

const ConsoleServiceHealth = () => {
  const status = useServiceStatus();
  const summary = healthSummary(status);
  const updated = formatWhen(status.updatedAt);

  return (
    <div className="console-health">
      <div className="console-health__headline">
        <StatusChip
          label={summary.headline}
          tone={summary.tone === "critical" ? "critical" : summary.tone}
          pip
        />
        {summary.needsAttention && (
          <span className="console-health__counts">
            {summary.counts.down > 0 && `${summary.counts.down} down`}
            {summary.counts.down > 0 && summary.counts.degraded > 0 && " · "}
            {summary.counts.degraded > 0 && `${summary.counts.degraded} degraded`}
          </span>
        )}
      </div>

      {status.incident && (
        <div className="console-health__incident">
          <strong>{status.incident.title}</strong>
          {Array.isArray(status.incident.updates) && status.incident.updates[0] && (
            <span>{status.incident.updates[0].message}</span>
          )}
        </div>
      )}

      {status.components.length > 0 && (
        <ul className="console-health__list">
          {status.components.map((component) => {
            const uptime = formatUptime(component.uptime90d);
            const since = formatWhen(component.since);
            return (
              <li key={component.key} className="console-health__row">
                <span
                  className={`console-health__dot console-health__dot--${
                    STATUS_TONE[component.status] ?? "neutral"
                  }`}
                  aria-hidden="true"
                />
                <span className="console-health__name">
                  {component.name}
                  {component.description && (
                    <span className="console-health__desc">{component.description}</span>
                  )}
                </span>
                {/* A component with no history reads as a dash, never as 0%. */}
                <span className="console-health__uptime">
                  {uptime ? `${uptime} · 90d` : "— · 90d"}
                </span>
                <StatusChip
                  label={component.status}
                  tone={STATUS_TONE[component.status] ?? "neutral"}
                  title={since ? `Since ${since}` : undefined}
                />
              </li>
            );
          })}
        </ul>
      )}

      <div className="console-health__foot">
        <span>
          {status.isLoading
            ? "Checking…"
            : updated
              ? `Reported ${updated}${summary.stale ? " — older than five minutes" : ""}`
              : "No timestamp on the last document"}
        </span>
        <a
          href={STATUS_PAGE_URL}
          target="_blank"
          rel="noreferrer noopener"
          className="console-health__link"
        >
          Full history
          <ExternalLink size={13} aria-hidden="true" />
        </a>
      </div>
    </div>
  );
};

export default ConsoleServiceHealth;
