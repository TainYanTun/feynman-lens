# Feynman Lens

**Understand it by explaining it.** Feynman Lens is an AI-powered study app that helps learners explain a concept in their own words, find gaps in their understanding, and practise what they missed.

Built as a solo project for **Ryze Hacks 2026** under the **AI in Education** theme.

## The learning loop

1. **Choose a topic or YouTube lesson.** Add class notes when you want the assessment to use them as context.
2. **Explain the idea in your own words.** Start with what you understand; the app provides a weighted rubric to guide your explanation.
3. **Review helpful feedback.** See what you explained well, what is missing or mistaken, and a correction you can use to improve your understanding.
4. **Check what stuck.** Answer a short quiz with formats such as multiple choice, scenarios, ordering, or matching.

For YouTube lessons, Feynman Lens uses captions to identify the video's premise, goal, key ideas, and a short sequence of visual slides. It includes an interactive globe when geography helps explain the lesson. The video quiz is available from the lesson view.

## Built with

- **Server:** Rust, Laravel for Rust
- **Frontend:** React, TypeScript, Inertia, Tailwind CSS
- **AI:** OpenRouter through an OpenAI-compatible API
- **Video visuals:** Remotion Player
- **Saved sessions:** Browser local storage

## Run locally

### Requirements

- Rust toolchain compatible with the version in `Cargo.toml`
- Node.js `22.18+`, `24.11+`, or `26+`
- PostgreSQL
- OpenRouter API key for AI features

### Setup

```sh
cp .env.example .env
npm ci
```

Generate a local application key and copy it into `.env`:

```sh
cargo run -- key:generate --show
```

Set `APP_KEY`, `DATABASE_URL`, and the AI settings in `.env`:

```dotenv
APP_ENV=local
APP_DEBUG=true
APP_URL=http://localhost:8000
DATABASE_URL=postgres://postgres@127.0.0.1/laravel
LLM_API_KEY=your-openrouter-key
LLM_BASE_URL=https://openrouter.ai/api/v1
LLM_MODEL=openrouter/free
```

Keep `LLM_API_KEY` on the server. Do not place it in frontend code or in a `VITE_` variable. The default model is OpenRouter's free router; you can select another compatible model with `LLM_MODEL`.

Create the database named in `DATABASE_URL`, then migrate and build the frontend:

```sh
cargo run -- migrate
npm run build
cargo run
```

Open [http://localhost:8000](http://localhost:8000). During development, `npm run dev` starts the Rust server, queue worker, and Vite dev server together.

If `LLM_API_KEY` is missing or the provider fails, Feynman Lens reports that AI is unavailable and does not invent a score or quiz. Your submitted answer remains available to retry.

## Privacy and saved data

- Topic explanations and optional notes are sent to the configured AI provider when you request an assessment.
- YouTube captions are sent to the configured AI provider to create a lesson or quiz.
- Saved sessions stay in the current browser's local storage. They are not synced to an account or another device.
- The app currently has no login or user accounts.

## Development checks

```sh
cargo fmt --check
cargo clippy --all-targets
cargo test
npm run check
npm run types:check
npm run build
```

The test configuration disables the AI key so the test suite does not call OpenRouter. Feature tests require the configured test database.

## Deployment

For a free demo deployment, use the included Render Blueprint and a Neon PostgreSQL database. Render's free web service sleeps when idle, so the first visit after a quiet period can be slow; this is suitable for a hackathon demo, not an always-on production service. See [DEPLOYMENT.md](DEPLOYMENT.md) for setup steps and production settings.

## Project story

See [PROJECT_STORY.md](PROJECT_STORY.md) for the inspiration, implementation, challenges, lessons learned, and next steps.

## Hackathon reference

The challenge details and judging criteria are summarized in [RYZE_HACKS_2026.md](RYZE_HACKS_2026.md).
