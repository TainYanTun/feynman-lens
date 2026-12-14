use laravel::inertia::{self, Page, props};
use laravel::prelude::*;
use serde_json::{Value, json};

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
            let provider_status = error
                .to_string()
                .strip_prefix("the language model returned ")
                .map(str::to_owned);
            tracing::warn!(%error, "feynman analysis failed");

            (
                StatusCode::BAD_GATEWAY,
                Json(json!({
                    "code": "llm_unavailable",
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
            let message = if error.to_string() == "youtube_transcript_too_long" {
                "This video’s transcript is over the 50,000-character limit. Try a shorter video so the explanation can cover it in full."
            } else {
                "Could not generate an AI explanation for this video. Check that it has captions, then retry once."
            };
            tracing::warn!(%error, "feynman YouTube explanation failed");
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({
                    "source": "youtube",
                    "error": message,
                })),
            )
                .into_response()
        }
    }
}
