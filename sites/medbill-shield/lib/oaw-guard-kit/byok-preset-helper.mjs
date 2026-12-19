/**
 * Shared BYOK preset controls and live #assistant-status synchronization
 * without modifying the upstream immutable agentic-web runtime files.
 */
export class ByokPresetHelper {
  static PRESETS = [
    {
      id: "gemini",
      label: "Google Gemini (gemini-2.5-flash)",
      profileName: "Google Gemini",
      router: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-2.5-flash",
      keyPrefixes: ["AIza", "AQ."],
    },
    {
      id: "openai",
      label: "OpenAI (gpt-4o-mini)",
      profileName: "OpenAI",
      router: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      keyPrefixes: ["sk-proj-", "sk-svcacct-", "sk-"],
      excludedPrefixes: ["sk-or-"],
    },
    {
      id: "openrouter",
      label: "OpenRouter (openrouter/auto)",
      profileName: "OpenRouter",
      router: "https://openrouter.ai/api/v1",
      model: "openrouter/auto",
      keyPrefixes: ["sk-or-"],
    },
    {
      id: "groq",
      label: "Groq (llama-3.3-70b-versatile)",
      profileName: "Groq",
      router: "https://api.groq.com/openai/v1",
      model: "llama-3.3-70b-versatile",
      keyPrefixes: ["gsk_"],
    },
  ];

  static getPreset(id) {
    return ByokPresetHelper.PRESETS.find((p) => p.id === id) || null;
  }

  static matchesPresetKey(preset, rawKey) {
    const key = String(rawKey || "").trim();
    if (!preset || !key) {
      return false;
    }
    if (preset.excludedPrefixes?.some((prefix) => key.startsWith(prefix))) {
      return false;
    }
    return preset.keyPrefixes.some((prefix) => key.startsWith(prefix));
  }

  static isActiveInUseText(inUseText) {
    const normalized = String(inUseText || "").trim();
    return (
      normalized.startsWith("In use:") &&
      normalized !== "In use: no key yet" &&
      !normalized.includes("no real model")
    );
  }

  static applyPreset(rootDoc, preset) {
    if (!rootDoc || !preset) {
      return false;
    }
    const appRoot = rootDoc.querySelector("#agent-app");
    if (!appRoot) {
      return false;
    }
    const settingsEl = appRoot.querySelector(".ns-settings");
    const advancedEl = appRoot.querySelector(".ns-settings-advanced");
    const routerEl = appRoot.querySelector("#ns-router");
    const modelEl = appRoot.querySelector("#ns-model");
    const profileNameEl = appRoot.querySelector("#ns-profile-name");
    const keyEl = appRoot.querySelector("#ns-key");
    const applyBtn = appRoot.querySelector("#ns-apply");
    const hintEl = appRoot.querySelector("#ns-profile-hint");
    const helperStatusEl = rootDoc.querySelector("#byok-helper-status");

    if (settingsEl) {
      settingsEl.open = true;
    }
    if (advancedEl) {
      advancedEl.open = true;
    }
    if (routerEl) {
      routerEl.value = preset.router;
      routerEl.dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (modelEl) {
      modelEl.value = preset.model;
      modelEl.dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (profileNameEl) {
      profileNameEl.value = preset.profileName;
    }
    if (hintEl) {
      hintEl.className = "ns-hint";
      hintEl.textContent = `Preset ready: ${preset.label}. Paste your API key (if empty) and click Save and start.`;
    }
    if (helperStatusEl) {
      helperStatusEl.textContent = `Selected ${preset.label} (${preset.router}). Paste your key and click Save and start.`;
    }
    if (keyEl && !keyEl.value.trim()) {
      keyEl.focus();
    } else if (applyBtn) {
      applyBtn.focus();
    }
    return true;
  }

  static syncAssistantStatus(rootDoc) {
    const inUseEl = rootDoc?.querySelector("#ns-in-use");
    const statusEl = rootDoc?.querySelector("#assistant-status");
    if (!inUseEl || !statusEl) {
      return;
    }
    const text = inUseEl.textContent.trim();
    if (ByokPresetHelper.isActiveInUseText(text)) {
      statusEl.textContent = `Assistant connected (${text.replace(/^In use:\s*/, "")}).`;
    } else if (text === "In use: no key yet") {
      statusEl.textContent =
        "Assistant needs your AI provider key. Pick a preset or open AI model settings below.";
    }
  }

  static mount(rootDoc = typeof document !== "undefined" ? document : null) {
    if (!rootDoc) {
      return;
    }
    const appRoot = rootDoc.querySelector("#agent-app");
    const buttons = Array.from(rootDoc.querySelectorAll(".byok-helper [data-byok-preset]"));
    if (!appRoot) {
      return;
    }

    let activePreset = null;
    let attachedKeyEl = null;
    let appliedPendingPreset = false;

    const attachKeyListener = () => {
      const keyEl = appRoot.querySelector("#ns-key");
      if (!keyEl || keyEl === attachedKeyEl) {
        return;
      }
      attachedKeyEl = keyEl;
      if (activePreset && !appliedPendingPreset) {
        appliedPendingPreset = ByokPresetHelper.applyPreset(rootDoc, activePreset);
      }
      keyEl.addEventListener("input", () => {
        if (activePreset && ByokPresetHelper.matchesPresetKey(activePreset, keyEl.value)) {
          queueMicrotask(() => ByokPresetHelper.applyPreset(rootDoc, activePreset));
        }
      });
    };

    for (const btn of buttons) {
      btn.addEventListener("click", () => {
        const preset = ByokPresetHelper.getPreset(btn.dataset.byokPreset);
        if (!preset) {
          return;
        }
        activePreset = preset;
        appliedPendingPreset = false;
        for (const other of buttons) {
          other.classList.toggle("is-active", other === btn);
        }
        attachKeyListener();
        appliedPendingPreset = ByokPresetHelper.applyPreset(rootDoc, preset);
      });
    }

    attachKeyListener();
    ByokPresetHelper.syncAssistantStatus(rootDoc);

    if (typeof MutationObserver !== "undefined") {
      const observer = new MutationObserver(() => {
        attachKeyListener();
        ByokPresetHelper.syncAssistantStatus(rootDoc);
      });
      observer.observe(appRoot, { childList: true, subtree: true, characterData: true });
    }
  }
}
