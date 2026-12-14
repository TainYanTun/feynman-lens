use laravel::http::client;
use laravel::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::config::services::Llm;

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
    pub options: Vec<String>,
    pub answer: usize,
    pub explanation: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum QuizKind {
    Mcq,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YoutubeExplanation {
    pub title: String,
    pub explanation: String,
    pub key_points: Vec<String>,
    pub transcript: String,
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

    let key = config.api_key.as_deref().unwrap_or_default();
    let response = client::post(format!("{}/chat/completions", config.base_url.trim_end_matches('/')))
        .token(key)
        .accept_json()
        .timeout(45.seconds())
        .json(json!({
            "model": config.model,
            "temperature": 0.4,
            "response_format": { "type": "json_object" },
            "messages": [
                { "role": "system", "content": SYSTEM_PROMPT },
                {
                    "role": "user",
                    "content": format!(
                        "{}\n\nCreate exactly {quiz_count} quiz questions.",
                        user_prompt(topic, notes, explanation)
                    )
                },
            ],
        }))
        .await?;

    if response.client_error() || response.server_error() {
        return Err(laravel::Error::msg(format!(
            "the language model returned {}",
            response.status()
        )));
    }

    let completion: ChatCompletion = response.json()?;
    let content = completion
        .choices
        .first()
        .and_then(|choice| choice.message.content.as_deref())
        .unwrap_or("");

    let mut analysis: Analysis =
        serde_json::from_str(content).map_err(|error| laravel::Error::msg(format!("invalid model output: {error}")))?;
    analysis.rubric = normalize_rubric(analysis.rubric);
    analysis.score = analysis.rubric.iter().map(|item| item.earned).sum();
    analysis.quiz.truncate(quiz_count as usize);
    Ok(Some(analysis))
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

    let title = youtube_title(&video_id)
        .await
        .unwrap_or_else(|_| "YouTube video".to_string());
    let transcript = youtube_transcript(&video_id).await?;

    let app_config = laravel::config();
    let config = app_config.section::<Llm>();
    if config.is_configured() {
        if let Ok(Some(result)) = explain_transcript_with_llm(&title, &transcript, &config).await {
            return Ok(result);
        }
    }

    Ok(YoutubeExplanation {
        title,
        explanation: explain_transcript_offline(&transcript),
        key_points: transcript_key_points(&transcript),
        transcript,
    })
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
    .timeout(15.seconds())
    .await?;

    if !response.successful() {
        return Err(laravel::Error::msg("Could not read the YouTube title."));
    }

    let value: serde_json::Value = response.json()?;
    Ok(value["title"].as_str().unwrap_or("YouTube video").trim().to_string())
}

async fn youtube_transcript(video_id: &str) -> laravel::Result<String> {
    let player_response =
        client::post("https://www.youtube.com/youtubei/v1/player?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8")
            .header("User-Agent", "com.google.android.youtube/20.10.38")
            .accept_json()
            .timeout(20.seconds())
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

    if player_response.successful() {
        if let Ok(player) = player_response.json::<serde_json::Value>() {
            if let Some(tracks) = player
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

                if let Some(transcript) = fetch_caption_tracks(&ordered_tracks).await {
                    return Ok(transcript);
                }
            }
        }
    }

    let response = client::get(format!("https://www.youtube.com/watch?v={video_id}&hl=en"))
        .header("User-Agent", "Mozilla/5.0")
        .accept("text/html")
        .timeout(20.seconds())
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

    if let Some(transcript) = fetch_caption_tracks_refs(&ordered_tracks).await {
        return Ok(transcript);
    }

    Err(laravel::Error::msg(
        "This YouTube video does not have a readable transcript.",
    ))
}

async fn fetch_caption_tracks(tracks: &[&serde_json::Value]) -> Option<String> {
    for track in tracks {
        let Some(base_url) = track["baseUrl"].as_str() else {
            continue;
        };
        if !is_youtube_caption_url(base_url) {
            continue;
        }
        let separator = if base_url.contains('?') { "&" } else { "?" };
        let caption_url = format!("{base_url}{separator}fmt=srv3");

        let Ok(response) = client::get(caption_url).accept("text/xml").timeout(20.seconds()).await else {
            continue;
        };
        if !response.successful() {
            continue;
        }

        let text = response.text();
        let transcript = clean_caption_text(text.as_ref());
        if transcript.trim().len() >= 40 {
            return Some(transcript);
        }
    }
    None
}

async fn fetch_caption_tracks_refs(tracks: &[serde_json::Value]) -> Option<String> {
    let refs = tracks.iter().collect::<Vec<_>>();
    fetch_caption_tracks(&refs).await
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

fn explain_transcript_offline(transcript: &str) -> String {
    let clean = transcript.split_whitespace().collect::<Vec<_>>().join(" ");
    let words = clean.split_whitespace().collect::<Vec<_>>();

    if words.len() <= 120 {
        return format!("This video mainly explains: {clean}");
    }

    let preview = words[..360.min(words.len())].join(" ");
    format!("This video explains the topic step by step. In plain terms: {preview}")
}

fn transcript_key_points(transcript: &str) -> Vec<String> {
    let mut points = Vec::new();
    for sentence in transcript
        .split(['.', '!', '?'])
        .map(str::trim)
        .filter(|sentence| sentence.len() >= 35)
    {
        if points.len() == 4 {
            break;
        }
        points.push(format!("{}.", sentence.trim_end_matches('.')));
    }
    if points.is_empty() {
        points.push("The video gives a spoken overview of the topic.".to_string());
    }
    points
}

async fn explain_transcript_with_llm(
    title: &str,
    transcript: &str,
    config: &Llm,
) -> laravel::Result<Option<YoutubeExplanation>> {
    let key = config.api_key.as_deref().unwrap_or_default();
    let trimmed = transcript.chars().take(12000).collect::<String>();
    let response = client::post(format!("{}/chat/completions", config.base_url.trim_end_matches('/')))
        .token(key)
        .accept_json()
        .timeout(45.seconds())
        .json(json!({
            "model": config.model,
            "temperature": 0.3,
            "response_format": { "type": "json_object" },
            "messages": [
                {
                    "role": "system",
                    "content": "Explain a YouTube transcript to a student. Use only facts in the transcript. Do not invent information. Use 3-5 short paragraphs, plain language, and no unexplained jargon."
                },
                {
                    "role": "user",
                    "content": format!("Video title: {title}\n\nTranscript:\n{trimmed}\n\nReturn JSON exactly as: {{\"explanation\":\"...\",\"keyPoints\":[\"...\"]}}")
                }
            ],
        }))
        .await?;

    if response.client_error() || response.server_error() {
        return Ok(None);
    }

    let completion: ChatCompletion = response.json()?;
    let content = completion
        .choices
        .first()
        .and_then(|choice| choice.message.content.as_deref())
        .unwrap_or("");

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct VideoAnswer {
        explanation: String,
        key_points: Vec<String>,
    }

    let answer = match serde_json::from_str::<VideoAnswer>(content) {
        Ok(answer) => answer,
        Err(_) => return Ok(None),
    };

    Ok(Some(YoutubeExplanation {
        title: title.to_string(),
        explanation: answer.explanation,
        key_points: answer.key_points,
        transcript: transcript.to_string(),
    }))
}

#[derive(Deserialize)]
struct ChatCompletion {
    choices: Vec<ChatChoice>,
}

#[derive(Deserialize)]
struct ChatChoice {
    message: ChatMessage,
}

#[derive(Deserialize)]
struct ChatMessage {
    content: Option<String>,
}

const SYSTEM_PROMPT: &str = r#"You are Feynman, a patient study coach. A student explains a concept in their own words. You judge understanding, find the most important gaps or misconceptions, teach the fix simply, and write a short check quiz.

Assess the explanation using this fixed 100-point rubric:
- core_idea (20): states what the concept is in plain language.
- how_it_works (25): explains the steps, mechanism, or relationships.
- why_it_happens (20): explains the cause, reason, or purpose.
- example (20): gives a specific example that shows the idea in action.
- precision (15): includes a useful condition, limit, or misconception.
Award points only for evidence in the explanation. A criterion may earn partial points. Be fair when a criterion does not naturally apply to the topic.

Respond with a single JSON object, no prose, using exactly this shape:
{
  "score": <integer 0-100>,
  "rubric": [
    { "criterion": "core_idea", "earned": <0-20>, "feedback": "<specific evidence or what is missing>" },
    { "criterion": "how_it_works", "earned": <0-25>, "feedback": "<specific evidence or what is missing>" },
    { "criterion": "why_it_happens", "earned": <0-20>, "feedback": "<specific evidence or what is missing>" },
    { "criterion": "example", "earned": <0-20>, "feedback": "<specific evidence or what is missing>" },
    { "criterion": "precision", "earned": <0-15>, "feedback": "<specific evidence or what is missing>" }
  ],
  "summary": "<one encouraging sentence naming the single most important issue>",
  "strengths": ["<2-4 specific things the student got right>"],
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
      "type": "mcq",
      "question": "<question targeting a gap or core idea>",
      "options": ["<option>", "<option>", "<option>", "<option>"],
      "answer": <0-based index of the correct option>,
      "explanation": "<why that answer is right>"
    }
  ]
}

Rules:
- Be kind and specific. Quote the student's own words in every gap.
- The total score must equal the sum of rubric earned points.
- Return 1-3 gaps ordered by importance. Each is a real misunderstanding, omission, or hand-wave.
- If the explanation is correct, return few or no gaps and a high score.
- Return exactly the requested number of quiz questions (from 1 to 10), with 4 options each.
- When notes are provided, treat them as authoritative and never contradict them.
- Never invent facts."#;
