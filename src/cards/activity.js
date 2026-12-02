import data from "./activity-data.js";

const DAY = 86400000;
const WIDTH = 600;
const LEFT = 66;
const PLOT = 512;
const WEEKDAYS = ["月", "火", "水", "木", "金", "土", "日"];
const HOURS = Array.from({ length: 12 }, (_, i) =>
  String(i * 2).padStart(2, "0"),
);
const PERIODS = { 12: "12か月", 3: "3か月", 1: "1か月" };
const UNITS = { week: "週別", day: "日別", month: "月別" };
const MEASURES = { Days: "コミットした日数", Commits: "コミット件数" };
const format = new Intl.NumberFormat("ja-JP");
const sum = (numbers) => numbers.reduce((total, value) => total + value, 0);
const label = (date) => date.slice(5).replace("-", "/");
const choice = (options, value, fallback) =>
  typeof value === "string" && Object.hasOwn(options, value) ? value : fallback;

const colors = `
  :root { color-scheme: light dark }
  svg { --bg:#ffffff; --ink:#1f2328; --muted:#57606a; --rule:#d8dee4; --blue:#0969da }
  @media (prefers-color-scheme:dark) {
    svg { --bg:#0d1117; --ink:#e6edf3; --muted:#9da7b3; --rule:#30363d; --blue:#58a6ff }
  }
  svg.light { --bg:#ffffff; --ink:#1f2328; --muted:#57606a; --rule:#d8dee4; --blue:#0969da }
  svg.dark { --bg:#0d1117; --ink:#e6edf3; --muted:#9da7b3; --rule:#30363d; --blue:#58a6ff }
  text { fill:var(--ink); font:16px system-ui,sans-serif }
  .heading { font-size:24px; font-weight:650 }
  .metric { font-size:22px; font-weight:650 }
  .secondary { fill:var(--muted); font-size:14px }
  .grid { stroke:var(--rule); stroke-width:1 }
  .bar { fill:var(--blue) }
  .track { fill:var(--rule) }
`;

const line = (x, y, value, css = "", anchor = "start") =>
  `<text x="${x}" y="${y}" class="${css}" text-anchor="${anchor}">${value}</text>`;

const panel = (height, title, caption, content) => ({
  height,
  title,
  content: `<rect x=".5" y=".5" width="${WIDTH - 1}" height="${height - 1}" rx="12" fill="var(--bg)" stroke="var(--rule)"/>
${line(22, 38, title, "heading")}${line(22, 63, caption, "secondary")}${content}`,
});

/**
 * Render the axes and bars for a single chart.
 * @param {number[]} values Bar heights in the source unit.
 * @param {string[]} labels Horizontal tick labels.
 * @param {number} top Vertical plot origin.
 * @param {number} height Vertical plot span.
 * @param {number[]} durations Days in each calendar bucket.
 * @param {string[]} details Labels shown on hover.
 * @returns {string} SVG markup for the plot.
 */
function bars(values, labels, top, height, durations = [], details = []) {
  const maximum = Math.max(1, ...values);
  const magnitude = 10 ** Math.floor(Math.log10(maximum / 3));
  const step = Math.ceil(maximum / 3 / magnitude) * magnitude;
  const ceiling = step * 3;
  const totalDuration = durations.length ? sum(durations) : values.length;
  const grid = [0, 1, 2, 3].map((i) => {
    const y = top + height * (1 - i / 3);
    return `<path class="grid" d="M${LEFT} ${y}h${PLOT}"/>${line(59, y + 4, format.format(i * step), "secondary", "end")}`;
  });
  let x = LEFT;
  const marks = values.map((value, i) => {
    const slot = (PLOT * (durations[i] ?? 1)) / totalDuration;
    const barWidth = Math.max(0.8, slot * (durations.length ? 0.82 : 0.65));
    const barHeight = (height * value) / ceiling;
    const center = x + slot / 2;
    x += slot;
    const mark = `<rect class="bar" x="${center - barWidth / 2}" y="${top + height - barHeight}" width="${barWidth}" height="${barHeight}">
      <title>${details[i] ?? labels[i]} · ${format.format(value)}</title></rect>`;
    if (!labels[i]) {
      return mark;
    }
    let tickX = center;
    let anchor = "middle";
    if (durations.length > 1 && i === 0) {
      tickX = LEFT;
      anchor = "start";
    }
    if (durations.length > 1 && i === values.length - 1) {
      tickX = LEFT + PLOT;
      anchor = "end";
    }
    return (
      mark + line(tickX, top + height + 23, labels[i], "secondary", anchor)
    );
  });
  return [...grid, ...marks].join("");
}

/**
 * Build the contribution chart and period summary.
 * @param {object[]} days Selected calendar days.
 * @param {string} unit Calendar grouping.
 * @returns {object} Timeline panel.
 */
function timeline(days, unit) {
  const groups = [];
  for (const day of days) {
    const previous = groups.at(-1);
    if (
      !previous ||
      unit === "day" ||
      (unit === "week" && day.weekday === 1) ||
      (unit === "month" && day.date.slice(0, 7) !== previous.first.slice(0, 7))
    ) {
      groups.push({ first: day.date, last: day.date, total: 0, length: 0 });
    }
    const group = groups.at(-1);
    group.last = day.date;
    group.length += 1;
    group.total += day.count;
  }
  const counts = days.map((day) => day.count).sort((a, b) => a - b);
  const median =
    (counts[Math.floor((counts.length - 1) / 2)] +
      counts[Math.floor(counts.length / 2)]) /
    2;
  const metrics = [
    ["合計", format.format(sum(counts)) + "件"],
    ["活動日数", counts.filter(Boolean).length + " / " + counts.length + "日"],
    ["日別中央値", format.format(median) + "件"],
    ["1日の最大", format.format(counts.at(-1)) + "件"],
  ]
    .map(
      ([name, value], i) =>
        line(22 + i * 143, 96, name, "secondary") +
        line(22 + i * 143, 122, value, "metric"),
    )
    .join("");
  const last = groups.length - 1;
  const tickIndices = new Set([
    0,
    Math.floor(last / 3),
    Math.floor((last * 2) / 3),
    last,
  ]);
  const labels = groups.map((group, i) =>
    tickIndices.has(i) ? label(i === last ? group.last : group.first) : "",
  );
  const details = groups.map(({ first, last }) =>
    first === last ? first : first + " ～ " + last,
  );
  return panel(
    328,
    "活動の推移",
    days[0].date + " ～ " + days.at(-1).date + " · " + UNITS[unit],
    metrics +
      line(22, 151, "件数", "secondary") +
      bars(
        groups.map((group) => group.total),
        labels,
        161,
        132,
        groups.map((group) => group.length),
        details,
      ),
  );
}

/**
 * Build separate weekday and time-of-day charts.
 * @param {string} firstMonth First month to include.
 * @param {string} measure Commit days or commit counts.
 * @returns {object} Rhythm panel.
 */
function rhythm(firstMonth, measure) {
  const months = Object.entries(data.rhythm)
    .filter(([month]) => month >= firstMonth)
    .map(([, value]) => value);
  const weekdays = WEEKDAYS.map((_, i) =>
    sum(months.map((month) => month["weekday" + measure][i])),
  );
  const hours = HOURS.map((_, i) =>
    sum(months.map((month) => month["hour" + measure][i])),
  );
  return panel(
    412,
    "曜日と時間帯",
    "開発リポジトリ1件 · 本人名義、マージを除く · JST",
    line(22, 92, "曜日 · " + MEASURES[measure]) +
      bars(weekdays, WEEKDAYS, 110, 95) +
      line(22, 266, "開始時刻（JST、2時間ごと） · " + MEASURES[measure]) +
      bars(
        hours,
        HOURS.map((hour) => hour + "時"),
        285,
        95,
      ),
  );
}

/**
 * Build the top-languages chart.
 * @returns {object} Language panel.
 */
function languages() {
  const items = data.languages
    .map(([name, value], i) => {
      const y = 94 + i * 32;
      return (
        line(22, y, name) +
        line(578, y, value + "%", "", "end") +
        `<rect class="track" x="22" y="${y + 8}" width="556" height="4"/>
<rect class="bar" x="22" y="${y + 8}" width="${(556 * value) / 100}" height="4"/>`
      );
    })
    .join("");
  return panel(
    280,
    "言語構成",
    "個人＋AstarWorks · リポジトリ全体 · 上位6言語",
    items,
  );
}

const svg = (height, title, contents, theme = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" role="img" aria-label="${title}" class="${theme}">
<title>${title}</title><style>${colors}</style>${contents}</svg>`;

const select = (name, title, options, selected) =>
  `<label>${title}<select name="${name}">${Object.entries(options)
    .reverse()
    .map(
      ([value, text]) =>
        `<option value="${value}"${value === selected ? " selected" : ""}>${text}</option>`,
    )
    .join("")}</select></label>`;

/**
 * Render the README card or the activity page with period controls.
 * @param {object} query URL query parameters.
 * @returns {object} Response media type and body.
 */
export function renderActivity(query = {}) {
  const period = choice(PERIODS, query.period, "12");
  const unit = choice(UNITS, query.unit, "week");
  const measure = choice(MEASURES, query.measure, "Days");
  const latest = new Date(data.end + "T00:00:00Z");
  latest.setUTCDate(1);
  latest.setUTCMonth(latest.getUTCMonth() - Number(period) + 1);
  const start = latest.toISOString().slice(0, 10);
  const days = data.contributions
    .map((count, i) => {
      const date = new Date(Date.parse(data.start) + i * DAY);
      return {
        date: date.toISOString().slice(0, 10),
        count,
        weekday: date.getUTCDay(),
      };
    })
    .filter((day) => day.date >= start);
  const panels = [
    timeline(days, unit),
    rhythm(start.slice(0, 7), measure),
    languages(),
  ];
  if (query.format === "svg") {
    let y = 0;
    const contents = panels
      .map((part) => {
        const group = `<g transform="translate(0,${y})">${part.content}</g>`;
        y += part.height + 12;
        return group;
      })
      .join("");
    const theme = choice({ light: true, dark: true }, query.theme, "");
    return {
      type: "image/svg+xml",
      content: svg(y - 12, "Y-RyuZU · GitHubプロフィール活動", contents, theme),
    };
  }
  return {
    type: "text/html",
    content: `<!doctype html>
<html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>GitHub プロフィール · Y-RyuZU</title>
<style>
  :root { color-scheme: light dark }
  body { font: 16px system-ui,sans-serif; max-width: 600px; margin: 28px auto; padding: 0 12px; }
  h1 { font-size: 25px; margin: 0; }
  p { margin: 8px 0 18px; }
  form { display:flex; flex-wrap:wrap; align-items:end; gap:10px; margin: 20px 0; }
  label { display:grid; gap:4px; font-size:14px; }
  select, button { font:inherit; padding:6px; }
  svg { display:block; width:100%; height:auto; margin-bottom:12px; }
</style>
<main>
<h1>GitHub プロフィール · Y-RyuZU</h1>
<p>${start} ～ ${data.end}</p>
<form action="/api/activity">
${select("period", "期間", PERIODS, period)}
${select("unit", "推移の集計単位", UNITS, unit)}
${select("measure", "曜日・時間帯の指標", MEASURES, measure)}
<button>表示</button>
</form>
${panels.map(({ height, title, content }) => svg(height, title, content)).join("")}
<p>曜日と時間帯は、同じ日に複数の時間帯でコミットすると、各時間帯に1日ずつ計上します。</p>
</main>
</html>`,
  };
}
