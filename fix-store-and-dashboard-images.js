const fs = require("fs");
const path = require("path");

const fallbackUrl = "/images/vortex-item-fallback.svg";
const fallbackDisk = path.join("public", "images", "vortex-item-fallback.svg");
fs.mkdirSync(path.dirname(fallbackDisk), { recursive: true });
if (!fs.existsSync(fallbackDisk)) {
  fs.writeFileSync(
    fallbackDisk,
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
  </defs>
  <rect width="600" height="600" fill="url(#g)"/>
  <circle cx="300" cy="255" r="76" fill="#0ea5e9" opacity="0.22"/>
  <path d="M262 255h76M300 217v76" stroke="#38bdf8" stroke-width="10" stroke-linecap="round"/>
  <text x="300" y="382" text-anchor="middle" fill="#f8fafc" font-family="sans-serif" font-size="24" font-weight="700">VORTEX MART</text>
  <text x="300" y="418" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="16">Verified Product Listing</text>
</svg>`,
    "utf8"
  );
}

// 1. Repair all items in data/catalog.json that have missing/empty/no-image
const catPath = path.join("data", "catalog.json");
if (fs.existsSync(catPath)) {
  const raw = JSON.parse(fs.readFileSync(catPath, "utf8"));
  const list = Array.isArray(raw) ? raw : (Array.isArray(raw.items) ? raw.items : []);
  let fixed = 0;
  for (const item of list) {
    const cur = String(item.image || item.imageUrl || item.img || "").trim();
    if (!cur || cur === "null" || cur === "undefined" || cur.toLowerCase().includes("no-image")) {
      item.image = fallbackUrl;
      item.imageUrl = fallbackUrl;
      fixed++;
    }
  }
  if (Array.isArray(raw)) fs.writeFileSync(catPath, JSON.stringify(list, null, 2), "utf8");
  else {
    raw.items = list;
    fs.writeFileSync(catPath, JSON.stringify(raw, null, 2), "utf8");
  }
  console.log("Catalog items repaired:", fixed);
}

// 2. Patch public/index.html so every <img> with missing/broken src uses fallbackUrl instead of "No image"
const indexPath = path.join("public", "index.html");
if (fs.existsSync(indexPath)) {
  let idxHtml = fs.readFileSync(indexPath, "utf8");
  if (!idxHtml.includes("VORTEX_IMG_SELF_HEAL")) {
    const healScript = `
<!-- VORTEX_IMG_SELF_HEAL -->
<script>
(function () {
  const FALLBACK = "/images/vortex-item-fallback.svg";
  function healImages() {
    document.querySelectorAll("img").forEach((img) => {
      if (!img.dataset.vortexHealBound) {
        img.dataset.vortexHealBound = "1";
        img.addEventListener("error", function () {
          if (this.getAttribute("src") !== FALLBACK) {
            this.setAttribute("src", FALLBACK);
          }
        });
      }
      const src = String(img.getAttribute("src") || "").trim();
      if (!src || src === "null" || src === "undefined" || img.naturalWidth === 0) {
        if (src !== FALLBACK && img.complete) {
          img.setAttribute("src", FALLBACK);
        }
      }
    });
    document.querySelectorAll("*").forEach((el) => {
      if (el.children && el.children.length === 0) {
        const t = (el.textContent || "").trim().toLowerCase();
        if (t === "no image" || t === "no-image") {
          const card = el.closest(".card, .product-card, .item-card, article, li") || el.parentElement;
          if (card && !card.querySelector("img")) {
            const im = document.createElement("img");
            im.src = FALLBACK;
            im.alt = "Vortex Mart Product";
            im.style.cssText = "width:100%;height:180px;object-fit:cover;border-radius:10px;display:block;";
            el.replaceWith(im);
          }
        }
      }
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", healImages);
  } else {
    healImages();
  }
  setInterval(healImages, 1500);
  new MutationObserver(healImages).observe(document.documentElement, { childList: true, subtree: true });
})();
</script>
`;
    idxHtml = idxHtml.includes("</body>") ? idxHtml.replace("</body>", healScript + "\n</body>") : idxHtml + healScript;
    fs.writeFileSync(indexPath, idxHtml, "utf8");
    console.log("Added storefront self-healing image fallback to public/index.html");
  }
}

// 3. Ensure /api/catalog always returns non-empty image for every item
let srv = fs.readFileSync("server.js", "utf8");
if (!srv.includes("VORTEX_CATALOG_IMG_ENSURE")) {
  const hook = `
// === VORTEX_CATALOG_IMG_ENSURE ===
app.use((req, res, next) => {
  const origJson = res.json.bind(res);
  res.json = (body) => {
    if (body && Array.isArray(body.items)) {
      body.items = body.items.map((it) => {
        if (!it || typeof it !== "object") return it;
        const img = String(it.image || it.imageUrl || it.img || "").trim();
        if (!img || img === "null" || img === "undefined") {
          return Object.assign({}, it, { image: "/images/vortex-item-fallback.svg", imageUrl: "/images/vortex-item-fallback.svg" });
        }
        return it;
      });
    }
    return origJson(body);
  };
  next();
});
`;
  srv = srv.replace(/const PUBLIC_DIR\s*=\s*path\.join\(__dirname,\s*"public"\);/, hook + '\nconst PUBLIC_DIR = path.join(__dirname, "public");');
  fs.writeFileSync("server.js", srv, "utf8");
  console.log("Added catalog response image guard to server.js");
}
