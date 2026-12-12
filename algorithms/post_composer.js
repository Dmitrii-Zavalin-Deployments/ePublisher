import nlp from "../vendor/compromise/builds/three/compromise-three.mjs";
import { removeStopwords, eng } from "../vendor/stopword/dist/stopword.esm.mjs";

console.log("[Module Loaded] ePublisher algorithms/post_composer.js | Functions: extractLinks, buildPlainTextDraft, sanitizePlainTextPost");

const URL_REGEX = /https?:\/\/[^\s<>"')\]]+/gi;
const BRACKET_PLACEHOLDER_REGEX = /\[[^\]]*(?:link|url|amazon|ebay|kdp|store|buy|here)[^\]]*\]/gi;
const HASHTAG_TOKEN_REGEX = /(?:^|\s)#[A-Za-z0-9_]+/g;
const LIST_PREFIX_REGEX = /^(?:\s*(?:[-*•▪▸►◦]|\d+[.)])\s+)/;
const EMOJI_AND_DECOR_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}]/gu;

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
 * Extracts unique HTTP/HTTPS URLs from raw text via regex.
 * Returns [] when no links are present.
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
            // Ignore malformed URL candidates
        }
    }

    return links;
}

function stripUrlsFromText(text, links = []) {
    let result = String(text ?? "").replace(URL_REGEX, " ");
    for (const url of links) {
        if (url && result.includes(url)) {
            result = result.split(url).join(" ");
        }
    }
    return result;
}

function normalizeSentence(sentence) {
    let s = String(sentence ?? "")
        .replace(BRACKET_PLACEHOLDER_REGEX, " ")
        .replace(HASHTAG_TOKEN_REGEX, " ")
        .replace(EMOJI_AND_DECOR_REGEX, " ")
        .replace(/[`*_~|]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    s = s.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim();
    if (!s) return "";

    if (!/[.!?]$/.test(s)) {
        s += ".";
    }
    return s.charAt(0).toUpperCase() + s.slice(1);
}

function extractSalientPhrases(proseText) {
    const doc = nlp(proseText);
    const nounPhrases = doc.nouns().out("array") || [];
    const topics = doc.topics().out("array") || [];

    const candidates = [...topics, ...nounPhrases]
        .map((item) => {
            const tokens = String(item ?? "")
                .toLowerCase()
                .replace(/[^a-z0-9\s-]/g, " ")
                .trim()
                .split(/\s+/)
                .filter(Boolean);
            const filtered = removeStopwords(tokens, eng).filter(
                (tok) => tok.length > 1 && !/^\d+$/.test(tok)
            );
            return filtered.join(" ").trim();
        })
        .filter((phrase) => phrase.length >= 3);

    const unique = [];
    const seen = new Set();
    for (const phrase of candidates) {
        const key = phrase.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            unique.push(phrase);
        }
        if (unique.length >= 6) break;
    }
    return unique;
}

function splitCleanSentences(proseText) {
    const doc = nlp(proseText);
    const rawSentences = doc.sentences().out("array");
    const list = Array.isArray(rawSentences) && rawSentences.length > 0
        ? rawSentences
        : proseText.split(/(?<=[.!?])\s+/);

    return list
        .map(normalizeSentence)
        .filter((s) => s.length >= 8);
}

/**
 * Builds a complete plain-text draft BEFORE Qwen runs.
 * Strips raw URLs from prose, avoids lists/emojis/hashtags/placeholders,
 * and appends extracted links cleanly at the end when present.
 * @param {string} rawInput
 * @param {Object} [options]
 * @returns {{ draft: string, plainDraft: string, links: string[], keywords: string[], semantics: Object }}
 */
export function buildPlainTextDraft(rawInput, options = {}) {
    const source = typeof rawInput === "string" ? rawInput : String(rawInput ?? "");
    const links = Array.isArray(options.links) ? options.links : extractLinks(source);
    const semantics = options.semantics && typeof options.semantics === "object" ? options.semantics : {};

    const proseWithoutUrls = stripUrlsFromText(source, links)
        .replace(BRACKET_PLACEHOLDER_REGEX, " ")
        .replace(HASHTAG_TOKEN_REGEX, " ")
        .replace(EMOJI_AND_DECOR_REGEX, " ");

    const keywords = extractSalientPhrases(proseWithoutUrls);
    const sentences = splitCleanSentences(proseWithoutUrls);

    let bodySentences = sentences.slice(0, 3);
    if (bodySentences.length === 0) {
        if (keywords.length > 0) {
            bodySentences = [normalizeSentence(`Sharing notes on ${keywords.slice(0, 3).join(", ")}`)];
        } else {
            bodySentences = [normalizeSentence(proseWithoutUrls)];
        }
    }

    const plainDraft = bodySentences.filter(Boolean).join(" ").trim();
    const draft = links.length > 0
        ? `${plainDraft}\n\n${links.join("\n")}`
        : plainDraft;

    return {
        draft: sanitizePlainTextPost(draft, { links, fallbackText: draft }),
        plainDraft,
        links,
        keywords,
        semantics
    };
}

function isMetaCommentaryLine(line) {
    const trimmed = String(line ?? "").trim();
    if (!trimmed) return false;
    return /^(?:here is|here's|polished version|revised version|improved version|this post|note:|summary:|output:)/i.test(trimmed);
}

/**
 * Enforces plain-text output (no emojis, lists, hashtags, bracket placeholders,
 * or meta-commentary) while preserving exact extracted links at the end if any.
 * @param {string} candidateText
 * @param {Object} [options]
 * @param {string[]} [options.links]
 * @param {string} [options.fallbackText]
 * @returns {string}
 */
export function sanitizePlainTextPost(candidateText, options = {}) {
    const links = Array.isArray(options.links) ? options.links : extractLinks(options.fallbackText || candidateText);
    const fallback = typeof options.fallbackText === "string" ? options.fallbackText : "";

    let raw = String(candidateText ?? "").trim();
    if (!raw && fallback) {
        raw = fallback.trim();
    }

    // Strip any URLs first so we can re-anchor verified links cleanly at the bottom
    raw = stripUrlsFromText(raw, links);
    raw = raw.replace(BRACKET_PLACEHOLDER_REGEX, " ");
    raw = raw.replace(HASHTAG_TOKEN_REGEX, " ");
    raw = raw.replace(EMOJI_AND_DECOR_REGEX, " ");

    const lines = raw
        .split(/\r?\n/)
        .map((line) => line.replace(LIST_PREFIX_REGEX, "").trim())
        .map((line) => line.replace(/^[#>*`~-]+|[#>*`~-]+$/g, "").trim())
        .filter((line) => line && !isMetaCommentaryLine(line));

    let cleanedBody = lines.join(" ").replace(/\s+/g, " ").trim();
    cleanedBody = cleanedBody.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim();

    if (!cleanedBody && fallback) {
        const fallbackBody = stripUrlsFromText(fallback, links)
            .replace(BRACKET_PLACEHOLDER_REGEX, " ")
            .replace(HASHTAG_TOKEN_REGEX, " ")
            .replace(EMOJI_AND_DECOR_REGEX, " ")
            .replace(/\s+/g, " ")
            .trim();
        cleanedBody = fallbackBody;
    }

    if (cleanedBody && !/[.!?]$/.test(cleanedBody)) {
        cleanedBody += ".";
    }

    if (links.length > 0) {
        return cleanedBody ? `${cleanedBody}\n\n${links.join("\n")}` : links.join("\n");
    }

    return cleanedBody;
}
