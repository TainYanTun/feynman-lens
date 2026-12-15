use laravel::config;
use laravel::config::Env;
use laravel::config::cors::{Allowed, Cors};
use laravel::time::ToSpan;

#[config::section]
fn cors(env: &Env) -> Cors {
    let allowed_origins = env
        .get::<String>("CORS_ALLOWED_ORIGINS")
        .or_else(|| env.get::<String>("APP_URL"))
        .unwrap_or_else(|| "http://localhost:8000".to_owned());
    let allowed_origins = allowed_origins
        .split(',')
        .map(str::trim)
        .map(|origin| origin.trim_end_matches('/'))
        .filter(|origin| !origin.is_empty())
        .collect::<Vec<_>>();

    Cors {
        paths: vec!["api/*".to_owned()],
        methods: Allowed::only(["GET", "POST"]),
        origins: Allowed::only(allowed_origins),
        origin_patterns: Vec::new(),
        headers: Allowed::only(["accept", "content-type"]),
        exposed_headers: Vec::new(),
        max_age: Some(0.seconds().into()),
        credentials: false,
    }
}
