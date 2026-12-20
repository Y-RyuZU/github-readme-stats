import { request } from "../common/http.js";
import { retryer } from "../common/retryer.js";

const query = `query hours($from: GitTimestamp!, $to: GitTimestamp!, $after: String) {
  node(id:"R_kgDOO4_DOQ") {
    ... on Repository {
      ref(qualifiedName:"refs/heads/main") {
        target {
          ... on Commit {
            history(first:100, since:$from, until:$to, after:$after, author:{id:"MDQ6VXNlcjY0MDg5NTM2"}) {
              pageInfo { hasNextPage endCursor }
              nodes { authoredDate parents(first:1) { totalCount } }
            }
          }
        }
      }
    }
  }
}`;

/**
 * Count each active Japanese calendar day once per two-hour slot.
 * @param {string} month Calendar month in YYYY-MM format.
 * @param {string} end Last complete day to include.
 * @returns {Promise<object>} Aggregates without commit details.
 */
async function monthCounts(month, end) {
  const days = new Map();
  const from = month + "-01T00:00:00+09:00";
  const to = end + "T23:59:59+09:00";
  let after = null;
  do {
    const res = await retryer(
      (variables, token) =>
        request({ query, variables }, { Authorization: `bearer ${token}` }),
      { from, to, after },
    );
    const history = res.data?.data?.node?.ref?.target?.history;
    if (res.data?.errors || !history) {
      throw new Error("Incomplete activity history");
    }
    for (const commit of history.nodes) {
      if (commit.parents.totalCount > 1) {
        continue;
      }
      const local = new Date(Date.parse(commit.authoredDate) + 9 * 3600000);
      const date = local.toISOString().slice(0, 10);
      if (!date.startsWith(month) || date > end) {
        continue;
      }
      if (!days.has(date)) {
        days.set(date, Array(12).fill(0));
      }
      days.get(date)[Math.floor(local.getUTCHours() / 2)]++;
    }
    after = history.pageInfo.hasNextPage ? history.pageInfo.endCursor : null;
  } while (after);
  const result = {
    weekdayDays: Array(7).fill(0),
    weekdayCommits: Array(7).fill(0),
    hourDays: Array(12).fill(0),
    hourCommits: Array(12).fill(0),
  };
  for (const [date, slots] of days) {
    const weekday = (new Date(date).getUTCDay() + 6) % 7;
    result.weekdayDays[weekday]++;
    slots.forEach((count, i) => {
      result.weekdayCommits[weekday] += count;
      result.hourDays[i] += Number(count > 0);
      result.hourCommits[i] += count;
    });
  }
  return result;
}

/**
 * Reuse complete months and finalize any partially collected month on rollover.
 * @param {object} previous Last successful monthly totals.
 * @returns {Promise<object>} Twelve calendar months through yesterday in Japan.
 */
export async function refreshHours(previous) {
  const end = new Date(Date.now() + 9 * 3600000 - 86400000)
    .toISOString()
    .slice(0, 10);
  const cursor = new Date(end.slice(0, 7) + "-01T00:00:00Z");
  cursor.setUTCMonth(cursor.getUTCMonth() - 11);
  const start = cursor.toISOString().slice(0, 10);
  const rhythm = {};
  while (cursor.toISOString().slice(0, 10) <= end) {
    const month = cursor.toISOString().slice(0, 7);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    const last = new Date(cursor.getTime() - 86400000)
      .toISOString()
      .slice(0, 10);
    rhythm[month] =
      previous.rhythm[month] && last <= previous.end
        ? previous.rhythm[month]
        : await monthCounts(month, last < end ? last : end);
  }
  return { start, end, rhythm };
}
