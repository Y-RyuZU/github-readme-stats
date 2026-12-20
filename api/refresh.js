import { profileSnapshot } from "../src/profile-snapshot.js";

/**
 * Warm the same fixed cache entries as profile reads, at most once per refresh window.
 * @param {object} req Vercel request.
 * @param {object} res Vercel response.
 * @returns {Promise<object>} Status without profile data.
 */
export default async function refresh(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (
    process.env.CRON_SECRET &&
    req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return res.status(401).end();
  }
  const keys = ["stats", "languages", "timeline", "hours"];
  const results = await Promise.allSettled(
    keys.map((key) => profileSnapshot(key, true)),
  );
  const failed = keys.filter((_, i) => results[i].status === "rejected");
  return res.status(failed.length ? 503 : 200).json({ failed });
}
