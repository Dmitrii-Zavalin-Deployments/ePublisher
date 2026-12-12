import { extractLinks, buildPlainTextDraft, sanitizePlainTextPost } from "./post_composer.js";

console.log("[Module Loaded] ePublisher algorithms/cartridge_orchestrator.js | Functions: runCartridge");

export const cartridgeMeta = {
    id: "epublisher_plain_text_cartridge",
    name: "ePublisher Plain-Text & Link Cartridge v0.2.0",
    version: "0.2.0"
};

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

function normalizeSemantics(parsed, links) {
    const p = parsed && typeof parsed === "object" ? parsed : {};
    return {
        itemType: typeof p.itemType === "string" && p.itemType.trim() ? p.itemType.trim() : "general",
        audience: typeof p.audience === "string" && p.audience.trim() ? p.audience.trim() : "general readers",
        coreTakeaway: typeof p.coreTakeaway === "string" && p.coreTakeaway.trim() ? p.coreTakeaway.trim() : "",
        hasRelevantLink: typeof p.hasRelevantLink === "boolean" ? p.hasRelevantLink : links.length > 0
    };
}

function isPoorPolishCandidate(polishedBody, fallbackBody) {
    if (!polishedBody) return true;
    if (polishedBody.length < Math.min(20, fallbackBody.length * 0.4)) return true;
    if (polishedBody.length > Math.max(420, fallbackBody.length * 2.2)) return true;
    if (/^(?:here is|here's|sure,|certainly,|i have|i've|as an ai|this post)/i.test(polishedBody)) return true;
    return false;
}

/**
 * Stage 2A: Use Qwen2-0.5B to identify semantic details that regex/NLP alone cannot determine.
 */
async function inspectSemanticsWithQwen(rawText, links, preDraft, askQwen, tuners, log) {
    const fallbackSemantics = normalizeSemantics(null, links);
    if (typeof askQwen !== "function") {
        return fallbackSemantics;
    }

    const prompt = [
        "Analyze the source text and return ONLY a single compact JSON object with these keys:",
        '{"itemType":"book|tool|article|listing|update|other","audience":"short audience label","coreTakeaway":"one short plain sentence","hasRelevantLink":boolean}',
        `Detected links count: ${links.length}`,
        `Pre-draft summary: ${preDraft.plainDraft}`,
        `Source text:\n${rawText.slice(0, 1200)}`
    ].join("\n\n");

    try {
        const rawReply = await askQwen(prompt, {
            temperature: tuners?.allowLogicModuleOverrides === false ? (tuners?.defaultTemperature ?? 0.0) : 0.0,
            maxTokens: 160
        });
        const parsed = safeJsonParse(rawReply);
        const normalized = normalizeSemantics(parsed, links);
        log?.(`🧠 [Stage 2A] Semantics -> type=${normalized.itemType}, audience=${normalized.audience}, hasLink=${normalized.hasRelevantLink}`);
        return normalized;
    } catch (err) {
        log?.(`⚠️ [Stage 2A] Semantic inspection skipped (${err.message}). Using deterministic defaults.`);
        return fallbackSemantics;
    }
}

/**
 * Stage 2B: Ask Qwen2-0.5B to lightly smooth the ALREADY-BUILT plain-text draft for natural phrasing.
 * Never invents links or adds formatting symbols/lists/hashtags.
 */
async function polishDraftWithQwen(preDraft, semantics, askQwen, tuners, log) {
    if (typeof askQwen !== "function" || !preDraft.plainDraft) {
        return preDraft.draft;
    }

    const prompt = [
        "Rewrite the draft below into natural, clear, human-sounding plain text.",
        "Rules:",
        "- Keep the meaning accurate to the draft.",
        "- Output PLAIN TEXT ONLY: no emojis, no symbols, no bullet lists, no numbered lists, no hashtags, no quotes, no commentary.",
        "- Do NOT add or invent URLs.",
        `Context: type=${semantics.itemType}, audience=${semantics.audience}.`,
        `Draft:\n${preDraft.plainDraft}`
    ].join("\n");

    try {
        const polishedRaw = await askQwen(prompt, {
            temperature: tuners?.allowLogicModuleOverrides === false ? (tuners?.defaultTemperature ?? 0.0) : 0.15,
            maxTokens: Math.min(tuners?.maxSubroutineTokens ?? 256, 220)
        });

        const sanitizedBody = sanitizePlainTextPost(polishedRaw, {
            links: [],
            fallbackText: preDraft.plainDraft
        });

        if (isPoorPolishCandidate(sanitizedBody, preDraft.plainDraft)) {
            log?.("🛡️ [Stage 3] Polish rejected by guardrail; keeping deterministic pre-Qwen draft.");
            return preDraft.draft;
        }

        const finalOutput = sanitizePlainTextPost(sanitizedBody, {
            links: preDraft.links,
            fallbackText: preDraft.draft
        });

        log?.("✨ [Stage 3] Natural phrasing applied with link & plain-text guardrails.");
        return finalOutput;
    } catch (err) {
        log?.(`⚠️ [Stage 3] Polish error (${err.message}); falling back to deterministic pre-Qwen draft.`);
        return preDraft.draft;
    }
}

/**
 * Executes the 3-stage ePublisher pipeline:
 * 1. Regex link extraction ([] if none) + pre-Qwen deterministic plain-text draft.
 * 2. Qwen semantic inspection + natural phrasing polish on the existing draft.
 * 3. Guardrail check preserving exact URLs, stripping formatting/meta-talk, with fallback.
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

    // Stage 1: Regex link extraction ([] when none) + deterministic pre-Qwen plain-text draft
    const links = extractLinks(sourceText);
    log?.(`🔗 [Stage 1] Regex extracted ${links.length} link(s).`);

    const preDraft = buildPlainTextDraft(sourceText, { links });
    log?.(`📝 [Stage 1] Built pre-Qwen plain-text draft (${preDraft.draft.length} chars).`);

    // Stage 2: Qwen identifies semantic context and lightly smooths the pre-built draft
    const semantics = await inspectSemanticsWithQwen(sourceText, links, preDraft, askQwen, tuners, log);
    const polishedOrFallback = await polishDraftWithQwen(
        { ...preDraft, semantics },
        semantics,
        askQwen,
        tuners,
        log
    );

    // Stage 3: Final strict guardrail check (exact URLs preserved, plain text only, fallback safe)
    const guardedOutput = sanitizePlainTextPost(polishedOrFallback, {
        links,
        fallbackText: preDraft.draft
    });

    return guardedOutput || preDraft.draft;
}
