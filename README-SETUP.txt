DENIAC BLOG RADIO — SPOTIFY DIRECT INTEGRATION

This project keeps the existing static player and adds Vercel Node.js API functions.
The Upstash Vercel Marketplace integration must be connected to the Vercel project.

FILES
- package.json: installs @upstash/redis.
- lib/redis.js: reads KV_REST_API_URL and KV_REST_API_TOKEN via Redis.fromEnv().
- api/spotify/login.js: password-protected Spotify PKCE login start.
- api/spotify/callback.js: exchanges the authorization code and stores tokens in Upstash.
- api/spotify/now-playing.js: public endpoint returning only current track metadata.
- admin.html: private setup screen for the owner to authorize Spotify.

VERCEL ENVIRONMENT VARIABLES (Production and Preview)
SPOTIFY_CLIENT_ID = your Spotify app Client ID
APP_URL = https://deniac-blog-radio.vercel.app
SPOTIFY_REDIRECT_URI = https://deniac-blog-radio.vercel.app/api/spotify/callback
SPOTIFY_SETUP_PASSWORD = create a long, unique password and keep it private

Do not create or share a Spotify Client Secret. This implementation uses Authorization Code with PKCE.
Do not copy Redis tokens into code. The Upstash integration provides KV_REST_API_URL and KV_REST_API_TOKEN.

SPOTIFY DEVELOPER DASHBOARD
Register this exact Redirect URI:
https://deniac-blog-radio.vercel.app/api/spotify/callback

After the files are committed to GitHub and Vercel redeploys, open:
https://deniac-blog-radio.vercel.app/admin.html
Enter the SPOTIFY_SETUP_PASSWORD and authorize your own Spotify account.

The public current-playing endpoint is:
https://deniac-blog-radio.vercel.app/api/spotify/now-playing

The existing GitHub Pages player still needs to be updated to call this endpoint. Do not replace the live WordPress iframe until the new endpoint has been tested.
