use laravel::prelude::*;

use crate::http::handlers::feynman;

pub fn routes(route: &mut Router) {
    route.get("/", feynman::show);
    route.get("/feynman", feynman::show);
    route.get("/welcome", feynman::show);

    route.fallback(async || laravel::abort(404));
}
