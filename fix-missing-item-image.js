const fs = require("fs");
const path = require("path");

// 1. Ensure a clean default fallback SVG exists in public/
const fallbackRel = "/images/vortex-item-fallback.svg";
const fallbackDisk = path.join("public", "images", "vortex-item-fallback.svg");
fs.mkdirSync(path.dirname(fallbackDisk), { recursive: true });
if (!fs.existsSync(fallbackDisk)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
  </defs>
  <rect width="600" height="600" fill="url(#bg)"/>
  <circle cx="300" cy="255" r="78" fill="#1e3a8a" opacity="0.55"/>
  <path d="M262 255h76M300 217v76" stroke="#38bdf8" stroke-width="10" stroke-linecap="round"/>
  <text x="300" y="385" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="24" font-weight="700">VORTEX MART</text>
  <text x="300" y="420" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="16">Product Preview Ready</text>
</svg>`;
  fs.writeFileSync(fallbackDisk, svg, "utf8");
}

// 2. Patch existing items in data/catalog.json that have empty/missing image
const catPath = path.join("data", "catalog.json");
if (fs.existsSync(catPath)) {
  const raw = JSON.parse(fs.readFileSync(catPath, "utf8"));
  const list = Array.isArray(raw) ? raw : (Array.isArray(raw.items) ? raw.items : []);
  let fixedCount = 0;
  for (const it of list) {
    const img = String(it.image || it.imageUrl || it.img || "").trim();
    if (!img || img === "null" || img === "undefined") {
      it.image = fallbackRel;
      it.imageUrl = fallbackRel;
      fixedCount++;
    }
  }
  if (Array.isArray(raw)) {
    fs.writeFileSync(catPath, JSON.stringify(list, null, 2), "utf8");
  } else {
    raw.items = list;
    fs.writeFileSync(catPath, JSON.stringify(raw, null, 2), "utf8");
  }
  console.log("Repaired missing image on existing catalog items:", fixedCount);
}

// 3. Patch server.js so new/updated items always get a default image if none is supplied
let s = fs.readFileSync("server.js", "utf8");
if (!s.includes("VORTEX_AUTO_IMAGE_FALLBACK")) {
  const helper = `
// === VORTEX_AUTO_IMAGE_FALLBACK ===
const VORTEX_DEFAULT_ITEM_IMAGE = "/images/vortex-item-fallback.svg";
function resolveVortexItemImage(body, prev) {
  const cand = String(
    (body && (body.image || body.imageUrl || body.img || body.photo || body.thumbnail)) ||
    (prev && (prev.image || prev.imageUrl || prev.img)) ||
    ""
  ).trim();
  if (!cand || cand === "null" || cand === "undefined") return VORTEX_DEFAULT_ITEM_IMAGE;
  return cand;
}
`;
  s = s.replace("const PUBLIC_DIR = path.join(__dirname, \"public\");", helper + "\nconst PUBLIC_DIR = path.join(__dirname, \"public\");");
  s = s.replace(
    /image:\s*String\([^\n;]*\)/g,
    'image: resolveVortexItemImage(req.body, typeof prevItem !== "undefined" ? prevItem : null)'
  );
  fs.writeFileSync("server.js", s, "utf8");
  console.log("Added auto image fallback helper in server.js");
}
