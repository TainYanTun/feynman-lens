use laravel::testing::prelude::*;

#[laravel::test]
async fn the_feynman_page_renders(app: Application) {
    app.get("/feynman").await.assert_ok();
}

#[laravel::test]
async fn the_analyze_endpoint_does_not_fabricate_a_result_without_a_key(app: Application) {
    app.post("/api/feynman/analyze")
        .json(json!({
            "topic": "Osmosis",
            "notes": null,
            "explanation": "Osmosis is when water moves from low to high concentration through a membrane.",
        }))
        .await
        .assert_status(503)
        .assert_json(json!({ "code": "llm_not_configured" }));
}

#[laravel::test]
async fn the_analyze_endpoint_validates_the_explanation(app: Application) {
    app.post("/api/feynman/analyze")
        .json(json!({ "topic": "Osmosis" }))
        .await
        .assert_status(422);
}

#[laravel::test]
async fn the_youtube_endpoint_rejects_a_non_youtube_link(app: Application) {
    app.post("/api/feynman/youtube")
        .json(json!({ "url": "https://example.com/video" }))
        .await
        .assert_status(422)
        .assert_json(json!({
            "source": "youtube",
            "error": "That is not a YouTube video link.",
        }));
}

#[laravel::test]
async fn the_analyze_endpoint_rejects_zero_quiz_questions(app: Application) {
    app.post("/api/feynman/analyze")
        .json(json!({
            "topic": "Osmosis",
            "notes": null,
            "explanation": "Osmosis is water moving through a membrane.",
            "quizCount": 0,
        }))
        .await
        .assert_status(422);
}

#[laravel::test]
async fn the_analyze_endpoint_rejects_more_than_ten_quiz_questions(app: Application) {
    app.post("/api/feynman/analyze")
        .json(json!({
            "topic": "Osmosis",
            "notes": null,
            "explanation": "Osmosis is water moving through a membrane.",
            "quizCount": 11,
        }))
        .await
        .assert_status(422);
}

#[laravel::test]
async fn the_analyze_endpoint_rejects_negative_quiz_questions(app: Application) {
    app.post("/api/feynman/analyze")
        .json(json!({
            "topic": "Osmosis",
            "notes": null,
            "explanation": "Osmosis is water moving through a membrane.",
            "quizCount": -1,
        }))
        .await
        .assert_status(422);
}

#[laravel::test]
async fn the_analyze_endpoint_accepts_ten_quiz_questions(app: Application) {
    app.post("/api/feynman/analyze")
        .json(json!({
            "topic": "Osmosis",
            "notes": null,
            "explanation": "Osmosis is water moving through a membrane.",
            "quizCount": 10,
        }))
        .await
        .assert_status(503)
        .assert_json(json!({ "code": "llm_not_configured" }));
}
