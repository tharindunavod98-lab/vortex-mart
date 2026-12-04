const fs = require("fs");
const path = require("path");

// 1. Server-side rule: strip/reject affiliate links from seller item routes, allow only for owner routes
let s = fs.readFileSync("server.js", "utf8");
if (!s.includes("VORTEX_SELLER_OWN_ONLY")) {
  const guard = `
// === VORTEX_SELLER_OWN_ONLY ===
function sanitizeSellerItemPayload(body) {
  const b = Object.assign({}, body || {});
  const affVal = String(b.affiliateUrl || b.affiliateLink || b.affiliate_url || b.affiliate_link || "").trim();
  if (affVal) {
    return { ok: false, error: "Sellers ලට affiliate links දාන්න බැහැ — ඔයාගේම product එකක් විතරක් publish කරන්න." };
  }
  delete b.affiliateUrl;
  delete b.affiliateLink;
  delete b.affiliate_url;
  delete b.affiliate_link;
  delete b.isAffiliate;
  b.sourceType = "seller_own";
  b.itemType = "own_product";
  return { ok: true, payload: b };
}
`;
  s = s.replace(/const PUBLIC_DIR\s*=\s*path\.join\(__dirname,\s*"public"\);/, guard + '\nconst PUBLIC_DIR = path.join(__dirname, "public");');

  // Hook into seller item create/update POST/PUT handlers if present
  s = s.replace(
    /(app\.(?:post|put)\(["']\/api\/seller\/(?:items|products|item|product)(?:\/[^"']*)?["'],\s*(?:\([^)]*\)|[a-zA-Z0-9_]+)\s*=>\s*\{)/g,
    '$1\n  const __chk = sanitizeSellerItemPayload(req.body);\n  if (!__chk.ok) return res.status(403).json({ ok: false, error: __chk.error });\n  req.body = __chk.payload;'
  );

  fs.writeFileSync("server.js", s, "utf8");
  console.log("Enforced server-side seller own-product-only rule");
}

// 2. Clean seller.html: remove affiliate link inputs/auto-fetch from seller UI & block affiliate text
const sellerPath = path.join("public", "seller.html");
if (fs.existsSync(sellerPath)) {
  let sh = fs.readFileSync(sellerPath, "utf8");
  sh = sh.replace(/<!-- VORTEX_AUTO_FETCH_LINK_HELPER -->[\s\S]*?<!-- \/VORTEX_AUTO_FETCH_LINK_HELPER -->|<!-- VORTEX_AUTO_FETCH_LINK_HELPER -->[\s\S]*?<\/script>\s*/g, "");
  sh = sh.replace(
    /<(div|p|label|tr)[^>]*>[\s\S]*?(?:affiliate\s*link|affiliate\s*url)[\s\S]*?<\/\1>/gi,
    ""
  );
  if (!sh.includes("VORTEX_SELLER_OWN_GUARD")) {
    const sellerGuard = `
<!-- VORTEX_SELLER_OWN_GUARD -->
<script>
(function () {
  function hideAffiliateFields() {
    document.querySelectorAll("input, textarea, label, div").forEach((el) => {
      if (el.children && el.children.length > 3) return;
      const txt = ((el.textContent || "") + " " + (el.placeholder || "") + " " + (el.name || "") + " " + (el.id || "")).toLowerCase();
      if (txt.includes("affiliate")) {
        const box = el.closest(".field, .form-group, .input-group, label") || el;
        if (box && box !== document.body) box.style.display = "none";
      }
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", hideAffiliateFields);
  } else {
    hideAffiliateFields();
  }
  new MutationObserver(hideAffiliateFields).observe(document.documentElement, { childList: true, subtree: true });
})();
</script>
`;
    sh = sh.includes("</body>") ? sh.replace("</body>", sellerGuard + "\n</body>") : sh + sellerGuard;
  }
  fs.writeFileSync(sellerPath, sh, "utf8");
  console.log("Cleaned public/seller.html for seller own products only");
}

// 3. Keep Auto Fetch button active ONLY in public/dev-room.html
const devPath = path.join("public", "dev-room.html");
if (fs.existsSync(devPath)) {
  let dh = fs.readFileSync(devPath, "utf8");
  if (!dh.includes("VORTEX_AUTO_FETCH_LINK_HELPER")) {
    const devHelper = `
<!-- VORTEX_AUTO_FETCH_LINK_HELPER -->
<script>
(function () {
  if (window.__vortexDevAutoFetch) return;
  window.__vortexDevAutoFetch = true;
  function setVal(inp, v) {
    if (!inp || v === undefined || v === null || String(v).trim() === "") return;
    inp.value = String(v).trim();
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    inp.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function attach() {
    document.querySelectorAll("input").forEach((inp) => {
      if (inp.dataset.vortexDevFetch) return;
      const meta = ((inp.name || "") + " " + (inp.id || "") + " " + (inp.placeholder || "")).toLowerCase();
      if (!meta.includes("affiliate") && !(meta.includes("link") && !meta.includes("image"))) return;
      inp.dataset.vortexDevFetch = "1";
      const scope = inp.closest("form, .modal, .card, .panel, .drawer, section, div") || document;
      const imgInp = scope.querySelector('input[name*="image" i], input[id*="image" i], input[placeholder*="image" i], input[placeholder*="photo" i]');
      const priceInp = scope.querySelector('input[name*="price" i], input[id*="price" i], input[placeholder*="price" i], input[placeholder*="lkr" i], input[placeholder*="rs" i]');
      const titleInp = scope.querySelector('input[name*="title" i], input[id*="title" i], input[name*="name" i], input[placeholder*="title" i]');

      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Auto Fetch Photo & Price";
      btn.style.cssText = "margin-top:6px;padding:7px 12px;border-radius:8px;border:1px solid #0284c7;background:#0369a1;color:#fff;font-size:12px;font-weight:600;cursor:pointer;";
      const st = document.createElement("div");
      st.style.cssText = "margin-top:4px;font-size:12px;color:#94a3b8;";

      btn.addEventListener("click", async () => {
        const url = String(inp.value || "").trim();
        if (!/^https?:\/\//i.test(url)) {
          st.style.color = "#f87171";
          st.textContent = "මුලින්ම http:// හෝ https:// affiliate link එකක් paste කරන්න.";
          return;
        }
        btn.disabled = true;
        btn.textContent = "Fetching...";
        st.style.color = "#38bdf8";
        st.textContent = "Photo එකයි price එකයි ගනිමින් පවතී...";
        try {
          const r = await fetch("/api/link-preview", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url })
          });
          const data = await r.json();
          const done = [];
          if (data && data.image && imgInp) { setVal(imgInp, data.image); done.push("Photo"); }
          if (data && data.price && priceInp) { setVal(priceInp, data.price); done.push("Price"); }
          if (data && data.title && titleInp && !String(titleInp.value || "").trim()) { setVal(titleInp, data.title); }
          if (done.length) {
            st.style.color = "#4ade80";
            st.textContent = "Auto-filled: " + done.join(" & ") + ".";
          } else {
            st.style.color = "#fbbf24";
            st.textContent = "Auto photo/price ගන්න බැරි වුණා — Image URL/Upload හෝ Price manually දාන්න.";
          }
        } catch (e) {
          st.style.color = "#f87171";
          st.textContent = "Fetch error: " + (e.message || "Try again");
        } finally {
          btn.disabled = false;
          btn.textContent = "Auto Fetch Photo & Price";
        }
      });
      inp.insertAdjacentElement("afterend", btn);
      btn.insertAdjacentElement("afterend", st);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", attach);
  else attach();
  new MutationObserver(attach).observe(document.documentElement, { childList: true, subtree: true });
})();
</script>
`;
    dh = dh.includes("</body>") ? dh.replace("</body>", devHelper + "\n</body>") : dh + devHelper;
    fs.writeFileSync(devPath, dh, "utf8");
    console.log("Ensured Auto Fetch button is only in public/dev-room.html");
  }
}
