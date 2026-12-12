import { logTerm } from "./logger.js";
import { getEngine, bootManagerEngine, generate } from "./engine.js";
import { recordInput } from "./input_recorder.js";
import { createSubroutineRunner } from "./subroutine_runner.js";
import { runCartridge, cartridgeMeta } from "./algorithms/cartridge_orchestrator.js";

console.log("[Module Loaded] chat.js | Functions: sendChatMessage, handleChatKeydown, downloadChatAsTxt, getCurrentTuners");

let isExecuting = false;
let subroutineRunner = null;

function getRunner() {
    if (!subroutineRunner) {
        subroutineRunner = createSubroutineRunner({
            generate,
            getTuners: getCurrentTuners,
            log: logTerm
        });
    }
    return subroutineRunner;
}

/**
 * Reads current values from the Engine Tuners panel in index.html.
 */
export function getCurrentTuners() {
    const sliderTemp = document.getElementById("slider-temp");
    const sliderTokens = document.getElementById("slider-tokens");
    const toggleExtremeTemp = document.getElementById("toggle-extreme-temp");
    const toggleExtremeTokens = document.getElementById("toggle-extreme-tokens");
    const toggleOverrides = document.getElementById("toggle-strict-js-tuners");

    return {
        defaultTemperature: sliderTemp ? parseFloat(sliderTemp.value) : 0.0,
        maxSubroutineTokens: sliderTokens ? parseInt(sliderTokens.value, 10) : 256,
        unlockExtremeTemp: Boolean(toggleExtremeTemp && toggleExtremeTemp.checked),
        unlockExtremeTokens: Boolean(toggleExtremeTokens && toggleExtremeTokens.checked),
        allowLogicModuleOverrides: toggleOverrides ? Boolean(toggleOverrides.checked) : true
    };
}

export function handleChatKeydown(event) {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        sendChatMessage();
    }
}

export async function sendChatMessage() {
    if (isExecuting) return;

    const inputField = document.getElementById("chat-input");
    const sendBtn = document.getElementById("send-btn");
    const history = document.getElementById("chat-history");

    if (!inputField || !history) return;

    const rawQuery = inputField.value;
    const trimmedQuery = rawQuery.trim();
    if (!trimmedQuery) return;

    let engine = getEngine();
    if (!engine) {
        logTerm("⚠️ Engine instance not ready. Booting eManager WebGPU engine...");
        await bootManagerEngine();
        engine = getEngine();
        if (!engine) {
            history.innerHTML += `<div class="chat-msg chat-rob" style="color: #a61c1c;"><b>eManager:</b> WebGPU engine is unavailable.</div>`;
            history.scrollTop = history.scrollHeight;
            return;
        }
    }

    isExecuting = true;
    inputField.disabled = true;
    if (sendBtn) sendBtn.disabled = true;

    logTerm(`💬 [chat.js -> sendChatMessage] Query submitted to ${cartridgeMeta.name}.`);
    history.innerHTML += `<div class="chat-msg chat-user"><b>You:</b> ${escapeHtml(trimmedQuery)}</div>`;
    inputField.value = "";
    history.scrollTop = history.scrollHeight;

    const statusDiv = document.createElement("div");
    statusDiv.className = "chat-msg chat-system";
    statusDiv.style.cssText = "color: #64748b; font-style: italic; margin: 4px 0;";
    statusDiv.innerHTML = `⚙️ Executing <code>algorithms/cartridge_orchestrator.js</code> (see 📡 System Terminal)...`;
    history.appendChild(statusDiv);
    history.scrollTop = history.scrollHeight;

    const replyDiv = document.createElement("div");
    replyDiv.className = "chat-msg chat-rob";

    try {
        // Record & normalize user input string before passing to orchestrator
        const recordedQuery = recordInput(trimmedQuery, { source: "chat" });
        const runner = getRunner();
        const tuners = getCurrentTuners();

        const resultText = await runCartridge(recordedQuery, {
            askQwen: runner.askQwen,
            log: logTerm,
            tuners
        });

        if (statusDiv.parentNode) {
            statusDiv.parentNode.removeChild(statusDiv);
        }

        const finalOutput = String(resultText ?? "");
        if (typeof window.marked !== "undefined" && window.marked.parse) {
            replyDiv.innerHTML = "<b>eManager:</b> " + window.marked.parse(finalOutput);
        } else {
            replyDiv.innerHTML = "<b>eManager:</b> " + escapeHtml(finalOutput).replace(/\n/g, "<br>");
        }
        history.appendChild(replyDiv);
        history.scrollTop = history.scrollHeight;

        logTerm(`✅ Cartridge returned final response (${finalOutput.length} chars).`);
    } catch (err) {
        if (statusDiv.parentNode) {
            statusDiv.parentNode.removeChild(statusDiv);
        }
        logTerm(`🔴 Execution Error: ${err.message}`);
        replyDiv.style.color = "#a61c1c";
        replyDiv.innerHTML = `<b>eManager Error:</b> ${escapeHtml(err.message)}`;
        history.appendChild(replyDiv);
        history.scrollTop = history.scrollHeight;
    } finally {
        isExecuting = false;
        inputField.disabled = false;
        if (sendBtn) sendBtn.disabled = false;
        inputField.focus();
    }
}

export function downloadChatAsTxt() {
    logTerm("📥 [chat.js -> downloadChatAsTxt] Exporting workspace report...");
    const historyDiv = document.getElementById("chat-history");
    const msgs = historyDiv ? historyDiv.getElementsByClassName("chat-msg") : [];
    if (!msgs || msgs.length <= 1) {
        alert("No workspace output to export yet!");
        return;
    }

    let reportText = "--- eManager Orchestration Report ---\nGenerated: " + new Date().toISOString() + "\n\n";
    for (const msg of msgs) {
        reportText += msg.innerText + "\n\n";
    }

    const blob = new Blob([reportText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `emanager_report_${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    logTerm("📥 Report exported as TXT.");
}

function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (m) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[m]);
}