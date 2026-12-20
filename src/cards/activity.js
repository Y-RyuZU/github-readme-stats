import Card from "../common/Card.js";
import { getCardColors } from "../common/color.js";
import themes from "../../themes/index.js";
import data from "./activity-data.js";
import fallback from "./profile-fallback.js";

const DAY = 86400000;
const WIDTH = 450;
const HEIGHT = 198;
const LEFT = 57;
const RIGHT = 425;
const TOP = 23;
const BOTTOM = 107;
const PERIODS = { 12: "12 months", 3: "3 months", 1: "1 month" };
const UNITS = { week: "Week", day: "Day", month: "Month" };
const MEASURES = { Days: "Active days", Commits: "Commits" };
const TITLES = {
  timeline: "Contribution Activity",
  weekday: "Commit Activity by Weekday",
  hour: "Commit Activity by Hour (JST)",
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TIME_LABELS = [
  "00:00",
  "",
  "04:00",
  "",
  "08:00",
  "",
  "12:00",
  "",
  "16:00",
  "",
  "20:00",
  "",
];
const format = new Intl.NumberFormat("en-US");
const sum = (numbers) => numbers.reduce((total, value) => total + value, 0);
const choice = (options, value, fallback) =>
  typeof value === "string" && Object.hasOwn(options, value) ? value : fallback;
const axisText = (x, y, value, anchor = "start") =>
  `<text class="chart-label" x="${x}" y="${y}" text-anchor="${anchor}">${value}</text>`;

/**
 * Render bars with a zero baseline and an explicitly labeled quantity axis.
 * @param {object} args Series and axis data.
 * @param {number[]} args.values Measured quantities.
 * @param {string[]} args.labels Horizontal ticks.
 * @param {string} args.quantity Vertical axis unit.
 * @param {number[]} [args.durations] Span of each calendar bucket.
 * @param {string[]} [args.details] Individual bar labels.
 * @returns {string} SVG plot markup.
 */
function bars({ values, labels, quantity, durations = [], details = [] }) {
  const peak = Math.max(3, ...values);
  const magnitude = 10 ** Math.floor(Math.log10(peak / 3));
  const step = Math.ceil(peak / 3 / magnitude) * magnitude;
  const span = durations.length ? sum(durations) : values.length;
  const grid = [0, 1, 2, 3].map((i) => {
    const y = BOTTOM - ((BOTTOM - TOP) * i) / 3;
    return (
      `<path class="chart-grid" d="M${LEFT} ${y}H${RIGHT}"/>` +
      axisText(LEFT - 6, y + 4, format.format(step * i), "end")
    );
  });
  let x = LEFT;
  const marks = values.map((value, i) => {
    const width = ((RIGHT - LEFT) * (durations[i] ?? 1)) / span;
    const center = x + width / 2;
    x += width;
    const height = ((BOTTOM - TOP) * value) / (step * 3);
    const barWidth = width * (durations.length ? 0.82 : 0.63);
    const mark = `<rect class="chart-bar" x="${center - barWidth / 2}" y="${BOTTOM - height}" width="${barWidth}" height="${height}">
      <title>${details[i] ?? labels[i]}: ${format.format(value)}</title></rect>`;
    if (!labels[i]) {
      return mark;
    }
    if (durations.length > 1 && i === 0) {
      return mark + axisText(LEFT, 126, labels[i]);
    }
    if (durations.length > 1 && i === values.length - 1) {
      return mark + axisText(RIGHT, 126, labels[i], "end");
    }
    return mark + axisText(center, 126, labels[i], "middle");
  });
  return axisText(25, 9, quantity) + [...grid, ...marks].join("");
}

/**
 * Group contribution counts into calendar buckets.
 * @param {string} start First displayed date.
 * @param {string} unit Calendar grouping.
 * @param {object} calendar Dated contribution counts.
 * @returns {object} Timeline axis and bar data.
 */
function timeline(start, unit, calendar) {
  const groups = [];
  const origin = Date.parse(calendar.start);
  for (const [i, count] of calendar.contributions.entries()) {
    const instant = new Date(origin + i * DAY);
    const date = instant.toISOString().slice(0, 10);
    if (date < start) {
      continue;
    }
    const previous = groups.at(-1);
    if (
      !previous ||
      unit === "day" ||
      (unit === "week" && instant.getUTCDay() === 1) ||
      (unit === "month" && date.slice(0, 7) !== previous.first.slice(0, 7))
    ) {
      groups.push({ first: date, last: date, count: 0, days: 0 });
    }
    const group = groups.at(-1);
    group.last = date;
    group.count += count;
    group.days++;
  }
  const last = groups.length - 1;
  const ticks = new Set([
    0,
    Math.floor(last / 3),
    Math.floor((last * 2) / 3),
    last,
  ]);
  return {
    values: groups.map((group) => group.count),
    labels: groups.map((group, i) =>
      ticks.has(i)
        ? (i === last ? group.last : group.first).replaceAll("-", "/")
        : "",
    ),
    durations: groups.map((group) => group.days),
    details: groups.map(({ first, last }) =>
      first === last ? first : first + " to " + last,
    ),
    quantity: "Contributions",
  };
}

/**
 * Render one activity card using the same chrome as the stats and languages cards.
 * @param {string} chart Chart key.
 * @param {string} theme Existing card theme.
 * @param {string} start First displayed date.
 * @param {string} unit Calendar grouping.
 * @param {string} measure Commit days or commit counts.
 * @param {object} calendar Dated contribution counts.
 * @returns {string} SVG activity card.
 */
function activityCard(chart, theme, start, unit, measure, calendar) {
  const title = TITLES[chart];
  const colors = getCardColors({ theme });
  const card = new Card({
    width: WIDTH,
    height: HEIGHT,
    colors,
    defaultTitle: title,
  });
  card.disableAnimations();
  card.setCSS(`
    .chart-label { font: 400 12px 'Segoe UI', Ubuntu, Sans-Serif; fill: ${colors.textColor}; }
    .chart-bar { fill: ${colors.iconColor}; }
    .chart-grid { stroke: ${colors.textColor}; stroke-opacity: 0.25; }
  `);

  const dates =
    " from " +
    start +
    " to " +
    (chart === "timeline" ? calendar.end : data.end);
  if (chart === "timeline") {
    card.setAccessibilityLabel({
      title,
      desc: "Contribution counts by " + UNITS[unit].toLowerCase() + dates,
    });
    return card.render(bars(timeline(start, unit, calendar)));
  }

  const months = Object.entries(data.rhythm)
    .filter(([month]) => month >= start.slice(0, 7))
    .map(([, counts]) => counts);
  const isWeekday = chart === "weekday";
  const key = chart + measure;
  const labels = isWeekday ? WEEKDAYS : TIME_LABELS;
  card.setAccessibilityLabel({
    title,
    desc: MEASURES[measure] + " from one development repository" + dates,
  });
  return card.render(
    bars({
      labels,
      values: labels.map((_, i) => sum(months.map((month) => month[key][i]))),
      details: isWeekday
        ? WEEKDAYS
        : labels.map((_, i) => String(i * 2).padStart(2, "0") + ":00 JST"),
      quantity: MEASURES[measure],
    }),
  );
}

const select = (name, title, options, selected) =>
  `<label>${title} <select name="${name}">${Object.entries(options)
    .map(
      ([value, text]) =>
        `<option value="${value}"${value === selected ? " selected" : ""}>${text}</option>`,
    )
    .join("")}</select></label>`;

/**
 * Serve the activity cards and keep the existing standalone route available.
 * @param {object} query URL query parameters.
 * @param {object} [calendar] Most recent calendar snapshot.
 * @returns {object} Response media type and body.
 */
export function renderActivity(query = {}, calendar = fallback.timeline) {
  const period = choice(PERIODS, query.period, "12");
  const unit = choice(UNITS, query.unit, "week");
  const measure = choice(MEASURES, query.measure, "Days");
  const theme = choice(themes, query.theme, "dark");
  const chart = choice(TITLES, query.chart, "timeline");
  const first = new Date(
    (chart === "timeline" ? calendar.end : data.end) + "T00:00:00Z",
  );
  first.setUTCDate(1);
  first.setUTCMonth(first.getUTCMonth() - Number(period) + 1);
  const start =
    chart === "timeline" && period === "12"
      ? calendar.start
      : first.toISOString().slice(0, 10);
  if (query.format === "svg" || query.chart !== undefined) {
    return {
      type: "image/svg+xml",
      content: activityCard(chart, theme, start, unit, measure, calendar),
    };
  }
  const images = Object.entries(TITLES)
    .map(
      ([key, title]) =>
        `<img alt="${title}" src="?format=svg&amp;chart=${key}&amp;period=${period}&amp;unit=${unit}&amp;measure=${measure}&amp;theme=${theme}">`,
    )
    .join("");
  return {
    type: "text/html",
    content: `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Contribution Activity</title>
<style>:root{color-scheme:dark}body{font:14px 'Segoe UI',Ubuntu,sans-serif;max-width:450px;margin:24px auto;padding:0 12px}form{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}img{display:block;max-width:100%;height:auto;margin-bottom:8px}</style>
<main><form action="/api/activity">
${select("period", "Period", PERIODS, period)}
${select("unit", "Group by", UNITS, unit)}
${select("measure", "Commit activity", MEASURES, measure)}
<input type="hidden" name="theme" value="${theme}"><button>Apply</button>
</form>${images}</main></html>`,
  };
}
