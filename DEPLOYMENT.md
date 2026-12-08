# Deploy PACMAN-NOST with Vercel

## Hosting layout

- **Vercel:** static game UI, built into `dist/` by `npm run build`.
- **Solo Survival:** runs locally in the browser after the page loads. It makes no game-server join or streaming request, so Render cold starts cannot block solo play. `/?mode=solo` selects it directly.
- **Persistent Node service:** `npm start`, serving the authoritative room simulation, HTTP inputs, and SSE streams. `render.yaml` supplies a Render Blueprint. A single Railway service or VPS can run the same command instead.

The existing 60 Hz simulation and rooms live in one process. Do not deploy `server.js` as a Vercel Function or scale the game service to multiple instances: players could land in different room states. Vercel Functions have bounded execution lifetimes; streaming connections also need reconnect and shared-state handling. See [Vercel realtime guidance](https://vercel.com/i/websocket-vs-server-sent-events).

## 1. Deploy the game service

1. In Render, create a **Blueprint** from `luffycode2201/PACMAN-NOST`, branch `main`, using `render.yaml`.
2. Review the instance plan before creating the service. The Blueprint selects **Starter**, a paid always-on instance. This repository does not purchase or provision anything by itself. Free instances sleep and are unsuitable for a live match service; see [Render free service limitations](https://render.com/docs/free).
3. Set `ALLOWED_ORIGINS` to your exact intended frontend origin, such as `https://your-project.vercel.app`. Multiple production/custom/preview origins can be separated by commas. Do not include paths or trailing slashes. Update this value if Vercel assigns a different hostname.
4. Keep exactly **one instance**. The Blueprint uses Node 22, `npm ci --omit=dev`, `npm start`, and `/api/health`. The provider sets `PORT`; the server listens on `0.0.0.0`.
5. Copy the assigned HTTPS service origin. Open `https://<game-service-host>/api/health` and confirm `{"ok":true,...}`.

The API allows cross-origin browser calls only from `ALLOWED_ORIGINS`. Requests from the game server’s own hostname remain supported for local/LAN play. CORS preflight requests and SSE responses use the same rules. Health checks without a browser Origin header remain available.

## 2. Deploy the frontend on Vercel

1. Import `luffycode2201/PACMAN-NOST`, production branch `main`.
2. Use the repository root and Framework Preset **Other**. `vercel.json` sets:
   - Build command: `npm run build`
   - Output directory: `dist`
   - Node version: `22.x` from `package.json`
3. Add `GAME_SERVER_URL` in Vercel Environment Variables for **Production** (and Preview if needed), using the HTTPS origin from step 1. Example shape: `https://your-game-service.onrender.com`. No `/api`, path, credentials, query, or trailing route.
4. Deploy. The build emits a public `config.js` containing only the game-server origin. It never copies environment files, server code, tests, or credentials into `dist/`.
5. Confirm the Vercel production hostname matches `ALLOWED_ORIGINS` on the game service. Add your custom domain there too if used.

`GAME_SERVER_URL` is public connection configuration, not a secret. **A Vercel production build intentionally fails when it is missing or invalid**, so a broken same-origin API is not silently published. Changing it requires redeploying the frontend. CORS changes require restarting/redeploying the game service.

API input, SSE streams, and leave beacons connect directly to the game-service HTTPS origin. Vercel does not proxy or hold these streaming connections. Invite links continue to use the Vercel frontend URL.

## 3. Verify before sharing

1. Open the Vercel URL in two browsers/devices.
2. Choose Crown Clash and use the same room code. The lobby should wait until two players join.
3. Move both players, claim the crown, and confirm scores and laser warnings agree.
4. Check a solo run, avatar upload, and collected power activation.
5. Check the browser network panel: `/api/join`, `/api/move`, and `/api/events` must target the game-service hostname. The event stream should stay open and receive state updates.

If the API returns 403, correct `ALLOWED_ORIGINS`. If it returns 404 or HTML, check the service URL and deployment. A connection error means the service is unreachable or CORS is blocking the frontend. Refresh and rejoin after a server deploy/restart: rooms currently reset on restart.

The frontend begins an optional health warm-up as soon as the page opens. Joining sends its own request immediately, without waiting for that probe, and tolerates startup delays for up to roughly 95 seconds. Each retry reuses an idempotency key to prevent duplicate player slots. Cancel stops the request, and the game opens only after receiving its first live snapshot. Slots that never connect expire after 30 seconds. This handles sleeping free-tier instances, but it does not eliminate the provider’s cold start: an always-on service is needed for consistently fast first joins. Gameplay uses immediate local movement prediction with server reconciliation; protocol 2 streams omit unchanged maps and avatars to reduce traffic. Legacy streams remain supported during deployment.

## Local development and checks

`npm start` serves the UI and API together on `http://localhost:3000`; no environment variables are needed. Local `/config.js` defaults to a same-origin API. If testing separate origins, set `GAME_SERVER_URL` on the frontend-serving process and `ALLOWED_ORIGINS` on the game process. `.env.example` documents the variables; the app does not automatically load `.env` files.

```sh
npm test
npm run build
```

For a production build smoke test, set `VERCEL=1` and `GAME_SERVER_URL` to a valid HTTPS game-server origin before running the build. `dist/` is generated and ignored by Git.

## Current MVP limits

Only one game-server instance is supported. Rooms are in memory and reset on process restart or deploy. Profiles and rewards remain browser-local. The server is not yet load-tested for a public launch and has no accounts, durable match history, or payment processing. Horizontal scaling requires a shared authoritative room architecture rather than simply adding replicas.
