import { getCache, waitUntil } from "@vercel/functions";
import fallback from "./cards/profile-fallback.js";
import { fetchStats } from "./fetchers/stats.js";
import { fetchTopLanguages } from "./fetchers/top-languages.js";
import { renderStatsCard } from "./cards/stats.js";
import { renderTopLanguages } from "./cards/top-languages.js";
import { request } from "./common/http.js";
import { retryer } from "./common/retryer.js";
import { refreshHours } from "./fetchers/profile-hours.js";
import hours from "./cards/activity-data.js";

const login = "Y-RyuZU";
const day = 86400000;
const date = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * Load the last 365 completed calendar days, using Japanese midnight as the cutoff.
 * @returns {Promise<object>} Validated daily totals.
 */
async function calendar() {
  const today = Date.now() + 9 * 3600000;
  const start = date(today - 365 * day);
  const end = date(today - day);
  const query = `query profileCalendar($login:String!, $from:DateTime!, $to:DateTime!) {
    user(login:$login) {
      contributionsCollection(from:$from, to:$to) {
        contributionCalendar { weeks { contributionDays { date contributionCount } } }
      }
    }
  }`;
  const response = await retryer(
    (variables, token) =>
      request({ query, variables }, { Authorization: `bearer ${token}` }),
    { login, from: start + "T00:00:00Z", to: end + "T23:59:59Z" },
  );
  const weeks =
    response.data.data.user.contributionsCollection.contributionCalendar.weeks;
  const days = weeks
    .flatMap((week) => week.contributionDays)
    .filter((d) => d.date >= start && d.date <= end);
  if (
    response.data.errors ||
    days.length !== 365 ||
    days.some(
      (d, i) =>
        d.date !== date(Date.parse(start) + i * day) ||
        !Number.isInteger(d.contributionCount) ||
        d.contributionCount < 0,
    )
  ) {
    throw new Error("Incomplete contribution calendar");
  }
  return { start, end, contributions: days.map((d) => d.contributionCount) };
}

const refresh = {
  hours: refreshHours,
  timeline: calendar,
  stats: async () =>
    renderStatsCard(await fetchStats(login, true), {
      theme: "dark",
      show_icons: true,
      include_all_commits: true,
    }),
  languages: async () => {
    const languages = await fetchTopLanguages(login, [], 1, 0, ["AstarWorks"]);
    if (!Object.keys(languages).length) {
      throw new Error("Missing language data");
    }
    return renderTopLanguages(languages, {
      theme: "dark",
      layout: "compact",
      langs_count: 12,
      card_width: 450,
    });
  },
};

/**
 * Serve the previous success immediately, including on a cold deployment.
 * @param {"stats"|"languages"|"timeline"|"hours"} key Fixed public profile card.
 * @param {boolean} [scheduled] Wait for any due refresh before returning.
 * @returns {Promise<object>} Snapshot and its source.
 */
export async function profileSnapshot(key, scheduled = false) {
  const cache = getCache({ namespace: "profile-v1" });
  const saved = await cache.get(key).catch(() => null);
  const current = saved ?? {
    value: key === "hours" ? hours : fallback[key],
    updated: null,
  };
  const now = Date.now();
  const newDay =
    saved && date(saved.updated + 9 * 3600000) !== date(now + 9 * 3600000);
  if (!saved || now - saved.updated >= 6 * 3600000 || newDay) {
    const update = refresh[key](current.value).then(async (value) => {
      const snapshot = { value, updated: now };
      await cache.set(key, snapshot, { ttl: 30 * 86400 });
      return snapshot;
    });
    if (scheduled) {
      return update;
    }
    waitUntil(update.catch(() => console.warn("Profile refresh failed", key)));
  }
  return current;
}
