import * as webllm from "./vendor/webllm/index.js";
import { logTerm, getBasePath } from "./logger.js";

console.log("[Module Loaded] ePublisher engine.js | Functions: bootManagerEngine, getEngine, generate");

let engine = null;
let isBooting = false;
const selectedModel = "Qwen2-0.5B-Instruct-q4f16_1-MLC";

function buildAppConfig() {
    const baseUrl = getBasePath();
    return {
        model_list: [
            {
                model: `${baseUrl}vendor/qwen2-0.5b/`,
                model_id: selectedModel,
                model_lib: `${baseUrl}vendor/webllm/Qwen2-0.5B-Instruct-q4f16_1_cs1k-webgpu.wasm`
            }
        ]
    };
}

/**
 * Silent warm-up to pre-compile WebGPU execution shaders on the loaded engine instance.
 * @param {Object} engineInstance
 */
async function warmupEngine(engineInstance) {
    if (!engineInstance) {
        logTerm("⚠️ Engine unavailable for warm-up sequence.");
        return;
    }

    logTerm("🔥 [engine.js -> warmupEngine] Sending initialization warm-up payload...");

    try {
        const stream = await engineInstance.chat.completions.create({
            messages: [
                { role: "system", content: "" },
                { role: "user", content: "OK" }
            ],
            temperature: 0.0,
            max_tokens: 16,
            stream: true
        });

        for await (const _chunk of stream) {
            // Drain stream to finish shader compilation
        }

        logTerm("🔥 WebGPU shader compilation & warm-up sequence completed successfully.");
    } catch (err) {
        logTerm(`⚠️ Warm-up minor note: ${err.message}`);
    }
}

export async function bootManagerEngine() {
    if (isBooting) return;
    isBooting = true;

    const history = document.getElementById("chat-history");
    const inputField = document.getElementById("chat-input");
    const sendBtn = document.getElementById("send-btn");
    const statusBadge = document.getElementById("engine-status-badge");

    if (statusBadge) {
        statusBadge.className = "status-badge loading";
        statusBadge.innerText = "⏳ Engine Booting...";
    }

    logTerm("🚀 [engine.js -> bootManagerEngine] Boot sequence initiated...");

    if (engine) {
        logTerm("🧹 Unloading previous WebGPU engine instance...");
        try {
            await engine.unload();
        } catch (_e) {}
        engine = null;
    }

    logTerm(`⚡ Initializing local WebGPU engine for model: ${selectedModel}`);
    if (history) {
        history.innerHTML = `<div class="chat-msg chat-rob"><b>ePublisher:</b> Initializing local WebGPU engine... Please wait.</div>`;
        history.scrollTop = history.scrollHeight;
    }

    try {
        if (!webllm || !webllm.CreateMLCEngine) {
            throw new Error("Local WebLLM module failed to load from ./vendor/webllm/index.js.");
        }

        // Pre-flight check for desktop-grade WebGPU workgroup storage support
        if (navigator.gpu) {
            const adapter = await navigator.gpu.requestAdapter();

            if (!adapter) {
                throw new Error(
                    "WebGPU adapter unavailable. Please restart the browser or check if hardware acceleration is enabled in your browser."
                );
            }

            if (adapter.limits && adapter.limits.maxComputeWorkgroupStorageSize < 32768) {
                throw new Error(
                    `Unsupported device: Constrained GPU detected (workgroup storage limit: ${adapter.limits.maxComputeWorkgroupStorageSize} bytes). Recommended device to run: desktop computer or laptop with Microsoft Windows (Desktop WebGPU 32KB+ required).`
                );
            }
        } else {
            throw new Error(
                "Unsupported device: WebGPU is not supported in this browser environment. Recommended device to run: desktop computer or laptop with Microsoft Windows."
            );
        }

        const appConfig = buildAppConfig();

        engine = await webllm.CreateMLCEngine(selectedModel, {
            appConfig,
            initProgressCallback: async (progress) => {
                const pct = Math.round((progress.progress || 0) * 100);
                logTerm(`⚡ WebGPU Loading [${pct}%]: ${progress.text}`);

                if (progress.text && progress.text.includes("Finish loading on WebGPU")) {
                    logTerm("⚡ WebGPU engine finished loading reported by progress callback.");
                }
            }
        });

        await warmupEngine(engine);

        if (history) {
            history.innerHTML = `<div class="chat-msg chat-rob"><b>ePublisher:</b> Local Qwen2-0.5B WebGPU engine is ready. Paste text or product details + link to compose a scannable post.</div>`;
            history.scrollTop = history.scrollHeight;
        }

        if (inputField) {
            inputField.disabled = false;
            inputField.placeholder = "Paste source text or product details + link for ePublisher...";
        }
        if (sendBtn) {
            sendBtn.disabled = false;
        }

        if (statusBadge) {
            statusBadge.className = "status-badge running";
            statusBadge.innerText = "🟢 Engine Running";
        }
        logTerm("🟢 ePublisher WebGPU engine is online!");
        isBooting = false;
    } catch (err) {
        logTerm(`🔴 CRITICAL WebGPU Error: ${err.message}`);
        if (history) {
            history.innerHTML += `<div class="chat-msg chat-rob" style="color: #a61c1c;"><b>ePublisher:</b> WebGPU Error: ${err.message}.</div>`;
            history.scrollTop = history.scrollHeight;
        }
        if (statusBadge) {
            statusBadge.className = "status-badge error";
            statusBadge.innerText = "🔴 Boot Failed";
        }
        isBooting = false;
    }
}

export function getEngine() {
    return engine;
}

/**
 * Executes a single non-streaming completion against the loaded Qwen2-0.5B engine.
 * Designed to be passed as `generate` into `createSubroutineRunner(...)`.
 *
 * @param {Object} params
 * @param {string} params.prompt
 * @param {string} [params.systemPrompt=""]
 * @param {number} [params.temperature=0.0]
 * @param {number} [params.maxTokens=256]
 * @returns {Promise<string>}
 */
export async function generate({ prompt, systemPrompt = "", temperature = 0.0, maxTokens = 256 }) {
    if (!engine) {
        await bootManagerEngine();
    }
    if (!engine) {
        throw new Error("ePublisher WebGPU engine is not initialized.");
    }

    const messages = [];
    if (systemPrompt && systemPrompt.trim().length > 0) {
        messages.push({ role: "system", content: systemPrompt });
    }
    messages.push({ role: "user", content: prompt });

    const reply = await engine.chat.completions.create({
        messages,
        temperature,
        max_tokens: maxTokens,
        stream: false
    });

    return reply?.choices?.[0]?.message?.content ?? "";
}