<p align="center">
  <img
    src="public/banner.png"
    alt="Feynman Lens banner: Richard Feynman beside the tagline 'explain effectively', surrounded by physics equations, notes, and his lectures."
    width="100%"
  >
</p>

<h1 align="center">Feynman Lens</h1>

<p align="center">
  <strong>Explain it in your own words. See what you missed. Prove it with a short quiz.</strong>
  <br />
  A calm, editor-grade study tool built for Ryze Hacks 2026 — AI in Education.
  <br />
  <a href="#about">About</a>
  ·
  <a href="https://feynman-lens-web.onrender.com">Demo</a>
  ·
  <a href="#documentation">Documentation</a>
  ·
  <a href="#contributing-and-developing">Contributing</a>
  ·
  <a href="#roadmap-and-status">Roadmap</a>
</p>

## About

Feynman Lens helps students check whether they actually understand a concept. You
write an explanation in your own words; the app shows what you got right, points
out missing or wrong ideas, gives a clearer explanation, and asks short questions
to help you remember. YouTube lessons add an AI-generated explanation and an
optional quiz.

The product is a learning and feedback tool, not an AI that is always right. The
demo makes the learning loop visible: explanation → specific feedback → correction
→ quiz.

Under the hood, the backend is Rust with
[Laravel for Rust](https://laravel.com/rust/docs), the frontend is React 19,
TypeScript, Tailwind CSS 4, and Inertia v3 with Vite, caching and rate limits use
PostgreSQL on Neon, and AI assessment uses Google Gemini as the primary provider
with [OpenRouter](https://openrouter.ai) free models as fallback. Saved sessions
live in the learner's browser rather than in an account.

## Demo

Try the live demo at **https://feynman-lens-web.onrender.com**. The free Render
service sleeps after 15 minutes without traffic, so the first request after a
pause can take about a minute.

To run it locally:

```sh
cargo run -- migrate
npm run build
cargo run
```

During development, `npm run dev` runs the Rust server, the queue worker, and
Vite together.

AI assessment uses Google Gemini as the primary provider, with OpenRouter as a
free-model fallback. Set either or both keys in `.env`:

```dotenv
GOOGLE_API_KEY=your-google-ai-studio-key
GOOGLE_MODEL=gemini-3.1-flash-lite
GOOGLE_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai

LLM_API_KEY=your-openrouter-key
LLM_BASE_URL=https://openrouter.ai/api/v1
LLM_MODEL=openai/gpt-oss-120b
```

Keep the key on the server and never put it in frontend code or a `VITE_` variable.
If the key is missing or the provider fails, the app reports that assessment is
unavailable and does not generate a score or quiz. Your answer stays on the page.

## Documentation

- [Deployment](DEPLOYMENT.md) — Render + Neon setup, environment variables, health checks, and launch checks.
- [Project instructions](AGENTS.md) — layout, commands, and conventions for working in this repository.
- [Ryze Hacks 2026 brief](RYZE_HACKS_2026.md) — theme, judging criteria, and submission notes.
- [Original idea](RYZE_IDEA_FEYNMAN.md) — product decisions, architecture sketch, and UX principles.
- [Laravel for Rust docs](https://laravel.com/rust/docs) — framework reference for the installed version.

## Contributing and Developing

Start with [AGENTS.md](AGENTS.md) for the project layout and conventions. The
usual checks are:

```sh
cargo test
cargo clippy --all-targets
cargo fmt
npm run types:check
npm run check
```

Handlers stay resource-oriented, models keep their factory and policy alongside
the model, and tests focus on app behavior rather than framework internals. See
[DEPLOYMENT.md](DEPLOYMENT.md) before changing anything that affects production.

## Roadmap and Status

Feynman Lens is a working hackathon demo. The core learning loop is complete;
accounts and richer grounding formats are deliberately out of scope for the
demo.

|  #  | Step                                                | Status |
| :-: | --------------------------------------------------- | :----: |
|  1  | Explain a concept in your own words                 |   ✅   |
|  2  | AI feedback tied to what the learner actually wrote |   ✅   |
|  3  | Short quiz generated from the explanation           |   ✅   |
|  4  | YouTube lessons with transcript-based explanations  |   ✅   |
|  5  | Saved sessions, gap cards, and review view          |   ✅   |
|  6  | Calm editor-grade UI with light and dark themes     |   ✅   |
|  7  | Understandable AI success and failure states        |   ✅   |
|  8  | User accounts and cross-device sync                 |   ❌   |
|  9  | PDF / audio grounding                               |   ❌   |
| 10  | Teacher or class mode                               |   ❌   |

#### Teach-back and feedback

The learner's text stays the hero. Feedback is tied to a rubric and quotes the
learner's own words where possible, so the next useful action is specific rather
than a generic summary. When the AI request fails, the answer is preserved and
the error explains the next step in plain language.

#### Quizzes and YouTube lessons

Every assessment can produce a short quiz. YouTube lessons use video captions
to generate a written explanation, visual slides, and an optional quiz. A
learner can also teach the video back and get feedback on that explanation.

#### Saved sessions and review

Sessions and gap cards are stored in browser local storage with a simple review
view. No login is required, and nothing syncs between devices.

#### Design

The interface borrows from code editors rather than card stacks: monospace
details, a quiet gutter, one visible "aha" per correction, keyboard-first
actions, and the same layout in light and dark themes.

#### Out of scope

Accounts, teacher/class modes, social features, gamification, and file or audio
grounding are stretch ideas only. The demo is built around one reliable
end-to-end path with no manual setup beyond the server-side AI key.

## Privacy and Data

> [!NOTE]
>
> Saved explanations, sessions, and theme preferences are stored locally in your
> browser. Deleting them in the app or clearing site data removes them. There is
> no account or server-side learner database.

> [!WARNING]
>
> Written answers and YouTube transcripts are sent to the configured AI
> provider to produce feedback, lessons, and quizzes. Before public use with a
> student audience — including minors — review that provider's data practices
> and explain this in your own privacy notice.

## License

Feynman Lens is open-sourced software licensed under the [MIT license](LICENSE.md).
