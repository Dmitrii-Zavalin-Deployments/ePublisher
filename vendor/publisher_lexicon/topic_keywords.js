import { removeStopwords, eng } from "../stopword/dist/stopword.esm.mjs";

console.log("[Module Loaded] ePublisher vendor/publisher_lexicon/topic_keywords.js | Universal Stopword Signal Scorer Ready");

/**
 * Computes an objective, domain-agnostic information-density multiplier (1.0 to 1.5)
 * using stopword survival ratio rather than hardcoded topic weights.
 *
 * @param {string} phrase
 * @returns {number}
 */
export function getStopwordDensityWeight(phrase) {
    if (typeof phrase !== "string") return 1.0;

    const tokens = phrase
        .toLowerCase()
        .replace(/[^\w\s-]/g, " ")
        .trim()
        .split(/\s+/)
        .filter((w) => w.length > 1 || /^\d+$/.test(w));

    if (tokens.length === 0) return 1.0;

    const contentTokens = removeStopwords(tokens, eng).filter(
        (w) => w.length > 1 || /^\d+$/.test(w)
    );

    const survivalRatio = contentTokens.length / tokens.length;
    return Number((1.0 + survivalRatio * 0.5).toFixed(3));
}
