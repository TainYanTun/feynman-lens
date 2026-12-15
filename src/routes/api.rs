use laravel::http::middleware::{LimitBody, Throttle, Timeout};
use laravel::prelude::*;
use laravel::rate_limit::Limit;
use laravel::time::ToSpan;
use serde_json::json;

use crate::http::handlers::feynman;

pub fn routes(route: &mut Router) {
    route.get("/version", async || Json(json!({ "laravel": laravel::VERSION })));
    route
        .post("/feynman/analyze", feynman::analyze)
        .middleware(
            Throttle::per_minute(10)
                .and(Limit::per_day(25))
                .bucket("feynman-analyze"),
        )
        .middleware(Throttle::per_day(100).bucket("feynman-ai-daily-total").global())
        .middleware(LimitBody::bytes(128 * 1024))
        .middleware(Timeout::after(60.seconds()));
    route
        .post("/feynman/youtube", feynman::youtube)
        .middleware(
            Throttle::per_minute(5)
                .and(Limit::per_day(10))
                .bucket("feynman-youtube"),
        )
        .middleware(Throttle::per_day(100).bucket("feynman-ai-daily-total").global())
        .middleware(LimitBody::bytes(16 * 1024))
        .middleware(Timeout::after(3.minutes()));
    route
        .post("/feynman/youtube/quiz", feynman::youtube_quiz)
        .middleware(
            Throttle::per_minute(5)
                .and(Limit::per_day(10))
                .bucket("feynman-youtube-quiz"),
        )
        .middleware(Throttle::per_day(100).bucket("feynman-ai-daily-total").global())
        .middleware(LimitBody::bytes(512 * 1024))
        .middleware(Timeout::after(60.seconds()));
}
