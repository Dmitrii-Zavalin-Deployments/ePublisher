# ePublisher — Deterministic Plain-Text Post Composer ✍️📄

**ePublisher** is a lightweight, client-side deterministic post composition agent and workflow tool built with JavaScript, `compromise`, `stopword`, and regular expressions. Instead of relying on cloud APIs, external inference servers, or local LLM/WebGPU models, it extracts high-signal phrases, preserves user casing, formats scannable plain-text posts, and places extracted links cleanly below a blank line—running reliably across both desktop and mobile devices.

🚀 **Live Deployment:** [https://dmitrii-zavalin-deployments.github.io/ePublisher](https://dmitrii-zavalin-deployments.github.io/ePublisher/)

---

## 🌟 Key Features

- **100% Deterministic & Zero-LLM:** Uses `compromise`, `stopword`, and regex link/noise extraction with zero neural models or WebGPU dependencies—every run is fast, predictable, and repeatable.
- **Cross-Device Compatibility (Desktop & Mobile):** Runs smoothly in standard browsers on desktop workstations as well as smartphones and Android devices without requiring desktop GPU/WebGPU hardware or large model downloads.
- **Scannable Plain-Text Formatting:** Breaks key information into concise, dot-separated phrases (`Phrase one. Phrase two. Phrase three.`), capitalizes the start of each phrase, preserves original token casing from your input (such as `3D`, `CAD`, `Python`, `OpenCascade`), and places links cleanly on their own line after a blank line.
- **Local Air-Gapped Clearance & Privacy:** All text processing, link extraction, terminal logs, and exported reports happen locally in the browser with zero external API calls or data sharing.
- **Instant Automatic Boot & Cache Control:** Purges stale browser storage on startup (`cache.js`), initializes the deterministic composer immediately, and includes a one-click **Clear Application Cache & Restart ePublisher** button.
- **One-Click Copy & Report Export:** Copy composed posts directly to the clipboard (`Copy Post`) and export workspace sessions as `.txt` files (`downloadChatAsTxt`) while streaming diagnostics into the **System Terminal** (`logger.js`).

---

## 💻 System & Device Compatibility

Because **ePublisher** does not use WebLLM or local LLM weights, it has minimal hardware overhead:

- **Supported Devices:** Desktop PCs, laptops, tablets, and mobile phones (including Android and iOS browsers).
- **Recommended Browser:** Any modern web browser with ES Module support (Chrome, Edge, Brave, Firefox, Safari, or mobile equivalents).
- **Storage & Network:** Lightweight client-side scripts and vendored NLP modules (`compromise`, `stopword`, and `publisher_lexicon`) under `vendor/`—no multi-megabyte model shards or WASM LLM runtimes required.

---

## 📂 Repository Architecture

The project is structured as a lightweight modular ES Module web application:

```text
ePublisher/
├── algorithms/
│   ├── cartridge_orchestrator.js  # Deterministic composition pipeline orchestrator
│   ├── keyword_ranker.js          # Topic/noun extraction, density weighting & phrase ranking
│   └── post_composer.js           # Regex link extraction, casing preservation, chunking & formatting
├── vendor/
│   ├── compromise/                # Local compromise NLP library for POS, noun & topic tagging
│   ├── publisher_lexicon/
│   │   ├── post_templates.js      # Plain-text composition helpers
│   │   └── topic_keywords.js      # Stopword content-density scoring helper
│   ├── stopword/                  # Local stopword filtering library
│   └── README.md                  # Vendor components & license notes
├── app.js                         # Startup boot sequence, module badge & global UI bindings
├── cache.js                       # LocalStorage, SessionStorage, CacheStorage & IndexedDB cleanup
├── chat.js                        # Input handling, cartridge execution, copy button & report export
├── engine.js                      # Deterministic composition engine readiness state
├── index.html                     # Agent Personnel Specification card, workspace & terminal UI
├── input_recorder.js              # Normalizes and records incoming user text
├── logger.js                      # System Terminal formatter & base path helper
├── style.css                      # Dashboard layout, cards & terminal styling
├── subroutine_runner.js           # Lightweight deterministic step runner utility
├── LICENSE                        # GNU AGPL-3.0 License
└── README.md                      # Project documentation

```

---

## ⚙️ How It Works

1. **Boot & Storage Hygiene (`app.js`, `cache.js`, `engine.js`):** Runs `purgeStorageOnly()`, updates the active module badge from `cartridgeMeta`, and brings the deterministic composition engine online immediately.
2. **Input Recording & Link Extraction (`chat.js`, `input_recorder.js`, `algorithms/post_composer.js`):** Records user input via `recordInput()`, extracts unique HTTP/HTTPS URLs via regex (`extractLinks`), and strips links/noise from the source prose.
3. **Phrase Ranking & Plain-Text Assembly (`algorithms/keyword_ranker.js`, `algorithms/post_composer.js`, `algorithms/cartridge_orchestrator.js`):** Ranks candidate phrases and terms with `compromise` and `stopword`, restores user-provided casing, splits long phrases for quick scanning, capitalizes each phrase segment, and appends extracted links below a blank line.

---

## 📜 Licenses & Attribution

* **Codebase:** This project's source code is open-source and licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**. See the [LICENSE](https://github.com/Dmitrii-Zavalin-Deployments/ePublisher/blob/main/LICENSE) file for full details.
* **Vendor Dependencies (`vendor/`):** Third-party NLP libraries bundled under `vendor/` (`compromise` and `stopword`) are distributed under their respective open-source licenses (MIT License). See the [vendor/README.md](https://github.com/Dmitrii-Zavalin-Deployments/ePublisher/blob/main/vendor/README.md) file for details.
