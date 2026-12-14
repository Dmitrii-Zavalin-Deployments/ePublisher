import { extractLinks, buildPlainTextDraft, sanitizePlainTextPost } from "./post_composer.js";

console.log("[Module Loaded] ePublisher algorithms/cartridge_orchestrator.js | Step 1 Zero-Qwen Mode");

export const cartridgeMeta = {
    id: "epublisher_step1_deterministic_cartridge",
    name: "ePublisher Step 1 Deterministic Cartridge",
    version: "0.4.0-step1"
};

/**
 * Step 1 pipeline (100% deterministic, zero Qwen calls):
 * 1. Extract links via regex ([] if none) and strip links/noise from text.
 * 2. Use compromise + stopword to find top words/phrases and build short plain-text phrases.
 * 3. Append extracted links at the end if any exist.
 *
 * @param {string} rawInput
 * @param {Object} [context]
 * @returns {Promise<string>}
 */
export async function runCartridge(rawInput, context = {}) {
    const sourceText = typeof rawInput === "string" ? rawInput.trim() : String(rawInput ?? "").trim();
    const log = typeof context.log === "function" ? context.log : null;

    if (!sourceText) {
        return "";
    }

    const links = extractLinks(sourceText);
    log?.(`🔗 [Step 1] Extracted ${links.length} link(s) via regex.`);

    const built = buildPlainTextDraft(sourceText, { links });
    log?.(`🧩 [Step 1] Top phrases: ${built.topPhrases.join(" | ") || "none"}`);
    log?.(`📊 [Step 1] Top words: ${built.topWords.map((w) => `${w.word}(${w.count})`).join(", ") || "none"}`);

    const output = sanitizePlainTextPost(built.draft, {
        links,
        fallbackText: built.draft
    });

    log?.(`✅ [Step 1] Deterministic plain-text output ready (${output.length} chars).`);
    return output;
}
