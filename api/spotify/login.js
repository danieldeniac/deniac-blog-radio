import crypto from "node:crypto";

const CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const SETUP_PASSWORD = process.env.SPOTIFY_SETUP_PASSWORD;
const APP_URL = (process.env.APP_URL || "https://deniac-blog-radio.vercel.app").replace(/\/+$/, "");
const REDIRECT_URI = process.env.SPOTIFY_REDIRECT_URI || `${APP_URL}/api/spotify/callback`;
const SCOPE = "user-read-currently-playing";

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""), "utf8");
  const right = Buffer.from(String(b || ""), "utf8");
  return left.length > 0 && left.length === right.length && crypto.timingSafeEqual(left, right);
}

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  return await new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", chunk => { raw += chunk; });
    req.on("end", () => {
      try { resolve(JSON.parse(raw || "{}")); }
      catch (error) { reject(error); }
    });
    req.on("error", reject);
  });
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  if (!CLIENT_ID || !SETUP_PASSWORD) {
    return res.status(503).json({ error: "spotify_setup_not_configured" });
  }

  let body;
  try { body = await readBody(req); }
  catch { return res.status(400).json({ error: "invalid_request_body" }); }

  if (!safeEqual(body.password, SETUP_PASSWORD)) {
    return res.status(401).json({ error: "invalid_setup_password" });
  }

  const state = crypto.randomBytes(24).toString("hex");
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");

  res.setHeader("Set-Cookie", [
    `spotify_admin=1; HttpOnly; Secure; SameSite=Lax; Path=/api/spotify; Max-Age=600`,
    `spotify_oauth_state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/api/spotify; Max-Age=600`,
    `spotify_pkce_verifier=${verifier}; HttpOnly; Secure; SameSite=Lax; Path=/api/spotify; Max-Age=600`
  ]);

  const authorize = new URL("https://accounts.spotify.com/authorize");
  authorize.search = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: "code",
    redirect_uri: REDIRECT_URI,
    state,
    scope: SCOPE,
    code_challenge_method: "S256",
    code_challenge: challenge
  }).toString();

  return res.status(200).json({ authorizeUrl: authorize.toString() });
}
