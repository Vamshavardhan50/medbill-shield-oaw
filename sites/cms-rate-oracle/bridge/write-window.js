import { OracleEngine } from "../js/oracle-engine.js";

/**
 * Isolated cross-origin confirmation window on CMS Rate Oracle for initiating a 45 CFR § 149
 * No Surprises Act / PPDR dispute filing (`register_nsa_ppdr_filing`).
 *
 * Strictly enforces OAW Tenet 2 & §5 privacy separation:
 * - Calling origin (MedBill Shield) passes only anonymized medical codes & billed variance amounts.
 * - Visitor's full name, email, and insurer claim ID are collected ONLY inside this Origin B window.
 * - Only a non-PII PPDR filing reference, summary, and ECDSA chainHash return to the caller chat.
 */
export class WriteWindow {
  /**
   * Exact caller origins permitted to open this filing window. Never "*".
   */
  static CALLERS = [
    "https://medbill-shield-oaw.pages.dev",
  ];

  static FIELDS = [
    {
      name: "fullName",
      label: "Your Full Name (kept in Origin B window only)",
      type: "text",
      autocomplete: "name",
      maxLength: 80,
    },
    {
      name: "contactEmail",
      label: "Confirmation Email (kept in Origin B window only)",
      type: "email",
      autocomplete: "email",
      maxLength: 120,
    },
    {
      name: "claimReference",
      label: "Hospital / Statement Claim ID (kept in Origin B window only)",
      type: "text",
      autocomplete: "off",
      maxLength: 60,
    },
  ];

  static SITE_NAME = "CMS Rate Oracle — No Surprises Act Filing Window";
  static CONFIRM_LABEL = "Seal & Register PPDR Filing";

  /**
   * Return the OAW bridge action definition registered by `bridge/bridge-actions.js`.
   *
   * @returns {object}
   */
  static definition() {
    return {
      name: "register_nsa_ppdr_filing",
      description:
        "Register an anonymized 45 CFR § 149 / PPDR dispute filing draft in one call. Call benchmark/NSA reads first. A window opens on CMS Rate Oracle where the visitor verifies the summary and enters their own name, email, and claim ID directly on Origin B, so NEVER ask for those in chat. Returns only once the visitor confirms or cancels there: with ok true returns the non-PII PPDR reference and ECDSA proof, never the visitor's details.",
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: WriteWindow.CALLERS,
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: [
          "disputeCategory",
          "code",
          "locality",
          "billedCents",
          "fairBenchmarkCents",
          "billDateIso",
        ],
        properties: {
          disputeCategory: {
            type: "string",
            enum: OracleEngine.PPDR_CATEGORIES,
            description: "Federal dispute category from 45 CFR § 149 rules.",
          },
          code: {
            type: "string",
            enum: OracleEngine.supportedCodes(),
            description: "Primary CPT/HCPCS code from CMS Rate Oracle catalog.",
          },
          locality: {
            type: "string",
            enum: OracleEngine.supportedLocalities(),
            description: "GPCI locality key.",
          },
          billedCents: {
            type: "integer",
            minimum: 100,
            maximum: 50000000,
            description: "Total billed amount in integer cents.",
          },
          fairBenchmarkCents: {
            type: "integer",
            minimum: 0,
            maximum: 50000000,
            description: "CMS/QPA target amount in integer cents.",
          },
          billDateIso: {
            type: "string",
            format: "date",
            description: "Bill receipt date YYYY-MM-DD.",
          },
        },
      },
      execute: WriteWindow.start,
    };
  }

  static start(args, context) {
    const store = new OracleEngine();
    const problem = store.problemForPpdrFiling(args);
    if (problem) {
      return { ok: false, reason: problem };
    }
    const state = {
      store,
      request: args,
      caller: WriteWindow.hostOf(context?.callerOrigin),
      done: false,
    };
    return new Promise(WriteWindow.showForm.bind(null, state));
  }

  static showForm(state, resolve) {
    state.resolve = resolve;
    document.title = WriteWindow.SITE_NAME;
    WriteWindow.addStyles();
    const box = WriteWindow.element("main", "", "container write-window-main");
    box.append(
      WriteWindow.intro(state),
      WriteWindow.summaryCard(state),
      WriteWindow.form(state, box)
    );
    document.body.append(WriteWindow.header(), box);
    state.form.elements[WriteWindow.FIELDS[0].name].focus();
  }

  static addStyles() {
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = new URL("../styles.css", import.meta.url).href;
    document.head.append(sheet);
  }

  static header() {
    const header = WriteWindow.element("header", "", "site-header write-window-header");
    const inner = WriteWindow.element("div", "", "container");
    inner.append(WriteWindow.element("span", WriteWindow.SITE_NAME, "brand"));
    header.append(inner);
    return header;
  }

  static intro(state) {
    const intro = WriteWindow.element("section", "", "card intro");
    intro.append(
      WriteWindow.element("h1", "Register Federal No Surprises Act / PPDR Dispute Draft"),
      WriteWindow.element(
        "p",
        `The assistant on ${state.caller} requested an isolated filing window for your protection. Enter your identifying details here on CMS Rate Oracle — never in chat. Only a non-PII filing reference and ECDSA proof return to ${state.caller}.`
      )
    );
    return intro;
  }

  static summaryCard(state) {
    const card = WriteWindow.element("section", "", "card panel");
    card.setAttribute("aria-label", "What you are confirming");
    card.append(WriteWindow.element("h2", "Filing Summary (Zero-PII Request Received)"));
    for (const line of state.store.ppdrSummaryLines(state.request)) {
      card.append(WriteWindow.element("p", line));
    }
    return card;
  }

  static form(state, box) {
    const form = WriteWindow.element("form", "", "card panel");
    form.noValidate = true;
    state.form = form;
    state.messages = {};
    state.messages.request = WriteWindow.message("request");
    state.messages.request.setAttribute("role", "alert");

    const fieldset = document.createElement("fieldset");
    fieldset.append(WriteWindow.element("legend", "Visitor Details (Isolated to Origin B)"));
    for (const field of WriteWindow.FIELDS) {
      fieldset.append(WriteWindow.field(state, field));
    }

    const confirmButton = WriteWindow.element("button", WriteWindow.CONFIRM_LABEL, "btn-primary");
    confirmButton.type = "submit";
    state.confirmButton = confirmButton;

    const cancelButton = WriteWindow.element("button", "Cancel", "btn-secondary secondary");
    cancelButton.type = "button";

    const actions = WriteWindow.element("div", "", "actions row-btns");
    actions.append(confirmButton, cancelButton);
    form.append(state.messages.request, fieldset, actions);
    form.addEventListener("submit", WriteWindow.submit.bind(null, state, box));
    cancelButton.addEventListener("click", WriteWindow.cancel.bind(null, state, box));
    return form;
  }

  static field(state, field) {
    const id = `write-${field.name}`;
    const wrap = WriteWindow.element("div", "", "field");
    const label = WriteWindow.element("label", field.label);
    label.htmlFor = id;
    const input = document.createElement("input");
    input.id = id;
    input.name = field.name;
    input.type = field.type;
    input.autocomplete = field.autocomplete;
    input.maxLength = field.maxLength;
    input.required = true;
    state.messages[field.name] = WriteWindow.message(field.name);
    input.setAttribute("aria-describedby", state.messages[field.name].id);
    wrap.append(label, input, state.messages[field.name]);
    return wrap;
  }

  static async submit(state, box, event) {
    event.preventDefault();
    if (state.done || state.submitting) {
      return;
    }
    const details = {};
    for (const field of WriteWindow.FIELDS) {
      details[field.name] = state.form.elements[field.name].value;
    }
    const errors = state.store.ppdrDetailErrors(details);
    WriteWindow.showErrors(state, errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    state.submitting = true;
    state.confirmButton.disabled = true;
    try {
      const done = await state.store.submitPpdrFiling(state.request, details);
      state.done = true;
      box.replaceChildren(WriteWindow.confirmation(state, done));
      state.resolve(WriteWindow.result(done));
    } finally {
      state.submitting = false;
    }
  }

  static showErrors(state, errors) {
    let first = null;
    for (const name of Object.keys(state.messages)) {
      const text = errors[name] || "";
      state.messages[name].textContent = text;
      state.messages[name].hidden = !text;
      const input = state.form.elements[name];
      if (input) {
        input.setAttribute("aria-invalid", text ? "true" : "false");
        if (text && !first) {
          first = input;
        }
      }
    }
    first?.focus();
  }

  static confirmation(state, done) {
    const box = WriteWindow.element("section", "", "card confirmation");
    box.append(
      WriteWindow.element("h2", "PPDR Dispute Draft Sealed"),
      WriteWindow.element("p", `Your non-PII filing reference is ${done.reference}.`),
      WriteWindow.element("p", `ECDSA Chain Hash: ${done.chainHash}`),
      WriteWindow.element("p", `Summary: ${done.summary}`),
      WriteWindow.element("p", `The chat on ${state.caller} receives only the reference and cryptographic summary — none of your personal details.`)
    );
    return box;
  }

  static cancel(state, box) {
    if (state.done) {
      return;
    }
    state.done = true;
    const notice = WriteWindow.element("section", "", "card panel");
    notice.append(
      WriteWindow.element("h2", "Cancelled"),
      WriteWindow.element("p", `Nothing was filed. The chat on ${state.caller} carries on without modifying records.`)
    );
    box.replaceChildren(notice);
    state.resolve({
      ok: false,
      reason: "The visitor cancelled inside the CMS Rate Oracle filing window. Nothing was filed.",
    });
  }

  static result(done) {
    return {
      ok: true,
      reference: done.reference,
      summary: done.summary,
      chainHash: done.chainHash,
      payloadHash: done.payloadHash,
      note: "Done. The visitor verified the summary and typed their details solely inside the CMS Rate Oracle window; zero PII returned to the caller.",
    };
  }

  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "another site";
    }
  }

  static element(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) {
      element.className = className;
    }
    return element;
  }

  static message(name) {
    const line = WriteWindow.element("p", "", "field-error");
    line.id = `write-${name}-error`;
    line.hidden = true;
    return line;
  }
}
