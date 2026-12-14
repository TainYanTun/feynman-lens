use laravel::prelude::*;

use crate::http::handlers::{feynman, welcome};

pub fn routes(route: &mut Router) {
    route.get("/", feynman::show);
    route.get("/feynman", feynman::show);
    route.get("/welcome", welcome::show);

    route.fallback(async || laravel::abort(404));
}
