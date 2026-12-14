import nlp from "../vendor/compromise/builds/three/compromise-three.mjs";
import { removeStopwords, eng } from "../vendor/stopword/dist/stopword.esm.mjs";
import { rankKeywords } from "./keyword_ranker.js";

console.log("[Module Loaded] ePublisher algorithms/post_composer.js | Scannable Phrase & Casing Composer Ready");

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
            // Skip malformed URL strings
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
 * Builds a case-preservation map directly from the user's raw text so tokens with
 * intentional casing (e.g. "3D", "CAD", "Python", "OpenCascade", "APIs") keep it.
 *
 * @param {string} rawText
 * @returns {Map<string, string>}
 */
function buildUserCaseMap(rawText) {
    const caseMap = new Map();
    const text = typeof rawText === "string" ? rawText : String(rawText ?? "");
    const withoutUrls = text.replace(MARKDOWN_LINK_REGEX, " ").replace(URL_REGEX, " ");
    const rawTokens = withoutUrls.match(/[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*/g) || [];

    for (const tok of rawTokens) {
        const key = tok.toLowerCase();
        const hasUpper = /[A-Z]/.test(tok);
        if (!hasUpper) continue;

        const existing = caseMap.get(key);
        // Prefer mixed-case / acronym / digit-letter forms over all-caps headings if both appear
        if (!existing) {
            caseMap.set(key, tok);
        } else if (existing === existing.toUpperCase() && tok !== tok.toUpperCase()) {
            caseMap.set(key, tok);
        }
    }

    return caseMap;
}

function applyCasingToPhrase(phrase, caseMap) {
    if (!phrase) return "";
    const words = phrase.split(/\s+/).filter(Boolean);
    const casedWords = words.map((w) => {
        const mapped = caseMap?.get(w.toLowerCase());
        return mapped || w;
    });
    return capitalizePhraseStart(casedWords.join(" "));
}

function capitalizePhraseStart(phrase) {
    const s = String(phrase ?? "").trim();
    if (!s) return "";
    // Capitalize first alphabetic character even if preceded by digits/punctuation (e.g., "3d cad" -> "3D cad" -> "3D CAD")
    return s.replace(/^([^A-Za-z]*)([a-z])/, (_match, prefix, ch) => `${prefix}${ch.toUpperCase()}`);
}

/**
 * Splits overly long phrases into tighter, fast-to-scan sub-phrases (max ~3 words each)
 * without losing key terms.
 *
 * @param {string} phrase
 * @param {number} [maxWordsPerChunk=3]
 * @returns {string[]}
 */
function splitLongPhrase(phrase, maxWordsPerChunk = 3) {
    const words = String(phrase ?? "").trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    if (words.length <= maxWordsPerChunk) return [words.join(" ")];

    const chunks = [];
    for (let i = 0; i < words.length; i += maxWordsPerChunk) {
        const chunk = words.slice(i, i + maxWordsPerChunk).join(" ").trim();
        if (chunk) {
            chunks.push(chunk);
        }
    }

    // Avoid a tiny 1-word trailing orphan chunk if we can attach or keep it clean
    if (chunks.length > 1) {
        const last = chunks[chunks.length - 1];
        const lastWords = last.split(/\s+/);
        if (lastWords.length === 1 && lastWords[0].length < 4) {
            const prev = chunks[chunks.length - 2];
            if (prev.split(/\s+/).length < 4) {
                chunks[chunks.length - 2] = `${prev} ${last}`;
                chunks.pop();
            }
        }
    }

    return chunks;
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
        (w) => w.length > 1 && !/^\d+$/.test(w)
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

function formatLinksBlock(links = [], linkPrefix = "") {
    if (!Array.isArray(links) || links.length === 0) return "";
    const prefix = typeof linkPrefix === "string" ? linkPrefix : "";
    return links.map((url) => `${prefix}${url}`).join("\n");
}

function capitalizeEachDotPhrase(prose) {
    const parts = String(prose ?? "")
        .split(/\.\s*/)
        .map((p) => p.replace(/[.!?]+$/g, "").trim())
        .filter(Boolean)
        .map(capitalizePhraseStart);

    return parts.length > 0 ? `${parts.join(". ")}.` : "";
}

/**
 * Builds scannable plain-text phrases from ranked topics/nouns and top words,
 * preserves user casing, splits long phrases for quick scanning, and appends
 * extracted regex links cleanly below a blank line.
 *
 * @param {string} rawInput
 * @param {Object} [options]
 * @returns {{ draft: string, plainDraft: string, links: string[], topPhrases: string[], topWords: Array<{ word: string, count: number }> }}
 */
export function buildPlainTextDraft(rawInput, options = {}) {
    const source = typeof rawInput === "string" ? rawInput : String(rawInput ?? "");
    const links = Array.isArray(options.links) ? options.links : extractLinks(source);
    const linkPrefix = typeof options.linkPrefix === "string" ? options.linkPrefix : "";
    const caseMap = buildUserCaseMap(source);
    const cleanProse = stripLinksAndNoise(source, links);

    const ranked = rankKeywords(cleanProse, { limit: 8 });
    const topPhrases = ranked.map((item) => applyCasingToPhrase(item.phrase, caseMap));
    const topWords = getMostUsedWords(cleanProse, 8).map((entry) => ({
        word: caseMap.get(entry.word.toLowerCase()) || entry.word,
        count: entry.count
    }));

    const scannablePhrases = [];
    const seenLower = new Set();

    const pushPhrase = (rawPhrase) => {
        const cased = applyCasingToPhrase(rawPhrase, caseMap);
        if (!cased) return;
        const chunks = splitLongPhrase(cased, 3);
        for (const chunk of chunks) {
            const finalChunk = capitalizePhraseStart(chunk.replace(/[,:;]+/g, "").trim());
            const norm = finalChunk.toLowerCase();
            if (!finalChunk || seenLower.has(norm)) continue;

            // Avoid near-duplicate substring chunks already captured
            const alreadyCovered = Array.from(seenLower).some(
                (existing) => existing.includes(norm) || norm.includes(existing)
            );
            if (alreadyCovered) continue;

            seenLower.add(norm);
            scannablePhrases.push(finalChunk);
            if (scannablePhrases.length >= 6) return;
        }
    };

    for (const phrase of topPhrases) {
        pushPhrase(phrase);
        if (scannablePhrases.length >= 5) break;
    }

    if (scannablePhrases.length < 3 && topWords.length >= 2) {
        for (let i = 0; i < topWords.length - 1 && scannablePhrases.length < 5; i += 2) {
            const pair = `${topWords[i].word} ${topWords[i + 1].word}`.trim();
            pushPhrase(pair);
        }
    }

    const plainDraft = scannablePhrases.length > 0
        ? `${scannablePhrases.join(". ")}.`
        : capitalizeEachDotPhrase(topWords.map((w) => w.word).join(". "));

    const linksBlock = formatLinksBlock(links, linkPrefix);
    const draft = linksBlock && plainDraft
        ? `${plainDraft}\n\n${linksBlock}`
        : (plainDraft || linksBlock);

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
    const linkPrefix = typeof options.linkPrefix === "string" ? options.linkPrefix : "";
    const fallback = typeof options.fallbackText === "string" ? options.fallbackText : "";

    const rawBody = stripLinksAndNoise(candidateText || fallback, links);
    const finalBody = capitalizeEachDotPhrase(rawBody);
    const linksBlock = formatLinksBlock(links, linkPrefix);

    if (linksBlock) {
        return finalBody ? `${finalBody}\n\n${linksBlock}` : linksBlock;
    }
    return finalBody;
}

export function isGrammarEditSafe() {
    return false;
}
