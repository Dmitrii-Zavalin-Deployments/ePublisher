// algorithms/keyword_ranker.js
// Deterministic JavaScript topic detector, token/bigram frequency scorer,
// stopword filter, and local lexicon matcher for ePublisher.
// Uses strictly vendored offline ESM libraries from ../vendor/ (zero internet/API calls).

import { TOPIC_LEXICON, DEFAULT_TOPIC } from "../vendor/publisher_lexicon/topic_keywords.js";
import { removeStopwords, eng } from "../vendor/stopword/dist/stopword.esm.mjs";
import nlp from "../vendor/compromise/builds/three/compromise-three.mjs";

const EXTRA_STOPWORDS = new Set([
  "also", "can", "could", "get", "got", "just", "like", "make", "made",
  "may", "might", "must", "need", "new", "one", "really", "see", "should",
  "still", "take", "thing", "things", "use", "used", "using", "via",
  "want", "way", "well", "will", "work", "works", "would"
]);

/**
 * Strips URLs, normalizes text, and removes stopwords deterministically using
 * the vendored `stopword` ESM library + local domain filler filters.
 */
function tokenizeClean(text) {
  const withoutUrls = String(text || "").replace(/https?:\/\/\S+/gi, " ");
  const rawTokens = withoutUrls
    .toLowerCase()
    .replace(/[^a-z0-9+#\-.\s]/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^[^a-z0-9#]+|[^a-z0-9+]+$/g, ""))
    .filter(Boolean);

  const withoutEnglishStopwords = removeStopwords(rawTokens, eng);

  return withoutEnglishStopwords.filter(
    (tok) => tok.length >= 2 && !EXTRA_STOPWORDS.has(tok) && !/^\d+$/.test(tok)
  );
}

/**
 * Extracts high-signal nouns, noun phrases, and topics locally via the
 * vendored `compromise` ESM library (100% offline).
 */
function extractLocalNlpPhrases(text) {
  const cleanText = String(text || "").replace(/https?:\/\/\S+/gi, " ").trim();
  if (!cleanText) return [];

  const doc = nlp(cleanText);
  const rawTerms = [
    ...doc.nouns().out("array"),
    ...doc.topics().out("array"),
  ];

  const normalized = [];
  const seen = new Set();

  for (const item of rawTerms) {
    const cleanedTokens = tokenizeClean(item);
    if (cleanedTokens.length === 0 || cleanedTokens.length > 3) continue;
    const phrase = cleanedTokens.join(" ");
    if (phrase.length < 2 || seen.has(phrase)) continue;
    seen.add(phrase);
    normalized.push(phrase);
  }

  return normalized;
}

/**
 * Builds candidate 2-word phrases from consecutive clean tokens.
 */
function extractBigrams(tokens) {
  const bigrams = [];
  for (let i = 0; i < tokens.length - 1; i += 1) {
    const a = tokens[i];
    const b = tokens[i + 1];
    if (a && b && a.length >= 2 && b.length >= 2) {
      bigrams.push(`${a} ${b}`);
    }
  }
  return bigrams;
}

/**
 * Formats a keyword or topic phrase into a clean hashtag (#CamelOrLower).
 */
function toHashtag(phrase) {
  const parts = String(phrase || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) return "";
  if (parts.length === 1) return `#${parts[0]}`;

  const camel =
    parts[0] +
    parts
      .slice(1)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join("");
  return `#${camel}`;
}

/**
 * Scores topics in TOPIC_LEXICON deterministically against text and tokens.
 */
function detectTopic(lowerText, tokenSet, termFreq) {
  let bestTopic = DEFAULT_TOPIC;
  let bestScore = -1;

  for (const [topicKey, entry] of Object.entries(TOPIC_LEXICON)) {
    let score = 0;
    const triggers = Array.isArray(entry.triggers) ? entry.triggers : [];
    const audienceKeywords = Array.isArray(entry.keywords) ? entry.keywords : [];

    for (const trig of triggers) {
      const t = String(trig).toLowerCase().trim();
      if (!t) continue;
      if (t.includes(" ")) {
        if (lowerText.includes(t)) score += 3.0;
      } else if (tokenSet.has(t)) {
        score += 2.0 + Math.min(termFreq.get(t) || 0, 3) * 0.5;
      }
    }

    for (const kw of audienceKeywords) {
      const k = String(kw).toLowerCase().trim();
      if (k && lowerText.includes(k)) {
        score += 1.5;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestTopic = topicKey;
    }
  }

  return {
    topic: bestScore > 0 ? bestTopic : DEFAULT_TOPIC,
    score: Math.max(0, bestScore),
  };
}

/**
 * Extracts topic, ranked audience keywords, and hashtags deterministically.
 *
 * @param {string} text
 * @param {Object} [options]
 * @param {number} [options.maxKeywords=6]
 * @param {number} [options.maxHashtags=3]
 */
export function extractTopicAndKeywords(text, options = {}) {
  const maxKeywords = Number.isFinite(options.maxKeywords) ? options.maxKeywords : 6;
  const maxHashtags = Number.isFinite(options.maxHashtags) ? options.maxHashtags : 3;

  const lowerText = String(text || "").toLowerCase();
  const tokens = tokenizeClean(text);
  const bigrams = extractBigrams(tokens);
  const nlpPhrases = extractLocalNlpPhrases(text);

  const termFreq = new Map();
  for (const tok of tokens) {
    termFreq.set(tok, (termFreq.get(tok) || 0) + 1);
  }

  const bigramFreq = new Map();
  for (const bg of bigrams) {
    bigramFreq.set(bg, (bigramFreq.get(bg) || 0) + 1);
  }

  const tokenSet = new Set(tokens);
  const { topic } = detectTopic(lowerText, tokenSet, termFreq);
  const lexiconEntry = TOPIC_LEXICON[topic] || TOPIC_LEXICON[DEFAULT_TOPIC] || {};

  const scoredCandidates = new Map();
  const addScore = (term, pts) => {
    const key = String(term || "").trim().toLowerCase();
    if (!key || key.length < 2) return;
    scoredCandidates.set(key, (scoredCandidates.get(key) || 0) + pts);
  };

  // 1. Score observed single tokens
  for (const [tok, count] of termFreq.entries()) {
    addScore(tok, 1.0 + Math.log2(count + 1) * 1.4);
  }

  // 2. Boost multi-word phrases (stronger signal for search/audience intent)
  for (const [bg, count] of bigramFreq.entries()) {
    addScore(bg, 2.2 + count * 1.2);
  }

  // 3. Boost local compromise NLP nouns & topic entities
  for (const phrase of nlpPhrases) {
    addScore(phrase, phrase.includes(" ") ? 2.6 : 1.8);
  }

  // 4. Boost local lexicon keywords matching the detected topic or input text
  for (const kw of lexiconEntry.keywords || []) {
    const cleanKw = String(kw).toLowerCase().trim();
    if (!cleanKw) continue;
    if (lowerText.includes(cleanKw)) {
      addScore(cleanKw, 4.0);
    } else {
      addScore(cleanKw, 1.6);
    }
  }

  const ranked = Array.from(scoredCandidates.entries())
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .map(([term]) => term);

  // Deduplicate overlapping substring terms slightly so the top keywords stay diverse
  const selectedKeywords = [];
  for (const term of ranked) {
    const isRedundant = selectedKeywords.some(
      (existing) => existing.includes(term) || term.includes(existing)
    );
    if (!isRedundant) {
      selectedKeywords.push(term);
    }
    if (selectedKeywords.length >= maxKeywords) break;
  }

  // Assemble hashtags from lexicon defaults first, then top ranked keywords
  const hashtagPool = [
    ...(Array.isArray(lexiconEntry.hashtags) ? lexiconEntry.hashtags : []),
    ...selectedKeywords.map(toHashtag),
  ];

  const hashtags = [];
  const seenTags = new Set();
  for (const rawTag of hashtagPool) {
    const tag = String(rawTag || "").trim();
    if (!tag.startsWith("#") || tag.length < 2) continue;
    const norm = tag.toLowerCase();
    if (seenTags.has(norm)) continue;
    seenTags.add(norm);
    hashtags.push(tag);
    if (hashtags.length >= maxHashtags) break;
  }

  return {
    topic,
    keywords: selectedKeywords,
    hashtags,
  };
}