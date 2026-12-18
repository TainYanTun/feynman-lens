use laravel::http::client::{self, Backoff};
use laravel::prelude::*;
use laravel::stream::TryStreamExt;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::config::services::Llm;

const MAX_YOUTUBE_TRANSCRIPT_CHARS: usize = 12_000;
const MAX_CAPTION_RESPONSE_BYTES: usize = 2 * 1024 * 1024;

/// Free OpenRouter models are frequently rate-limited upstream. Try a small set of
/// verified models rather than pinning one that may be unavailable right now.
const FREE_MODEL_FALLBACKS: &[&str] = &[
    "openai/gpt-oss-120b",
    "google/gemma-4-31b-it:free",
    "nvidia/nemotron-3-ultra-550b-a55b:free",
];

struct LlmProvider {
    base_url: String,
    api_key: String,
    model: String,
}

fn candidate_providers(config: &Llm) -> Vec<LlmProvider> {
    let mut providers = Vec::new();

    if let Some(key) = config.google_key() {
        providers.push(LlmProvider {
            base_url: config.google_base_url.clone(),
            api_key: key.to_owned(),
            model: config.google_model.clone(),
        });
    }

    if config.openrouter_configured() {
        let key = config.api_key.as_deref().unwrap_or_default().to_owned();
        let mut models = vec![config.model.clone()];
        for model in FREE_MODEL_FALLBACKS {
            if !models.iter().any(|candidate| candidate == model) {
                models.push((*model).to_owned());
            }
        }
        for model in models {
            providers.push(LlmProvider {
                base_url: config.base_url.clone(),
                api_key: key.clone(),
                model,
            });
        }
    }

    providers
}

async fn chat_completion(config: &Llm, request_body: &mut serde_json::Value) -> laravel::Result<ChatCompletion> {
    let mut last_error = laravel::Error::msg("no language model available");

    for provider in candidate_providers(config) {
        let model = provider.model;
        request_body["model"] = json!(model);
        let response = match client::post(format!("{}/chat/completions", provider.base_url.trim_end_matches('/')))
            .token(&provider.api_key)
            .accept_json()
            .timeout(70.seconds())
            .json(request_body.clone())
            .await
        {
            Ok(response) => response,
            Err(error) => {
                last_error = laravel::Error::msg(format!("language model request failed: {error}"));
                continue;
            }
        };
        if response.client_error() || response.server_error() {
            last_error = laravel::Error::msg(format!(
                "the language model returned {} (model={model})",
                response.status()
            ));
            continue;
        }

        let completion: ChatCompletion = match response.json() {
            Ok(completion) => completion,
            Err(error) => {
                last_error = laravel::Error::msg(format!("invalid language model response: {error}"));
                continue;
            }
        };
        let Some(choice) = completion.choices.first() else {
            last_error = laravel::Error::msg(format!("the language model returned no choices (model={model})"));
            continue;
        };
        if choice.finish_reason.as_deref() == Some("length") {
            last_error = laravel::Error::msg(format!(
                "the language model returned incomplete output at its token limit (model={model})"
            ));
            continue;
        }
        if choice
            .message
            .content
            .as_deref()
            .is_none_or(|content| content.trim().is_empty())
        {
            last_error = laravel::Error::msg(format!("the language model returned empty content (model={model})"));
            continue;
        }
        return Ok(completion);
    }

    Err(last_error)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Analysis {
    pub score: u8,
    pub rubric: Vec<RubricScore>,
    pub summary: String,
    pub strengths: Vec<String>,
    pub gaps: Vec<Gap>,
    pub simple_version: String,
    pub analogy: String,
    pub quiz: Vec<QuizQuestion>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RubricScore {
    pub criterion: String,
    pub earned: u8,
    pub feedback: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Gap {
    pub quote: String,
    #[serde(rename = "type")]
    pub kind: GapKind,
    pub correction: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub analogy: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GapKind {
    Misconception,
    Missing,
    Vague,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuizQuestion {
    #[serde(rename = "type")]
    pub kind: QuizKind,
    pub question: String,
    #[serde(default)]
    pub scenario: Option<String>,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub answer: usize,
    #[serde(default)]
    pub items: Vec<String>,
    #[serde(default)]
    pub correct_order: Vec<usize>,
    #[serde(default)]
    pub pairs: Vec<QuizPair>,
    pub explanation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuizPair {
    pub left: String,
    pub right: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum QuizKind {
    #[default]
    Mcq,
    ScenarioMcq,
    Order,
    Match,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YoutubeExplanation {
    pub title: String,
    pub premise: String,
    pub goal: String,
    pub explanation: String,
    pub key_points: Vec<VideoKeyPoint>,
    pub slides: Vec<LessonSlide>,
    pub geography_note: String,
    pub places: Vec<VideoPlace>,
    pub quiz: Vec<QuizQuestion>,
    pub transcript: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoKeyPoint {
    pub title: String,
    pub detail: String,
    pub significance: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoPlace {
    pub name: String,
    pub latitude: f64,
    pub longitude: f64,
    pub significance: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LessonSlide {
    pub label: String,
    pub title: String,
    pub body: String,
    pub diagram: LessonDiagram,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LessonDiagram {
    pub kind: LessonDiagramKind,
    pub labels: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub relation: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub center: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LessonDiagramKind {
    Overview,
    CauseEffect,
    Parts,
    Comparison,
    Sequence,
    Equation,
    Highlight,
}

pub async fn analyze(
    topic: &str,
    notes: Option<&str>,
    explanation: &str,
    quiz_count: u8,
) -> laravel::Result<Option<Analysis>> {
    let app_config = laravel::config();
    let config = app_config.section::<Llm>();
    if !config.is_configured() {
        return Ok(None);
    }

    let quiz_format_guidance = match quiz_count {
        1..=3 => {
            "Keep this short quiz focused. Use the clearest format for each question; a direct or short scenario multiple-choice question is usually best."
        }
        4..=6 => {
            "Because this is a larger quiz, include at least one short scenario multiple-choice question and use ordering or matching when the topic has a meaningful sequence or clear concept pairs. Keep direct multiple choice where it fits best."
        }
        _ => {
            "Because this is a long quiz, use a useful mix of direct multiple choice, short scenario multiple choice, ordering, and matching. Include ordering and matching when the topic supports them; do not force formats that test nothing meaningful."
        }
    };
    let mut request_body = json!({
        "model": config.model,
        "temperature": 0.4,
        "max_completion_tokens": 5000,
        "response_format": { "type": "json_object" },
        "messages": [
            { "role": "system", "content": SYSTEM_PROMPT },
            {
                "role": "user",
                "content": format!(
                    "{}\n\nCreate exactly {quiz_count} quiz questions. {quiz_format_guidance}",
                    user_prompt(topic, notes, explanation)
                )
            },
        ],
    });
    let completion = chat_completion(config, &mut request_body).await?;
    let choice = completion.choices.first().expect("chat completion has a choice");
    let content = choice.message.content.as_deref().unwrap_or("");

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct ModelAnalysis {
        score: u8,
        rubric: Vec<RubricScore>,
        summary: String,
        strengths: Vec<String>,
        gaps: Vec<Gap>,
        simple_version: String,
        analogy: String,
        #[serde(default)]
        quiz: Vec<serde_json::Value>,
    }

    let response: ModelAnalysis =
        serde_json::from_str(content).map_err(|error| laravel::Error::msg(format!("invalid model output: {error}")))?;
    let mut quiz = response
        .quiz
        .into_iter()
        .filter_map(|question| serde_json::from_value::<QuizQuestion>(question).ok())
        .filter(is_valid_quiz_question)
        .collect::<Vec<_>>();
    quiz.truncate(quiz_count as usize);
    let mut analysis = Analysis {
        score: response.score,
        rubric: response.rubric,
        summary: response.summary,
        strengths: response.strengths,
        gaps: response.gaps,
        simple_version: response.simple_version,
        analogy: response.analogy,
        quiz,
    };
    analysis.rubric = normalize_rubric(analysis.rubric);
    analysis.score = analysis.rubric.iter().map(|item| item.earned).sum();
    Ok(Some(analysis))
}

fn is_valid_quiz_question(question: &QuizQuestion) -> bool {
    if question.question.trim().is_empty() || question.explanation.trim().is_empty() {
        return false;
    }

    match question.kind {
        QuizKind::Mcq => question.options.len() == 4 && question.answer < question.options.len(),
        QuizKind::ScenarioMcq => {
            question
                .scenario
                .as_deref()
                .is_some_and(|scenario| !scenario.trim().is_empty())
                && question.options.len() == 4
                && question.answer < question.options.len()
        }
        QuizKind::Order => {
            (3..=5).contains(&question.items.len())
                && question.correct_order.len() == question.items.len()
                && question.items.iter().all(|item| !item.trim().is_empty())
                && question.correct_order.iter().all(|index| *index < question.items.len())
                && question
                    .correct_order
                    .iter()
                    .collect::<std::collections::HashSet<_>>()
                    .len()
                    == question.items.len()
        }
        QuizKind::Match => {
            (3..=5).contains(&question.pairs.len())
                && question
                    .pairs
                    .iter()
                    .all(|pair| !pair.left.trim().is_empty() && !pair.right.trim().is_empty())
        }
    }
}

fn normalize_rubric(scores: Vec<RubricScore>) -> Vec<RubricScore> {
    [
        ("core_idea", 20, "State what the concept is in plain language."),
        ("how_it_works", 25, "Explain the steps, mechanism, or relationships."),
        ("why_it_happens", 20, "Explain the cause, reason, or purpose."),
        ("example", 20, "Give a specific example that shows the idea in action."),
        ("precision", 15, "Include a useful condition, limit, or misconception."),
    ]
    .into_iter()
    .map(|(criterion, maximum, fallback)| {
        let score = scores.iter().find(|score| score.criterion == criterion);
        RubricScore {
            criterion: criterion.to_owned(),
            earned: score.map_or(0, |score| score.earned.min(maximum)),
            feedback: score.map_or_else(|| fallback.to_owned(), |score| score.feedback.clone()),
        }
    })
    .collect()
}

pub async fn explain_youtube(url: &str) -> laravel::Result<YoutubeExplanation> {
    let video_id = youtube_video_id(url).ok_or_else(|| laravel::Error::msg("That is not a YouTube video link."))?;

    let app_config = laravel::config();
    let config = app_config.section::<Llm>();
    if !config.is_configured() {
        return Err(laravel::Error::msg("AI explanation is not configured."));
    }

    let title = youtube_title(&video_id)
        .await
        .unwrap_or_else(|_| "YouTube video".to_string());
    let transcript = shorten_transcript(&youtube_transcript(&video_id).await?);

    explain_transcript_with_llm(&title, &transcript, config).await
}

pub async fn create_youtube_quiz(title: &str, transcript: &str) -> laravel::Result<Vec<QuizQuestion>> {
    let app_config = laravel::config();
    let config = app_config.section::<Llm>();
    if !config.is_configured() {
        return Err(laravel::Error::msg("AI quiz generation is not configured."));
    }
    let transcript = shorten_transcript(transcript);

    let mut request_body = json!({
        "model": config.model,
        "temperature": 0.2,
        "max_completion_tokens": 1600,
        "response_format": { "type": "json_object" },
        "messages": [
            {
                "role": "system",
                "content": "Create exactly 3 concise quiz questions based only on the video transcript. Include one short, plain-language scenario_mcq to check application. Use order or match only when they naturally test an important sequence or clear concept pairs. For mcq and scenario_mcq provide four options and a zero-based answer index. For order provide 3-5 scrambled items and correctOrder as their zero-based indexes. For match provide 3-5 distinct left/right pairs. Every question needs a concise explanation. Return only JSON shaped as {\"quiz\":[{\"type\":\"mcq|scenario_mcq|order|match\",\"question\":\"...\",\"scenario\":\"scenario_mcq only\",\"options\":[\"...\",\"...\",\"...\",\"...\"],\"answer\":0,\"items\":[\"...\",\"...\",\"...\"],\"correctOrder\":[0,1,2],\"pairs\":[{\"left\":\"...\",\"right\":\"...\"}],\"explanation\":\"...\"}]}. Do not invent facts."
            },
            {
                "role": "user",
                "content": format!("Video: {title}\n\nTranscript:\n{transcript}")
            }
        ]
    });
    let completion = chat_completion(config, &mut request_body).await?;
    let content = completion
        .choices
        .first()
        .expect("chat completion has a choice")
        .message
        .content
        .as_deref()
        .unwrap_or("");

    #[derive(Deserialize)]
    struct QuizResponse {
        quiz: Vec<QuizQuestion>,
    }

    let mut quiz = serde_json::from_str::<QuizResponse>(content)
        .map_err(|error| laravel::Error::msg(format!("invalid YouTube quiz: {error}")))?
        .quiz;
    quiz.retain(is_valid_quiz_question);
    quiz.truncate(3);
    if quiz.is_empty() {
        return Err(laravel::Error::msg("the AI returned no usable YouTube quiz questions"));
    }

    Ok(quiz)
}

fn user_prompt(topic: &str, notes: Option<&str>, explanation: &str) -> String {
    match notes.map(str::trim).filter(|notes| !notes.is_empty()) {
        Some(notes) => format!(
            "Topic: {topic}\n\nStudent's notes (authoritative — judge against these):\n{notes}\n\nStudent's explanation:\n{explanation}"
        ),
        None => format!("Topic: {topic}\n\nStudent's explanation:\n{explanation}"),
    }
}

fn youtube_video_id(url: &str) -> Option<String> {
    let trimmed = url.trim();
    let without_scheme = trimmed.strip_prefix("https://")?;
    let (authority, remainder) = without_scheme.split_once('/')?;
    if authority.contains(['@', ':']) {
        return None;
    }
    let host = authority.to_ascii_lowercase();

    let video_id = if host == "youtu.be" {
        remainder.split(['/', '?', '#']).next().map(str::to_string)
    } else if host == "youtube.com" || host.ends_with(".youtube.com") {
        if remainder.starts_with("watch?") {
            remainder
                .split('?')
                .nth(1)?
                .split('&')
                .filter_map(|part| part.split_once('='))
                .find(|(key, _)| *key == "v")
                .map(|(_, value)| value.to_string())
        } else {
            let path = format!("/{remainder}");
            ["embed", "shorts", "live"]
                .iter()
                .find(|prefix| path.starts_with(&format!("/{prefix}/")))
                .and_then(|_| path.split('/').nth(2).map(str::to_string))
        }
    } else {
        None
    }?;

    let clean = video_id
        .chars()
        .take_while(|character| character.is_ascii_alphanumeric() || *character == '-' || *character == '_')
        .collect::<String>();
    (clean.len() == 11 && clean == video_id).then_some(clean)
}

fn is_youtube_caption_url(url: &str) -> bool {
    let Some(authority) = url
        .strip_prefix("https://")
        .and_then(|value| value.split(['/', '?', '#']).next())
    else {
        return false;
    };

    !authority.contains(['@', ':'])
        && (authority.eq_ignore_ascii_case("youtube.com")
            || authority
                .to_ascii_lowercase()
                .strip_suffix(".youtube.com")
                .is_some_and(|domain| !domain.is_empty()))
}

async fn youtube_title(video_id: &str) -> laravel::Result<String> {
    let response = client::get(format!(
        "https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={video_id}&format=json"
    ))
    .accept_json()
    .timeout(8.seconds())
    .await?;

    if !response.successful() {
        return Err(laravel::Error::msg("Could not read the YouTube title."));
    }

    let value: serde_json::Value = response.json()?;
    Ok(value["title"].as_str().unwrap_or("YouTube video").trim().to_string())
}

async fn youtube_transcript(video_id: &str) -> laravel::Result<String> {
    match direct_youtube_transcript(video_id).await {
        Ok(transcript) => Ok(transcript),
        Err(error) => hosted_transcript(video_id).await.ok_or(error),
    }
}

/// YouTube rate-limits caption downloads from cloud IPs, so fall back to a hosted
/// transcript reader when the direct caption URLs fail.
async fn hosted_transcript(video_id: &str) -> Option<String> {
    if let Some(transcript) = transcribeyoutube_transcript(video_id).await {
        return Some(transcript);
    }
    vid2context_transcript(video_id).await
}

async fn transcribeyoutube_transcript(video_id: &str) -> Option<String> {
    let response = client::post("https://transcribeyoutube.com/api/transcript")
        .header("User-Agent", "Mozilla/5.0")
        .header("Origin", "https://transcribeyoutube.com")
        .header("Referer", "https://transcribeyoutube.com/")
        .accept_json()
        .timeout(25.seconds())
        .json(json!({
            "url": format!("https://www.youtube.com/watch?v={video_id}"),
            "lang": "en"
        }))
        .await
        .ok()?;
    if !response.successful() {
        return None;
    }

    let value: serde_json::Value = response.json().ok()?;
    let segments = value.get("transcript")?.as_array()?;
    let text = segments
        .iter()
        .filter_map(|segment| segment.get("text").and_then(serde_json::Value::as_str))
        .collect::<Vec<_>>()
        .join(" ");
    let transcript = text.split_whitespace().collect::<Vec<_>>().join(" ");
    (transcript.chars().count() >= 40).then_some(transcript)
}

async fn vid2context_transcript(video_id: &str) -> Option<String> {
    let url = format!(
        "https://vid2context.com/api/v1/transcript?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3D{video_id}&format=text"
    );
    let response = client::get(url)
        .accept("text/plain")
        .timeout(15.seconds())
        .retry(2, Backoff::exponential(300.milliseconds()))
        .total_timeout(30.seconds())
        .await
        .ok()?;
    if !response.successful() {
        return None;
    }
    let text = response.text();
    let transcript = text.trim();
    (transcript.chars().count() >= 40).then(|| transcript.to_owned())
}

async fn direct_youtube_transcript(video_id: &str) -> laravel::Result<String> {
    let player_response =
        client::post("https://www.youtube.com/youtubei/v1/player?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8")
            .header("User-Agent", "com.google.android.youtube/20.10.38")
            .accept_json()
            .timeout(12.seconds())
            .json(json!({
                "context": {
                    "client": {
                        "clientName": "ANDROID",
                        "clientVersion": "20.10.38"
                    }
                },
                "videoId": video_id
            }))
            .await?;

    if player_response.successful()
        && let Ok(player) = player_response.json::<serde_json::Value>()
        && let Some(tracks) = player
            .pointer("/captions/playerCaptionsTracklistRenderer/captionTracks")
            .and_then(|value| value.as_array())
    {
        let ordered_tracks = tracks
            .iter()
            .filter(|track| track["languageCode"].as_str() == Some("en"))
            .chain(
                tracks
                    .iter()
                    .filter(|track| track["languageCode"].as_str() != Some("en")),
            )
            .collect::<Vec<_>>();

        if let Some(transcript) = fetch_caption_tracks(&ordered_tracks).await? {
            return Ok(transcript);
        }
    }

    let response = client::get(format!("https://www.youtube.com/watch?v={video_id}&hl=en"))
        .header("User-Agent", "Mozilla/5.0")
        .accept("text/html")
        .timeout(12.seconds())
        .await?;

    if !response.successful() {
        return Err(laravel::Error::msg(
            "YouTube could not be reached or this video is unavailable.",
        ));
    }

    let html = response.text();
    let tracks = caption_tracks(html.as_ref())
        .ok_or_else(|| laravel::Error::msg("This YouTube video does not have a readable transcript."))?;

    let mut ordered_tracks = tracks
        .iter()
        .filter(|track| track["languageCode"].as_str() == Some("en"))
        .chain(
            tracks
                .iter()
                .filter(|track| track["languageCode"].as_str() != Some("en")),
        )
        .cloned()
        .collect::<Vec<_>>();

    if ordered_tracks.is_empty() {
        ordered_tracks = tracks;
    }

    if let Some(transcript) = fetch_caption_tracks_refs(&ordered_tracks).await? {
        return Ok(transcript);
    }

    Err(laravel::Error::msg(
        "This YouTube video does not have a readable transcript.",
    ))
}

async fn fetch_caption_tracks(tracks: &[&serde_json::Value]) -> laravel::Result<Option<String>> {
    for track in tracks.iter().take(2) {
        let Some(base_url) = track["baseUrl"].as_str() else {
            continue;
        };
        if !is_youtube_caption_url(base_url) {
            continue;
        }
        let separator = if base_url.contains('?') { "&" } else { "?" };
        let caption_url = format!("{base_url}{separator}fmt=srv3");

        let Ok(response) = client::get(caption_url)
            .accept("text/xml")
            .timeout(10.seconds())
            .retry(3, Backoff::exponential(200.milliseconds()))
            .total_timeout(20.seconds())
            .stream()
            .await
        else {
            continue;
        };
        if !response.successful() {
            continue;
        }

        let mut chunks = response.chunks();
        let mut body = Vec::new();
        while let Some(chunk) = chunks.try_next().await? {
            if body.len() + chunk.len() > MAX_CAPTION_RESPONSE_BYTES {
                break;
            }
            body.extend_from_slice(&chunk);
        }

        let text = String::from_utf8_lossy(&body);
        let transcript = clean_caption_text(&text);
        if transcript.trim().len() >= 40 {
            return Ok(Some(transcript));
        }
    }
    Ok(None)
}

async fn fetch_caption_tracks_refs(tracks: &[serde_json::Value]) -> laravel::Result<Option<String>> {
    let refs = tracks.iter().collect::<Vec<_>>();
    fetch_caption_tracks(&refs).await
}

fn shorten_transcript(transcript: &str) -> String {
    if transcript.chars().count() <= MAX_YOUTUBE_TRANSCRIPT_CHARS {
        return transcript.to_owned();
    }

    let marker = "\n\n[Middle of transcript omitted for length.]\n\n";
    let budget = MAX_YOUTUBE_TRANSCRIPT_CHARS - marker.chars().count();
    let head: String = transcript.chars().take(budget / 2).collect();
    let tail: String = transcript
        .chars()
        .rev()
        .take(budget - budget / 2)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    format!("{head}{marker}{tail}")
}

fn clean_caption_text(caption: &str) -> String {
    if caption.contains("<p ") || caption.contains("<timedtext") {
        return clean_caption_xml(caption);
    }
    clean_vtt(caption)
}

fn clean_caption_xml(xml: &str) -> String {
    let mut text = String::new();

    for line in xml.lines() {
        let line = line.trim();
        if !line.contains('>') {
            continue;
        }
        let mut remaining = line;
        let mut clean_line = String::new();

        while let Some(open) = remaining.find('<') {
            clean_line.push_str(&remaining[..open]);
            if let Some(close) = remaining[open..].find('>') {
                remaining = &remaining[open + close + 1..];
            } else {
                break;
            }
        }
        clean_line.push_str(remaining);

        let clean_line = clean_line
            .replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&#39;", "'")
            .replace("&quot;", "\"")
            .trim()
            .to_string();
        if !clean_line.is_empty() {
            text.push_str(&clean_line);
            text.push(' ');
        }
    }

    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn caption_tracks(html: &str) -> Option<Vec<serde_json::Value>> {
    let start_marker = html
        .find("\"captionTracks\":")
        .or_else(|| html.find("captionTracks\":"))?;
    let marker_length = if html[start_marker..].starts_with("\"captionTracks\":") {
        "\"captionTracks\":".len()
    } else {
        "captionTracks\":".len()
    };
    let rest = html[start_marker + marker_length..].trim_start();
    if !rest.starts_with('[') {
        return None;
    }

    let mut depth = 0;
    let mut in_string = false;
    let mut escaped = false;
    let mut end = None;

    for (index, character) in rest.char_indices() {
        if in_string {
            if escaped {
                escaped = false;
            } else if character == '\\' {
                escaped = true;
            } else if character == '"' {
                in_string = false;
            }
            continue;
        }
        match character {
            '"' => in_string = true,
            '[' => depth += 1,
            ']' => {
                depth -= 1;
                if depth == 0 {
                    end = Some(index + 1);
                    break;
                }
            }
            _ => {}
        }
    }

    let tracks: Vec<serde_json::Value> = serde_json::from_str(&rest[..end?]).ok()?;
    (!tracks.is_empty()).then_some(tracks)
}

fn clean_vtt(vtt: &str) -> String {
    let mut output = Vec::new();
    let mut previous = String::new();

    for raw_line in vtt.lines() {
        let line = raw_line.trim();
        if line.is_empty()
            || line == "WEBVTT"
            || line.starts_with("Kind:")
            || line.starts_with("Language:")
            || line.starts_with("NOTE")
            || line.contains("-->")
            || line.parse::<usize>().is_ok()
        {
            continue;
        }

        let mut text = line
            .replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&#39;", "'")
            .replace("&quot;", "\"");
        text = text
            .replace("<c>", "")
            .replace("</c>", "")
            .replace("<v ", "")
            .replace(">", "");

        if !text.is_empty() && text != previous {
            output.push(text.clone());
            previous = text;
        }
    }

    output.join(" ").split_whitespace().collect::<Vec<_>>().join(" ")
}

async fn explain_transcript_with_llm(
    title: &str,
    transcript: &str,
    config: &Llm,
) -> laravel::Result<YoutubeExplanation> {
    let mut request_body = json!({
        "model": config.model,
        "temperature": 0.3,
        "max_completion_tokens": 5000,
        "response_format": { "type": "json_object" },
        "messages": [
            {
                "role": "system",
                "content": "You are a teacher and visual storyteller. Use only the transcript; never invent facts. Return one compact JSON object with these keys: premise (one sentence about the question or problem that motivates the video); goal (one sentence about what the viewer should understand); explanation (two short paragraphs covering the video's main arc); keyPoints (3-5 items, each with title, detail of 1-2 sentences, and significance); slides (3-5 items telling the story, each with label, title of at most 7 words, body of at most 16 words, and diagram with kind, labels, relation, center; use varied kinds from overview, cause_effect, parts, comparison, sequence, equation, highlight; keep labels short); geographyNote (one sentence; say so if geography is irrelevant); places (up to 3 items with name, latitude, longitude, significance; empty if geography is irrelevant); quiz (exactly 3 questions, each with type, question, explanation; for mcq or scenario_mcq also give 4 options and a zero-based answer; for order give items and correctOrder as zero-based integer indexes into items; for match give pairs with left and right; use order or match only when natural; include one short scenario_mcq). Every answer and correctOrder value must be a zero-based integer, never a string. Keep the whole JSON under 2500 words. Output only JSON."
            },
            {
                "role": "user",
                "content": format!("Video title: {title}\n\nRead the full transcript below, including its beginning and ending. Base the premise, goal, takeaways, and slide sequence on the complete video.\n\nFull transcript:\n{transcript}")
            }
        ],
    });

    let completion = chat_completion(config, &mut request_body).await?;
    let content = completion
        .choices
        .first()
        .expect("chat completion has a choice")
        .message
        .content
        .as_deref()
        .unwrap_or("");

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct VideoAnswer {
        premise: String,
        goal: String,
        explanation: String,
        key_points: Vec<VideoKeyPoint>,
        slides: Vec<LessonSlide>,
        #[serde(default)]
        geography_note: String,
        #[serde(default)]
        places: Vec<VideoPlace>,
        #[serde(default)]
        quiz: Vec<QuizQuestion>,
    }

    let mut answer = serde_json::from_str::<VideoAnswer>(content)
        .map_err(|error| laravel::Error::msg(format!("invalid YouTube explanation: {error}")))?;
    if answer.premise.trim().is_empty()
        || answer.goal.trim().is_empty()
        || answer.explanation.trim().is_empty()
        || answer.key_points.is_empty()
        || answer.slides.is_empty()
        || answer
            .slides
            .iter()
            .any(|slide| slide.label.trim().is_empty() || slide.title.trim().is_empty() || slide.body.trim().is_empty())
    {
        return Err(laravel::Error::msg("the AI returned an incomplete video lesson"));
    }
    answer.slides.truncate(7);
    answer.key_points.truncate(6);
    answer.places.retain(|place| {
        (-90.0..=90.0).contains(&place.latitude)
            && (-180.0..=180.0).contains(&place.longitude)
            && !place.name.trim().is_empty()
            && !place.significance.trim().is_empty()
    });
    answer.places.truncate(6);
    answer.quiz.retain(is_valid_quiz_question);
    answer.quiz.truncate(3);
    for slide in &mut answer.slides {
        slide.diagram.labels.truncate(4);
        if slide.diagram.labels.is_empty() {
            slide.diagram.labels.push(slide.title.clone());
        }
        if matches!(
            slide.diagram.kind,
            LessonDiagramKind::CauseEffect
                | LessonDiagramKind::Comparison
                | LessonDiagramKind::Sequence
                | LessonDiagramKind::Equation
        ) && slide.diagram.labels.len() < 2
        {
            slide.diagram.kind = LessonDiagramKind::Highlight;
        }
        if matches!(slide.diagram.kind, LessonDiagramKind::Parts) && slide.diagram.labels.len() < 3 {
            slide.diagram.kind = LessonDiagramKind::Highlight;
        }
        if matches!(slide.diagram.kind, LessonDiagramKind::Overview) && slide.diagram.center.is_none() {
            slide.diagram.center = Some(slide.title.clone());
        }
    }

    Ok(YoutubeExplanation {
        title: title.to_string(),
        premise: answer.premise,
        goal: answer.goal,
        explanation: answer.explanation,
        key_points: answer.key_points,
        slides: answer.slides,
        geography_note: answer.geography_note,
        places: answer.places,
        quiz: answer.quiz,
        transcript: transcript.to_string(),
    })
}

#[derive(Deserialize)]
struct ChatCompletion {
    choices: Vec<ChatChoice>,
}

#[derive(Deserialize)]
struct ChatChoice {
    message: ChatMessage,
    finish_reason: Option<String>,
}

#[derive(Deserialize)]
struct ChatMessage {
    content: Option<String>,
}

const SYSTEM_PROMPT: &str = r#"You are Feynman, a patient, encouraging study coach. Meet the student where they are. Treat the rubric as a guide for learning, never as a judgment of the student. Recognize partial understanding and help them take the next small step.

Assess the explanation using this fixed 100-point rubric:
- core_idea (20): states what the concept is in plain language.
- how_it_works (25): explains the steps, mechanism, or relationships.
- why_it_happens (20): explains the cause, reason, or purpose.
- example (20): gives a specific example that shows the idea in action.
- precision (15): includes a useful condition, limit, or misconception.
Judge substantive understanding, not response length, keyword presence, or whether the student repeats rubric wording. Accept accurate explanations in the student's own words and give partial credit for correct intuition, even when details are missing. Be generous with partial credit while staying accurate. Check factual claims against the topic, distinguish a helpful analogy from a literal claim, and preserve credit for correct parts when another part is mistaken.
For each rubric criterion below full credit, give brief, specific feedback on what the student already understands and one manageable way to improve it. If a statement is mistaken, correct it gently by explaining the accurate idea; do not shame the student or use labels like "wrong" or "bad." Avoid vague advice such as "add more detail."
Use clear, practical language suited to a beginner. Define necessary jargon, keep the explanation concise, and focus on the most helpful correction rather than listing every possible omission.

Respond with a single JSON object, no prose, using exactly this shape:
{
  "score": <integer 0-100>,
  "rubric": [
    { "criterion": "core_idea", "earned": <0-20>, "feedback": "<evidence plus a precise correction or next step when needed>" },
    { "criterion": "how_it_works", "earned": <0-25>, "feedback": "<evidence plus a precise correction or next step when needed>" },
    { "criterion": "why_it_happens", "earned": <0-20>, "feedback": "<evidence plus a precise correction or next step when needed>" },
    { "criterion": "example", "earned": <0-20>, "feedback": "<evidence plus a precise correction or next step when needed>" },
    { "criterion": "precision", "earned": <0-15>, "feedback": "<evidence plus a precise correction or next step when needed>" }
  ],
  "summary": "<one encouraging sentence with the most useful next step>",
  "strengths": ["<specific, evidenced things the student got right; use an empty array if none are evident>"],
  "gaps": [
    {
      "quote": "<exact, short quote from the student>",
      "type": "misconception" | "missing" | "vague",
      "correction": "<one or two sentences fixing it>",
      "analogy": "<short everyday analogy>"
    }
  ],
  "simpleVersion": "<3-5 sentence plain-language explanation a 12-year-old understands>",
  "analogy": "<one memorable analogy>",
  "quiz": [
    {
      "type": "mcq | scenario_mcq | order | match",
      "question": "<clear prompt>",
      "scenario": "<short realistic case, for scenario_mcq only>",
      "options": ["<option>", "<option>", "<option>", "<option>"],
      "answer": <0-based correct option index for mcq and scenario_mcq>,
      "items": ["<step>", "<step>", "<step>"],
      "correctOrder": [<item index>, <item index>, <item index>],
      "pairs": [{"left":"<concept>","right":"<matching meaning>"}],
      "explanation": "<why that answer is right>"
    }
  ]
}

Rules:
- Be kind and specific. Quote the student's own words in every gap, then state the accurate correction explicitly and encouragingly.
- The total score must equal the sum of rubric earned points.
- Return 1-3 gaps only when useful, ordered by importance. Each is a real misunderstanding or important omission, not a minor wording preference.
- If the explanation is correct, return few or no gaps and a high score.
- Return exactly the requested number of quiz questions (from 1 to 10). Use mcq for a direct concept check, scenario_mcq for applying the idea to a short realistic case, order for arranging 3-5 shuffled steps or events, and match for pairing 3-5 related concepts. Choose formats that fit the topic and vary them when useful; do not force a format that does not fit.
- For mcq and scenario_mcq, provide exactly 4 plausible options and a zero-based answer index. scenario_mcq must include a concise scenario.
- For order, provide 3-5 items in a deliberately scrambled order and correctOrder as their zero-based indices in the correct sequence.
- For match, provide 3-5 unambiguous left/right pairs. Keep left and right texts distinct enough to match without guesswork.
- Every quiz question must include a concise explanation of the reasoning. Do not use fields irrelevant to its type.
- When notes are provided, treat them as authoritative and never contradict them.
- Never invent facts."#;
