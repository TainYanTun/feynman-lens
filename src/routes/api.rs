use laravel::http::middleware::Throttle;
use laravel::prelude::*;
use serde_json::json;

use crate::http::handlers::feynman;

pub fn routes(route: &mut Router) {
    route.get("/version", async || Json(json!({ "laravel": laravel::VERSION })));
    route
        .post("/feynman/analyze", feynman::analyze)
        .middleware(Throttle::per_minute(10).bucket("feynman-analyze"));
    route
        .post("/feynman/youtube", feynman::youtube)
        .middleware(Throttle::per_minute(5).bucket("feynman-youtube"));
}
