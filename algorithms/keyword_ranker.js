import nlp from "../vendor/compromise/builds/three/compromise-three.mjs";
import { removeStopwords, eng } from "../vendor/stopword/dist/stopword.esm.mjs";

console.log("[Module Loaded] ePublisher algorithms/keyword_ranker.js | Functions: rankKeywords, extractTopPhrases");

const URL_REGEX = /https?:\/\/[^\s<>"')\]]+/gi;
const HASHTAG_REGEX = /#[A-Za-z0-9_]+/g;
const EMOJI_AND_SYMBOL_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}]/gu;

function cleanCandidatePhrase(rawPhrase) {
    if (typeof rawPhrase !== "string" && typeof rawPhrase !== "number") {
        return "";
    }

    let cleaned = String(rawPhrase)
        .replace(URL_REGEX, " ")
        .replace(HASHTAG_REGEX, " ")
        .replace(EMOJI_AND_SYMBOL_REGEX, " ")
        .replace(/[_#`~*<>[\]{}|\\]+/g, " ")
        .replace(/[^\w\s-]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();

    if (!cleaned) return "";

    const words = cleaned
        .split(/\s+/)
        .map((w) => w.replace(/^-+|-+$/g, ""))
        .filter((w) => w.length > 1 && !/^\d+$/.test(w));

    if (words.length === 0) return "";

    const filtered = removeStopwords(words, eng).filter(
        (w) => w.length > 1 && !/^\d+$/.test(w)
    );

    if (filtered.length === 0) return "";

    const phrase = filtered.join(" ").trim();
    if (phrase.length < 3 || phrase.length > 64) {
        return "";
    }

    return phrase;
}

function countOccurrences(haystackLower, phraseLower) {
    if (!haystackLower || !phraseLower) return 0;
    const escaped = phraseLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`, "g");
    const matches = haystackLower.match(regex);
    return matches ? matches.length : 1;
}

/**
 * Ranks clean noun and topic phrases from text using compromise and stopword.
 * Never returns empty strings, comma-led junk, or raw tags.
 *
 * @param {string} rawText
 * @param {Object} [options]
 * @param {number} [options.limit=8]
 * @returns {Array<{ phrase: string, score: number, source: string }>}
 */
export function rankKeywords(rawText, options = {}) {
    const text = typeof rawText === "string" ? rawText : String(rawText ?? "");
    const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : 8;

    const cleanInput = text
        .replace(URL_REGEX, " ")
        .replace(EMOJI_AND_SYMBOL_REGEX, " ")
        .replace(/\s+/g, " ")
        .trim();

    if (!cleanInput) {
        return [];
    }

    const doc = nlp(cleanInput);
    const topics = Array.isArray(doc.topics().out("array")) ? doc.topics().out("array") : [];
    const nouns = Array.isArray(doc.nouns().out("array")) ? doc.nouns().out("array") : [];

    const lowerText = cleanInput.toLowerCase();
    const scoredMap = new Map();

    const addEntries = (items, baseWeight, sourceLabel) => {
        items.forEach((rawItem, idx) => {
            const phrase = cleanCandidatePhrase(rawItem);
            if (!phrase) return;

            const freq = countOccurrences(lowerText, phrase);
            const wordCount = phrase.split(/\s+/).length;
            const multiWordBonus = wordCount >= 2 ? 1.25 : 0.85;
            const positionBonus = Math.max(0, 1.5 - idx * 0.1);
            const score = Number(((baseWeight + freq * 1.4 + positionBonus) * multiWordBonus).toFixed(3));

            const existing = scoredMap.get(phrase);
            if (!existing || score > existing.score) {
                scoredMap.set(phrase, {
                    phrase,
                    score,
                    source: sourceLabel
                });
            }
        });
    };

    addEntries(topics, 3.0, "topic");
    addEntries(nouns, 2.0, "noun");

    return Array.from(scoredMap.values())
        .sort((a, b) => b.score - a.score || a.phrase.localeCompare(b.phrase))
        .slice(0, limit);
}

/**
 * Convenience helper returning just the ranked phrase strings.
 *
 * @param {string} rawText
 * @param {Object} [options]
 * @returns {string[]}
 */
export function extractTopPhrases(rawText, options = {}) {
    return rankKeywords(rawText, options)
        .map((entry) => entry.phrase)
        .filter(Boolean);
}
