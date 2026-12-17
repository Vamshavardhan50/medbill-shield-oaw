/**
 * Dual-protocol adapter that registers Open Agentic Web site actions AND mirrors
 * compatible read/write contracts into Chrome's emerging WebMCP (`navigator.modelContext`),
 * plus generates A2A Agent Cards (`/.well-known/agent-card.json`).
 */
export class DualActionBridge {
  /**
   * @param {{ navigatorObj?: object }} [options]
   */
  constructor(options = {}) {
    this.navigatorObj = options.navigatorObj ?? (typeof navigator !== "undefined" ? navigator : null);
    this.registered = [];
  }

  /**
   * Register actions into an OAW ActionRegistry facade and mirror them to WebMCP if available.
   *
   * @param {{ register: (def: object) => void }} oawActions - Registry passed to `registerActions(actions)`.
   * @param {Array<object>} definitions - Site action definitions.
   * @returns {{ oawCount: number, webmcpCount: number, registeredTools: string[] }}
   */
  registerAll(oawActions, definitions) {
    let oawCount = 0;
    let webmcpCount = 0;
    const registeredTools = [];
    const modelContext = this.navigatorObj?.modelContext || null;

    for (const def of definitions) {
      oawActions.register(def);
      oawCount += 1;
      registeredTools.push(def.name);

      if (modelContext && typeof modelContext.registerTool === "function") {
        try {
          modelContext.registerTool(DualActionBridge.toWebMcpTool(def));
          webmcpCount += 1;
        } catch {
          // Graceful no-op if browser WebMCP preview rejects an extension schema.
        }
      }
    }

    if (modelContext && webmcpCount === 0 && typeof modelContext.provideContext === "function") {
      try {
        modelContext.provideContext({ tools: definitions.map(DualActionBridge.toWebMcpTool) });
        webmcpCount = definitions.length;
      } catch {
        webmcpCount = 0;
      }
    }

    this.registered = registeredTools;
    return { oawCount, webmcpCount, registeredTools };
  }

  /**
   * Convert an OAW site action definition into a WebMCP tool declaration.
   *
   * @param {object} def
   * @returns {object}
   */
  static toWebMcpTool(def) {
    const effect = def.effect || "write";
    return {
      name: def.name,
      description: def.description,
      inputSchema: def.inputSchema,
      annotations: {
        readOnlyHint: effect === "read",
        destructiveHint: effect === "irreversible",
        idempotentHint: effect === "read",
      },
      execute: async (input) => def.execute(input, { source: "webmcp" }),
    };
  }

  /**
   * Build an A2A-compatible `/.well-known/agent-card.json` discovery descriptor.
   *
   * @param {{ name: string, description: string, url: string, version?: string, skills: Array<object> }} meta
   * @returns {object}
   */
  static buildA2ACard(meta) {
    return {
      name: meta.name,
      description: meta.description,
      url: meta.url,
      version: meta.version || "1.0.0",
      protocolVersion: "0.2.5",
      defaultInputModes: ["text/plain", "application/json"],
      defaultOutputModes: ["text/plain", "application/json"],
      capabilities: {
        streaming: false,
        pushNotifications: false,
        stateTransitionHistory: false,
      },
      skills: meta.skills || [],
    };
  }
}
