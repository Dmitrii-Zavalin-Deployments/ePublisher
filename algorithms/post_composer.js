// algorithms/post_composer.js
// Deterministic JavaScript formatter and character/link budget guard for ePublisher.
// Builds scannable 1-2 phrase posts, attaches audience hashtags, keeps the product
// link cleanly at the end, and validates any Qwen2-0.5B polish pass against strict rules.

const URL_REGEX = /https?:\/\/[^\s<>()]+/gi;

/**
 * Extracts the last (or primary) HTTP/HTTPS product URL from user input.
 */
export function extractUrlFromText(text) {
  const matches = String(text || "").match(URL_REGEX);
  if (!matches || matches.length === 0) return "";
  const rawUrl = matches[matches.length - 1];
  return rawUrl.replace(/[),.;!?]+$/, "");
}

/**
 * Removes the extracted product URL from the body text so it isn't duplicated
 * during keyword extraction or phrase compression.
 */
export function stripUrlFromText(text, urlToStrip = "") {
  let cleaned = String(text || "");
  if (urlToStrip) {
    cleaned = cleaned.split(urlToStrip).join(" ");
  }
  cleaned = cleaned.replace(URL_REGEX, " ");
  return cleaned.replace(/\s+/g, " ").trim();
}

/**
 * Normalizes 1-2 hook phrases into crisp, scannable copy.
 */
function formatHookBlock(hookPhrases = []) {
  const cleaned = (Array.isArray(hookPhrases) ? hookPhrases : [hookPhrases])
    .map((p) => String(p || "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 2)
    .map((phrase) => (/[.!?]$/.test(phrase) ? phrase : `${phrase}.`));

  return cleaned.join(" ");
}

/**
 * Truncates hook copy cleanly on a word boundary so hashtags and the product link
 * always fit within `maxChars`.
 */
function trimToFitBudget(text, allowedChars) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (allowedChars <= 0) return "";
  if (clean.length <= allowedChars) return clean;
  if (allowedChars <= 3) return clean.slice(0, allowedChars);

  const slice = clean.slice(0, allowedChars - 1);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > Math.floor(allowedChars * 0.55) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,:;.\-\s]+$/, "")}…`;
}

/**
 * Enforces exact character ceiling while preserving hashtags and the end product URL.
 */
function enforceCharacterAndLinkBudget({ hookText, hashtags = [], productUrl = "", maxChars = 280 }) {
  const limit = Number.isFinite(Number(maxChars)) && Number(maxChars) >= 60 ? Number(maxChars) : 280;
  const cleanUrl = String(productUrl || "").trim();
  const cleanTags = Array.from(
    new Set(
      (Array.isArray(hashtags) ? hashtags : [])
        .map((t) => String(t || "").trim())
        .filter((t) => t.startsWith("#") && t.length > 1)
    )
  );

  // Reserve space for trailing URL first (always preserved)
  const urlSuffix = cleanUrl ? `\n${cleanUrl}` : "";
  const remainingAfterUrl = limit - urlSuffix.length;

  // Fit as many high-priority hashtags as fit comfortably alongside the hook
  let chosenTags = [...cleanTags];
  let tagsSuffix = chosenTags.length > 0 ? `\n${chosenTags.join(" ")}` : "";

  while (chosenTags.length > 0 && remainingAfterUrl - tagsSuffix.length < 45) {
    chosenTags.pop();
    tagsSuffix = chosenTags.length > 0 ? `\n${chosenTags.join(" ")}` : "";
  }

  const hookBudget = Math.max(20, remainingAfterUrl - tagsSuffix.length);
  const fittedHook = trimToFitBudget(hookText, hookBudget);

  return `${fittedHook}${tagsSuffix}${urlSuffix}`.trim();
}

/**
 * Assembles the initial deterministic draft post from template + hook phrases +
 * audience keywords/hashtags + trailing product URL.
 */
export function assembleDraftPost({
  template,
  hookPhrases = [],
  keywords = [],
  hashtags = [],
  productUrl = "",
  maxChars = 280,
}) {
  const hookBlock = formatHookBlock(hookPhrases);
  const leadKeyword = Array.isArray(keywords) && keywords.length > 0 ? keywords[0] : "";

  let rawComposed = hookBlock;
  if (template && typeof template.format === "function") {
    rawComposed = template.format({
      hook: hookBlock,
      keyword: leadKeyword,
      hasLink: Boolean(productUrl),
    });
  } else if (template && typeof template.pattern === "string") {
    rawComposed = template.pattern
      .replace(/\{hook\}/g, hookBlock)
      .replace(/\{keyword\}/g, leadKeyword)
      .replace(/\s+/g, " ")
      .trim();
  }

  return enforceCharacterAndLinkBudget({
    hookText: rawComposed || hookBlock,
    hashtags,
    productUrl,
    maxChars,
  });
}

/**
 * Validates Qwen2-0.5B's polished candidate against strict ePublisher invariants:
 * - No meta-commentary or hallucinated URLs
 * - Preserves required hashtags and exact product URL at the end
 * - Respects maxChars ceiling
 */
export function polishAndEnforcePost({
  draftPost,
  polishedCandidate,
  productUrl = "",
  hashtags = [],
  maxChars = 280,
}) {
  const fallback = String(draftPost || "").trim();
  let candidate = String(polishedCandidate || "").trim();

  if (!candidate) {
    return fallback;
  }

  // Strip common LLM wrapper prefixes/quotes
  candidate = candidate
    .replace(/^(here('s| is) (the |your )?(polished )?(post|tweet)\s*:\s*)/i, "")
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim();

  // Reject candidates that contain obvious LLM refusal/meta chatter
  if (/^(sure|certainly|i can|below is|note:)/i.test(candidate)) {
    return fallback;
  }

  // Strip any URLs or hashtags from candidate body so we re-attach exact verified ones cleanly
  const candidateBodyOnly = candidate
    .replace(URL_REGEX, " ")
    .replace(/#[a-z0-9_]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (candidateBodyOnly.length < 15) {
    return fallback;
  }

  return enforceCharacterAndLinkBudget({
    hookText: candidateBodyOnly,
    hashtags,
    productUrl,
    maxChars,
  });
}
