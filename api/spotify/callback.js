import { redis } from "../../lib/redis.js";

const CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const APP_URL = (process.env.APP_URL || "https://deniac-blog-radio.vercel.app").replace(/\/+$/, "");
const REDIRECT_URI = process.env.SPOTIFY_REDIRECT_URI || `${APP_URL}/api/spotify/callback`;
const TOKEN_KEY = "deniac-radio:spotify-tokens";

function parseCookies(header = "") {
  const cookies = {};
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    try { cookies[key] = decodeURIComponent(value); }
    catch { cookies[key] = value; }
  }
  return cookies;
}

function clearCookies() {
  return [
    "spotify_admin=; HttpOnly; Secure; SameSite=Lax; Path=/api/spotify; Max-Age=0",
    "spotify_oauth_state=; HttpOnly; Secure; SameSite=Lax; Path=/api/spotify; Max-Age=0",
    "spotify_pkce_verifier=; HttpOnly; Secure; SameSite=Lax; Path=/api/spotify; Max-Age=0"
  ];
}

function page(title, message) {
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Deniac Blog Radio</title><body style="margin:0;padding:40px;background:#211f1e;color:#fffaf4;font:16px system-ui;text-align:center"><h1 style="color:#efa06a">DENIAC BLOG RADIO</h1><h2>${title}</h2><p>${message}</p><p><a style="color:#efa06a" href="${APP_URL}/admin.html">Voltar à configuração</a></p></body></html>`;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Set-Cookie", clearCookies());
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).send("Method not allowed");
  }

  const url = new URL(req.url, APP_URL);
  const code = url.searchParams.get("code");
  const returnedState = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");
  const cookies = parseCookies(req.headers.cookie);

  if (oauthError) return res.status(400).send(page("Autorização não concluída", "O Spotify não autorizou a conexão. Volte à página de configuração e tente novamente."));
  if (!CLIENT_ID) return res.status(500).send(page("Configuração incompleta", "Falta configurar SPOTIFY_CLIENT_ID na Vercel."));
  if (cookies.spotify_admin !== "1" || !code || !returnedState || !cookies.spotify_oauth_state || returnedState !== cookies.spotify_oauth_state || !cookies.spotify_pkce_verifier) {
    return res.status(400).send(page("Não foi possível validar a conexão", "A sessão expirou ou não corresponde ao pedido. Volte à página de configuração e tente novamente."));
  }

  try {
    const body = new URLSearchParams({
      client_id: CLIENT_ID,
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: cookies.spotify_pkce_verifier
    });
    const response = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body
    });
    const data = await response.json();
    if (!response.ok || !data.access_token || !data.refresh_token) {
      console.error("Spotify authorization-code exchange failed:", data.error || response.status);
      return res.status(502).send(page("Falha ao conectar ao Spotify", "A troca do código falhou. Confira o Redirect URI e tente novamente."));
    }

    await redis.set(TOKEN_KEY, {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + Number(data.expires_in || 3600) * 1000,
      scope: data.scope || ""
    });

    return res.redirect(302, `${APP_URL}/admin.html?connected=1`);
  } catch (error) {
    console.error("Spotify callback failed:", error.message);
    return res.status(500).send(page("Conexão ainda não finalizada", "Não foi possível guardar a autorização. Verifique a conexão do Upstash à Vercel e tente novamente."));
  }
}
