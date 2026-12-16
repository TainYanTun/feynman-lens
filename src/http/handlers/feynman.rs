use laravel::inertia::{self, Page, props};
use laravel::prelude::*;
use serde_json::json;

use crate::config::services::Llm;
use crate::services::feynman;

#[laravel::input]
#[validate(anyone)]
pub struct TeachBack {
    #[validate(required, max_length(120))]
    pub topic: String,

    #[validate(max_length(8000))]
    pub notes: Option<String>,

    #[validate(required, max_length(6000))]
    pub explanation: String,

    #[validate(min_value(1), max_value(10))]
    #[serde(rename = "quizCount")]
    pub quiz_count: Option<u8>,
}

#[laravel::input]
#[validate(anyone)]
pub struct YoutubeLink {
    #[validate(required, max_length(500))]
    pub url: String,
}

#[laravel::input]
#[validate(anyone)]
pub struct YoutubeQuizInput {
    #[validate(required, max_length(120))]
    pub title: String,

    #[validate(required, max_length(50000))]
    pub transcript: String,
}

pub async fn show() -> Page {
    let configured = laravel::config().section::<Llm>().is_configured();

    inertia::render("Feynman", props! { llmConfigured => configured })
}

pub async fn analyze(Valid(input): Valid<TeachBack>) -> Response {
    let quiz_count = input.quiz_count.unwrap_or(3);
    let outcome = feynman::analyze(&input.topic, input.notes.as_deref(), &input.explanation, quiz_count).await;

    match outcome {
        Ok(Some(analysis)) => Json(json!({ "analysis": analysis })).into_response(),
        Ok(None) => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({ "code": "llm_not_configured" })),
        )
            .into_response(),
        Err(error) => {
            let error_message = error.to_string();
            let code = if error_message.contains("incomplete output at its token limit") {
                "llm_incomplete_output"
            } else if error_message.contains("timed out") || error_message.contains("operation timed out") {
                "llm_timeout"
            } else if error_message.starts_with("invalid model output") {
                "llm_invalid_response"
            } else {
                "llm_unavailable"
            };
            let provider_status = error_message
                .strip_prefix("the language model returned ")
                .map(str::to_owned);
            tracing::warn!(%error, "feynman analysis failed");

            (
                StatusCode::BAD_GATEWAY,
                Json(json!({
                    "code": code,
                    "provider_status": provider_status,
                })),
            )
                .into_response()
        }
    }
}

pub async fn youtube(Valid(input): Valid<YoutubeLink>) -> Response {
    match feynman::explain_youtube(&input.url).await {
        Ok(explanation) => Json(json!({
            "source": "youtube",
            "explanation": explanation,
        }))
        .into_response(),
        Err(error) => {
            let error_message = error.to_string();
            let (status, message) = if error_message == "That is not a YouTube video link." {
                (StatusCode::UNPROCESSABLE_ENTITY, error_message.as_str())
            } else if matches!(
                error_message.as_str(),
                "youtube_transcript_too_long" | "youtube_transcript_too_large"
            ) {
                (
                    StatusCode::PAYLOAD_TOO_LARGE,
                    "This video’s transcript is too large to process safely. Try a shorter video.",
                )
            } else if error_message.contains("readable transcript") {
                (
                    StatusCode::BAD_GATEWAY,
                    "The server could not read this video's captions. Try another video or retry later.",
                )
            } else if error_message == "AI explanation is not configured." {
                (
                    StatusCode::SERVICE_UNAVAILABLE,
                    "AI explanations are not configured on this server yet.",
                )
            } else if error_message.contains("timed out") {
                (StatusCode::BAD_GATEWAY, "The AI provider took too long. Retry once.")
            } else if error_message.contains("incomplete output at its token limit") {
                (
                    StatusCode::BAD_GATEWAY,
                    "The AI returned an incomplete explanation. Retry once.",
                )
            } else if error_message.contains("empty content") {
                (StatusCode::BAD_GATEWAY, "The AI returned no explanation. Retry once.")
            } else if error_message.contains("the language model returned") {
                (
                    StatusCode::BAD_GATEWAY,
                    "The AI provider rejected this request. Retry once.",
                )
            } else {
                (
                    StatusCode::BAD_GATEWAY,
                    "Could not generate an AI explanation for this video. Check that it has captions, then retry once.",
                )
            };
            tracing::warn!(%error, "feynman YouTube explanation failed");
            (
                status,
                Json(json!({
                    "source": "youtube",
                    "error": message,
                })),
            )
                .into_response()
        }
    }
}

pub async fn youtube_quiz(Valid(input): Valid<YoutubeQuizInput>) -> Response {
    match feynman::create_youtube_quiz(&input.title, &input.transcript).await {
        Ok(quiz) => Json(json!({ "quiz": quiz })).into_response(),
        Err(error) => {
            let error_message = error.to_string();
            let status = if error_message == "AI quiz generation is not configured." {
                StatusCode::SERVICE_UNAVAILABLE
            } else {
                StatusCode::BAD_GATEWAY
            };
            tracing::warn!(%error, "feynman YouTube quiz generation failed");
            (
                status,
                Json(json!({
                    "error": if status == StatusCode::SERVICE_UNAVAILABLE {
                        "AI quizzes are not configured on this server yet."
                    } else {
                        "Could not generate a quiz for this video. Try again."
                    }
                })),
            )
                .into_response()
        }
    }
}
