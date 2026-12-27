import { formatCurrency, formatShortDate } from "@/lib/format";
import type { Flow } from "@/lib/lunchmoney/year-review";
import { layout, sum, incomeColor, type Section } from "./flow-layout";

// Rebuild from amounts rather than capturing the visible, possibly collapsed chart.
function vector(
  sources: Flow[],
  sections: Section[],
  currency: string,
  through: string,
  notes: string
) {
  const canvas = document.createElement("canvas").getContext("2d")!;
  const theme = getComputedStyle(document.documentElement);
  const colors = new Map<string, string>();
  function color(token: string) {
    const cached = colors.get(token);
    if (cached) return cached;
    canvas.fillStyle = theme.getPropertyValue(token.slice(4, -1));
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b] = canvas.getImageData(0, 0, 1, 1).data;
    const value = `rgb(${r},${g},${b})`;
    colors.set(token, value);
    return value;
  }
  const total = sum(sources);
  const money = (n: number) => formatCurrency(n / 100, currency, true);
  canvas.font = "bold 14px Arial";
  let labelWidth = 230;
  for (const row of [
    ...sources,
    ...sections.flatMap((s) => (s.parent ? [s.parent, ...s.items] : s.items)),
  ]) {
    labelWidth = Math.max(
      labelWidth,
      Math.ceil(canvas.measureText(row.name).width) + 42,
      Math.ceil(canvas.measureText(money(row.amount)).width) + 112
    );
  }
  const width = Math.max(1136, labelWidth * 4);
  const { height, points, ribbons, bar, hub, pool, depth } = layout(
    sources,
    sections,
    width,
    total,
    labelWidth
  );
  const w = width + 64,
    h = Math.ceil(height) + 124;
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", String(w));
  svg.setAttribute("height", String(h));
  svg.setAttribute("viewBox", `-32 -92 ${w} ${h}`);
  svg.setAttribute("font-family", "Arial, sans-serif");
  svg.setAttribute("fill", color("var(--foreground)"));
  function add(
    tag: string,
    attrs: Record<string, string | number>,
    text?: string
  ) {
    const el = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attrs))
      el.setAttribute(name, String(value));
    if (text) el.textContent = text;
    svg.appendChild(el);
  }
  add("rect", {
    x: -32,
    y: -92,
    width: w,
    height: h,
    fill: color("var(--card)"),
  });
  add(
    "text",
    { x: 0, y: -48, "font-size": 24, "font-weight": 700 },
    through.slice(0, 4) + " cash flow"
  );
  add(
    "text",
    { x: width, y: -48, "font-size": 16, "text-anchor": "end" },
    "Bento Cash"
  );
  add(
    "text",
    { x: 0, y: -23, "font-size": 14 },
    [
      `Jan 1 – ${formatShortDate(through)}`,
      currency.toUpperCase(),
      "Total sources " + money(total),
      notes,
    ]
      .filter(Boolean)
      .join(" · ")
  );
  for (const { path, point } of ribbons)
    add("path", {
      d: path,
      fill: color(point.node.color),
      "fill-opacity": 0.25,
    });
  add("rect", {
    x: hub,
    y: pool,
    width: bar,
    height: depth,
    fill: color(incomeColor),
  });
  for (const { x, y, h, node, side } of points) {
    add("rect", {
      x,
      y,
      width: bar,
      height: Math.max(1, h),
      fill: color(node.color),
    });
    const parent = side === "parent";
    const anchor = {
      x: parent ? x - 9 : x + bar + 9,
      "text-anchor": parent ? "end" : "start",
    };
    const percent = (node.amount / total) * 100;
    add(
      "text",
      { ...anchor, y: y + h / 2 - 2, "font-size": 14, "font-weight": 600 },
      node.name
    );
    add(
      "text",
      { ...anchor, y: y + h / 2 + 14, "font-size": 13 },
      money(node.amount) +
        " (" +
        (percent < 0.1 ? "<0.1" : percent.toFixed(1)) +
        "%)"
    );
  }
  return new XMLSerializer().serializeToString(svg);
}

export function openFlowExport(
  sources: Flow[],
  sections: Section[],
  currency: string,
  through: string,
  notes: string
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
    body{margin:0;height:100dvh;display:flex;flex-direction:column;background:${theme.getPropertyValue("--background")};color:${theme.getPropertyValue("--foreground")};font:500 14px system-ui}
    header{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:14px 20px;border-bottom:1px solid ${theme.getPropertyValue("--border")}}
    strong{margin-right:auto;font-size:16px}
    a,button{font:inherit;background:${theme.getPropertyValue("--card")};border:1px solid ${theme.getPropertyValue("--border")};border-radius:24px;color:inherit;text-decoration:none;padding:10px 16px;cursor:pointer}
    a:last-child{background:${theme.getPropertyValue("--primary")};color:${theme.getPropertyValue("--primary-foreground")}}
    a:hover,button:hover{text-decoration:underline}
    main{flex:1;min-height:0;overflow:auto;padding:16px}
    img{display:block;width:100%;height:100%;object-fit:contain}
    .zoom img{width:auto;height:auto;margin:auto}
    @media(max-width:560px){strong{width:100%}header{padding:12px;gap:8px}a,button{padding:10px}main{padding:4px}}
    @media print{header{display:none}body,img{height:auto}main{overflow:visible;padding:0}}
  `;
  doc.head.appendChild(viewport);
  doc.head.appendChild(css);
  const header = doc.createElement("header"),
    title = doc.createElement("strong"),
    zoom = doc.createElement("button"),
    main = doc.createElement("main"),
    image = doc.createElement("img");
  title.textContent = doc.title;
  zoom.textContent = "Actual size";
  zoom.onclick = () => {
    zoom.textContent = main.classList.toggle("zoom")
      ? "Fit to screen"
      : "Actual size";
  };
  header.appendChild(title);
  header.appendChild(zoom);
  main.appendChild(image);
  doc.body.appendChild(header);
  doc.body.appendChild(main);
  function download(format: string, href: string) {
    const link = doc.createElement("a");
    link.download = "bento-cash-flow-" + year + "." + format;
    link.href = href;
    link.textContent = "Download " + format.toUpperCase();
    header.appendChild(link);
  }
  const src =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(vector(sources, sections, currency, through, notes));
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
    if (png !== "data:,") download("png", png);
    canvas.width = 0;
  };
  image.src = src;
  return true;
}
