import { formatUsd } from "./audit-engine.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs = {}, text = "") {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (text !== "") {
    node.textContent = text;
  }
  return node;
}

/**
 * Render an accessible, zero-dependency SVG cost-comparison & dispute-savings chart
 * into the target container element.
 *
 * @param {HTMLElement} container
 * @param {object} audit
 */
export function renderAuditChart(container, audit) {
  if (!container || !audit) {
    return;
  }

  const bars = [
    { label: "Total Billed", cents: audit.totalBilledCents, color: "#9f1239" },
    { label: "CMS Benchmark", cents: audit.totalMedicareCents, color: "#0b5e57" },
    { label: "NCCI + Dup Errors", cents: audit.ncciSavingsCents + audit.duplicateSavingsCents, color: "#b45309" },
    { label: "Est. Dispute Savings", cents: audit.estimatedOverchargeCents, color: "#1d4ed8" },
    { label: "Fair Target", cents: audit.fairTargetCents, color: "#0f2233" },
  ];

  const maxCents = Math.max(100, ...bars.map((b) => b.cents));
  const width = 640;
  const height = 220;
  const labelWidth = 152;
  const maxBarWidth = 340;
  const rowH = 34;
  const startY = 22;

  const svg = svgEl("svg", {
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": `Medical bill comparison chart: Total Billed ${audit.totalBilledFormatted} versus CMS Benchmark ${audit.totalMedicareFormatted}`,
    class: "audit-svg-chart",
  });

  bars.forEach((bar, i) => {
    const y = startY + i * rowH;
    const barW = Math.max(4, Math.round((bar.cents / maxCents) * maxBarWidth));

    svg.append(
      svgEl("text", { x: 8, y: y + 17, fill: "#111d2b", "font-size": "12", "font-weight": "600" }, bar.label)
    );
    svg.append(
      svgEl("rect", {
        x: labelWidth,
        y: y + 4,
        width: maxBarWidth,
        height: 18,
        rx: 4,
        fill: "#edf2f5",
      })
    );
    svg.append(
      svgEl("rect", {
        x: labelWidth,
        y: y + 4,
        width: barW,
        height: 18,
        rx: 4,
        fill: bar.color,
      })
    );
    svg.append(
      svgEl(
        "text",
        { x: labelWidth + maxBarWidth + 12, y: y + 17, fill: "#111d2b", "font-size": "12", "font-weight": "700" },
        formatUsd(bar.cents)
      )
    );
  });

  container.replaceChildren(svg);
}
