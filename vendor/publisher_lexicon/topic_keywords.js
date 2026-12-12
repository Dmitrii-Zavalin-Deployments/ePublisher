// vendor/publisher_lexicon/topic_keywords.js
// Constant local topic dictionary, audience search keywords, and hashtags
// for ePublisher. Runs 100% offline/locally with zero network or API calls.

export const DEFAULT_TOPIC = "general_tech";

export const TOPIC_LEXICON = {
  aerospace_engineering: {
    label: "Aerospace & Propulsion Engineering",
    triggers: [
      "aerospace", "propulsion", "flight", "orbital", "rocket", "aerodynamics",
      "airfoil", "avionics", "trajectory", "reentry", "thrust", "spacecraft",
      "cfd", "navier", "stokes", "fluid dynamics", "mesh", "cad"
    ],
    keywords: [
      "aerospace engineering",
      "fluid dynamics",
      "cfd simulation",
      "cad modeling",
      "flight mechanics",
      "propulsion systems"
    ],
    hashtags: [
      "#Aerospace",
      "#Engineering",
      "#CFD"
    ]
  },

  ocean_energy_marine: {
    label: "Ocean Power & Marine Systems",
    triggers: [
      "ocean", "marine", "tidal", "wave", "hydro", "buoy", "offshore",
      "subsea", "maritime", "fundy", "currents", "turbine", "trl", "water"
    ],
    keywords: [
      "ocean power",
      "marine engineering",
      "wave energy",
      "tidal power",
      "offshore systems",
      "hydrodynamics"
    ],
    hashtags: [
      "#OceanTech",
      "#MarineEngineering",
      "#CleanEnergy"
    ]
  },

  software_webgpu_ai: {
    label: "Local AI, WebGPU & Software Architecture",
    triggers: [
      "webgpu", "llm", "qwen", "wasm", "javascript", "typescript", "python",
      "c++", "linux", "ubuntu", "github", "gitlab", "offline", "local-first",
      "deterministic", "cartridge", "algorithm", "browser", "open source", "agpl"
    ],
    keywords: [
      "local ai",
      "webgpu",
      "offline software",
      "deterministic workflow",
      "open source tools",
      "browser compute"
    ],
    hashtags: [
      "#WebGPU",
      "#LocalAI",
      "#OpenSource"
    ]
  },

  books_publishing_kdp: {
    label: "Technical Books, Guides & Publishing (KDP)",
    triggers: [
      "book", "kdp", "kindle", "paperback", "audiobook", "chapter", "edition",
      "author", "guide", "manual", "handbook", "reference", "published", "read"
    ],
    keywords: [
      "technical book",
      "engineering guide",
      "kindle ebook",
      "paperback edition",
      "reference manual",
      "self publishing"
    ],
    hashtags: [
      "#AmazonKDP",
      "#TechBooks",
      "#IndieAuthor"
    ]
  },

  hardware_marketplace_ebay: {
    label: "Hardware, Components & Marketplace Listings (eBay)",
    triggers: [
      "ebay", "listing", "hardware", "sensor", "module", "board", "unit",
      "condition", "tested", "shipping", "parts", "equipment", "specs", "price"
    ],
    keywords: [
      "hardware listing",
      "tested equipment",
      "electronic module",
      "industrial parts",
      "direct shipping",
      "spec verified"
    ],
    hashtags: [
      "#eBayFinds",
      "#Hardware",
      "#TechGear"
    ]
  },

  general_tech: {
    label: "General Engineering & Digital Projects",
    triggers: [
      "project", "build", "system", "pipeline", "tool", "workflow", "design",
      "data", "performance", "automation", "release", "update", "solution"
    ],
    keywords: [
      "engineering workflow",
      "automation tool",
      "system design",
      "practical guide",
      "project release",
      "fast execution"
    ],
    hashtags: [
      "#BuildInPublic",
      "#Engineering",
      "#Tech"
    ]
  }
};
