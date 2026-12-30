import { formatCurrency, formatShortDate } from "@/lib/format";
import type { Flow } from "@/lib/lunchmoney/year-review";
import { exportLayout, sum, incomeColor, type Section } from "./flow-layout";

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
    // CSSOM normalizes the Latin range from U+0000-00FF to U+0-FF.
    if (rangeMatch && !/u\+0+-/i.test(rangeMatch[1])) continue;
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
  basis: string,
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
  const refunds = sum(sources.filter((s) => s.kind === "refund"));
  const gap = sum(sources.filter((s) => s.kind === "gap"));
  const money = (n: number) => formatCurrency(n / 100, currency, true);
  const pct = (n: number) => formatPercent(n, total);
  const measure = (text: string, weight: number, size: number) => {
    canvas.font = `${weight} ${size}px ${assets.sansFont}`;
    return Math.ceil(canvas.measureText(text).width);
  };

  // Use the same type sizes for measurement and drawing, including fallback fonts.
  const labelSize = 16;
  const detailSize = 15;
  const headingSize = 18;
  const detail = (row: Flow) => `${money(row.amount)}  ·  ${pct(row.amount)}`;
  function stackWidth(rows: Flow[]) {
    return rows.reduce(
      (w, row) =>
        Math.max(
          w,
          measure(row.name, 600, headingSize) + 32,
          measure(detail(row), 500, detailSize) + 32
        ),
      200
    );
  }
  const sourceWidth = stackWidth(sources);
  const parentWidth = stackWidth(
    sections.flatMap((s) => (s.parent ? [s.parent] : []))
  );
  const leaves = sections.flatMap((s) => s.items);
  const nameWidth = leaves.reduce(
    (w, r) => Math.max(w, measure(r.name, 500, labelSize)),
    150
  );
  const amountWidth = leaves.reduce(
    (w, r) => Math.max(w, measure(money(r.amount), 600, labelSize)),
    100
  );
  const shareWidth = 80;
  const leafWidth = 28 + nameWidth + 32 + amountWidth + shareWidth;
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
  } = exportLayout(sources, sections, total, {
    sourceWidth,
    parentWidth,
    leafWidth,
  });

  const adjustments = [
    refunds && money(refunds) + " in net refunds",
    gap && `a ${money(gap)} cash shortfall`,
  ].filter(Boolean);
  const shareNote = adjustments.length
    ? `Shares are based on total sources, including ${adjustments.join(" and ")}.`
    : "Shares are based on total sources.";
  const pad = 56;
  const headerH = 144;
  const metricsH = summary?.length ? 112 : 0;
  const chartTop = headerH + metricsH + 76;
  const totalW = width + pad * 2;
  const footerY = chartTop + Math.ceil(height) + 36;
  const totalH = footerY + (notes ? 96 : 68);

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

  const cardColor = color("var(--card)");
  const fgColor = color("var(--foreground)");
  const mutedFg = color("var(--muted-foreground)");
  const borderColor = color("var(--border)");
  const hubColor = color(incomeColor);
  const year = through.slice(0, 4);
  add(svg, "title", {}, `${year} in review · ${basis} · Bento Cash`);
  add(svg, "rect", { width: totalW, height: totalH, fill: cardColor });
  const page = add(svg, "g", { transform: `translate(${pad},0)` });
  function rule(y: number) {
    add(page, "line", {
      x1: 0,
      x2: width,
      y1: y,
      y2: y,
      stroke: borderColor,
      "stroke-width": 1.5,
    });
  }
  function text(
    parent: Element,
    x: number,
    y: number,
    value: string,
    size: number,
    weight = 500,
    fill = fgColor,
    anchor = "start",
    attrs: Record<string, string | number> = {}
  ) {
    return add(
      parent,
      "text",
      {
        x,
        y,
        "font-size": size,
        "font-weight": weight,
        "text-anchor": anchor,
        fill,
        ...attrs,
      },
      value
    );
  }
  const serif = { "font-family": assets.brandFont };
  const title = text(page, 0, 75, "", 48, 700, fgColor, "start", serif);
  add(title, "tspan", { fill: hubColor }, year);
  add(title, "tspan", {}, " in review");
  text(
    page,
    1,
    111,
    `Cash flow   ·   Jan 1 – ${formatShortDate(through)}   ·   ${currency.toUpperCase()}   ·   ${basis}`,
    17,
    500,
    mutedFg
  );
  text(page, width, 84, "Bento Cash", 26, 700, fgColor, "end", serif);
  if (assets.mark) {
    canvas.font = `700 26px ${assets.brandFont}`;
    add(page, "image", {
      href: assets.mark,
      x: width - Math.ceil(canvas.measureText("Bento Cash").width) - 54,
      y: 52,
      width: 42,
      height: 42,
    });
  }
  rule(headerH);
  if (summary?.length) {
    const cell = (width + 32) / summary.length;
    const maxAmount = summary.reduce(
      (w, m) => Math.max(w, measure(m.value, 600, 30)),
      1
    );
    const size = Math.min(30, Math.floor((30 * (cell - 50)) / maxAmount));
    summary.forEach(({ label, value, tone }, i) => {
      const x = i * cell;
      if (i)
        add(page, "line", {
          x1: x - 26,
          x2: x - 26,
          y1: headerH + 27,
          y2: headerH + metricsH - 27,
          stroke: borderColor,
        });
      text(page, x, headerH + 40, label, 16, 500, mutedFg);
      text(
        page,
        x,
        headerH + 80,
        value,
        size,
        600,
        tone ? color(tone) : fgColor
      );
    });
    rule(headerH + metricsH);
  }
  const chart = add(page, "g", { transform: `translate(0,${chartTop})` });
  function caption(x: number, label: string, anchor = "end") {
    text(chart, x, -26, label.toUpperCase(), 13, 600, mutedFg, anchor, {
      "letter-spacing": "0.09em",
    });
  }
  caption(sourceX - 18, "Sources");
  caption(split - 18, "Allocation");
  caption(end + bar + 18, "Breakdown", "start");
  caption(width - shareWidth, "Amount");
  caption(width, "Share");

  // Ribbons with smooth color gradients
  for (const { path, point, fromHub } of ribbons) {
    const nodeColor = color(point.node.color);
    const gradId =
      point.side === "source"
        ? ribbonGradient(nodeColor, hubColor, dark ? 0.58 : 0.46, 0.26)
        : fromHub
          ? ribbonGradient(hubColor, nodeColor, 0.26, dark ? 0.44 : 0.33)
          : ribbonGradient(
              point.parent ? color(point.parent.node.color) : nodeColor,
              nodeColor,
              dark ? 0.44 : 0.33,
              dark ? 0.58 : 0.46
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

  for (const { x, y, h, node, side } of points) {
    const cy = y + h / 2;
    const barH = Math.max(2, h);
    add(chart, "rect", {
      x,
      y: cy - barH / 2,
      width: bar,
      height: barH,
      rx: Math.min(3, barH / 2),
      fill: color(node.color),
    });
    if (side === "leaf") {
      text(chart, x + bar + 18, cy + 5.5, node.name, labelSize);
      text(
        chart,
        width - shareWidth,
        cy + 5.5,
        money(node.amount),
        labelSize,
        600,
        fgColor,
        "end"
      );
      text(
        chart,
        width,
        cy + 5.5,
        pct(node.amount),
        detailSize,
        500,
        mutedFg,
        "end"
      );
    } else {
      const inside = side === "parent";
      text(chart, x - 18, cy - 4, node.name, headingSize, 600, fgColor, "end");
      text(
        chart,
        x - 18,
        cy + 17,
        detail(node),
        detailSize,
        500,
        inside ? fgColor : mutedFg,
        "end"
      );
    }
  }
  rule(footerY);
  text(page, 0, footerY + 36, shareNote, detailSize, 500, mutedFg);
  text(
    page,
    width,
    footerY + 36,
    `Total sources  ·  ${money(total)}`,
    detailSize,
    600,
    fgColor,
    "end"
  );
  if (notes) text(page, 0, footerY + 62, notes, detailSize, 500, mutedFg);

  return new XMLSerializer().serializeToString(svg);
}

export function openFlowExport(
  sources: Flow[],
  sections: Section[],
  currency: string,
  through: string,
  basis: string,
  notes: string,
  summary?: ExportMetric[]
) {
  const tab = window.open("", "_blank");
  if (!tab) return false;
  tab.opener = null;
  const doc = tab.document;
  const year = through.slice(0, 4);
  doc.title = year + " in review · Bento Cash";
  doc.documentElement.lang = "en";
  const viewport = doc.createElement("meta");
  viewport.name = "viewport";
  viewport.content = "width=device-width, initial-scale=1";
  const css = doc.createElement("style");
  const theme = getComputedStyle(document.documentElement);
  css.textContent = `
    *{box-sizing:border-box}
    body{margin:0;height:100dvh;display:flex;flex-direction:column;background:${theme.getPropertyValue("--background")};color:${theme.getPropertyValue("--foreground")};font:500 14px ${SANS_FALLBACK};-webkit-font-smoothing:antialiased}
    header{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:14px 28px;background:${theme.getPropertyValue("--card")};border-bottom:1px solid ${theme.getPropertyValue("--border")}}
    .brand{display:flex;align-items:center;gap:12px;margin-right:auto;min-width:0}
    .brand img{width:28px;height:28px;object-fit:contain;display:block}
    .brand strong{font:700 20px ${BRAND_FALLBACK};letter-spacing:-0.01em}
    .brand span{font-size:13px;color:${theme.getPropertyValue("--muted-foreground")}}
    .actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
    a,button{font:inherit;font-size:14px;line-height:20px;background:${theme.getPropertyValue("--card")};border:1px solid ${theme.getPropertyValue("--border")};border-radius:999px;color:inherit;text-decoration:none;padding:8px 14px;cursor:pointer;transition:background 120ms ease}
    a.primary{background:${theme.getPropertyValue("--primary")};border-color:${theme.getPropertyValue("--primary")};color:${theme.getPropertyValue("--primary-foreground")}}
    a:hover,button:hover{filter:brightness(0.96)}
    main{flex:1;min-height:0;overflow:auto;padding:28px;display:flex;align-items:center;justify-content:center}
    main>img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;border-radius:16px;box-shadow:0 1px 3px #091d2410,0 8px 32px #091d240a}
    main.zoom{display:block}
    main.zoom>img{max-width:none;max-height:none;margin:0 auto;cursor:zoom-out}
    main:not(.zoom)>img{cursor:zoom-in}
    a:focus-visible,button:focus-visible{outline:2px solid currentColor;outline-offset:3px}
    .status{color:${theme.getPropertyValue("--muted-foreground")};font-size:14px}
    @media(max-width:640px){.brand{width:100%}header{padding:12px}a,button{padding:7px 10px;font-size:13px}.actions{width:100%;gap:6px}a.primary{margin-left:auto}main{padding:10px}main>img{border-radius:8px}}
    @media(max-width:480px){.actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.actions>*{text-align:center}a.primary{margin:0}}
    @media print{header{display:none}body{height:auto;background:transparent}main{overflow:visible;padding:0;display:block}main>img,main.zoom>img{width:100%;max-height:96vh;border-radius:0;box-shadow:none}}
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
  status.setAttribute("role", "status");
  title.textContent = "Bento Cash";
  subtitle.textContent = `${year} in review`;
  status.textContent = "Preparing your chart…";

  zoom.textContent = "Actual size";
  zoom.onclick = () => {
    zoom.textContent = main.classList.toggle("zoom")
      ? "Fit to screen"
      : "Actual size";
  };
  print.textContent = "Print";
  print.disabled = zoom.disabled = true;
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

  void loadExportAssets()
    .then((assets) => {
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
          vector(
            sources,
            sections,
            currency,
            through,
            basis,
            notes,
            assets,
            summary
          )
        );
      download("svg", src);
      image.onclick = (event) => {
        const x = event.offsetX / image.clientWidth;
        const y = event.offsetY / image.clientHeight;
        zoom.click();
        if (main.classList.contains("zoom")) {
          main.scrollLeft = x * image.clientWidth - main.clientWidth / 2;
          main.scrollTop = y * image.clientHeight - main.clientHeight / 2;
        }
      };
      image.alt = year + " cash flow · " + basis;
      image.onload = () => {
        const w = image.naturalWidth,
          h = image.naturalHeight;
        css.textContent += `@page{size:${w >= h ? "landscape" : "portrait"};margin:8mm}`;
        print.disabled = zoom.disabled = false;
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
        try {
          if (!ctx) throw new Error();
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
          const png = canvas.toDataURL();
          if (png === "data:,") throw new Error();
          download("png", png, true);
        } catch {
          status.textContent =
            "PNG unavailable. Download the SVG or print the chart.";
          header.appendChild(status);
        } finally {
          canvas.width = 0;
        }
      };
      image.onerror = () => {
        status.textContent =
          "Preview unavailable. Download the SVG to view the chart.";
        image.replaceWith(status);
      };
      image.src = src;
      status.replaceWith(image);
    })
    .catch(() => {
      if (!tab.closed)
        status.textContent =
          "Couldn’t prepare the chart. Return to Year in review and try exporting again.";
    });

  return true;
}
