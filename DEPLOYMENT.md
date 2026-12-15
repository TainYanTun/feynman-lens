# Feynman Lens Deployment Checklist

This app can run on a Rust host with PostgreSQL. No hosting provider or deployment manifest is selected yet, so these steps are provider-neutral.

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
LLM_API_KEY=<server-side-provider-key>
LLM_BASE_URL=https://openrouter.ai/api/v1
LLM_MODEL=openrouter/free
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

