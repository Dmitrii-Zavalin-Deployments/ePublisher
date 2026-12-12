// subroutine_runner.js
// Core runtime bridge (outside algorithms/) for invoking Qwen2-0.5B
// and enforcing "Allow Logic Module Overrides" against UI tuner settings.

/**
 * Default tuner settings matching the ePublisher UI defaults.
 */
export const DEFAULT_TUNER_SETTINGS = Object.freeze({
  defaultTemperature: 0.0,
  maxSubroutineTokens: 256,
  unlockExtremeTemp: false,
  unlockExtremeTokens: false,
  allowLogicModuleOverrides: true,
});

/**
 * Resolves effective generation parameters (temperature & maxTokens)
 * given current UI tuners and optional per-step overrides from a JS module.
 *
 * @param {Object} tunerState - Current values from UI Engine Tuners
 * @param {Object} [stepOverrides] - Optional { temperature, maxTokens } from JS algorithm
 * @returns {{ temperature: number, maxTokens: number, overridesApplied: boolean }}
 */
export function resolveGenerationParams(tunerState = {}, stepOverrides = {}) {
  const state = { ...DEFAULT_TUNER_SETTINGS, ...tunerState };

  const maxTempAllowed = state.unlockExtremeTemp ? 5.0 : 2.0;
  const maxTokensAllowed = state.unlockExtremeTokens ? 32768 : 2048;

  let temperature = Number(state.defaultTemperature);
  if (!Number.isFinite(temperature)) {
    temperature = DEFAULT_TUNER_SETTINGS.defaultTemperature;
  }

  let maxTokens = Math.floor(Number(state.maxSubroutineTokens));
  if (!Number.isFinite(maxTokens) || maxTokens < 1) {
    maxTokens = DEFAULT_TUNER_SETTINGS.maxSubroutineTokens;
  }

  let overridesApplied = false;

  // Enforce "🔒 Allow Logic Module Overrides" toggle
  if (state.allowLogicModuleOverrides && stepOverrides && typeof stepOverrides === "object") {
    if (typeof stepOverrides.temperature === "number" && Number.isFinite(stepOverrides.temperature)) {
      temperature = stepOverrides.temperature;
      overridesApplied = true;
    }

    const requestedTokens =
      typeof stepOverrides.maxTokens === "number"
        ? stepOverrides.maxTokens
        : stepOverrides.max_tokens;

    if (typeof requestedTokens === "number" && Number.isFinite(requestedTokens)) {
      maxTokens = Math.floor(requestedTokens);
      overridesApplied = true;
    }
  }

  // Clamp to active safety bounds
  temperature = Math.min(Math.max(temperature, 0), maxTempAllowed);
  maxTokens = Math.min(Math.max(maxTokens, 1), maxTokensAllowed);

  return {
    temperature,
    maxTokens,
    overridesApplied,
  };
}

/**
 * Creates a runner bound to your Qwen2-0.5B engine and logger.
 *
 * @param {Object} options
 * @param {Function} options.generate - Async function calling Qwen2-0.5B, e.g. ({ prompt, systemPrompt, temperature, maxTokens }) => Promise<string>
 * @param {Function} [options.getTuners] - Function returning current UI tuner state object
 * @param {Function} [options.log] - Logger function writing to System Terminal
 */
export function createSubroutineRunner({ generate, getTuners, log }) {
  if (typeof generate !== "function") {
    throw new Error("ePublisher subroutine_runner.js requires a valid `generate` function from engine.js.");
  }

  const emitLog = (msg) => {
    if (typeof log === "function") {
      log(msg);
    }
  };

  /**
   * Calls Qwen2-0.5B for a targeted algorithmic micro-task.
   *
   * @param {string} prompt - User/task prompt for this subroutine step
   * @param {Object} [options]
   * @param {string} [options.systemPrompt] - Optional system instruction
   * @param {number} [options.temperature] - Per-step temperature override (if permitted)
   * @param {number} [options.maxTokens] - Per-step token limit override (if permitted)
   * @param {string} [options.stepName] - Label shown in System Terminal logs
   * @returns {Promise<string>}
   */
  async function askQwen(prompt, options = {}) {
    const tunerState = typeof getTuners === "function" ? getTuners() : DEFAULT_TUNER_SETTINGS;
    const { temperature, maxTokens, overridesApplied } = resolveGenerationParams(
      tunerState,
      options
    );

    const stepLabel = options.stepName ? ` [${options.stepName}]` : "";
    emitLog(
      `ePublisher Qwen2-0.5B${stepLabel} -> temp=${temperature}, maxTokens=${maxTokens}` +
        (overridesApplied ? " (module override)" : " (UI default)")
    );

    const startMs = performance.now();
    const response = await generate({
      prompt,
      systemPrompt: options.systemPrompt ?? "",
      temperature,
      maxTokens,
    });
    const elapsedMs = Math.round(performance.now() - startMs);

    emitLog(`ePublisher Qwen2-0.5B${stepLabel} completed in ${elapsedMs} ms.`);
    return response;
  }

  return {
    askQwen,
    resolveGenerationParams,
  };
}