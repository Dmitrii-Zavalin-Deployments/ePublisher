console.log("[Module Loaded] ePublisher vendor/publisher_lexicon/post_templates.js | Plain-Text Templates Ready");

/**
 * Plain-text-only post templates for ePublisher.
 * Rules enforced across all templates:
 * - No emojis or decorative symbols
 * - No bullet points, numbered lists, or markdown formatting
 * - No hashtags (#)
 * - No bracket placeholders ([Link], [Amazon Link], etc.)
 * - Links (when present) are appended cleanly at the end by post_composer / cartridge_orchestrator
 */
export const PLAIN_TEXT_TEMPLATES = {
    book: [
        "Published a new technical guide covering {topics}. {summary}",
        "New book release focused on {topics}. {summary}",
        "Sharing a practical reference on {topics} for builders and readers. {summary}"
    ],
    tool: [
        "Built a local tool focused on {topics}. {summary}",
        "Working on a practical workflow for {topics}. {summary}",
        "Sharing notes on a new utility for {topics}. {summary}"
    ],
    article: [
        "Wrote up notes on {topics}. {summary}",
        "Sharing a breakdown of {topics}. {summary}",
        "Published technical notes covering {topics}. {summary}"
    ],
    listing: [
        "Listing available for {topics}. {summary}",
        "Sharing item details for {topics}. {summary}"
    ],
    update: [
        "Progress update on {topics}. {summary}",
        "Sharing a quick update on {topics}. {summary}"
    ],
    general: [
        "Notes on {topics}. {summary}",
        "Sharing a plain overview of {topics}. {summary}"
    ]
};

/**
 * Resolves a plain-text template for a given content type and fills verified slots cleanly.
 * Never leaves unfilled `{placeholders}` or `[bracket tags]` behind.
 *
 * @param {Object} [params]
 * @param {string} [params.itemType="general"]
 * @param {string[]} [params.topics=[]]
 * @param {string} [params.summary=""]
 * @param {number} [params.variantIndex=0]
 * @returns {string}
 */
export function renderPlainTextTemplate(params = {}) {
    const typeKey = typeof params.itemType === "string" && params.itemType.trim()
        ? params.itemType.trim().toLowerCase()
        : "general";

    const pool = PLAIN_TEXT_TEMPLATES[typeKey] || PLAIN_TEXT_TEMPLATES.general;
    const idx = Number.isInteger(params.variantIndex) && params.variantIndex >= 0
        ? params.variantIndex % pool.length
        : 0;

    const cleanTopics = Array.isArray(params.topics)
        ? params.topics
            .map((t) => String(t ?? "").replace(/[#\[\]<>_*`~]/g, "").trim())
            .filter(Boolean)
            .slice(0, 3)
        : [];

    const topicsText = cleanTopics.length > 0
        ? cleanTopics.join(", ")
        : "this project";

    let summaryText = typeof params.summary === "string"
        ? params.summary.replace(/\[[^\]]*\]/g, "").replace(/#[A-Za-z0-9_]+/g, "").replace(/\s+/g, " ").trim()
        : "";

    if (summaryText && !/[.!?]$/.test(summaryText)) {
        summaryText += ".";
    }

    let rendered = pool[idx]
        .replace(/\{topics\}/g, topicsText)
        .replace(/\{summary\}/g, summaryText);

    // Strip any leftover template braces or bracket tokens just in case
    rendered = rendered
        .replace(/\{[^}]*\}/g, "")
        .replace(/\[[^\]]*\]/g, "")
        .replace(/\s+/g, " ")
        .trim();

    if (rendered && !/[.!?]$/.test(rendered)) {
        rendered += ".";
    }

    return rendered;
}
