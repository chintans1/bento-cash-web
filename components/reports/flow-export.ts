import { formatCurrency, formatShortDate } from "@/lib/format";
import type { Flow } from "@/lib/lunchmoney/year-review";
import {
  exportLayout,
  sum,
  incomeColor,
  type Point,
  type Section,
} from "./flow-layout";

export type ExportMetric = {
  label: string;
  value: string;
  tone?: string;
};

type ExportAssets = {
  fontCss: string;
  brandFont: string;
  sansFont: string;
  mark: string | null;
};

const BRAND_FALLBACK = '"Playfair Display", Georgia, "Times New Roman", serif';
const SANS_FALLBACK =
  '"Public Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

let assetsPromise: Promise<ExportAssets> | null = null;

function primaryFamily(stack: string) {
  return stack
    .split(",")[0]
    ?.trim()
    .replace(/^["']|["']$/g, "");
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function fetchDataUrl(url: string, fallbackMime: string) {
  const response = await fetch(url);
  if (!response.ok) return null;
  const buffer = await response.arrayBuffer();
  const mime =
    response.headers.get("content-type")?.split(";")[0]?.trim() || fallbackMime;
  return `data:${mime};base64,${bytesToBase64(new Uint8Array(buffer))}`;
}

async function inlineFontFaces(
  cssText: string,
  baseUrl: string,
  wanted: Set<string>,
  seen: Set<string>
) {
  const blocks = cssText.match(/@font-face\s*\{[^}]+\}/gi) ?? [];
  const rules: string[] = [];
  for (const block of blocks) {
    const familyMatch = /font-family\s*:\s*([^;]+)/i.exec(block);
    const family = familyMatch?.[1]
      ?.trim()
      .replace(/^["']|["']$/g, "")
      .toLowerCase();
    if (!family || !wanted.has(family)) continue;
    if (/font-style\s*:\s*italic/i.test(block)) continue;
    const rangeMatch = /unicode-range\s*:\s*([^;]+)/i.exec(block);
    if (rangeMatch && !/u\+0000/i.test(rangeMatch[1])) continue;
    const urlMatch = /url\(\s*["']?([^"')]+)["']?\s*\)/i.exec(block);
    if (!urlMatch) continue;
    const resolved = new URL(urlMatch[1], baseUrl).href;
    const weightMatch = /font-weight\s*:\s*([^;]+)/i.exec(block);
    const key = `${family}|${weightMatch?.[1]?.trim() ?? "400"}|${resolved}`;
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const dataUrl = await fetchDataUrl(resolved, "font/woff2");
      if (!dataUrl) continue;
      rules.push(block.replace(urlMatch[0], `url("${dataUrl}")`));
    } catch {
      // Fall back gracefully if a font file cannot be fetched.
    }
  }
  return rules;
}

function loadExportAssets(): Promise<ExportAssets> {
  if (assetsPromise) return assetsPromise;
  assetsPromise = (async () => {
    const theme = getComputedStyle(document.documentElement);
    const rawBrand = theme.getPropertyValue("--font-brand").trim();
    const rawSans = theme.getPropertyValue("--font-sans").trim();
    const brandName = primaryFamily(rawBrand);
    const sansName = primaryFamily(rawSans);
    const brandFont = brandName
      ? `"${brandName}", ${BRAND_FALLBACK}`
      : BRAND_FALLBACK;
    const sansFont = sansName
      ? `"${sansName}", ${SANS_FALLBACK}`
      : SANS_FALLBACK;
    const wanted = new Set(
      [brandName, sansName, "Playfair Display", "Public Sans"]
        .filter(Boolean)
        .map((name) => name.toLowerCase())
    );
    const seen = new Set<string>();
    const faceChunks: string[] = [];

    if (document.fonts?.ready) {
      await document.fonts.ready.catch(() => {});
    }

    for (const sheet of Array.from(document.styleSheets)) {
      try {
        const css = Array.from(sheet.cssRules)
          .filter((rule) => /^@font-face\b/i.test(rule.cssText))
          .map((rule) => rule.cssText)
          .join("\n");
        if (css) {
          faceChunks.push(
            ...(await inlineFontFaces(
              css,
              sheet.href ?? window.location.href,
              wanted,
              seen
            ))
          );
        }
      } catch {
        // Cross-origin stylesheet (e.g. Google Fonts in dev mode); fetch below.
        if (sheet.href && /fonts\.googleapis\.com/i.test(sheet.href)) {
          try {
            const response = await fetch(sheet.href);
            if (response.ok) {
              const css = await response.text();
              faceChunks.push(
                ...(await inlineFontFaces(css, sheet.href, wanted, seen))
              );
            }
          } catch {
            // Ignore offline/network errors and rely on fallback stack.
          }
        }
      }
    }

    let mark: string | null = null;
    try {
      mark = await fetchDataUrl("/bento-cash-mark.png", "image/png");
    } catch {
      mark = null;
    }

    return {
      fontCss: faceChunks.join("\n"),
      brandFont,
      sansFont,
      mark,
    };
  })();
  return assetsPromise;
}

function formatPercent(amount: number, total: number) {
  const percent = (amount / total) * 100;
  return percent < 0.1 ? "<0.1%" : percent.toFixed(1) + "%";
}

// Rebuild from amounts rather than capturing the visible, possibly collapsed chart.
function vector(
  sources: Flow[],
  sections: Section[],
  currency: string,
  through: string,
  notes: string,
  assets: ExportAssets,
  summary?: ExportMetric[]
) {
  const canvas = document.createElement("canvas").getContext("2d")!;
  const theme = getComputedStyle(document.documentElement);
  const dark = document.documentElement.classList.contains("dark");
  const colors = new Map<string, string>();
  function color(token: string) {
    const cached = colors.get(token);
    if (cached) return cached;
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = token.startsWith("var(")
      ? theme.getPropertyValue(token.slice(4, -1)).trim()
      : token;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    const value =
      a < 255
        ? `rgba(${r},${g},${b},${(a / 255).toFixed(3)})`
        : `rgb(${r},${g},${b})`;
    colors.set(token, value);
    return value;
  }

  const total = sum(sources);
  const money = (n: number) => formatCurrency(n / 100, currency, true);
  const pct = (n: number) => formatPercent(n, total);
  const measure = (text: string, weight: number, size: number) => {
    canvas.font = `${weight} ${size}px ${assets.sansFont}`;
    return Math.ceil(canvas.measureText(text).width);
  };

  const compactSources = sources.length > 10;
  let sourceWidth = 190;
  for (const row of sources) {
    if (compactSources) {
      sourceWidth = Math.max(
        sourceWidth,
        measure(row.name, 600, 13) +
          measure(`  ${money(row.amount)} (${pct(row.amount)})`, 500, 12.5) +
          28
      );
    } else {
      sourceWidth = Math.max(
        sourceWidth,
        measure(row.name, 600, 14) + 24,
        measure(`${money(row.amount)} · ${pct(row.amount)}`, 500, 12.5) + 24
      );
    }
  }

  let parentWidth = 170;
  for (const section of sections) {
    if (!section.parent) continue;
    const row = section.parent;
    const stacked = Math.max(
      measure(row.name, 600, 13.5),
      measure(`${money(row.amount)} · ${pct(row.amount)}`, 500, 12)
    );
    const single =
      section.items.length === 1
        ? measure(row.name, 600, 12.5) +
          measure(`  ${money(row.amount)} (${pct(row.amount)})`, 500, 12.5)
        : 0;
    parentWidth = Math.max(parentWidth, Math.max(stacked, single) + 28);
  }

  let leafWidth = 260;
  for (const row of sections.flatMap((s) => s.items)) {
    leafWidth = Math.max(
      leafWidth,
      measure(row.name, 600, 13) +
        measure(`  ${money(row.amount)}`, 500, 12.5) +
        measure(` (${pct(row.amount)})`, 400, 12) +
        30
    );
  }

  const {
    width,
    height,
    points,
    ribbons,
    bar,
    hub,
    pool,
    depth,
    split,
    sourceX,
    end,
    sourceGap,
  } = exportLayout(sources, sections, total, {
    sourceWidth,
    parentWidth,
    leafWidth,
  });

  const framePad = 36;
  const cardPadX = 44;
  const cardPadTop = 36;
  const cardPadBottom = 26;
  const headerH = 66;
  const kpiBlockH = summary?.length ? 92 : 0;
  const colLabelH = 42;
  const footerH = 44;

  const cardW = width + cardPadX * 2;
  const chartTop = cardPadTop + headerH + kpiBlockH + colLabelH;
  const cardH = chartTop + Math.ceil(height) + 24 + footerH + cardPadBottom;
  const totalW = cardW + framePad * 2;
  const totalH = cardH + framePad * 2;

  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("xmlns", ns);
  svg.setAttribute("width", String(totalW));
  svg.setAttribute("height", String(totalH));
  svg.setAttribute("viewBox", `0 0 ${totalW} ${totalH}`);
  svg.setAttribute("font-family", assets.sansFont);
  svg.setAttribute("fill", color("var(--foreground)"));

  const defs = document.createElementNS(ns, "defs");
  svg.appendChild(defs);

  const styleEl = document.createElementNS(ns, "style");
  styleEl.textContent = `${assets.fontCss}
    text { font-variant-numeric: tabular-nums; }
  `;
  defs.appendChild(styleEl);

  if (!dark) {
    const filter = document.createElementNS(ns, "filter");
    filter.setAttribute("id", "bento-shadow");
    filter.setAttribute("x", "-6%");
    filter.setAttribute("y", "-6%");
    filter.setAttribute("width", "112%");
    filter.setAttribute("height", "116%");
    const shadow = document.createElementNS(ns, "feDropShadow");
    shadow.setAttribute("dx", "0");
    shadow.setAttribute("dy", "8");
    shadow.setAttribute("stdDeviation", "16");
    shadow.setAttribute("flood-color", "rgb(15, 23, 42)");
    shadow.setAttribute("flood-opacity", "0.06");
    filter.appendChild(shadow);
    defs.appendChild(filter);
  }

  const gradients = new Map<string, string>();
  function ribbonGradient(
    from: string,
    to: string,
    fromOpacity: number,
    toOpacity: number
  ) {
    const key = `${from}|${to}|${fromOpacity}|${toOpacity}`;
    const existing = gradients.get(key);
    if (existing) return existing;
    const id = `rb-${gradients.size}`;
    const grad = document.createElementNS(ns, "linearGradient");
    grad.setAttribute("id", id);
    grad.setAttribute("x1", "0%");
    grad.setAttribute("y1", "0%");
    grad.setAttribute("x2", "100%");
    grad.setAttribute("y2", "0%");
    const stop1 = document.createElementNS(ns, "stop");
    stop1.setAttribute("offset", "0%");
    stop1.setAttribute("stop-color", from);
    stop1.setAttribute("stop-opacity", String(fromOpacity));
    const stop2 = document.createElementNS(ns, "stop");
    stop2.setAttribute("offset", "100%");
    stop2.setAttribute("stop-color", to);
    stop2.setAttribute("stop-opacity", String(toOpacity));
    grad.appendChild(stop1);
    grad.appendChild(stop2);
    defs.appendChild(grad);
    gradients.set(key, id);
    return id;
  }

  function add(
    parent: Element,
    tag: string,
    attrs: Record<string, string | number>,
    text?: string
  ) {
    const el = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attrs))
      el.setAttribute(name, String(value));
    if (text !== undefined) el.textContent = text;
    parent.appendChild(el);
    return el;
  }

  const bgColor = color("var(--background)");
  const cardColor = color("var(--card)");
  const mutedColor = color("var(--muted)");
  const fgColor = color("var(--foreground)");
  const mutedFg = color("var(--muted-foreground)");
  const borderColor = color("var(--border)");
  const hubColor = color(incomeColor);

  // Outer Bento porcelain / charcoal frame
  add(svg, "rect", {
    x: 0,
    y: 0,
    width: totalW,
    height: totalH,
    fill: bgColor,
  });

  // Main elevated Bento Card
  const card = add(svg, "g", {
    transform: `translate(${framePad}, ${framePad})`,
  });
  add(card, "rect", {
    x: 0,
    y: 0,
    width: cardW,
    height: cardH,
    rx: 20,
    fill: cardColor,
    stroke: borderColor,
    "stroke-width": 1,
    ...(dark ? {} : { filter: "url(#bento-shadow)" }),
  });

  // Header
  const year = through.slice(0, 4);
  const headerY = cardPadTop;
  add(
    card,
    "text",
    {
      x: cardPadX,
      y: headerY + 12,
      "font-size": 11,
      "font-weight": 600,
      "letter-spacing": "0.08em",
      fill: mutedFg,
    },
    `ANNUAL CASH FLOW  ·  JAN 1 – ${formatShortDate(through).toUpperCase()}  ·  ${currency.toUpperCase()}`
  );
  add(
    card,
    "text",
    {
      x: cardPadX,
      y: headerY + 46,
      "font-family": assets.brandFont,
      "font-size": 30,
      "font-weight": 700,
      "letter-spacing": "-0.01em",
      fill: fgColor,
    },
    `${year} in review`
  );

  // Brand signature (top right)
  const brandRight = cardW - cardPadX;
  const brandTextWidth = (() => {
    canvas.font = `700 20px ${assets.brandFont}`;
    return Math.ceil(canvas.measureText("Bento Cash").width);
  })();
  add(
    card,
    "text",
    {
      x: brandRight,
      y: headerY + 34,
      "text-anchor": "end",
      "font-family": assets.brandFont,
      "font-size": 20,
      "font-weight": 700,
      fill: fgColor,
    },
    "Bento Cash"
  );
  if (assets.mark) {
    add(card, "image", {
      href: assets.mark,
      x: brandRight - brandTextWidth - 42,
      y: headerY + 8,
      width: 34,
      height: 34,
    });
  }

  // Subtle divider below header
  add(card, "line", {
    x1: cardPadX,
    y1: headerY + headerH,
    x2: cardW - cardPadX,
    y2: headerY + headerH,
    stroke: borderColor,
    "stroke-width": 1,
  });

  // Bento KPI compartment strip
  if (summary?.length) {
    const stripY = headerY + headerH + 18;
    const stripH = 64;
    const stripW = width;
    add(card, "rect", {
      x: cardPadX,
      y: stripY,
      width: stripW,
      height: stripH,
      rx: 12,
      fill: dark ? bgColor : mutedColor,
      stroke: borderColor,
      "stroke-width": 1,
    });
    const cellW = stripW / summary.length;
    summary.forEach((metric, index) => {
      const cx = cardPadX + index * cellW;
      if (index > 0) {
        add(card, "line", {
          x1: cx,
          y1: stripY + 12,
          x2: cx,
          y2: stripY + stripH - 12,
          stroke: borderColor,
          "stroke-width": 1,
        });
      }
      add(
        card,
        "text",
        {
          x: cx + 20,
          y: stripY + 24,
          "font-size": 11,
          "font-weight": 600,
          "letter-spacing": "0.04em",
          fill: mutedFg,
        },
        metric.label.toUpperCase()
      );
      add(
        card,
        "text",
        {
          x: cx + 20,
          y: stripY + 49,
          "font-size": 20,
          "font-weight": 600,
          fill: metric.tone ? color(metric.tone) : fgColor,
        },
        metric.value
      );
    });
  }

  // Sankey chart group
  const chart = add(card, "g", {
    transform: `translate(${cardPadX}, ${chartTop})`,
  });

  // Subtle column captions above the diagram
  const hasParents = sections.some((section) => section.parent);
  const captionAttrs = {
    y: -16,
    "font-size": 10.5,
    "font-weight": 600,
    "letter-spacing": "0.08em",
    fill: mutedFg,
  };
  add(
    chart,
    "text",
    { ...captionAttrs, x: sourceX - 14, "text-anchor": "end" },
    "SOURCES"
  );
  add(
    chart,
    "text",
    { ...captionAttrs, x: hub + bar / 2, "text-anchor": "middle" },
    `TOTAL FLOW · ${money(total)}`
  );
  if (hasParents) {
    add(
      chart,
      "text",
      { ...captionAttrs, x: split - 14, "text-anchor": "end" },
      "GROUPS"
    );
  }
  add(
    chart,
    "text",
    { ...captionAttrs, x: end + bar + 14, "text-anchor": "start" },
    "CATEGORIES"
  );

  // Ribbons with smooth color gradients
  for (const { path, point, fromHub } of ribbons) {
    const nodeColor = color(point.node.color);
    const gradId =
      point.side === "source"
        ? ribbonGradient(nodeColor, hubColor, dark ? 0.42 : 0.34, 0.2)
        : fromHub
          ? ribbonGradient(hubColor, nodeColor, 0.2, dark ? 0.4 : 0.32)
          : ribbonGradient(
              nodeColor,
              nodeColor,
              dark ? 0.36 : 0.28,
              dark ? 0.22 : 0.16
            );
    add(chart, "path", {
      d: path,
      fill: `url(#${gradId})`,
    });
  }

  // Central hub bar
  add(chart, "rect", {
    x: hub,
    y: pool,
    width: bar,
    height: depth,
    rx: 4,
    fill: hubColor,
  });

  // Precompute neighbor vertical clearances for middle parent labels so tight single-item groups never overlap.
  const parentPoints = points
    .filter((p) => p.side === "parent")
    .sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  const parentClearance = new Map<Point, number>();
  parentPoints.forEach((p, i) => {
    const center = p.y + p.h / 2;
    const prev =
      i > 0
        ? center - (parentPoints[i - 1].y + parentPoints[i - 1].h / 2)
        : Infinity;
    const next =
      i + 1 < parentPoints.length
        ? parentPoints[i + 1].y + parentPoints[i + 1].h / 2 - center
        : Infinity;
    parentClearance.set(p, Math.min(prev, next));
  });

  const haloAttrs = {
    "paint-order": "stroke",
    stroke: cardColor,
    "stroke-width": 5,
    "stroke-linejoin": "round",
  };

  for (const point of points) {
    const { x, y, h, node, side } = point;
    const barH = Math.max(2, h);
    add(chart, "rect", {
      x,
      y,
      width: bar,
      height: barH,
      rx: Math.min(3.5, barH / 2),
      fill: color(node.color),
    });

    const cy = y + h / 2;
    const amountText = money(node.amount);
    const percentText = pct(node.amount);

    if (side === "source") {
      const lx = x - 14;
      if (sourceGap >= 36) {
        add(
          chart,
          "text",
          {
            x: lx,
            y: cy - 3,
            "text-anchor": "end",
            "font-size": 14,
            "font-weight": 600,
            fill: fgColor,
          },
          node.name
        );
        add(
          chart,
          "text",
          {
            x: lx,
            y: cy + 14,
            "text-anchor": "end",
            "font-size": 12.5,
            "font-weight": 500,
            fill: mutedFg,
          },
          `${amountText} · ${percentText}`
        );
      } else {
        const line = add(chart, "text", {
          x: lx,
          y: cy + 4.5,
          "text-anchor": "end",
          "font-size": 13,
        });
        add(line, "tspan", { "font-weight": 600, fill: fgColor }, node.name);
        add(
          line,
          "tspan",
          { "font-weight": 500, fill: fgColor },
          `\u2002${amountText}`
        );
        add(
          line,
          "tspan",
          { "font-size": 12, fill: mutedFg },
          ` (${percentText})`
        );
      }
    } else if (side === "parent") {
      const lx = x - 14;
      const stacked = (parentClearance.get(point) ?? Infinity) >= 38;
      if (stacked) {
        add(
          chart,
          "text",
          {
            ...haloAttrs,
            x: lx,
            y: cy - 3,
            "text-anchor": "end",
            "font-size": 13.5,
            "font-weight": 600,
            fill: fgColor,
          },
          node.name
        );
        add(
          chart,
          "text",
          {
            ...haloAttrs,
            x: lx,
            y: cy + 13,
            "text-anchor": "end",
            "font-size": 12,
            "font-weight": 500,
            fill: mutedFg,
          },
          `${amountText} · ${percentText}`
        );
      } else {
        const line = add(chart, "text", {
          ...haloAttrs,
          x: lx,
          y: cy + 4.5,
          "text-anchor": "end",
          "font-size": 12.5,
        });
        add(line, "tspan", { "font-weight": 600, fill: fgColor }, node.name);
        add(
          line,
          "tspan",
          { "font-weight": 500, fill: mutedFg },
          `\u2002${amountText} (${percentText})`
        );
      }
    } else {
      const lx = x + bar + 14;
      const line = add(chart, "text", {
        x: lx,
        y: cy + 4.5,
        "text-anchor": "start",
        "font-size": 13,
      });
      add(line, "tspan", { "font-weight": 600, fill: fgColor }, node.name);
      add(
        line,
        "tspan",
        { dx: 8, "font-weight": 500, fill: fgColor },
        amountText
      );
      add(
        line,
        "tspan",
        { dx: 5, "font-size": 12, fill: mutedFg },
        `(${percentText})`
      );
    }
  }

  // Footer
  const footerLineY = cardH - cardPadBottom - footerH + 10;
  add(card, "line", {
    x1: cardPadX,
    y1: footerLineY,
    x2: cardW - cardPadX,
    y2: footerLineY,
    stroke: borderColor,
    "stroke-width": 1,
  });
  const footerTextY = footerLineY + 26;
  add(
    card,
    "text",
    {
      x: cardPadX,
      y: footerTextY,
      "font-size": 12,
      fill: mutedFg,
    },
    [`Total sources ${money(total)}`, notes].filter(Boolean).join("  ·  ")
  );
  add(
    card,
    "text",
    {
      x: cardW - cardPadX,
      y: footerTextY,
      "text-anchor": "end",
      "font-size": 12,
      fill: mutedFg,
    },
    "Generated with Bento Cash"
  );

  return new XMLSerializer().serializeToString(svg);
}

export function openFlowExport(
  sources: Flow[],
  sections: Section[],
  currency: string,
  through: string,
  notes: string,
  summary?: ExportMetric[]
) {
  const tab = window.open("", "_blank");
  if (!tab) return false;
  tab.opener = null;
  const doc = tab.document;
  const year = through.slice(0, 4);
  doc.title = year + " cash flow · Bento Cash";
  const viewport = doc.createElement("meta");
  viewport.name = "viewport";
  viewport.content = "width=device-width, initial-scale=1";
  const css = doc.createElement("style");
  const theme = getComputedStyle(document.documentElement);
  css.textContent = `
    *{box-sizing:border-box}
    body{margin:0;height:100dvh;display:flex;flex-direction:column;background:${theme.getPropertyValue("--background")};color:${theme.getPropertyValue("--foreground")};font:500 14px ${SANS_FALLBACK};-webkit-font-smoothing:antialiased}
    header{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px 20px;background:${theme.getPropertyValue("--card")};border-bottom:1px solid ${theme.getPropertyValue("--border")}}
    .brand{display:flex;align-items:center;gap:10px;margin-right:auto;min-width:0}
    .brand img{width:28px;height:28px;object-fit:contain;display:block}
    .brand strong{font:700 18px ${BRAND_FALLBACK};letter-spacing:-0.01em}
    .brand span{font-size:13px;color:${theme.getPropertyValue("--muted-foreground")}}
    .actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
    a,button{font:500 13px inherit;background:${theme.getPropertyValue("--card")};border:1px solid ${theme.getPropertyValue("--border")};border-radius:10px;color:inherit;text-decoration:none;padding:8px 14px;cursor:pointer;transition:background 120ms ease}
    a.primary{background:${theme.getPropertyValue("--primary")};border-color:${theme.getPropertyValue("--primary")};color:${theme.getPropertyValue("--primary-foreground")}}
    a:hover,button:hover{filter:brightness(0.96)}
    main{flex:1;min-height:0;overflow:auto;padding:20px;display:flex;align-items:center;justify-content:center}
    main>img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain}
    main.zoom{display:block}
    main.zoom>img{max-width:none;max-height:none;margin:0 auto}
    .status{color:${theme.getPropertyValue("--muted-foreground")};font-size:14px}
    @media(max-width:640px){.brand{width:100%}header{padding:12px}a,button{padding:8px 12px}main{padding:8px}}
    @media print{header{display:none}body{height:auto;background:transparent}main{overflow:visible;padding:0;display:block}main>img{width:100%;max-height:none}}
  `;
  doc.head.appendChild(viewport);
  doc.head.appendChild(css);

  const header = doc.createElement("header"),
    brand = doc.createElement("div"),
    title = doc.createElement("strong"),
    subtitle = doc.createElement("span"),
    actions = doc.createElement("div"),
    zoom = doc.createElement("button"),
    print = doc.createElement("button"),
    main = doc.createElement("main"),
    status = doc.createElement("p");

  brand.className = "brand";
  actions.className = "actions";
  status.className = "status";
  title.textContent = `${year} in review`;
  subtitle.textContent = "Bento Cash";
  status.textContent = "Preparing export…";

  zoom.textContent = "Actual size";
  zoom.onclick = () => {
    zoom.textContent = main.classList.toggle("zoom")
      ? "Fit to screen"
      : "Actual size";
  };
  print.textContent = "Print";
  print.onclick = () => tab.print();

  brand.appendChild(title);
  brand.appendChild(subtitle);
  actions.appendChild(zoom);
  actions.appendChild(print);
  header.appendChild(brand);
  header.appendChild(actions);
  main.appendChild(status);
  doc.body.appendChild(header);
  doc.body.appendChild(main);

  function download(format: string, href: string, primary = false) {
    const link = doc.createElement("a");
    link.download = "bento-cash-flow-" + year + "." + format;
    link.href = href;
    link.textContent = "Download " + format.toUpperCase();
    if (primary) link.className = "primary";
    actions.appendChild(link);
  }

  void loadExportAssets().then((assets) => {
    if (tab.closed) return;
    if (assets.fontCss) {
      const fontStyle = doc.createElement("style");
      fontStyle.textContent = `${assets.fontCss}
        body { font-family: ${assets.sansFont}; }
        .brand strong { font-family: ${assets.brandFont}; }
      `;
      doc.head.appendChild(fontStyle);
    }
    if (assets.mark) {
      const markImg = doc.createElement("img");
      markImg.src = assets.mark;
      markImg.alt = "";
      brand.insertBefore(markImg, brand.firstChild);
    }

    const image = doc.createElement("img");
    const src =
      "data:image/svg+xml;charset=utf-8," +
      encodeURIComponent(
        vector(sources, sections, currency, through, notes, assets, summary)
      );
    download("svg", src);
    image.alt = year + " cash flow";
    image.onload = () => {
      const w = image.naturalWidth,
        h = image.naturalHeight;
      // Stay within mobile canvas limits. SVG remains lossless for very large years.
      const scale = Math.min(
        3,
        Math.sqrt(16000000 / (w * h)),
        16000 / Math.max(w, h)
      );
      const canvas = doc.createElement("canvas");
      canvas.width = Math.floor(w * scale);
      canvas.height = Math.floor(h * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const png = canvas.toDataURL();
      if (png !== "data:,") download("png", png, true);
      canvas.width = 0;
    };
    image.src = src;
    status.replaceWith(image);
  });

  return true;
}
