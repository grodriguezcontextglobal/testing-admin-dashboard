import ReactECharts from "echarts-for-react";
import PropTypes from "prop-types";
import "./StatusDonut.css";

/**
 * A whole split by status: a donut with the total in the middle and a legend
 * that prints every count.
 *
 * The legend is not decoration and neither are the labels. The two statuses
 * this is first used for -- active and at risk -- sit at ΔE 7.3 under
 * protanopia, which is inside the band where colour alone is not enough to
 * tell two slices apart. Every slice therefore carries its name and its number
 * as text, and the 2px gap between slices keeps the boundary visible when the
 * hues are not. Remove the legend and the chart stops being readable for part
 * of the audience, not just less pretty.
 *
 * Colours come from the status tones the rest of the console already uses in a
 * StatusChip, so a word means one colour everywhere. They are written out here
 * rather than read from CSS because that is what the other chart components in
 * this folder do; the dark palette is not shipped (FEATURE_THEME_SWITCH is off
 * and production is forced to light), and the day it is, these four and the
 * chip colours move together.
 */
const TONE_COLOR = {
  success: "#067647", // --success-700
  warning: "#b54708", // --warning-700
  action: "#155eef", // --action-600
  neutral: "#5d615a", // --gray-600
};

const SURFACE = "#ffffff"; // the gap between slices is the card behind them

const percent = (share) =>
  share >= 0.001 || share === 0 ? `${Math.round(share * 100)}%` : "<1%";

const StatusDonut = ({ slices, total, unit, height, ariaLabel }) => {
  const option = {
    color: slices.map((slice) => TONE_COLOR[slice.tone] ?? TONE_COLOR.neutral),
    tooltip: {
      trigger: "item",
      backgroundColor: "#171d1a",
      borderWidth: 0,
      borderRadius: 8,
      textStyle: { color: "#fff", fontFamily: "Inter", fontSize: 12 },
      formatter: ({ name, value, percent: pct }) =>
        `${name}<br/><strong>${value.toLocaleString("en-US")}</strong> (${pct}%)`,
    },
    legend: { show: false }, // rendered as HTML beside the chart, with figures
    series: [
      {
        type: "pie",
        radius: ["58%", "82%"],
        center: ["50%", "50%"],
        avoidLabelOverlap: true,
        padAngle: 1,
        itemStyle: {
          borderColor: SURFACE,
          borderWidth: 2,
        },
        label: { show: false },
        labelLine: { show: false },
        emphasis: {
          scaleSize: 4,
          itemStyle: { borderWidth: 2 },
        },
        data: slices.map((slice) => ({ name: slice.label, value: slice.value })),
      },
    ],
  };

  return (
    <div className="status-donut">
      <div className="status-donut__plot" role="img" aria-label={ariaLabel}>
        <ReactECharts
          option={option}
          style={{ height, width: "100%" }}
          opts={{ renderer: "svg" }}
          notMerge
        />
        <div className="status-donut__center" aria-hidden="true">
          <span className="status-donut__total">{total.toLocaleString("en-US")}</span>
          <span className="status-donut__unit">{unit}</span>
        </div>
      </div>

      <ul className="status-donut__legend">
        {slices.map((slice) => (
          <li key={slice.key} className="status-donut__row">
            <span
              className="status-donut__swatch"
              style={{ background: TONE_COLOR[slice.tone] ?? TONE_COLOR.neutral }}
              aria-hidden="true"
            />
            <span className="status-donut__label">{slice.label}</span>
            <span className="status-donut__value">{slice.value.toLocaleString("en-US")}</span>
            <span className="status-donut__share">{percent(slice.share)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

StatusDonut.propTypes = {
  slices: PropTypes.arrayOf(
    PropTypes.shape({
      key: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      tone: PropTypes.oneOf(["success", "warning", "action", "neutral"]),
      value: PropTypes.number.isRequired,
      share: PropTypes.number.isRequired,
    }),
  ).isRequired,
  total: PropTypes.number.isRequired,
  unit: PropTypes.string,
  height: PropTypes.number,
  ariaLabel: PropTypes.string.isRequired,
};

StatusDonut.defaultProps = {
  unit: "total",
  height: 200,
};

export default StatusDonut;
