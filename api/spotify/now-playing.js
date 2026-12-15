import { redis } from "../../lib/redis.js";

const CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const TOKEN_KEY = "deniac-radio:spotify-tokens";
const CACHE_KEY = "deniac-radio:spotify-now-playing";

function sendHeaders(res) {
  // The endpoint intentionally publishes only the current track metadata.
  // No credentials or Spotify tokens are returned to the browser.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "public, s-maxage=5, stale-while-revalidate=3");
}

async function getTokens() {
  return await redis.get(TOKEN_KEY);
}

async function saveTokens(tokens) {
  await redis.set(TOKEN_KEY, tokens);
}

async function refreshAccessToken(tokens) {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
    client_id: CLIENT_ID
  });
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) {
    const error = new Error("Spotify token refresh failed");
    error.status = response.status;
    error.spotifyError = data.error;
    throw error;
  }
  const updated = {
    ...tokens,
    access_token: data.access_token,
    refresh_token: data.refresh_token || tokens.refresh_token,
    expires_at: Date.now() + Number(data.expires_in || 3600) * 1000,
    scope: data.scope || tokens.scope || ""
  };
  await saveTokens(updated);
  return updated;
}

async function spotifyRequest(accessToken) {
  return fetch("https://api.spotify.com/v1/me/player/currently-playing", {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store"
  });
}

export default async function handler(req, res) {
  sendHeaders(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  if (!CLIENT_ID) return res.status(500).json({ error: "spotify_client_id_missing" });

  try {
    const cached = await redis.get(CACHE_KEY);
    if (cached) return res.status(200).json(cached);

    let tokens = await getTokens();
    if (!tokens) return res.status(200).json({ connected: false, playing: false, track: null });

    if (!tokens.access_token || Number(tokens.expires_at || 0) < Date.now() + 60000) {
      tokens = await refreshAccessToken(tokens);
    }

    let response = await spotifyRequest(tokens.access_token);
    if (response.status === 401) {
      tokens = await refreshAccessToken(tokens);
      response = await spotifyRequest(tokens.access_token);
    }

    if (response.status === 204) {
      const payload = { connected: true, playing: false, track: null, source: "spotify" };
      await redis.set(CACHE_KEY, payload, { ex: 5 });
      return res.status(200).json(payload);
    }
    if (!response.ok) {
      const error = new Error("Spotify currently-playing request failed");
      error.status = response.status;
      throw error;
    }

    const data = await response.json();
    const item = data.item;
    if (!item) {
      const payload = { connected: true, playing: false, track: null, source: "spotify" };
      await redis.set(CACHE_KEY, payload, { ex: 5 });
      return res.status(200).json(payload);
    }

    const images = item.album?.images || item.images || [];
    const track = {
      title: item.name || "Faixa desconhecida",
      artist: Array.isArray(item.artists) ? item.artists.map(a => a.name).filter(Boolean).join(", ") : (item.show?.name || ""),
      album: item.album?.name || item.show?.name || "",
      cover: images[0]?.url || "",
      url: item.external_urls?.spotify || "",
      progress_ms: data.progress_ms ?? null,
      duration_ms: item.duration_ms ?? null,
      type: item.type || "track"
    };
    const payload = {
      connected: true,
      playing: Boolean(data.is_playing),
      track,
      timestamp: data.timestamp || Date.now(),
      source: "spotify"
    };
    await redis.set(CACHE_KEY, payload, { ex: 5 });
    return res.status(200).json(payload);
  } catch (error) {
    console.error("Spotify now-playing error:", error.status || error.message);
    const status = error.status === 401 || error.status === 403 ? 502 : error.status === 429 ? 429 : 503;
    const code = error.status === 401 ? "spotify_reauthorization_required"
      : error.status === 403 ? "spotify_access_denied_or_scope_missing"
      : error.status === 429 ? "spotify_rate_limited"
      : "spotify_temporarily_unavailable";
    res.setHeader("Cache-Control", "no-store");
    return res.status(status).json({ connected: true, playing: false, error: code });
  }
}
