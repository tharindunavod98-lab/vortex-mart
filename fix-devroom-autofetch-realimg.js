const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

let s = fs.readFileSync("server.js", "utf8");

// 1. Upgrade /api/link-preview to also download real image locally so hotlink/CORS never breaks on store
if (s.includes('app.post("/api/link-preview"')) {
  s = s.replace(
    /app\.post\("\/api\/link-preview"[\s\S]*?\n\}\);\n/,
    `app.post("/api/link-preview", async (req, res) => {
  try {
    const rawUrl = String(req.body?.url || "").trim();
    if (!/^https?:\\/\\//i.test(rawUrl)) {
      return res.status(400).json({ ok: false, error: "Valid http/https URL required." });
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const resp = await fetch(rawUrl, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (Linux; Android 14; Redmi 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/*,*/*;q=0.8"
      }
    });
    clearTimeout(timer);
    const html = await resp.text();

    const imgMatch =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/"image"\s*:\s*\["([^"]+)"\]/i) ||
      html.match(/"imageUrl"\s*:\s*"([^"]+)"/i);

    const titleMatch =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<title[^>]*>([^<]+)<\\/title>/i);

    const priceMatch =
      html.match(/(?:LKR|Rs\\.?|USD|\\$)[^0-9\\n]{0,8}([0-9][0-9,]{0,8}(?:\\.[0-9]{1,2})?)/i) ||
      html.match(/"price"\s*:\s*"?([0-9][0-9,]{0,8}(?:\\.[0-9]{1,2})?)"?/i);

    let remoteImg = imgMatch ? imgMatch[1].replace(/&amp;/g, "&").trim() : "";
    if (remoteImg && !/^https?:/i.test(remoteImg)) {
      try { remoteImg = new URL(remoteImg, resp.url || rawUrl).toString(); } catch (_) {}
    }

    let localImg = "";
    if (remoteImg && /^https?:\\/\\//i.test(remoteImg)) {
      try {
        const ic = new AbortController();
        const it = setTimeout(() => ic.abort(), 7000);
        const ir = await fetch(remoteImg, {
          signal: ic.signal,
          headers: { "User-Agent": "Mozilla/5.0", "Referer": resp.url || rawUrl }
        });
        clearTimeout(it);
        const ct = String(ir.headers.get("content-type") || "").toLowerCase();
        if (ir.ok && ct.startsWith("image/")) {
          const ext = ct.includes("png") ? ".png" : ct.includes("webp") ? ".webp" : ct.includes("gif") ? ".gif" : ".jpg";
          const outDir = path.join(__dirname, "public", "uploads", "affiliates");
          fs.mkdirSync(outDir, { recursive: true });
          const hash = crypto.createHash("md5").update(remoteImg).digest("hex").slice(0, 12);
          const fname = "aff_" + hash + ext;
          const buf = Buffer.from(await ir.arrayBuffer());
          if (buf.length > 500) {
            fs.writeFileSync(path.join(outDir, fname), buf);
            localImg = "/uploads/affiliates/" + fname;
          }
        }
      } catch (_) {}
    }

    const priceNum = priceMatch ? Number(String(priceMatch[1]).replace(/,/g, "")) : null;
    return res.json({
      ok: true,
      finalUrl: resp.url || rawUrl,
      title: titleMatch ? titleMatch[1].replace(/&amp;/g, "&").trim() : "",
      image: localImg || remoteImg || "",
      remoteImage: remoteImg || "",
      price: Number.isFinite(priceNum) && priceNum > 0 ? priceNum : null
    });
  } catch (err) {
    return res.status(200).json({ ok: false, error: "Could not read preview from link." });
  }
});
`
  );
}

// 2. Inject inline script inside /dev-room HTML response so "Auto Fetch Photo & Price" button + auto-fetch on paste works directly inside Vortex Owner Room
if (!s.includes("VORTEX_DEVROOM_INLINE_AUTOFETCH")) {
  const inlinePatch = `
// === VORTEX_DEVROOM_INLINE_AUTOFETCH ===
app.use((req, res, next) => {
  const origSend = res.send.bind(res);
  res.send = (body) => {
    if (typeof body === "string" && body.includes("Vortex Owner Room") && !body.includes("VORTEX_DEVROOM_INLINE_AUTOFETCH")) {
      const inject = \`
<!-- VORTEX_DEVROOM_INLINE_AUTOFETCH -->
<script>
(function () {
  function findField(placeholderPart) {
    const p = placeholderPart.toLowerCase();
    return Array.from(document.querySelectorAll("input, textarea")).find((el) =>
      ((el.placeholder || "") + " " + (el.name || "") + " " + (el.id || "")).toLowerCase().includes(p)
    ) || null;
  }
  function setField(el, val) {
    if (!el || val === undefined || val === null || String(val).trim() === "") return;
    el.value = String(val).trim();
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function mount() {
    const linkEl = findField("affiliate") || findField("https://");
    const imgEl = findField("image url") || findField("image");
    const priceEl = findField("price");
    const titleEl = findField("item name") || findField("title");
    if (!linkEl || linkEl.dataset.vortexMounted) return;
    linkEl.dataset.vortexMounted = "1";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Auto Fetch Photo & Price";
    btn.style.cssText = "margin-top:8px;padding:8px 14px;border-radius:8px;border:1px solid #0284c7;background:#0284c7;color:#fff;font-size:13px;font-weight:700;cursor:pointer;";

    const msg = document.createElement("div");
    msg.style.cssText = "margin-top:5px;font-size:12px;color:#94a3b8;";

    async function runFetch(autoMode) {
      const url = String(linkEl.value || "").trim();
      if (!/^https?:\\/\\//i.test(url)) {
        if (!autoMode) {
          msg.style.color = "#f87171";
          msg.textContent = "මුලින්ම https:// affiliate link එකක් paste කරන්න.";
        }
        return;
      }
      if (linkEl.dataset.lastFetched === url && autoMode) return;
      linkEl.dataset.lastFetched = url;
      btn.disabled = true;
      btn.textContent = "Fetching...";
      msg.style.color = "#38bdf8";
      msg.textContent = "Link එකෙන් photo එකයි price එකයි ගනිමින් පවතී...";
      try {
        const r = await fetch("/api/link-preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url })
        });
        const d = await r.json();
        const got = [];
        if (d && d.image && imgEl) { setField(imgEl, d.image); got.push("Photo"); }
        if (d && d.price && priceEl) { setField(priceEl, d.price); got.push("Price"); }
        if (d && d.title && titleEl && !String(titleEl.value || "").trim()) { setField(titleEl, d.title); }
        if (got.length) {
          msg.style.color = "#4ade80";
          msg.textContent = "Auto-filled: " + got.join(" & ") + " (දැන් + Publish Item click කරන්න).";
        } else {
          msg.style.color = "#fbbf24";
          msg.textContent = "මේ link එකෙන් auto photo/price ගන්න බැරි වුණා — Image URL එකක් paste කරලා + Publish Item click කරන්න.";
        }
      } catch (e) {
        msg.style.color = "#f87171";
        msg.textContent = "Fetch error: " + (e.message || "Try again");
      } finally {
        btn.disabled = false;
        btn.textContent = "Auto Fetch Photo & Price";
      }
    }

    btn.addEventListener("click", () => runFetch(false));
    linkEl.addEventListener("paste", () => setTimeout(() => runFetch(true), 120));

    const parent = linkEl.parentElement || document.body;
    parent.appendChild(btn);
    parent.appendChild(msg);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
  new MutationObserver(mount).observe(document.documentElement, { childList: true, subtree: true });
})();
</script>
\`;
      body = body.includes("</body>") ? body.replace("</body>", inject + "\\n</body>") : body + inject;
    }
    return origSend(body);
  };
  next();
});
`;
  s = s.replace(/const PUBLIC_DIR\s*=\s*path\.join\(__dirname,\s*"public"\);/, inlinePatch + '\nconst PUBLIC_DIR = path.join(__dirname, "public");');
}

fs.writeFileSync("server.js", s, "utf8");
console.log("Updated server.js with /dev-room inline Auto Fetch & local affiliate image caching");
