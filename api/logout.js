import { buildLogoutCookie } from "./_lib/auth.js";

export default async function handler(req, res) {
  res.setHeader("Set-Cookie", buildLogoutCookie(req));
  return res.status(200).json({ ok: true });
}
