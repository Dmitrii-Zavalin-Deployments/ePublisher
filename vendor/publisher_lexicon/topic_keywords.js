console.log("[Module Loaded] ePublisher vendor/publisher_lexicon/topic_keywords.js | Domain Topic Lexicon Ready");

/**
 * Clean domain vocabulary for boosting high-signal topic phrases during ranking.
 * All entries are plain lowercase text with no hashtags, symbols, or URLs.
 */
export const DOMAIN_TOPIC_WEIGHTS = {
    // Books, publishing & listings
    "amazon kdp": 2.4,
    "technical handbook": 2.2,
    "reference guide": 2.1,
    "audiobook": 1.8,
    "listing": 1.7,
    "publication": 1.7,
    "documentation": 1.8,

    // Local-first AI, WebGPU & NLP
    "webgpu": 2.5,
    "local-first": 2.4,
    "browser ai": 2.3,
    "inference pipeline": 2.2,
    "inference pipelines": 2.2,
    "quantized models": 2.2,
    "client-side nlp": 2.1,
    "nlp filtering": 2.0,
    "qwen2": 2.2,
    "offline execution": 2.1,
    "zero cloud": 2.1,

    // Engineering, simulation & CAD/mesh
    "computational fluid dynamics": 2.4,
    "cfd solver": 2.3,
    "cad mesh": 2.2,
    "mesh generation": 2.2,
    "voxelization": 2.1,
    "opencascade": 2.2,
    "simulation": 2.0,
    "automation pipeline": 2.1,
    "test coverage": 1.9,

    // Aerospace, energy & hardware R&D
    "ocean energy": 2.3,
    "power stations": 2.1,
    "flight physics": 2.2,
    "aerospace": 2.2,
    "hardware": 1.9,
    "prototype": 1.9
};

/**
 * Returns a domain boost score (default 1.0) for a normalized lowercase phrase.
 * Matches exact phrases and multi-word domain terms cleanly.
 *
 * @param {string} phrase
 * @returns {number}
 */
export function getDomainTopicBoost(phrase) {
    if (typeof phrase !== "string") return 1.0;
    const normalized = phrase
        .toLowerCase()
        .replace(/[#\[\]<>_*`~]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    if (!normalized) return 1.0;
    if (Object.prototype.hasOwnProperty.call(DOMAIN_TOPIC_WEIGHTS, normalized)) {
        return DOMAIN_TOPIC_WEIGHTS[normalized];
    }

    let bestBoost = 1.0;
    for (const [term, weight] of Object.entries(DOMAIN_TOPIC_WEIGHTS)) {
        if (normalized.includes(term) && weight > bestBoost) {
            bestBoost = weight;
        }
    }

    return bestBoost;
}
