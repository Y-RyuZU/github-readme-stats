import { renderActivity } from "../src/cards/activity.js";

/**
 * Serve the GitHub activity dashboard.
 * @param {object} req Vercel request.
 * @param {object} res Vercel response.
 */
export default function activity(req, res) {
  const { content, type } = renderActivity(req.query);
  res.setHeader("Content-Type", type + "; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300, s-maxage=300");
  res.status(200).send(content);
}
