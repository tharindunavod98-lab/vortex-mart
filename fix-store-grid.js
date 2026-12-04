const fs = require("fs");
const path = require("path");

const pubDir = path.join(__dirname, "public");
const targets = ["index.html", "store.html", "deals.html"]
  .map((f) => path.join(pubDir, f))
  .filter((p) => fs.existsSync(p));

const fallbackScript = `
<script id="vm-safe-deals-grid">
(function () {
  if (window.__vmDealsGridGuarded) return;
  window.__vmDealsGridGuarded = true;

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderFallbackGrid(items) {
    const grid = document.getElementById("dealsGrid");
    if (!grid) return;
    if (!Array.isArray(items) || items.length === 0) return;

    // Only populate if grid is currently empty or has no product cards
    const existingCards = grid.querySelectorAll("article, .card, .product-card, .deal-card, [data-item-id]");
    if (existingCards.length > 0) return;

    grid.innerHTML = items.map(function (it) {
      const id = esc(it.id || "");
      const title = esc(it.title || it.name || "Untitled Item");
      const priceNum = Number(it.price || 0);
      const priceText = priceNum > 0 ? "LKR " + priceNum.toLocaleString("en-US") : "Price on request";
      const cat = esc(it.category || "General");
      const seller = esc(it.sellerName || it.merchant || it.source || "Vortex Official");
      const img = String(it.image || it.imageUrl || "").trim();
      const link = String(it.affiliateUrl || it.url || "").trim();

      const imgHtml = img
        ? '<div style="aspect-ratio:4/3;overflow:hidden;border-radius:10px;background:#0d1424;margin-bottom:10px;"><img src="' + esc(img) + '" alt="' + title + '" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block;"></div>'
        : '<div style="aspect-ratio:4/3;display:flex;align-items:center;justify-content:center;border-radius:10px;background:#0d1424;color:#64748b;font-size:12px;margin-bottom:10px;">No Image</div>';

      const actionHtml = link
        ? '<a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:10px;padding:8px 12px;border-radius:8px;background:#10b981;color:#04130d;font-weight:700;font-size:12px;text-decoration:none;">View Deal</a>'
        : '<span style="display:inline-block;margin-top:10px;padding:6px 10px;border-radius:8px;background:rgba(148,163,184,0.14);color:#cbd5e1;font-size:11px;">' + seller + '</span>';

      return '<article data-item-id="' + id + '" style="background:rgba(15,23,42,0.78);border:1px solid rgba(148,163,184,0.18);border-radius:14px;padding:12px;color:#e2e8f0;display:flex;flex-direction:column;justify-content:space-between;">'
        + '<div>'
        + imgHtml
        + '<div style="font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#38bdf8;margin-bottom:4px;">' + cat + '</div>'
        + '<div style="font-weight:700;font-size:14px;line-height:1.35;margin-bottom:6px;">' + title + '</div>'
        + '<div style="font-weight:800;font-size:15px;color:#34d399;">' + esc(priceText) + '</div>'
        + '</div>'
        + '<div>' + actionHtml + '</div>'
        + '</article>';
    }).join("");
  }

  async function ensureGridPopulated() {
    try {
      const grid = document.getElementById("dealsGrid");
      if (!grid) return;
      const existingCards = grid.querySelectorAll("article, .card, .product-card, .deal-card, [data-item-id]");
      if (existingCards.length > 0) return;

      const res = await fetch("/api/catalog", { headers: { "X-Vortex-Silent": "1" } });
      if (!res.ok) return;
      const data = await res.json();
      const items = Array.isArray(data) ? data : (Array.isArray(data.items) ? data.items : []);
      renderFallbackGrid(items);
    } catch (_) {}
  }

  window.addEventListener("error", function () {
    setTimeout(ensureGridPopulated, 120);
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      setTimeout(ensureGridPopulated, 400);
    }, { once: true });
  } else {
    setTimeout(ensureGridPopulated, 400);
  }
  setInterval(ensureGridPopulated, 2500);
})();
</script>
`;

let updated = 0;
for (const file of targets) {
  let html = fs.readFileSync(file, "utf8");
  html = html.replace(/<script id="vm-safe-deals-grid">[\s\S]*?<\/script>\s*/g, "");
  if (html.includes("</body>")) {
    html = html.replace("</body>", fallbackScript + "\n</body>");
  } else {
    html += fallbackScript;
  }
  fs.writeFileSync(file, html, "utf8");
  updated++;
}

console.log("Updated HTML files with #dealsGrid guard:", updated);
