import {
    extractLinks,
    buildPlainTextDraft,
    sanitizePlainTextPost,
    isGrammarEditSafe
} from "./post_composer.js";

console.log("[Module Loaded] ePublisher algorithms/cartridge_orchestrator.js | Functions: runCartridge");

export const cartridgeMeta = {
    id: "epublisher_universal_plain_text_cartridge",
    name: "ePublisher Universal Plain-Text & Link Cartridge",
    version: "0.3.0"
};

const ALLOWED_CATEGORIES = new Set(["publication", "software", "research", "listing", "update", "general"]);

function safeJsonParse(rawText) {
    if (!rawText || typeof rawText !== "string") return null;
    const trimmed = rawText.trim();
    const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
    const objMatch = candidate.match(/\{[\s\S]*\}/);
    const jsonStr = objMatch ? objMatch[0] : candidate;

    try {
        const parsed = JSON.parse(jsonStr);
        return parsed && typeof parsed === "object" ? parsed : null;
    } catch (_err) {
        return null;
    }
}

function normalizeNonRegexCheck(parsed, links) {
    const p = parsed && typeof parsed === "object" ? parsed : {};
    const rawCategory = typeof p.category === "string" ? p.category.trim().toLowerCase() : "";
    const category = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : "general";

    return {
        category,
        primaryLinkIsRelevant: typeof p.primaryLinkIsRelevant === "boolean"
            ? p.primaryLinkIsRelevant
            : links.length > 0,
        trailingSentenceIsOrphanStub: Boolean(p.trailingSentenceIsOrphanStub)
    };
}

function dropLastSentenceIfOrphanStub(prose, shouldDrop) {
    if (!shouldDrop || !prose) return prose;
    const parts = prose.match(/[^.!?]+[.!?]+(?:\s|$)/g);
    if (!parts || parts.length <= 1) return prose;
    return parts.slice(0, -1).join("").trim();
}

/**
 * Task 1 (Qwen): Non-regex contextual inspection that pattern matching alone cannot judge.
 */
async function inspectNonRegexContext(rawText, links, plainDraft, askQwen, tuners, log) {
    const fallback = normalizeNonRegexCheck(null, links);
    if (typeof askQwen !== "function" || !plainDraft) {
        return fallback;
    }

    const prompt = [
        "Inspect the text and return ONLY one compact JSON object with these exact keys and types:",
        '{"category":"publication","primaryLinkIsRelevant":true,"trailingSentenceIsOrphanStub":false}',
        "Rules for values:",
        '- "category" must be one of: publication, software, research, listing, update, general.',
        '- "primaryLinkIsRelevant" is boolean: true if the detected link(s) point to the subject of the text, false if no links or unrelated.',
        '- "trailingSentenceIsOrphanStub" is boolean: true ONLY if the final sentence of the draft is an incomplete stub/lead-in left over after removing a link (such as "Available at." or "Check it out.").',
        `Detected link count: ${links.length}`,
        `Draft prose: ${plainDraft}`,
        `Source text:\n${rawText.slice(0, 1200)}`
    ].join("\n");

    try {
        const rawReply = await askQwen(prompt, {
            temperature: tuners?.allowLogicModuleOverrides === false ? (tuners?.defaultTemperature ?? 0.0) : 0.0,
            maxTokens: 140
        });
        const parsed = safeJsonParse(rawReply);
        const normalized = normalizeNonRegexCheck(parsed, links);
        log?.(
            `🔍 [Task 1: Non-Regex Check] category=${normalized.category}, primaryLinkRelevant=${normalized.primaryLinkIsRelevant}, orphanStub=${normalized.trailingSentenceIsOrphanStub}`
        );
        return normalized;
    } catch (err) {
        log?.(`⚠️ [Task 1: Non-Regex Check] Skipped (${err.message}); using deterministic check.`);
        return fallback;
    }
}

/**
 * Task 2 (Qwen): Grammar-only proofreader on the already-assembled plain-text prose.
 * Fixes grammar/mechanics only (articles, word order, agreement) without rewriting or adding content.
 */
async function proofreadGrammarOnly(proseToProofread, askQwen, tuners, log) {
    if (typeof askQwen !== "function" || !proseToProofread) {
        return { text: proseToProofread, accepted: false };
    }

    const prompt = [
        "You are a strict grammar proofreader. Fix ONLY grammar and mechanics mistakes in the text below (such as missing articles a/an/the, word order, or subject-verb agreement).",
        "Strict rules:",
        "- Do NOT rewrite sentences in a new style, summarize, expand, or add new facts or opinions.",
        "- Do NOT add emojis, symbols, bullet lists, numbered lists, hashtags, quotes, or commentary.",
        "- Keep all numbers, names, and technical terms unchanged.",
        "- Return ONLY the proofread plain text.",
        "",
        proseToProofread
    ].join("\n");

    try {
        const rawProofread = await askQwen(prompt, {
            temperature: 0.0,
            maxTokens: Math.min(tuners?.maxSubroutineTokens ?? 256, 220)
        });

        const cleanedCandidate = sanitizePlainTextPost(rawProofread, {
            links: [],
            fallbackText: proseToProofread
        });

        if (!isGrammarEditSafe(proseToProofread, cleanedCandidate)) {
            log?.("🛡️ [Task 2: Grammar Guardrail] Edit drifted or altered facts; keeping deterministic prose.");
            return { text: proseToProofread, accepted: false };
        }

        log?.("✍️ [Task 2: Grammar Proofread] Verified grammar-only edit.");
        return { text: cleanedCandidate, accepted: true };
    } catch (err) {
        log?.(`⚠️ [Task 2: Grammar Proofread] Error (${err.message}); keeping deterministic prose.`);
        return { text: proseToProofread, accepted: false };
    }
}

/**
 * Universal 3-step pipeline:
 * 1. Regex link extraction ([] if none) + deterministic buildPlainTextDraft up front.
 * 2. Qwen Task 1 (non-regex contextual check) + Qwen Task 2 (grammar-only proofreader).
 * 3. Plain-text & diff guardrail preserving exact URLs with clean fallback to deterministic draft.
 *
 * @param {string} rawInput
 * @param {Object} [context]
 * @returns {Promise<string>}
 */
export async function runCartridge(rawInput, context = {}) {
    const sourceText = typeof rawInput === "string" ? rawInput.trim() : String(rawInput ?? "").trim();
    const log = typeof context.log === "function" ? context.log : null;
    const askQwen = typeof context.askQwen === "function" ? context.askQwen : null;
    const tuners = context.tuners && typeof context.tuners === "object" ? context.tuners : {};

    if (!sourceText) {
        return "";
    }

    // Step 1: Deterministic regex link extraction ([] when none) + pre-Qwen plain-text draft
    const links = extractLinks(sourceText);
    log?.(`🔗 [Step 1] Regex link extraction -> ${links.length} link(s).`);

    const preDraft = buildPlainTextDraft(sourceText, { links });
    log?.(`🧱 [Step 1] Deterministic plain-text draft built (${preDraft.draft.length} chars).`);

    // Step 2A: Qwen non-regex check (link relevance, orphan stub check, high-level category)
    const nonRegexInfo = await inspectNonRegexContext(
        sourceText,
        links,
        preDraft.plainDraft,
        askQwen,
        tuners,
        log
    );

    const proseAfterStubCheck = dropLastSentenceIfOrphanStub(
        preDraft.plainDraft,
        nonRegexInfo.trailingSentenceIsOrphanStub
    ) || preDraft.plainDraft;

    // Step 2B: Qwen grammar-only proofreader on the completed prose
    const proofreadResult = await proofreadGrammarOnly(proseAfterStubCheck, askQwen, tuners, log);

    // Step 3: Final plain-text & URL guardrail with fallback to deterministic draft
    const activeLinks = links.length > 0 && nonRegexInfo.primaryLinkIsRelevant !== false ? links : links;
    const finalDraft = sanitizePlainTextPost(proofreadResult.text, {
        links: activeLinks,
        fallbackText: preDraft.draft
    });

    return finalDraft || preDraft.draft;
}
