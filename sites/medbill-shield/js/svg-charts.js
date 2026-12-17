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
    { label: "Total Billed", cents: audit.totalBilledCents, color: "#a61b2b" },
    { label: "CMS Reference", cents: audit.totalMedicareCents, color: "#0d5c55" },
    { label: "NCCI + Dup Errors", cents: audit.ncciSavingsCents + audit.duplicateSavingsCents, color: "#b45309" },
    { label: "Est. Dispute Recovery", cents: audit.estimatedOverchargeCents, color: "#1d4ed8" },
    { label: "Fair Target", cents: audit.fairTargetCents, color: "#1e293b" },
  ];

  const maxCents = Math.max(100, ...bars.map((b) => b.cents));
  const width = 640;
  const height = 216;
  const labelWidth = 158;
  const maxBarWidth = 344;
  const rowH = 38;
  const startY = 18;

  const svg = svgEl("svg", {
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": `Medical bill comparison chart: Total Billed ${audit.totalBilledFormatted} versus CMS Benchmark ${audit.totalMedicareFormatted}`,
    class: "audit-svg-chart",
  });

  // Subtle vertical baseline at zero
  svg.append(
    svgEl("line", {
      x1: labelWidth,
      y1: 10,
      x2: labelWidth,
      y2: height - 12,
      stroke: "#d0d7de",
      "stroke-width": 1,
    })
  );

  bars.forEach((bar, i) => {
    const y = startY + i * rowH;
    const barW = Math.max(4, Math.round((bar.cents / maxCents) * maxBarWidth));

    svg.append(
      svgEl("text", { x: 4, y: y + 17, fill: "#141c24", "font-size": "12", "font-weight": "600" }, bar.label)
    );
    svg.append(
      svgEl("rect", {
        x: labelWidth,
        y: y + 4,
        width: maxBarWidth,
        height: 18,
        rx: 3,
        fill: "#f1f3f5",
      })
    );
    svg.append(
      svgEl("rect", {
        x: labelWidth,
        y: y + 4,
        width: barW,
        height: 18,
        rx: 3,
        fill: bar.color,
      })
    );
    svg.append(
      svgEl(
        "text",
        {
          x: labelWidth + maxBarWidth + 14,
          y: y + 17,
          fill: "#141c24",
          "font-size": "12",
          "font-weight": "700",
          style: "font-variant-numeric: tabular-nums;",
        },
        formatUsd(bar.cents)
      )
    );
  });

  container.replaceChildren(svg);
}
