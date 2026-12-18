# Feynman Lens

## Inspiration

Students can reread a page and recognize every word while still struggling to explain the idea without looking. I wanted to make that gap easier to notice and more encouraging to work through.

Feynman Lens is inspired by the Feynman technique: try to explain an idea simply, notice where the explanation gets fuzzy, then revisit those parts. The app asks learners to try first, so its feedback can respond to what they actually understand instead of giving them another explanation to passively read.

## What it does

Learners choose a topic or a YouTube lesson and explain the concept in their own words. The AI assesses the explanation against a weighted rubric, identifies what the learner got right, and gives specific, gentle corrections for important gaps or misconceptions. It then provides a clearer explanation and a short quiz to help the learner check their understanding.

For YouTube lessons, Feynman Lens uses captions to create an explanation, key points, and a short sequence of visual slides shaped around the video. A globe highlights places when geography helps explain the topic. Learners can save sessions in their browser and return to them later.

## How we built it

I built Feynman Lens as a solo developer, using Rust and Laravel for Rust on the server, and React, TypeScript, Inertia, and Tailwind for the interface. The app sends assessment and lesson requests to Google Gemini through its OpenAI-compatible endpoint, with OpenRouter free models as a fallback. The AI returns structured data for the rubric, feedback, corrections, slides, and quiz, which the interface presents as a study workflow rather than a chat transcript.

Saved sessions currently use the browser's local storage, so they stay on that device and are not synced across accounts. Learners' answers, notes, or video transcripts are sent to the configured AI provider when they request feedback or a lesson.

## Challenges we ran into

Making the AI dependable was a major challenge. Free models can be slow, return empty or cut-off responses, or fail to follow the requested structure. I refined the prompts and response handling, validated generated quiz questions, and added clear failure states so a provider problem does not erase the learner's answer or masquerade as a result.

The YouTube feature brought a different challenge: a long transcript can contain many details without making the video's premise, goal, or most important ideas obvious. Early slide structures also felt too fixed. I changed the lesson prompt to consider the video's full arc, choose a variable sequence of slides, and keep the words on each slide short enough for the visuals.

## Accomplishments I'm proud of

- The main learning loop connects a learner's own explanation to specific feedback, a correction, and a quiz.
- The AI can acknowledge partial understanding and explain how to improve without treating the score as a judgment of the learner.
- YouTube lessons can become structured explanations and visual slides, with geography included when it is relevant.
- Provider failures are reported honestly, and the learner's answer remains available to retry.
- The interface supports returning to saved sessions without requiring an account.

## What we learned

I learned that integrating AI well is about more than getting a response from a model. The result needs a useful structure, specific feedback, and a next step the learner can act on. The app also needs to handle missing, invalid, or incomplete responses clearly instead of filling the gaps with pretend output.

I also learned to design around the source material. A video explanation should reflect the video's main idea and progression, while its animation needs short copy that fits the visual. Finally, free-model limits make careful development important: local checks and small, deliberate provider tests help avoid wasting requests.

## What's next for Feynman Lens

Next, I want to improve how the app handles long and uneven transcripts, continue making AI feedback more dependable, and add accessibility options for different reading and learning needs. I also want to give learners clearer information about what gets sent to the AI provider and how their browser-saved sessions can be removed.

If learners need to continue across devices, I can explore optional accounts and cloud-saved sessions. For now, keeping sessions local makes the app simpler to try and demo.
