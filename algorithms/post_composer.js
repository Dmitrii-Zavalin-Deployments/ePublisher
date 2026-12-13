import nlp from "../vendor/compromise/builds/three/compromise-three.mjs";
import { removeStopwords, eng } from "../vendor/stopword/dist/stopword.esm.mjs";

console.log("[Module Loaded] ePublisher algorithms/post_composer.js | Functions: extractLinks, buildPlainTextDraft, sanitizePlainTextPost, isGrammarEditSafe");

const URL_REGEX = /https?:\/\/[^\s<>"')\]]+/gi;
const BRACKET_PLACEHOLDER_REGEX = /\[[^\]]*(?:link|url|amazon|ebay|kdp|store|buy|here|video|repo|github)[^\]]*\]/gi;
const HASHTAG_TOKEN_REGEX = /(?:^|\s)#[A-Za-z0-9_]+/g;
const LIST_PREFIX_REGEX = /^(?:\s*(?:[-*•▪▸►◦]|\d+[.)])\s+)/;
const EMOJI_AND_DECOR_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}]/gu;
const TRAILING_LINK_LEADIN_REGEX = /\b(?:available\s+(?:now\s+)?(?:at|on|via|from)|check\s+(?:it\s+)?out\s+(?:at|on|via|here)|read\s+more\s+(?:at|on|via|here)|see\s+(?:it\s+)?(?:at|on|via|here)|link(?:\s+is)?(?:\s+at|\s+here)?|url(?:\s+is)?(?:\s+at|\s+here)?)\s*[:\-–—]?\s*$/i;
const PURE_LINK_STUB_REGEX = /^(?:(?:check\s+(?:it\s+)?out|read\s+more|see\s+(?:more|details)|available|link|url|visit|download|get\s+it)(?:\s+(?:here|now|at|on|via|from))?\s*[:\-–—.]*)+$/i;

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

function stripUrlsAndDanglingLeadins(text, links = []) {
    let result = String(text ?? "").replace(URL_REGEX, " ");
    for (const url of links) {
        if (url && result.includes(url)) {
            result = result.split(url).join(" ");
        }
    }

    // Clean up sentences/clauses where a trailing URL was preceded by "at:", "on:", "available at:", etc.
    result = result
        .replace(/([.!?])\s*(?:at|on|via|from)\s*[:\-–—]?\s*(?=[.!?]|$)/gi, "$1 ")
        .replace(/\s+([.,!?;:])/g, "$1")
        .replace(/\s+/g, " ")
        .trim();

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

    s = s.replace(/^(?:draft|post|rewrite|proofread|output)\s*:\s*/i, "").trim();
    s = s.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim();
    s = s.replace(TRAILING_LINK_LEADIN_REGEX, "").trim();
    s = s.replace(/[,:;–—-]+$/g, "").trim();

    if (!s || PURE_LINK_STUB_REGEX.test(s)) {
        return "";
    }

    if (!/[.!?]$/.test(s)) {
        s += ".";
    }
    return s.charAt(0).toUpperCase() + s.slice(1);
}

function tokenizeMeaningful(text) {
    const doc = nlp(String(text ?? ""));
    const rawTerms = Array.isArray(doc.terms().out("array")) ? doc.terms().out("array") : [];
    const normalized = rawTerms
        .map((t) => String(t ?? "").toLowerCase().replace(/[^a-z0-9.+#-]/g, "").replace(/^[.+-]+|[.+-]+$/g, ""))
        .filter((w) => w.length > 1 || /^\d+$/.test(w));

    return removeStopwords(normalized, eng).filter((w) => w.length > 1 || /^\d+$/.test(w));
}

function scoreAndSelectSentences(cleanProse, maxSentences = 4, maxChars = 460) {
    const doc = nlp(cleanProse);
    const rawSentences = doc.sentences().out("array");
    const splitList = Array.isArray(rawSentences) && rawSentences.length > 0
        ? rawSentences
        : cleanProse.split(/(?<=[.!?])\s+/);

    const normalizedSentences = splitList
        .map(normalizeSentence)
        .filter(Boolean);

    if (normalizedSentences.length === 0) {
        const fallback = normalizeSentence(cleanProse);
        return fallback ? [fallback] : [];
    }

    if (normalizedSentences.length <= maxSentences && normalizedSentences.join(" ").length <= maxChars) {
        return normalizedSentences;
    }

    const termFreq = new Map();
    const sentenceTokens = normalizedSentences.map((s) => {
        const tokens = tokenizeMeaningful(s);
        const nounCount = nlp(s).nouns().length;
        for (const tok of tokens) {
            termFreq.set(tok, (termFreq.get(tok) || 0) + 1);
        }
        return { tokens, nounCount };
    });

    const scored = normalizedSentences.map((sentence, index) => {
        const { tokens, nounCount } = sentenceTokens[index];
        const uniqueTokens = Array.from(new Set(tokens));
        const freqScore = uniqueTokens.reduce((acc, tok) => acc + (termFreq.get(tok) || 1), 0);
        const density = tokens.length > 0 ? freqScore / Math.sqrt(tokens.length) : 0;
        const firstSentenceBoost = index === 0 ? 1.5 : 0;
        const nounBoost = nounCount * 0.4;
        const score = density + firstSentenceBoost + nounBoost;
        return { sentence, index, score };
    });

    const picked = scored
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, maxSentences)
        .sort((a, b) => a.index - b.index);

    const selected = [];
    let currentLen = 0;
    for (const item of picked) {
        const nextLen = currentLen === 0 ? item.sentence.length : currentLen + 1 + item.sentence.length;
        if (selected.length > 0 && nextLen > maxChars) {
            break;
        }
        selected.push(item.sentence);
        currentLen = nextLen;
    }

    return selected.length > 0 ? selected : [normalizedSentences[0]];
}

/**
 * Builds a complete plain-text post BEFORE Qwen runs.
 * Uses regex for links ([] when none), compromise + stopword for universal
 * sentence scoring in original order, and appends links at the bottom when present.
 *
 * @param {string} rawInput
 * @param {Object} [options]
 * @returns {{ draft: string, plainDraft: string, links: string[], semantics: Object }}
 */
export function buildPlainTextDraft(rawInput, options = {}) {
    const source = typeof rawInput === "string" ? rawInput : String(rawInput ?? "");
    const links = Array.isArray(options.links) ? options.links : extractLinks(source);
    const semantics = options.semantics && typeof options.semantics === "object" ? options.semantics : {};

    const proseWithoutUrls = stripUrlsAndDanglingLeadins(source, links)
        .replace(BRACKET_PLACEHOLDER_REGEX, " ")
        .replace(HASHTAG_TOKEN_REGEX, " ")
        .replace(EMOJI_AND_DECOR_REGEX, " ");

    const selectedSentences = scoreAndSelectSentences(proseWithoutUrls, 4, 460);
    const plainDraft = selectedSentences.join(" ").trim();
    const combinedDraft = links.length > 0 && plainDraft
        ? `${plainDraft}\n\n${links.join("\n")}`
        : (plainDraft || links.join("\n"));

    return {
        draft: sanitizePlainTextPost(combinedDraft, { links, fallbackText: combinedDraft }),
        plainDraft,
        links,
        semantics
    };
}

function isMetaCommentaryLine(line) {
    const trimmed = String(line ?? "").trim();
    if (!trimmed) return false;
    return /^(?:here is|here's|polished version|revised version|improved version|proofread version|grammar check|this post|note:|summary:|output:|draft:|rewrite:)/i.test(trimmed);
}

/**
 * Validates that a grammar-proofread candidate stayed faithful to the pre-Qwen prose
 * (did not rewrite/expand dramatically, drop numbers/key tokens, or add meta-talk).
 *
 * @param {string} originalProse
 * @param {string} candidateProse
 * @returns {boolean}
 */
export function isGrammarEditSafe(originalProse, candidateProse) {
    const orig = String(originalProse ?? "").trim();
    const cand = String(candidateProse ?? "").trim();
    if (!orig || !cand) return false;

    if (/^(?:here is|here's|sure,|certainly,|i have|i've|as an ai|this post|no changes needed)/i.test(cand)) {
        return false;
    }

    const lenRatio = cand.length / orig.length;
    if (lenRatio < 0.65 || lenRatio > 1.35) {
        return false;
    }

    const origNumbers = orig.match(/\b\d+(?:[.,]\d+)?\b/g) || [];
    for (const num of origNumbers) {
        if (!cand.includes(num)) {
            return false;
        }
    }

    const origTokens = new Set(tokenizeMeaningful(orig));
    const candTokens = new Set(tokenizeMeaningful(cand));
    if (origTokens.size > 0) {
        let overlap = 0;
        for (const tok of origTokens) {
            if (candTokens.has(tok)) overlap++;
        }
        const retention = overlap / origTokens.size;
        if (retention < 0.72) {
            return false;
        }
    }

    return true;
}

/**
 * Enforces plain-text output (no emojis, symbols, lists, hashtags, bracket placeholders,
 * or meta-commentary) while preserving exact extracted links at the bottom if any.
 *
 * @param {string} candidateText
 * @param {Object} [options]
 * @param {string[]} [options.links]
 * @param {string} [options.fallbackText]
 * @returns {string}
 */
export function sanitizePlainTextPost(candidateText, options = {}) {
    const links = Array.isArray(options.links)
        ? options.links
        : extractLinks(options.fallbackText || candidateText);
    const fallback = typeof options.fallbackText === "string" ? options.fallbackText : "";

    let raw = String(candidateText ?? "").trim();
    if (!raw && fallback) {
        raw = fallback.trim();
    }

    raw = stripUrlsAndDanglingLeadins(raw, links);
    raw = raw.replace(BRACKET_PLACEHOLDER_REGEX, " ");
    raw = raw.replace(HASHTAG_TOKEN_REGEX, " ");
    raw = raw.replace(EMOJI_AND_DECOR_REGEX, " ");

    const lines = raw
        .split(/\r?\n/)
        .map((line) => line.replace(LIST_PREFIX_REGEX, "").trim())
        .map((line) => line.replace(/^[#>*`~-]+|[#>*`~-]+$/g, "").trim())
        .filter((line) => line && !isMetaCommentaryLine(line));

    let cleanedBody = lines.join(" ").replace(/\s+/g, " ").trim();
    cleanedBody = cleanedBody
        .replace(/^(?:draft|post|rewrite|proofread|output)\s*:\s*/i, "")
        .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
        .replace(TRAILING_LINK_LEADIN_REGEX, "")
        .replace(/[,:;–—-]+$/g, "")
        .trim();

    if ((!cleanedBody || PURE_LINK_STUB_REGEX.test(cleanedBody)) && fallback) {
        const fallbackBody = stripUrlsAndDanglingLeadins(fallback, links)
            .replace(BRACKET_PLACEHOLDER_REGEX, " ")
            .replace(HASHTAG_TOKEN_REGEX, " ")
            .replace(EMOJI_AND_DECOR_REGEX, " ")
            .replace(TRAILING_LINK_LEADIN_REGEX, "")
            .replace(/[,:;–—-]+$/g, "")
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
