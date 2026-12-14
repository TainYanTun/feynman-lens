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

pub async fn analyze(Valid(input): Valid<TeachBack>) -> Json<Value> {
    let quiz_count = input.quiz_count.unwrap_or(3);
    let outcome = feynman::analyze(&input.topic, input.notes.as_deref(), &input.explanation, quiz_count).await;

    match outcome {
        Ok(Some(analysis)) => Json(json!({ "source": "llm", "analysis": analysis })),
        Ok(None) => Json(json!({ "source": "demo" })),
        Err(error) => {
            tracing::warn!(%error, "feynman analysis failed");

            Json(json!({ "source": "demo", "degraded": true }))
        }
    }
}

pub async fn youtube(Valid(input): Valid<YoutubeLink>) -> Json<Value> {
    match feynman::explain_youtube(&input.url).await {
        Ok(explanation) => Json(json!({
            "source": "youtube",
            "explanation": explanation,
        })),
        Err(_error) => Json(json!({
            "source": "youtube",
            "error": "Could not read a transcript for that video.",
        })),
    }
}
