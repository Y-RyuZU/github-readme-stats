import { renderActivity } from "../src/cards/activity.js";
import { profileSnapshot } from "../src/profile-snapshot.js";

/**
 * Serve the GitHub activity dashboard.
 * @param {object} req Vercel request.
 * @param {object} res Vercel response.
 */
export default async function activity(req, res) {
  const { profile, chart } = req.query;
  const isSummary = profile === "stats" || profile === "languages";
  const key = chart === "hour" || chart === "weekday" ? "hours" : "timeline";
  const snapshot =
    isSummary || chart !== undefined || req.query.format === "svg"
      ? await profileSnapshot(isSummary ? profile : key)
      : undefined;
  if (snapshot) {
    res.setHeader("X-Profile-Source", snapshot.updated ? "runtime" : "bundled");
  }
  const { content, type } = isSummary
    ? { content: snapshot.value, type: "image/svg+xml" }
    : renderActivity(req.query, snapshot?.value);
  res.setHeader("Content-Type", type + "; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300, s-maxage=300");
  res.status(200).send(content);
}
