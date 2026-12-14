import nlp from "../vendor/compromise/builds/three/compromise-three.mjs";
import { removeStopwords, eng } from "../vendor/stopword/dist/stopword.esm.mjs";
import { rankKeywords } from "./keyword_ranker.js";

console.log("[Module Loaded] ePublisher algorithms/post_composer.js | Step 1 Deterministic Composer Ready");

const URL_REGEX = /https?:\/\/[^\s<>"')\]]+/gi;
const MARKDOWN_LINK_REGEX = /\[[^\]]*\]\([^)]*\)/g;
const EMPTY_MARKDOWN_PAIR_REGEX = /\[\s*\]\(\s*\)/g;
const BRACKET_PLACEHOLDER_REGEX = /\[[^\]]*\]/g;
const HASHTAG_TOKEN_REGEX = /(?:^|\s)#[A-Za-z0-9_]+/g;
const EMOJI_AND_DECOR_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}]/gu;
const TRAILING_LINK_LEADIN_REGEX = /\b(?:available\s+(?:now\s+)?(?:at|on|via|from)|check\s+(?:it\s+)?out\s+(?:at|on|via|here)|read\s+more\s+(?:at|on|via|here)|see\s+(?:it\s+)?(?:at|on|via|here)|link(?:\s+is)?(?:\s+at|\s+here)?|url(?:\s+is)?(?:\s+at|\s+here)?)\s*[:\-–—]?\s*$/i;

function cleanTrailingUrlPunctuation(rawUrl) {
    let url = String(rawUrl ?? "").trim();
    while (url && /[.,!?;:]+$/.test(url)) {
        const candidate = url.slice(0, -1);
        const openParens = (candidate.match(/\(/g) || []).length;
        const closeParens = (candidate.match(/\)/g) || []).length;
        if (url.endsWith(")") && closeParens > openParens) {
            url = candidate;
        } else if (!url.endsWith(")")) {
            url = candidate;
        } else {
            break;
        }
    }
    return url;
}

/**
 * Extracts unique HTTP/HTTPS URLs via regex.
 * Returns [] when no links exist.
 *
 * @param {string} rawText
 * @returns {string[]}
 */
export function extractLinks(rawText) {
    const text = typeof rawText === "string" ? rawText : String(rawText ?? "");
    const matches = text.match(URL_REGEX) || [];
    const seen = new Set();
    const links = [];

    for (const match of matches) {
        const cleaned = cleanTrailingUrlPunctuation(match);
        if (!cleaned) continue;
        try {
            const parsed = new URL(cleaned);
            if (parsed.protocol === "http:" || parsed.protocol === "https:") {
                const normalizedUrl = parsed.toString();
                if (!seen.has(normalizedUrl)) {
                    seen.add(normalizedUrl);
                    links.push(normalizedUrl);
                }
            }
        } catch (_err) {
            // Skip invalid URL strings
        }
    }

    return links;
}

function stripLinksAndNoise(text, links = []) {
    let cleaned = String(text ?? "")
        .replace(MARKDOWN_LINK_REGEX, " ")
        .replace(EMPTY_MARKDOWN_PAIR_REGEX, " ")
        .replace(URL_REGEX, " ");

    for (const url of links) {
        if (url && cleaned.includes(url)) {
            cleaned = cleaned.split(url).join(" ");
        }
    }

    cleaned = cleaned
        .replace(EMPTY_MARKDOWN_PAIR_REGEX, " ")
        .replace(BRACKET_PLACEHOLDER_REGEX, " ")
        .replace(HASHTAG_TOKEN_REGEX, " ")
        .replace(EMOJI_AND_DECOR_REGEX, " ")
        .replace(/[`*_~|]/g, " ")
        .replace(TRAILING_LINK_LEADIN_REGEX, "")
        .replace(/\s+([.,!?;:])/g, "$1")
        .replace(/\s+/g, " ")
        .trim();

    return cleaned;
}

/**
 * Extracts the most-used non-stopword words from text using compromise + stopword.
 *
 * @param {string} cleanProse
 * @param {number} [limit=8]
 * @returns {Array<{ word: string, count: number }>}
 */
export function getMostUsedWords(cleanProse, limit = 8) {
    const doc = nlp(String(cleanProse ?? ""));
    const rawTerms = Array.isArray(doc.terms().out("array")) ? doc.terms().out("array") : [];

    const tokens = rawTerms
        .map((t) => String(t ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, ""))
        .filter((w) => w.length > 1 || /^\d+$/.test(w));

    const meaningful = removeStopwords(tokens, eng).filter(
        (w) => (w.length > 1 || /^\d+$/.test(w)) && !/^\d+$/.test(w)
    );

    const counts = new Map();
    for (const word of meaningful) {
        counts.set(word, (counts.get(word) || 0) + 1);
    }

    return Array.from(counts.entries())
        .map(([word, count]) => ({ word, count }))
        .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
        .slice(0, limit);
}

/**
 * Builds short plain-text phrases from ranked topics/nouns and most-used words,
 * and appends any extracted regex links at the end.
 *
 * @param {string} rawInput
 * @param {Object} [options]
 * @returns {{ draft: string, plainDraft: string, links: string[], topPhrases: string[], topWords: Array<{ word: string, count: number }> }}
 */
export function buildPlainTextDraft(rawInput, options = {}) {
    const source = typeof rawInput === "string" ? rawInput : String(rawInput ?? "");
    const links = Array.isArray(options.links) ? options.links : extractLinks(source);
    const cleanProse = stripLinksAndNoise(source, links);

    const topPhrases = rankKeywords(cleanProse, { limit: 6 }).map((item) => item.phrase);
    const topWords = getMostUsedWords(cleanProse, 8);

    // Build short, clean phrases: prefer multi-word ranked phrases first, then pair frequent words
    const shortPhrases = [];
    for (const phrase of topPhrases) {
        if (shortPhrases.length >= 4) break;
        const cleanPhrase = phrase.replace(/[,:;]+/g, "").trim();
        if (cleanPhrase && !shortPhrases.some((p) => p.includes(cleanPhrase) || cleanPhrase.includes(p))) {
            shortPhrases.push(cleanPhrase);
        }
    }

    if (shortPhrases.length < 3 && topWords.length >= 2) {
        for (let i = 0; i < topWords.length - 1 && shortPhrases.length < 4; i += 2) {
            const pair = `${topWords[i].word} ${topWords[i + 1].word}`.trim();
            if (pair && !shortPhrases.includes(pair)) {
                shortPhrases.push(pair);
            }
        }
    }

    const plainDraft = shortPhrases.length > 0
        ? `${shortPhrases.join(". ")}.`
        : topWords.map((w) => w.word).join(", ");

    const draft = links.length > 0 && plainDraft
        ? `${plainDraft}\n\n${links.join("\n")}`
        : (plainDraft || links.join("\n"));

    return {
        draft,
        plainDraft,
        links,
        topPhrases,
        topWords
    };
}

export function sanitizePlainTextPost(candidateText, options = {}) {
    const links = Array.isArray(options.links)
        ? options.links
        : extractLinks(options.fallbackText || candidateText);
    const fallback = typeof options.fallbackText === "string" ? options.fallbackText : "";

    const body = stripLinksAndNoise(candidateText || fallback, links);
    const finalBody = body && !/[.!?]$/.test(body) ? `${body}.` : body;

    if (links.length > 0) {
        return finalBody ? `${finalBody}\n\n${links.join("\n")}` : links.join("\n");
    }
    return finalBody;
}

export function isGrammarEditSafe() {
    return false;
}
