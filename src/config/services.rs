use laravel::config::Section;

#[derive(Debug, Clone, Section)]
pub struct Sentry {
    #[env("SENTRY_DSN")]
    pub dsn: Option<String>,
}

/// An OpenAI-compatible chat completions endpoint.
#[derive(Debug, Clone, Section)]
pub struct Llm {
    #[env("LLM_API_KEY")]
    pub api_key: Option<String>,

    #[env("LLM_BASE_URL", default = "https://openrouter.ai/api/v1")]
    pub base_url: String,

    #[env("LLM_MODEL", default = "nvidia/nemotron-3.5-lightning:free")]
    pub model: String,
}

impl Llm {
    pub fn is_configured(&self) -> bool {
        self.api_key.as_deref().is_some_and(|key| !key.trim().is_empty())
    }
}
