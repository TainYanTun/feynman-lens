use laravel::config::Section;

#[derive(Debug, Clone, Section)]
pub struct Sentry {
    #[env("SENTRY_DSN")]
    pub dsn: Option<String>,
}

/// OpenAI-compatible chat completions endpoints. Google Gemini is the primary
/// provider and OpenRouter is the fallback.
#[derive(Debug, Clone, Section)]
pub struct Llm {
    #[env("GOOGLE_API_KEY")]
    pub google_api_key: Option<String>,

    #[env("GEMINI_API_KEY")]
    pub gemini_api_key: Option<String>,

    #[env(
        "GOOGLE_BASE_URL",
        default = "https://generativelanguage.googleapis.com/v1beta/openai"
    )]
    pub google_base_url: String,

    #[env("GOOGLE_MODEL", default = "gemini-3.1-flash-lite")]
    pub google_model: String,

    #[env("LLM_API_KEY")]
    pub api_key: Option<String>,

    #[env("LLM_BASE_URL", default = "https://openrouter.ai/api/v1")]
    pub base_url: String,

    #[env("LLM_MODEL", default = "openai/gpt-oss-120b")]
    pub model: String,
}

impl Llm {
    pub fn is_configured(&self) -> bool {
        self.google_configured() || self.openrouter_configured()
    }

    pub fn google_configured(&self) -> bool {
        self.google_key().is_some()
    }

    pub fn google_key(&self) -> Option<&str> {
        self.google_api_key
            .as_deref()
            .or(self.gemini_api_key.as_deref())
            .map(str::trim)
            .filter(|key| !key.is_empty())
    }

    pub fn openrouter_configured(&self) -> bool {
        self.api_key.as_deref().is_some_and(|key| !key.trim().is_empty())
    }
}
