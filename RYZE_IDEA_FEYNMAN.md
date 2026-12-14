# Idea: Feynman (Ryze Hacks 2026)

## One-line pitch
An AI study companion that makes students **teach a concept back in their own words**, then pinpoints misconceptions and fixes them with a simple explanation, an analogy, and a quick re-check.

## Hackathon fit
- **Suggested theme:** AI in Education (can blend with Accessible Education via read-aloud / reading-level / translation features)
- **Target users:** Students aged 13–22 studying concept-heavy subjects (biology, CS, history, economics, etc.)

## Problem
Students confuse recognition ("this looks familiar") with real understanding. They reread/highlight notes and feel ready, then blank on exams. The Feynman technique works, but students often don't know how to spot their own gaps.

## Core loop
1. **Pick a concept** — enter a topic or paste class notes.
2. **Teach it back** — student explains the concept in their own words (text; voice optional).
3. **Gap check** — AI flags what’s right, what’s missing, and what’s misunderstood (with quotes from the student’s explanation).
4. **Simple teach-back** — plain-language correction + an analogy + why the original version breaks.
5. **Prove it** — 2–3 targeted questions focused on the detected gaps.
6. **Lock it in** — save a “gap card” and schedule a quick revisit (spaced repetition).

## MVP (8-day scope)
- Topic input (optionally paste notes for grounded feedback).
- “Teach it back” text input (voice optional).
- Feedback report (hero screen):
  - Understanding score (e.g., 0–100) with a clear label.
  - “What you got right” bullets.
  - “Gaps & misconceptions” (quoted, specific, tagged).
  - “Simple version” explanation + analogy (+ read-aloud optional).
- Targeted 3-question quick check (generated from detected gaps) with instant feedback.
- Saved gap cards + basic session history/progress.

**Cut from MVP:** complex auth, social features, heavy gamification.

## Stretch features
- Voice input (STT) and read-aloud (TTS).
- Accessibility modes: dyslexia-friendly view, reading-level toggle, translation, high-contrast.
- “Confusion map” per subject (solid vs. shaky concepts).
- Source-grounded grading against pasted notes/textbook excerpts.
- Spaced-repetition “review due today” flow.
- Classroom mode (teacher-shared topic lists).

## UX summary
**Flow:** `open buffer → mark it → diagnose → fix → run checks → checkpoint` (an editor workspace, not a chat UI).

1. **Home:** a command line to open a concept (`open osmosis`), optional context, recent buffers.
2. **Teach it back:** the explanation is a buffer — gutter, line numbers, outline panel, status bar, `run check ⌘↵`.
3. **Diagnosis (hero):** the student's own sentence is marked inline; a problems panel lists each gap; a suggested rewrite patch shows the fix + analogy; passing points appear as `kept it right`.
4. **Checks:** a test run of 3 gap-based questions with pass/fail per question.
5. **Checkpoint & history:** the session is saved as a checkpoint; history is a file list plus a `sessions.log` tail.

**UX principles:** the user's text stays the hero, one visible "aha" (the marked line), editor-grade density instead of card stacks, keyboard-first (`⌘↵`), and everything works in light and dark.

## Why it can score well
| Criterion | Why it fits |
|---|---|
| Innovation & Creativity (20) | Evaluates the student’s *own explanation* and targets misconceptions (not just a summarizer/flashcard generator). |
| Impact & Relevance (25) | Addresses a universal student problem (false confidence before exams) across subjects/ages. |
| Technical Execution (25) | Clear end-to-end loop that can be made reliable with structured AI outputs (JSON schema). |
| Design & UX (15) | An editor-style workspace that makes the gap literal: the student’s own line is marked, fixed in a patch, then re-tested. Light/dark, read-aloud. |
| Presentation & Demo (15) | Strong 60–90s story: wrong explanation → gap caught → corrected → quiz passed → card saved. |

## Demo script (3 min)
1. Open the `osmosis` buffer and explain it in one wrong sentence.
2. Hit `run check`; the flawed sentence is marked in red and a problem appears in the panel.
3. Open the fix: one-sentence correction + analogy, shown as a suggested rewrite.
4. Answer the 3 checks; each flips to pass/fail.
5. Show the checkpoint and the history file list updating.

## Technical shape (buildable)
- **Frontend:** Web app (React/Next/Vue or similar) with a step-based flow.
- **Backend:** Small API (Node/Python/Rust-axum) for LLM calls and storage.
- **AI:** LLM prompt returning structured JSON (`score`, `strengths`, `gaps[{quote, misconception, correction, analogy}]`, `quiz[]`); ground on pasted notes when provided.
- **Storage:** SQLite/Postgres/Supabase/Firebase (or localStorage for MVP).
- **Voice (optional):** Browser Web Speech API for STT/TTS.

## Risks & mitigations
- **AI hallucination/wrong feedback** → structured JSON schema, ground on pasted notes, keep claims specific.
- **Feels like “just a chatbot”** → use a structured feedback screen + gap cards + progress, not a chat wall.
- **Too broad** → lock MVP to one complete loop.
- **Voice flaky** → text-first; voice as enhancement.

## MVP lock (in / out)
**In (must ship):**
- Topic input + optional “paste my notes” (grounding).
- Teach-back text input.
- AI feedback screen: score, what’s right, 1–3 quoted gaps/misconceptions, simple fix + analogy.
- 3 targeted gap-based questions with instant feedback.
- Save a “gap card” per session + simple history/progress view.

**Out (stretch only):** auth/accounts, social, gamification, class/teacher mode, server-side video, fancy analytics.

**Rule:** the demo must work end-to-end for one topic with no manual steps.

## Key decisions (to confirm)
1. **Platform:** Web app (recommended for fastest demo/judging) vs mobile.
2. **Stack:**
   - *Fastest:* Next.js/React + small Node API (or serverless) + SQLite/Supabase.
   - *Rust-flavored:* Rust `axum` API + React/Vite frontend + SQLite/Postgres.
3. **LLM provider:** OpenAI / Gemini / Anthropic (any is fine) — use a strict JSON schema response.
4. **Grounding scope:** MVP = paste text; stretch = upload PDF/audio.

## Architecture & endpoints
- **Frontend pages:** Home/Practice → TeachBack → Feedback → QuickCheck → Cards/Progress.
- **Backend endpoints:**
  - `POST /api/analyze` — input `{topic, notes?, explanation}` → returns structured feedback JSON.
  - `POST /api/quiz` — input `{topic, gaps}` (or reuse analyze output) → returns 3 questions (can be combined into one call).
  - `GET/POST /api/cards` & `GET /api/sessions` — persist/review (localStorage is acceptable for MVP).
- **AI call:** one structured call returning score, strengths, gaps, and quiz. Grounding rule: “judge against the provided notes when present; be specific; quote the student.”

### LLM response schema (example)
```json
{
  "score": 62,
  "summary": "You've got the basics, but a key direction is flipped.",
  "strengths": ["Water moves through a membrane", "You identified balancing concentrations"],
  "gaps": [
    {
      "quote": "water moves from low to high concentration",
      "type": "misconception",
      "correction": "Water moves from higher water potential (lower solute) to lower water potential (higher solute).",
      "analogy": "Like a crowd spreading into an emptier room through a doorway."
    }
  ],
  "quiz": [
    {
      "type": "mcq",
      "question": "Which way does water move during osmosis?",
      "options": ["Toward higher solute concentration", "Toward lower solute concentration", "It does not move"],
      "answer": 0,
      "explanation": "Water moves toward the side with more dissolved solute to balance concentrations."
    }
  ]
}
```

## UX build order (always demoable)
1. TeachBack screen (input) + mock response.
2. Feedback screen (the hero) — polish this.
3. Wire real `/analyze` LLM call.
4. QuickCheck (3 questions, instant feedback).
5. Save card + Progress view.
6. Polish/accessibility (read-aloud, reading-level, mobile layout).

## 8-day build plan
- **Day 1:** Lock scope + repo + editor shell (sidebar, buffer, status bar) + TeachBack screen.
- **Day 2:** Feedback screen with mocked JSON (nail the UX).
- **Day 3:** Backend `/analyze` + real LLM structured output + grounding.
- **Day 4:** QuickCheck flow + scoring/end state.
- **Day 5:** Save cards/sessions + Progress view.
- **Day 6:** Harden (error states, loading, prompt tuning, edge cases).
- **Day 7:** Accessibility polish + deploy + mobile test.
- **Day 8:** Demo video (show live flow in first 15s) + Devpost write-up.

## Related idea note (video explainer pivot)
A related idea: “AI generates explainer videos for any topic (e.g., LLM-generated Remotion code rendered to MP4)”. 
- **Pros:** flashy demo.
- **Cons:** fragile (LLM-generated code may not render), heavy server rendering (Node/Chrome/ffmpeg), generic impact.
- **Safer pivot:** use a template-driven in-browser animation/player with LLM-produced structured JSON (scenes/text/timings) instead of raw generated code + server MP4 rendering.
- **Best hybrid with Feynman:** topic/lecture → short visual micro-lesson + Feynman teach-back check (wow + real learning impact).

## Visual design & UI (editor-inspired)

**Base language:** a code editor, not a SaaS dashboard — Zed's density and restraint. The student's explanation is a buffer; misconceptions are diagnostics; the fix is a suggested patch; the quiz is a test run.

### Why this direction
- The Feynman technique *is* debugging your own explanation. An editor makes that metaphor literal.
- Inline marks + a problems panel give the demo a visible, memorable "aha": the sentence you wrote turns red and the fix appears beside it.
- Mono type and a gutter make the product feel precise and unlike the generic AI tutor card-stack.

### Typography
- **Everything structural is monospace:** JetBrains Mono for the buffer, diagnostics, labels, ASCII, status bars, and file names.
- **Chrome/body copy:** the native system sans stack (SF Pro / Segoe UI / Roboto), so the app feels like a desktop editor.
- Type scale is small and confident: 10–13px UI, 14px buffer, 26–32px for the single hero line on Home.

### Palette (One Dark / One Light, two themes)
| Role | Light | Dark |
|---|---|---|
| Canvas | `#fafafa` | `#21252b` |
| Panel (sidebar, status bar) | `#f1f1f1` | `#1b1f24` |
| Editor buffer | `#ffffff` | `#282c34` |
| Border | `#e2e2e2` | `#343a44` |
| Text primary | `#1c1f26` | `#e8ebf0` |
| Text secondary | `#383a42` | `#b3bac6` |
| Muted | `#6b6f7a` | `#8b929e` |
| Action (blue) | `#2f6eed` | `#61afef` |
| Misconception (red) | `#d6424b` | `#e06c75` |
| Fix / pass (green) | `#3c8b3e` | `#98c379` |
| Warning (yellow) | `#a97316` | `#e5c07b` |

### Surfaces, shape, motion
- 1px borders, 4–6px radii, no shadows, no gradients, no glow. Flat panels like an editor.
- A left file-tree sidebar (practice / history / recent buffers) and a 40px title bar with breadcrumb and mode.
- A bottom status bar on every working screen: word count, encoding, problems count, score.
- Motion is minimal and functional: a 180ms fade-rise between steps and a 450ms marker sweep when a flawed line is highlighted.
- Light/dark is a real toggle in the title bar, defaults to system preference, persists to `localStorage`, and is applied before first paint (no flash).

### Brand mark: an ASCII Feynman diagram
The mark is a literal Feynman diagram — an electron and positron annihilating into a photon — because the product is named after the diagrams, not just the man.

```text
 e- ──╮
      ●── γ
 e+ ──╯
```

A larger version with the caption `explain → collide → simplify` anchors the Home screen. It is rendered with real box-drawing characters in the app's mono font.

### How the design maps to screens
- **Home:** a command line (`~/feynman $ open osmosis`) instead of a form; topic suggestions as dim chips; the diagram and a three-step legend below; recent buffers collapsed like a file tree.
- **Teach-back:** a real buffer — tab, gutter with line numbers, borderless mono textarea, outline panel, and a status bar with `run check ⌘↵`.
- **Feedback:** the student's own lines, read-only, with the flawed sentence marked in red; a problems panel on the right (one diagnostic per gap); a `+ suggested rewrite` patch block; `kept it right` as passing checks.
- **Quick check:** a test run (`osmosis.test`, `test 1/3`) with a/b/c/d rows that flip to `✓`/`✕`, a pass/fail comment line, and next/finish in the status bar.
- **Saved:** a checkpoint summary (understanding, checks passed, gaps caught, saved misconception) with "open history" / "new buffer".
- **History:** an editor-style file list (`saved/`, `sessions.log`) instead of a dashboard; `sessions.log` renders as a `tail` of sessions with mono bar sparklines.

## Suggested name options
Feynman, TeachBack, GapMap, ExplainItBack, GotIt?
