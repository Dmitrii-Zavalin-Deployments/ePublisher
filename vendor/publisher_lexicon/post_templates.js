// vendor/publisher_lexicon/post_templates.js
// Constant local post hook & call-to-action (CTA) templates for ePublisher.
// Designed for quick visual scanning, 1-2 punchy phrases, and a clean link at the end.
// Runs 100% locally with zero network or API calls.

export const POST_TEMPLATES = {
  books_publishing_kdp: [
    {
      id: "kdp_hook_read",
      pattern: "{hook} Practical guide built for fast reference.",
      format: ({ hook, hasLink }) =>
        hasLink
          ? `${hook} Read the full guide here:`
          : `${hook} Practical technical reference.`,
    },
    {
      id: "kdp_hook_edition",
      pattern: "{hook} Structured step by step for hands-on builders.",
      format: ({ hook, hasLink }) =>
        hasLink
          ? `${hook} Get the book here:`
          : `${hook} Hands-on technical breakdown.`,
    },
  ],

  hardware_marketplace_ebay: [
    {
      id: "ebay_spec_ready",
      pattern: "{hook} Ready for immediate dispatch.",
      format: ({ hook, hasLink }) =>
        hasLink
          ? `${hook} View listing & specs:`
          : `${hook} Hardware & component details.`,
    },
    {
      id: "ebay_tested_unit",
      pattern: "{hook} Checked specs and clear condition notes.",
      format: ({ hook, hasLink }) =>
        hasLink
          ? `${hook} See full listing:`
          : `${hook} Verified hardware notes.`,
    },
  ],

  software_webgpu_ai: [
    {
      id: "tool_local_first",
      pattern: "{hook} Runs locally with zero cloud lock-in.",
      format: ({ hook, hasLink }) =>
        hasLink
          ? `${hook} Try or inspect it here:`
          : `${hook} Local-first architecture notes.`,
    },
    {
      id: "tool_deterministic",
      pattern: "{hook} Deterministic logic paired with lightweight local AI.",
      format: ({ hook, hasLink }) =>
        hasLink
          ? `${hook} Check out the build:`
          : `${hook} Deterministic pipeline breakdown.`,
    },
  ],

  aerospace_engineering: [
    {
      id: "aero_sim_hook",
      pattern: "{hook} Focused on real physics and repeatable modeling.",
      format: ({ hook, hasLink }) =>
        hasLink
          ? `${hook} Explore the details:`
          : `${hook} Engineering & simulation notes.`,
    },
  ],

  ocean_energy_marine: [
    {
      id: "ocean_systems_hook",
      pattern: "{hook} Built around practical marine & power mechanics.",
      format: ({ hook, hasLink }) =>
        hasLink
          ? `${hook} See the full breakdown:`
          : `${hook} Marine & power engineering notes.`,
    },
  ],

  general_tech: [
    {
      id: "scan_hook_link",
      pattern: "{hook}",
      format: ({ hook, hasLink }) =>
        hasLink
          ? `${hook} Full details:`
          : `${hook}`,
    },
    {
      id: "curiosity_short",
      pattern: "{hook} Worth a quick look if you build or ship tools.",
      format: ({ hook, hasLink }) =>
        hasLink
          ? `${hook} More info here:`
          : `${hook}`,
    },
  ],
};

/**
 * Deterministically selects a post template for the detected topic.
 *
 * @param {Object} [opts]
 * @param {string} [opts.topic]
 * @param {boolean} [opts.hasLink]
 */
export function pickPostTemplate({ topic = "general_tech", hasLink = false } = {}) {
  const pool =
    POST_TEMPLATES[topic] ||
    POST_TEMPLATES.general_tech;

  if (!Array.isArray(pool) || pool.length === 0) {
    return {
      id: "fallback_direct",
      pattern: "{hook}",
      format: ({ hook }) => hook,
    };
  }

  // Prefer templates whose CTA aligns with whether a link is present
  if (hasLink) {
    const linkTemplate = pool.find((t) => /here:|listing:|specs:|build:|details:/i.test(t.format({ hook: "X", hasLink: true })));
    if (linkTemplate) return linkTemplate;
  }

  return pool[0];
}
