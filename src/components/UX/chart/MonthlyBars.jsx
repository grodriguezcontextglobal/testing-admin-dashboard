import ReactECharts from "echarts-for-react";
import PropTypes from "prop-types";

/**
 * One count per month, as bars on a shared baseline.
 *
 * A single series, so there is no legend and no categorical palette: one ink,
 * and the title above it says what is being counted. Bars rather than a line
 * because these are twelve separate counts, not a continuous quantity
 * sampled monthly — a line between March and April implies values in
 * between, and there are none.
 *
 * The axis labels the month, and spells out the year on the first column and
 * on each January. Without that, a window running March to February reads as
 * if it covered one calendar year.
 */
const INK = "#155eef"; // --action-600
const GRID = "#eceee9"; // --border-secondary
const TEXT_MUTED = "#5d615a"; // --gray-600
const TEXT_FAINT = "#777b73"; // --gray-500

const MonthlyBars = ({ buckets, height, unitLabel }) => {
  const option = {
    grid: { left: 8, right: 8, top: 16, bottom: 4, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      backgroundColor: "#171d1a",
      borderWidth: 0,
      borderRadius: 8,
      textStyle: { color: "#fff", fontFamily: "Inter", fontSize: 12 },
      formatter: (params) => {
        const [point] = params;
        const bucket = buckets[point.dataIndex];
        const count = bucket.count;
        return `${bucket.label} ${bucket.year}<br/><strong>${count}</strong> ${
          count === 1 ? unitLabel.one : unitLabel.many
        }`;
      },
    },
    xAxis: {
      type: "category",
      data: buckets.map((bucket) => bucket.label),
      axisLine: { lineStyle: { color: GRID } },
      axisTick: { show: false },
      axisLabel: {
        fontFamily: "Inter",
        fontSize: 11,
        color: TEXT_MUTED,
        // The year goes under the month where the reader needs it to place
        // the column: the first one, and every January.
        formatter: (value, index) =>
          buckets[index]?.startsYear ? `${value}\n${buckets[index].year}` : value,
        lineHeight: 14,
      },
    },
    yAxis: {
      type: "value",
      minInterval: 1, // events are whole things; no 2.5 on the axis
      axisLabel: { fontFamily: "Inter", fontSize: 11, color: TEXT_FAINT },
      splitLine: { lineStyle: { color: GRID, type: "dashed" } },
    },
    series: [
      {
        type: "bar",
        data: buckets.map((bucket) => bucket.count),
        barMaxWidth: 28,
        itemStyle: { color: INK, borderRadius: [4, 4, 0, 0] },
        emphasis: { itemStyle: { color: "#0b43ac" } },
      },
    ],
  };

  return (
    <ReactECharts
      option={option}
      style={{ height, width: "100%" }}
      opts={{ renderer: "svg" }}
      notMerge
    />
  );
};

MonthlyBars.propTypes = {
  buckets: PropTypes.arrayOf(
    PropTypes.shape({
      key: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      year: PropTypes.number.isRequired,
      startsYear: PropTypes.bool,
      count: PropTypes.number.isRequired,
    }),
  ).isRequired,
  height: PropTypes.number,
  unitLabel: PropTypes.shape({ one: PropTypes.string, many: PropTypes.string }),
};

MonthlyBars.defaultProps = {
  height: 220,
  unitLabel: { one: "event", many: "events" },
};

export default MonthlyBars;
