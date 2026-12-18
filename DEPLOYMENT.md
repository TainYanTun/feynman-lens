# Feynman Lens Deployment Checklist

The repository includes a free-demo setup for Render and Neon. It builds the frontend and Rust server into one container and uses Neon for PostgreSQL-backed caching and rate limits.

## Free demo: Render + Neon

1. Create a Neon free project and copy its pooled PostgreSQL connection string. Keep `sslmode=require` in the connection string.
2. Push this repository to GitHub and connect it to Render. Select **Blueprint** so Render reads `render.yaml` and builds the included `Dockerfile`.
3. When Render prompts for unsynced variables, set:
   - `APP_URL` to the service URL, such as `https://feynman-lens.onrender.com`.
   - `APP_KEY` to a unique key from `cargo run -- key:generate --show`.
   - `DATABASE_URL` to Neon's pooled connection string (hostname contains `-pooler`).
   - `DATABASE_URL_UNPOOLED` to Neon's direct connection string for migrations.
   - `GOOGLE_API_KEY` to the Google AI Studio (Gemini) key.
   - `LLM_API_KEY` to the OpenRouter key used as a fallback.
4. Wait for the first deploy and check `/up`.

The container runs database migrations with the direct URL before starting the server, including after Render wakes it from sleep. The app itself uses the pooled URL. Migrations are safe to rerun for this single-instance demo. It listens on `0.0.0.0:10000`, matching Render's default web-service port. The Render free service sleeps after 15 minutes without traffic and may take about a minute to wake. Render's free Postgres expires after 30 days, so this setup uses Neon instead. Neon currently includes 1 GB of storage and 100 compute-hours per month on its free plan. Those limits and Render's free-tier behavior can change.

The app does not currently trust forwarded proxy headers. This avoids letting a caller spoof their IP to bypass per-IP throttles. The trade-off is that requests can share the platform proxy's apparent IP for per-IP limits. If you deploy elsewhere, configure exact trusted proxy networks only after checking that platform's proxy chain; do not use a wildcard trust setting.

These free tiers are for a demo, not a production availability guarantee. Google Gemini's and OpenRouter's own model availability and limits are separate from hosting.

## Other Rust hosts

The same Docker image can run on another host that supports containers. Set `APP_BASE_PATH=/app`, `SERVER_HOST=0.0.0.0`, `SERVER_PORT` to the host's assigned port, and provide the production environment variables below. If that host uses a different proxy arrangement, configure trusted proxy addresses for that platform before relying on per-IP throttles.

## Build and start

From the repository root:

```sh
npm ci
npm run build
cargo build --release
```

Run migrations as a deployment/release step, then start the binary from the repository root so it can find `public/`, `resources/`, and the Vite manifest:

```sh
./target/release/my-rust-app migrate
./target/release/my-rust-app
```

Set `SERVER_HOST=0.0.0.0` in a container and use the host-provided port through `SERVER_PORT`. The app exposes `/up` for a health check. Serve it behind HTTPS at the public edge. Keep the process under the host's restart manager.

## Required production settings

Set secrets in the host's secret manager or private environment, never in the repository:

```dotenv
APP_ENV=production
APP_DEBUG=false
APP_KEY=<unique-generated-production-key>
APP_URL=https://your-public-host
DATABASE_URL=<private-postgresql-connection-string>
GOOGLE_API_KEY=<google-ai-studio-key>
GOOGLE_MODEL=gemini-3.1-flash-lite
GOOGLE_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
LLM_API_KEY=<openrouter-fallback-key>
LLM_BASE_URL=https://openrouter.ai/api/v1
LLM_MODEL=openai/gpt-oss-120b
```

- Use a unique production `APP_KEY`; do not reuse a local or shared key.
- `APP_DEBUG=false` prevents stack traces and request details from being shown to visitors.
- Use PostgreSQL reachable only by the app. Run migrations before starting a new release.
- The default cache store is database-backed and rate limits depend on it. Keep the cache store shared between instances (database or Redis), not process memory.
- The app currently has no user login. Saved sessions and answers live in each learner's browser and do not sync between devices.
- Explain before public use that teach-back answers/notes are sent to the configured AI provider, and YouTube transcripts are sent there to create lessons or quizzes. Review the provider's data practices for a student audience, including minors.

## Traffic and abuse controls

- CORS permits `APP_URL` by default. Set `CORS_ALLOWED_ORIGINS` to a comma-separated list only if a separate frontend origin must call the API.
- AI routes have per-IP per-minute and per-day limits plus a shared cap of 100 AI requests per day. These limits are stored in the default cache. Increase them only after setting provider-side usage limits and monitoring.
- If the host sits behind a load balancer or CDN, configure trusted proxy addresses in `src/app.rs` for that host. Correct client IP resolution matters for the per-IP limits; do not trust arbitrary forwarded headers.
- Keep the API key out of all `VITE_` variables and frontend bundles.

## Before announcing the app

- Check `/up`, the production build, AI assessment, YouTube explanation, quiz generation, and their failure messages using a deliberately small number of provider requests.
- Confirm the deployed `APP_URL` matches the public HTTPS origin and CORS configuration.
- Confirm the production logs are accessible, redact secrets, and do not log learner input.
- Confirm database backups, uptime alerts, and provider usage alerts/limits are enabled.
- Provide a privacy/contact page and state that browser-local sessions can be removed by deleting them in the app or clearing site data.

