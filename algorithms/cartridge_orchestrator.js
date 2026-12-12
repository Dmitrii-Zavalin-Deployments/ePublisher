// algorithms/cartridge_orchestrator.js
// Main entry point for the ePublisher algorithm cartridge.
//
// Pipeline:
// 1. Record input via input_recorder.js & separate trailing/embedded product URLs from body text.
// 2. Run deterministic JS topic detection, keyword ranking, and audience hashtag selection
//    via ./keyword_ranker.js (zero API calls).
// 3. Condense long source text into 1-2 short, scannable phrases (using deterministic JS
//    extraction plus Qwen2-0.5B via runtime.askQwen where helpful).
// 4. Assemble via ./post_composer.js + ../vendor/publisher_lexicon/post_templates.js,
//    enforce character/link budget, run a light natural phrasing pass with Qwen2-0.5B,
//    and verify the final post deterministically in JS.

import { recordInput } from "../input_recorder.js";
import { extractTopicAndKeywords } from "./keyword_ranker.js";
import {
  assembleDraftPost,
  polishAndEnforcePost,
  extractUrlFromText,
  stripUrlFromText,
} from "./post_composer.js";
import { pickPostTemplate } from "../vendor/publisher_lexicon/post_templates.js";

export const cartridgeMeta = {
  id: "epublisher_social_cartridge",
  name: "ePublisher Catchy Post & Link Cartridge",
  version: "0.1.0",
  description:
    "Turns long text into a short, scannable social/forum post with audience keywords, hashtags, and end link using JS + light Qwen2-0.5B.",
};

/**
 * Splits long text into clean sentences deterministically in JS.
 */
function splitIntoSentences(text) {
  return String(text || "")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Deterministic JS fallback compression into 1-2 short phrases when Qwen is
 * unavailable or returns empty/overlong output.
 */
function compressPhrasesDeterministic(bodyText, keywords = []) {
  const sentences = splitIntoSentences(bodyText);
  if (sentences.length === 0) {
    return [bodyText.trim()].filter(Boolean);
  }

  const kwLower = keywords.map((k) => String(k).toLowerCase());
  const scored = sentences.map((sentence, idx) => {
    const lower = sentence.toLowerCase();
    let score = idx === 0 ? 2.0 : 0.5;
    for (const kw of kwLower) {
      if (kw && lower.includes(kw)) score += 1.5;
    }
    const len = sentence.length;
    if (len >= 25 && len <= 140) score += 1.0;
    if (len > 220) score -= 1.0;
    return { sentence, score, idx };
  });

  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  const picked = scored
    .slice(0, 2)
    .sort((a, b) => a.idx - b.idx)
    .map((item) => item.sentence.replace(/[.!?]+$/, "").trim());

  return picked.length > 0 ? picked : [sentences[0].trim()];
}

/**
 * Step 3: Compresses long text into 1-2 short, scannable phrases using
 * Qwen2-0.5B via askQwen when available, with deterministic JS fallback.
 */
async function compressToScannablePhrases({ bodyText, topic, keywords, askQwen, log }) {
  const fallbackPhrases = compressPhrasesDeterministic(bodyText, keywords);

  if (typeof askQwen !== "function") {
    return fallbackPhrases;
  }

  const clippedSource = bodyText.slice(0, 1800);
  const prompt = [
    `Topic: ${topic}`,
    `Key terms: ${keywords.slice(0, 5).join(", ") || "none"}`,
    "Task: Distill the core idea of the source text below into 1 or 2 short, punchy phrases (max 120 chars total) that make a busy reader stop, scan quickly, and want to click the link.",
    "Preserve the exact meaning. Do not use hashtags or quotes around the whole output.",
    "",
    `Source text:\n${clippedSource}`,
  ].join("\n");

  try {
    const raw = await askQwen(prompt, {
      stepName: "compress_hook_phrases",
      systemPrompt:
        "You write concise, scannable 1-2 phrase hooks for social/forum posts. Keep it brief, clear, and faithful to the source.",
      temperature: 0.2,
      maxTokens: 96,
    });

    const cleaned = String(raw || "")
      .replace(/^["']+|["']+$/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!cleaned || cleaned.length > 220) {
      log(`[${cartridgeMeta.name}] Hook compression fallback to deterministic JS.`);
      return fallbackPhrases;
    }

    const lines = cleaned
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    return lines.length > 0 ? lines.slice(0, 2) : [cleaned];
  } catch (err) {
    log(`[${cartridgeMeta.name}] Hook compression warning (${err.message}); using JS fallback.`);
    return fallbackPhrases;
  }
}

/**
 * Step 4b: Light natural polish pass with Qwen2-0.5B while keeping
 * keywords, hashtags, link, and character budget intact via post_composer.js.
 */
async function polishPostWithQwen({ draftPost, productUrl, keywords, hashtags, maxChars, askQwen, log }) {
  if (typeof askQwen !== "function") {
    return polishAndEnforcePost({
      draftPost,
      polishedCandidate: draftPost,
      productUrl,
      keywords,
      hashtags,
      maxChars,
    });
  }

  const prompt = [
    `Polish this short social/forum post so it reads naturally and catches attention on a quick scan, while keeping the core idea, hashtags, and exact link at the end.`,
    `Keep total length under ${maxChars} characters.`,
    productUrl ? `Required link at end: ${productUrl}` : "No link provided.",
    `Target hashtags: ${hashtags.join(" ") || "none"}`,
    "",
    `Draft post:\n${draftPost}`,
  ].join("\n");

  try {
    const candidate = await askQwen(prompt, {
      stepName: "polish_post_copy",
      systemPrompt:
        "Polish short social/forum posts to sound natural, crisp, and clickable without fluff or invented facts.",
      temperature: 0.25,
      maxTokens: 140,
    });

    return polishAndEnforcePost({
      draftPost,
      polishedCandidate: candidate,
      productUrl,
      keywords,
      hashtags,
      maxChars,
    });
  } catch (err) {
    log(`[${cartridgeMeta.name}] Polish pass warning (${err.message}); keeping deterministic draft.`);
    return polishAndEnforcePost({
      draftPost,
      polishedCandidate: draftPost,
      productUrl,
      keywords,
      hashtags,
      maxChars,
    });
  }
}

/**
 * Executes the ePublisher workflow for a user query / source text.
 *
 * @param {string} rawQuery
 * @param {Object} runtime
 * @param {Function} [runtime.askQwen]
 * @param {Function} [runtime.log]
 * @param {Object} [runtime.tuners]
 * @returns {Promise<string>} Final ready-to-copy post string
 */
export async function runCartridge(rawQuery, runtime = {}) {
  const log = typeof runtime.log === "function" ? runtime.log : () => {};
  const askQwen = runtime.askQwen;
  const maxChars =
    runtime.tuners && Number.isFinite(Number(runtime.tuners.maxPostChars))
      ? Number(runtime.tuners.maxPostChars)
      : 280;

  // 1. Input recording & link/body separation
  const recorded = recordInput(rawQuery, { cartridge: cartridgeMeta.id });
  const productUrl = extractUrlFromText(recorded);
  const bodyText = stripUrlFromText(recorded, productUrl) || recorded;

  log(
    `[${cartridgeMeta.name}] Recorded input (${recorded.length} chars), link=${
      productUrl ? "found" : "none"
    }.`
  );

  if (!bodyText.trim()) {
    return productUrl
      ? `Check this out: ${productUrl}`
      : "Paste your text or product details to generate a short scannable post.";
  }

  // 2. Deterministic keyword/topic scoring & audience tag selection
  const analysis = extractTopicAndKeywords(bodyText, {
    maxKeywords: 6,
    maxHashtags: 3,
  });
  log(
    `[Keyword Ranker] topic="${analysis.topic}", keywords=[${analysis.keywords.join(
      ", "
    )}], tags=[${analysis.hashtags.join(" ")}]`
  );

  // 3. Compression of long text into 1-2 short, scannable phrases
  const hookPhrases = await compressToScannablePhrases({
    bodyText,
    topic: analysis.topic,
    keywords: analysis.keywords,
    askQwen,
    log,
  });

  // 4a. Template assembly + character budget enforcement
  const template = pickPostTemplate({
    topic: analysis.topic,
    hasLink: Boolean(productUrl),
  });

  const draftPost = assembleDraftPost({
    template,
    hookPhrases,
    keywords: analysis.keywords,
    hashtags: analysis.hashtags,
    productUrl,
    maxChars,
  });

  // 4b. Light natural polish pass + final JS budget/link guard
  const finalPost = await polishPostWithQwen({
    draftPost,
    productUrl,
    keywords: analysis.keywords,
    hashtags: analysis.hashtags,
    maxChars,
    askQwen,
    log,
  });

  log(`[${cartridgeMeta.name}] Final post ready (${finalPost.length}/${maxChars} chars).`);
  return finalPost;
}
