require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { runCatalogAgent, startContinuousCurator } = require("./catalogAgent");
const crypto = require("crypto");
const express = require("express");
const { STORE_CONFIG, CATEGORIES, INITIAL_ITEMS } = require("./config/catalog");

const app = express();
app.use(express.json({ limit: "10mb" }));

function isValidEmail(val) {
  const v = String(val || "").trim().toLowerCase();
  return v.length >= 5 && v.includes("@") && v.indexOf(".", v.indexOf("@")) > v.indexOf("@") + 1;
}
;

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


// === VORTEX_DEVROOM_INLINE_AUTOFETCH ===
app.use((req, res, next) => {
  const origSend = res.send.bind(res);
  res.send = (body) => {
    if (typeof body === "string" && body.includes("Vortex Owner Room") && !body.includes("VORTEX_DEVROOM_INLINE_AUTOFETCH")) {
      const inject = `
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
      if (!/^https?:\/\//i.test(url)) {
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
`;
      body = body.includes("</body>") ? body.replace("</body>", inject + "\n</body>") : body + inject;
    }
    return origSend(body);
  };
  next();
});

const PUBLIC_DIR = path.join(__dirname, "public");
// === PRIVATE DEV DESK ROUTE GUARD ===
// === VORTEX_STRICT_VISITOR_GUARD ===
app.use((req, res, next) => {
  const p = req.path || "/";
  const keyVal = String(req.query.key || req.headers["x-owner-key"] || "");
  const isOwnerKey = typeof OWNER_STATS_KEY !== "undefined" && keyVal === OWNER_STATS_KEY;
  const isOwnerPath = p.startsWith("/dev-room") || p.startsWith("/owner-stats") || p.startsWith("/api/owner");
  const isSilent = String(req.headers["x-vortex-silent"] || "") === "1";
  const isStatic = p.startsWith("/assets") || /\.(css|js|png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(p);

  if (isOwnerKey || isOwnerPath || isSilent || isStatic) {
    return next();
  }

  try {
    if (typeof loadVisitorStats === "function" && typeof saveVisitorStats === "function") {
      const stats = loadVisitorStats();
      const ip = String(req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"] || req.ip || "unknown").split(",")[0].trim();
      const ua = String(req.headers["user-agent"] || "unknown");
      const h = _vmCrypto.createHash("sha256").update(ip + "|" + ua).digest("hex").slice(0, 16);
      const day = new Date().toISOString().slice(0, 10);

      stats.totalHits = Number(stats.totalHits || 0) + 1;
      stats.uniqueHashes = Array.isArray(stats.uniqueHashes) ? stats.uniqueHashes : [];
      if (!stats.uniqueHashes.includes(h)) {
        stats.uniqueHashes.push(h);
        stats.uniqueCount = Number(stats.uniqueCount || 0) + 1;
      }
      stats.pages = stats.pages && typeof stats.pages === "object" ? stats.pages : {};
      stats.pages[p] = Number(stats.pages[p] || 0) + 1;
      stats.byDay = stats.byDay && typeof stats.byDay === "object" ? stats.byDay : {};
      stats.byDay[day] = Number(stats.byDay[day] || 0) + 1;
      stats.lastVisitAt = new Date().toISOString();
      saveVisitorStats(stats);
    }
  } catch (_) {}
  next();
});
// === END_VORTEX_STRICT_VISITOR_GUARD ===
// === END EXTERNAL SECURITY & IMAGE AUTO-RESIZE HELPERS ===


app.use("/uploads", (req, res, next) => {
  res.setHeader("Cache-Control", "no-cache, must-revalidate");
  next();
});
/* === VOREX_PAGEVIEW_MIDDLEWARE: Count real "/" document hits before static handler === */
app.use((req, res, next) => {
  if (req.method === "GET" && (req.path === "/" || req.path === "/index.html")) {
    try { recordTelemetryEvent("view"); } catch (_) {}
  }
  next();
});
app.use(express.static(PUBLIC_DIR));

function ensureDataFile(seedItems = INITIAL_ITEMS) {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    if (!fs.existsSync(DATA_FILE)) {
      const safeSeed = Array.isArray(seedItems) ? seedItems : INITIAL_ITEMS;
      fs.writeFileSync(DATA_FILE, JSON.stringify(safeSeed, null, 2) + "\n", "utf8");
    }
  } catch (_) {}
}

function readItems() {
  if (SUPABASE_ENABLED) {
    hydrateCatalogFromSupabaseOnce();
  }
  if (Array.isArray(memoryItemsCache)) {
    return memoryItemsCache;
  }
  ensureDataFile(INITIAL_ITEMS);
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      memoryItemsCache = parsed;
      return parsed;
    }
  } catch (err) {
    console.error("Failed reading catalog file, resetting to INITIAL_ITEMS:", err.message);
  }
  memoryItemsCache = [...INITIAL_ITEMS];
  writeItems(memoryItemsCache);
  return memoryItemsCache;
}

function writeItems(items) {
  const safeItems = Array.isArray(items) ? items : [];
  memoryItemsCache = safeItems;
  try {
    ensureDataFile(safeItems);
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(safeItems, null, 2) + "\n", "utf8");
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (_) {}
  if (SUPABASE_ENABLED) {
    pushCatalogToSupabase(safeItems).catch((err) => {
      console.error("Failed saving catalog to Supabase:", err.message);
    });
  }
}

function isSafeHttpUrl(urlStr) {
  try {
    const u = new URL(String(urlStr || "").trim());
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

function signToken(role) {
  const payload = Buffer.from(
    JSON.stringify({ role, iat: Date.now() })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", TOKEN_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac("sha256", TOKEN_SECRET)
    .update(payload)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (data.role === "developer" || data.role === "staff") {
      return { role: data.role };
    }
    return null;
  } catch {
    return null;
  }
}

function requireAuthorized(req, res, next) {
  const authHeader = String(req.headers.authorization || "");
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const session = verifyToken(token);
  if (!session) {
    return res.status(401).json({
      ok: false,
      error: "Unauthorized. Developer or authorized staff PIN login required."
    });
  }
  req.user = session;
  next();
}

function normalizeSizes(input) {
  if (Array.isArray(input)) {
    return input.map((s) => String(s).trim()).filter(Boolean);
  }
  if (typeof input === "string") {
    return input
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}


const OWNER_WHATSAPP_NUMBER = "94768639815";

const STRICT_AFFILIATE_ONLY = true;

const CATEGORY_FALLBACK_IMAGES = {
  tech: "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?auto=format&fit=crop&w=600&q=80",
  apparel: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=600&q=80",
  perfume: "https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=600&q=80",
  shoes: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=600&q=80",
  watch: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=600&q=80",
  home: "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=600&q=80",
  essentials: "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=600&q=80"
};

function extractBestProductImage(html, category = "tech") {
  const s = String(html || "");
  const patterns = [
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+name=["']og:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
    /"imagePath"\s*:\s*"(https?:\/\/[^"]+)"/i,
    /"imgUrl"\s*:\s*"(https?:\/\/[^"]+)"/i,
    /(https?:\/\/(?:ae-pic-a1\.aliexpress-media\.com|ae01\.alicdn\.com)\/kf\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp))/i
  ];
  for (const rx of patterns) {
    const m = s.match(rx);
    if (m && m[1]) {
      const url = m[1].trim();
      if (
        /^https?:\/\//i.test(url) &&
        !/logo|favicon|sprite|placeholder|banner|share|promo|aliexpress\.com\/static/i.test(url)
      ) {
        return url;
      }
    }
  }
  return CATEGORY_FALLBACK_IMAGES[category] || CATEGORY_FALLBACK_IMAGES.essentials;
}


function inspectMonetizationUrl(rawUrl, preferredListingType = "affiliate") {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || "").trim());
  } catch {
    return {
      ok: false,
      error: "Invalid URL format.",
      monetizationMode: "blocked",
      listingType: preferredListingType,
      platform: "Unknown",
      estimatedRatePct: 0,
      warnings: ["Invalid URL syntax."]
    };
  }

  const host = parsed.hostname.toLowerCase();
  const params = parsed.searchParams;

  const hasTrackingParam = [
    "aff_fcid", "aff_platform", "aff_trace_key", "aff_fsk", "aff_short_key",
    "aff_request_id", "sk", "dp", "terminal_id", "af", "src", "sub_id",
    "click_id", "affid", "affiliate_id", "al_applink_params"
  ].some((k) => {
    const v = params.get(k);
    return v !== null && String(v).trim() !== "";
  }) || /aff[_-]?[a-z0-9_]*=/i.test(parsed.search);

  const isAliHost = /(^|\.)aliexpress\.[a-z.]+$/.test(host) || host === "s.click.aliexpress.com" || host === "a.aliexpress.com";
  const isDarazHost = /(^|\.)daraz\.[a-z.]+$/.test(host) || host.endsWith("invol.co") || host.includes("lazada");

  if (isAliHost) {
    const isAliShortClick = host === "s.click.aliexpress.com";
    if (!isAliShortClick && !hasTrackingParam) {
      return {
        ok: false,
        error: "Blocked normal AliExpress product link. Generate a tracking link in AliExpress Portals Link Generator first so commissions track to you.",
        monetizationMode: "blocked_untracked_aliexpress",
        listingType: "affiliate",
        platform: "AliExpress Affiliate",
        estimatedRatePct: 0,
        warnings: ["Normal AliExpress URL detected without affiliate tracking parameters."]
      };
    }
    return {
      ok: true,
      monetizationMode: "affiliate_commission",
      listingType: "affiliate",
      platform: "AliExpress Affiliate",
      estimatedRatePct: 7.0,
      warnings: isAliShortClick ? [] : ["Verify in AliExpress Portals that this tracking link reflects your active Tracking ID."]
    };
  }

  if (isDarazHost) {
    const isPartnerRedirect = host.endsWith("invol.co") || host.includes("click.");
    if (!isPartnerRedirect && !hasTrackingParam) {
      return {
        ok: false,
        error: "Blocked untracked Daraz link. Use an approved Daraz affiliate tracking deep-link with affiliate/sub parameters.",
        monetizationMode: "blocked_untracked_daraz",
        listingType: "affiliate",
        platform: "Daraz Affiliate",
        estimatedRatePct: 0,
        warnings: ["Normal Daraz URL detected without affiliate attribution parameters."]
      };
    }
    return {
      ok: true,
      monetizationMode: "affiliate_commission",
      listingType: "affiliate",
      platform: "Daraz Affiliate",
      estimatedRatePct: 5.0,
      warnings: []
    };
  }

  if (STRICT_AFFILIATE_ONLY || preferredListingType === "affiliate") {
    if (!hasTrackingParam) {
      return {
        ok: false,
        error: "Affiliate link lacks tracking parameters or supported affiliate network domain.",
        monetizationMode: "blocked_unverified_affiliate",
        listingType: "affiliate",
        platform: host,
        estimatedRatePct: 0,
        warnings: ["Add a valid affiliate tracking link or switch item to Direct Shop order mode."]
      };
    }
    return {
      ok: true,
      monetizationMode: "affiliate_commission",
      listingType: "affiliate",
      platform: host,
      estimatedRatePct: 5.0,
      warnings: []
    };
  }

  const directUrl = host === "wa.me" || host.endsWith("whatsapp.com")
    ? parsed.toString()
    : `https://wa.me/${OWNER_WHATSAPP_NUMBER}?text=${encodeURIComponent("VOREX MART Direct Order: " + parsed.toString())}`;

  return {
    ok: true,
    monetizationMode: "direct_shop_margin",
    listingType: "shop",
    platform: "VOREX Mart Direct",
    estimatedRatePct: 18.0,
    directUrl,
    warnings: ["Direct shop mode routed to WhatsApp order flow so non-affiliate links still generate direct margin."]
  };
}

function runStoreAgent(input = {}, existing = null, monetization = null) {
  const title = String(input.title || existing?.title || "").trim();
  const url = String(input.affiliateUrl || input.url || existing?.affiliateUrl || "").trim();
  const rawCategory = String(input.category || existing?.category || "").trim().toLowerCase();
  const imgUrl = String(input.image || existing?.image || "").trim();

  const haystack = `${title} ${url} ${rawCategory}`.toLowerCase();
  const rules = [
    { id: "apparel", keys: ["shirt", "tee", "t-shirt", "hoodie", "apparel", "wear", "dress", "jeans", "jacket", "jersey", "top", "ඇඳුම්"] },
    { id: "perfume", keys: ["perfume", "parfum", "fragrance", "cologne", "scent", "oud", "edt", "edp", "spray"] },
    { id: "shoes", keys: ["shoe", "shoes", "sneaker", "sneakers", "boot", "boots", "sandal", "sandals", "slipper", "running", "footwear"] },
    { id: "watch", keys: ["watch", "wristwatch", "smartwatch", "chronograph", "quartz", "strap", "band"] },
    { id: "tech", keys: ["earbud", "earbuds", "tws", "headphone", "powerbank", "power bank", "charger", "cable", "usb", "led", "camera", "mic", "gadget", "wireless", "bluetooth", "mouse", "keyboard"] },
    { id: "home", keys: ["desk", "dock", "workspace", "stand", "lamp", "organizer", "storage", "table", "chair", "monitor", "home", "room"] },
    { id: "essentials", keys: ["essential", "daily", "travel", "pack", "kit", "bottle", "bag", "care", "tool", "utility"] }
  ];

  const validIds = new Set((typeof CATEGORIES !== "undefined" ? CATEGORIES : []).map((c) => c.id).filter((id) => id !== "all" && id !== "flash"));
  let matchedCategory = validIds.has(rawCategory) ? rawCategory : "";
  let bestScore = 0;

  for (const rule of rules) {
    if (!validIds.has(rule.id)) continue;
    let score = 0;
    for (const k of rule.keys) {
      if (haystack.includes(k)) score += k.length > 4 ? 3 : 2;
    }
    if (score > bestScore) {
      bestScore = score;
      if (!input.category || rawCategory === "apparel" || !validIds.has(rawCategory)) {
        matchedCategory = rule.id;
      }
    }
  }

  if (!matchedCategory) matchedCategory = "essentials";

  const warnings = [...(monetization?.warnings || [])];
  if (!title || title.length < 4) warnings.push("Title is very short; add product specs/name for better CTR.");
  if (!Number.isFinite(priceNum) || priceNum <= 0) warnings.push("Price is missing or 0; set price to calculate estimated earnings.");
  if (!imgUrl) warnings.push("No product image set; add an image URL or /uploads/ path.");

  return {
    agentName: "VOREX Developer & Category Agent",
    assignedCategory: matchedCategory,
    categoryConfidence: bestScore >= 3 ? "high" : bestScore > 0 ? "medium" : "fallback",
    monetizationMode: monetization?.monetizationMode || "unknown",
    platform: monetization?.platform || "Unknown",
    estimatedRatePct: monetization?.estimatedRatePct ?? 0,
    warnings
  };
}

function sanitizeItem(body, existing = null) {
  const title = String(body.title || existing?.title || "").trim();
  const category = String(body.category || existing?.category || "apparel").trim();
  const listingType =
    body.listingType === "shop" || body.listingType === "affiliate"
      ? body.listingType
      : existing?.listingType || "affiliate";
  const merchant = String(
    body.merchant ||
      existing?.merchant ||
      (listingType === "affiliate" ? "VOREX Partner" : "VOREX Mart Direct")
  ).trim();
  const price = Number(body.price ?? existing?.price ?? 0);
  const compareAt = Number(body.compareAt ?? existing?.compareAt ?? price);
  const currency =
    body.currency === "LKR" || body.currency === "USD"
      ? body.currency
      : existing?.currency || (category === "perfume" || category === "watch" || category === "essentials" ? "LKR" : "USD");
  const discount = String(body.discount || existing?.discount || "").trim();
  const coupon = String(body.coupon || existing?.coupon || "").trim().toUpperCase();
  const rating = Number(body.rating ?? existing?.rating ?? 4.8);
  const orders = String(body.orders || existing?.orders || "New drop").trim();
  const shipping = String(body.shipping || existing?.shipping || "Available now").trim();
  const flash =
    typeof body.flash === "boolean"
      ? body.flash
      : body.flash === "true" || body.flash === "1" || body.flash === "on"
      ? true
      : existing?.flash || false;

  const rawImg = String(body.image || existing?.image || "").trim();
  const image = isSafeHttpUrl(rawImg)
    ? rawImg
    : "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=600&q=80";

  const rawAff = String(body.affiliateUrl || body.targetUrl || existing?.affiliateUrl || "").trim();
  const affiliateUrl = isSafeHttpUrl(rawAff) ? rawAff : "";

  const sizes =
    body.sizes !== undefined ? normalizeSizes(body.sizes) : existing?.sizes || [];

  const id =
    existing?.id ||
    `vm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  return {
    id,
    title,
    listingType,
    merchant,
    category,
    sizes,
    flash,
    compareAt: Number.isFinite(compareAt) && compareAt >= 0 ? compareAt : 0,
    currency,
    discount,
    coupon,
    rating: Number.isFinite(rating) ? Math.min(5, Math.max(1, rating)) : 4.8,
    orders,
    shipping,
    image,
    affiliateUrl,
    clicks: Number(existing?.clicks || 0)
  };
}

app.post("/api/auth/login", (req, res) => {
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = loginAttempts.get(ip) || { count: 0, lockUntil: 0 };
  if (entry.lockUntil > now) {
    return res.status(429).json({ error: "Too many PIN attempts. Try again in a minute." });
  }
  const pin = String(req.body?.pin || "").trim();
  if (!pin) {
    return res.status(400).json({ ok: false, error: "PIN is required." });
  }
  if (pin === DEV_PIN) {
    return res.json({
      ok: true,
      role: "developer",
      label: "Developer Access",
      token: signToken("developer")
    });
  }
  if (STAFF_PINS.includes(pin)) {
    return res.json({
      ok: true,
      role: "staff",
      label: "Authorized Staff Access",
      token: signToken("staff")
    });
  }
  return res.status(401).json({ ok: false, error: "Invalid PIN." });
});

app.get("/api/deals", (req, res) => {
  const mode = String(req.query.mode || "all").trim();
  const category = String(req.query.category || "all").trim();
  const sort = String(req.query.sort || "newest").trim();
  const q = String(req.query.q || "").trim().toLowerCase();

  let list = readItems().map((item) => ({
    ...item,
    goPath: `/go/${encodeURIComponent(item.id)}`
  }));

  if (mode === "affiliate" || mode === "shop") {
    list = list.filter((item) => item.listingType === mode);
  }

  if (category === "flash") {
    list = list.filter((item) => Boolean(item.flash));
  } else if (category && category !== "all") {
    list = list.filter((item) => item.category === category);
  }

  if (q) {
    list = list.filter(
      (item) =>
        String(item.title || "").toLowerCase().includes(q) ||
        String(item.merchant || "").toLowerCase().includes(q) ||
        String(item.category || "").toLowerCase().includes(q) ||
        String(item.coupon || "").toLowerCase().includes(q)
    );
  }

  if (sort === "price_asc") {
    list.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
  } else if (sort === "price_desc") {
    list.sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
  } else if (sort === "clicks_desc") {
    list.sort((a, b) => Number(b.clicks || 0) - Number(a.clicks || 0));
  }

  res.json({
    ok: true,
    storeConfig: STORE_CONFIG,
    categories: CATEGORIES,
    deals: list
  });
});

app.post("/api/deals", requireAuthorized, (req, res) => {
  const destUrl = (req.body?.affiliateUrl || req.body?.url || "").toString().trim();
  const imgUrl = (req.body?.image || "").toString().trim();
  if (destUrl && !isSafeHttpUrl(destUrl, false)) {
    return res.status(400).json({ error: "Destination URL must be a valid public http/https link." });
  }
  if (imgUrl && !isSafeHttpUrl(imgUrl, true)) {
  }
  const preferredType = req.body?.listingType === "shop" ? "shop" : "affiliate";
  const audit = destUrl ? inspectMonetizationUrl(destUrl, preferredType) : null;
  if (audit && !audit.ok) {
    return res.status(400).json({ ok: false, error: audit.error, agentReport: runStoreAgent(req.body || {}, null, audit) });
  }
  const agentReport = runStoreAgent(req.body || {}, null, audit);
  const payload = {
    ...(req.body || {}),
    category: req.body?.category || agentReport.assignedCategory,
    listingType: audit?.listingType || preferredType,
    merchant: req.body?.merchant || audit?.platform || "VOREX Partner",
    affiliateUrl: audit?.directUrl || destUrl
  };
  const item = sanitizeItem(payload);
  if (!item.title) {
    return res.status(400).json({ ok: false, error: "Item title is required." });
  }
  if (!item.affiliateUrl) {
    return res.status(400).json({
      ok: false,
      error: "Valid http:// or https:// product or affiliate URL is required."
    });
  }
  const items = readItems();
  items.unshift(item);
  writeItems(items);
  res.status(201).json({
    ok: true,
    role: req.user.role,
    agentReport,
    deal: { ...item, goPath: `/go/${encodeURIComponent(item.id)}` }
  });
});

app.put("/api/deals/:id", requireAuthorized, (req, res) => {
  const destUrl = (req.body?.affiliateUrl || req.body?.url || "").toString().trim();
  const imgUrl = (req.body?.image || "").toString().trim();
  if (destUrl && !isSafeHttpUrl(destUrl, false)) {
    return res.status(400).json({ error: "Destination URL must be a valid public http/https link." });
  }
  if (imgUrl && !isSafeHttpUrl(imgUrl, true)) {
  }
  const id = String(req.params.id || "").trim();
  const items = readItems();
  const idx = items.findIndex((x) => x.id === id);
  if (idx === -1) {
    return res.status(404).json({ ok: false, error: "Item not found." });
  }
  const updated = sanitizeItem(req.body || {}, items[idx]);
  if (!updated.title || !updated.affiliateUrl) {
    return res.status(400).json({
      ok: false,
      error: "Title and valid http/https URL are required."
    });
  }
  items[idx] = updated;
  writeItems(items);
  res.json({
    ok: true,
    role: req.user.role,
    deal: { ...updated, goPath: `/go/${encodeURIComponent(updated.id)}` }
  });
});

app.delete("/api/deals/:id", requireAuthorized, (req, res) => {
  const id = String(req.params.id || "").trim();
  const items = readItems();
  const next = items.filter((x) => x.id !== id);
  if (next.length === items.length) {
    return res.status(404).json({ ok: false, error: "Item not found." });
  }
  writeItems(next);
  res.json({ ok: true, deletedId: id });
});


/* === VOREX_TELEMETRY: Clean Page & Outbound Click Counter === */
const TELEMETRY_FILE = path.join(__dirname, "data", "telemetry.json");
function readTelemetry() {
  try {
    return JSON.parse(fs.readFileSync(TELEMETRY_FILE, "utf8"));
  } catch (_) {
    return { pageViews: 0, outboundClicks: 0, daily: {}, itemClicks: {} };
  }
}
function recordTelemetryEvent(kind, itemId) {
  const t = readTelemetry();
  const day = new Date().toISOString().slice(0, 10);
  if (!t.daily[day]) t.daily[day] = { views: 0, clicks: 0 };
  if (kind === "view") {
    t.pageViews = (t.pageViews || 0) + 1;
    t.daily[day].views += 1;
  } else if (kind === "click") {
    t.outboundClicks = (t.outboundClicks || 0) + 1;
    t.daily[day].clicks += 1;
    if (itemId) {
      t.itemClicks[itemId] = (t.itemClicks[itemId] || 0) + 1;
    }
  }
  try { fs.writeFileSync(TELEMETRY_FILE, JSON.stringify(t, null, 2), "utf8"); } catch (_) { try { fs.writeFileSync("/tmp/vortex-telemetry.json", JSON.stringify(t, null, 2), "utf8"); } catch (__) {} }
}

app.get("/dev", (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "dev.html"));
});

app.get("/api/dev/stats", requireAuthorized, (req, res) => {
  const t = readTelemetry();
  let itemTitles = {};
  try {
    const cat = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    for (const it of cat) {
      if (it && it.id) itemTitles[it.id] = it.title || it.id;
    }
  } catch (_) {}
  res.json({ ...t, itemTitles });
});

app.get("/go/:id", (req, res) => { recordTelemetryEvent("click", req.params.id);
  const id = String(req.params.id || "").trim();
  const items = readItems();
  const idx = items.findIndex((x) => x.id === id);
  if (idx === -1) {
    return res.status(404).send("Item not found.");
  }
  const target = items[idx].affiliateUrl;
  if (!isSafeHttpUrl(target)) {
    return res.status(400).send("Invalid destination link.");
  }
  items[idx].clicks = Number(items[idx].clicks || 0) + 1;
  try { writeItems(items); } catch (_) { try { fs.writeFileSync("/tmp/vortex-catalog.json", JSON.stringify(items, null, 2), "utf8"); } catch (__) {} }
  return res.redirect(302, target);
});

app.get("/owner", (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "owner.html"));
});


app.post("/api/upload-image", (req, res) => {
  try {
    const { dataUrl } = req.body || {};
    if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) {
      return res.status(400).json({ error: "Invalid image data" });
    }
    const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
    if (!m) return res.status(400).json({ error: "Unsupported image format" });
    const ext = m[1].toLowerCase() === "jpeg" ? "jpg" : m[1].toLowerCase();
    const uploadDir = path.join(PUBLIC_DIR, "uploads");
    fs.mkdirSync(uploadDir, { recursive: true });
    const filename = "item-" + Date.now() + "." + ext;
    fs.writeFileSync(path.join(uploadDir, filename), Buffer.from(m[2], "base64"));
    const fullUrl = "/uploads/" + filename;
    res.json({ url: fullUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


function detectPlatformFromUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const h = u.hostname.toLowerCase();
    if (h.includes("daraz")) return { platform: "Daraz LK", currency: "LKR", listingType: "affiliate" };
    if (h.includes("aliexpress")) return { platform: "AliExpress", currency: "LKR", listingType: "affiliate" };
    return { platform: u.hostname.replace(/^www\./, ""), currency: "LKR", listingType: "affiliate" };
  } catch {
    return { platform: "Partner Store", currency: "LKR", listingType: "affiliate" };
  }
}

function guessTitleFromUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const parts = u.pathname.split("/").filter(Boolean);
    const best = parts.find((p) => p.includes("-") && !/^i\d+/i.test(p) && !/\.html$/i.test(p)) || parts[0] || "Imported Deal Item";
    return best
      .replace(/\.html$/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .slice(0, 90);
  } catch {
    return "Imported Deal Item";
  }
}

function guessCategoryFromText(text) {
  const t = (text || "").toLowerCase();
  if (/watch|chronograph|horology|timepiece/.test(t)) return "watch";
  if (/shoe|sneaker|boot|footwear|loafer|sandal/.test(t)) return "shoes";
  if (/perfume|fragrance|parfum|cologne|scent/.test(t)) return "perfume";
  if (/shirt|hoodie|t-shirt|tee|dress|apparel|jacket|trouser|pant/.test(t)) return "apparel";
  if (/earbud|headphone|charger|cable|usb|mouse|keyboard|tech|led|smart/.test(t)) return "tech";
  if (/desk|lamp|chair|workspace|home|organizer/.test(t)) return "home";
  return "essentials";
}

app.post("/api/import-link", async (req, res) => {
  const rawUrl = (req.body && req.body.url ? String(req.body.url) : "").trim();
  if (!isSafeHttpUrl(rawUrl, false)) {
    return res.status(400).json({ error: "Blocked unsafe, local, or non-public URL." });
  }

  const meta = detectPlatformFromUrl(rawUrl);
  let title = guessTitleFromUrl(rawUrl);
  if (/^[a-z0-9]{1,3}$/i.test(title) || /^_c[a-z0-9]+$/i.test(title)) {
    title = "";
  }
  let image = "";
  let price = "";
  let compareAt = "";
  let discount = "";

  function extractMetaTag(html, prop) {
    const m1 = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i"));
    if (m1 && m1[1]) return m1[1];
    const m2 = html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, "i"));
    return m2 && m2[1] ? m2[1] : "";
  }

  async function fetchHtml(targetUrl) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
      const r = await fetch(targetUrl, {
        redirect: "follow",
        signal: ctrl.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9"
        }
      });
      const finalUrl = r.url || targetUrl;
      const html = r.ok ? await r.text() : "";
      return { ok: r.ok, finalUrl, html };
    } finally {
      clearTimeout(timer);
    }
  }

  if (typeof fetch === "function") {
    try {
      let res1 = await fetchHtml(rawUrl);
      let html = res1.html || "";
      let resolvedUrl = res1.finalUrl || rawUrl;

      const idMatch = (resolvedUrl + " " + html).match(/\/item\/(\d{10,20})\.html/i)
        || (resolvedUrl + " " + html).match(/productId["':=\s]+(\d{10,20})/i);

      if (idMatch && idMatch[1] && (!extractMetaTag(html, "og:title") || /aliexpress\.com\s*$/i.test(extractMetaTag(html, "og:title")))) {
        try {
          const cleanItemUrl = `https://www.aliexpress.com/item/${idMatch[1]}.html`;
          const res2 = await fetchHtml(cleanItemUrl);
          if (res2.html) html = res2.html;
        } catch {}
      }

      if (html) {
        const rawOgTitle = extractMetaTag(html, "og:title")
          || (html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || "");
        const cleanedTitle = rawOgTitle
          .replace(/\s*[-|–].*(Daraz|AliExpress).*$/i, "")
          .replace(/&amp;/g, "&")
          .replace(/&#39;/g, "'")
          .replace(/&quot;/g, '"')
          .trim()
          .slice(0, 120);

        if (cleanedTitle && cleanedTitle.length > 3 && !/^(aliexpress|daraz|login|security|captcha|error)$/i.test(cleanedTitle)) {
          title = cleanedTitle;
        }

        const candImg = extractMetaTag(html, "og:image").trim();
        if (/^https?:\/\//i.test(candImg) && !/logo|icon|avatar|placeholder/i.test(candImg)) {
          image = candImg.startsWith("//") ? "https:" + candImg : candImg;
        }

        const pricePatterns = [
          /"formatedActivityPrice"\s*:\s*"[^"]*?([0-9][0-9,.]*)"/i,
          /"formatedPrice"\s*:\s*"[^"]*?([0-9][0-9,.]*)"/i,
          /"minActivityPrice"\s*:\s*"?([0-9][0-9,.]*)"?/i,
          /"maxActivityPrice"\s*:\s*"?([0-9][0-9,.]*)"?/i,
          /"skuPrice"\s*:\s*"?([0-9][0-9,.]*)"?/i,
          /"salePrice"\s*:\s*"?([0-9][0-9,.]*)"?/i,
          /(?:Rs\.?|LKR|US\s*\$|\$)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i
        ];
        for (const pat of pricePatterns) {
          const pm = html.match(pat);
          if (pm && pm[1]) {
            const parsed = Number(pm[1].replace(/,/g, ""));
            if (!Number.isNaN(parsed) && parsed > 0 && parsed < 10000000) {
              price = parsed;
              break;
            }
          }
        }
      }
    } catch {}
  }

  const preferredType = req.body?.listingType === "shop" ? "shop" : "affiliate";
    const audit = inspectMonetizationUrl(rawUrl, preferredType);
    if (!audit.ok) {
      return res.status(400).json({
        ok: false,
        error: audit.error,
        agentReport: runStoreAgent({ title, affiliateUrl: rawUrl, price, image }, null, audit)
      });
    }
    const agentReport = runStoreAgent({ title, affiliateUrl: rawUrl, price, image }, null, audit);
    const category = agentReport.assignedCategory || guessCategoryFromText(title + " " + rawUrl);
    res.json({
      ok: true,
      title,
      merchant: audit.platform || meta.platform,
      sourcePlatform: audit.platform || meta.platform,
      listingType: audit.listingType || meta.listingType,
      currency: meta.currency,
      price,
      compareAt,
      discount,
      category,
      image,
      affiliateUrl: audit.directUrl || rawUrl,
      agentReport
    });
  });



app.post("/api/agent/quick-affiliate", requireAuthorized, async (req, res) => {
  const rawUrl = String(req.body?.affiliateUrl || req.body?.url || "").trim();
  const customTitle = String(req.body?.title || "").trim();
  const customImage = String(req.body?.image || "").trim();
  const customPrice = req.body?.price !== undefined && req.body?.price !== "" ? Number(req.body.price) : null;
  const customCurrency = req.body?.currency === "USD" || req.body?.currency === "LKR" ? req.body.currency : null;

  if (!rawUrl || !isSafeHttpUrl(rawUrl, false)) {
    return res.status(400).json({ ok: false, error: "Valid http/https affiliate URL is required." });
  }
  if (customImage && !isSafeHttpUrl(customImage, true)) {
    return res.status(400).json({ ok: false, error: "Invalid image URL." });
  }

  const audit = inspectMonetizationUrl(rawUrl, "affiliate");
  if (!audit.ok) {
    return res.status(400).json({
      ok: false,
      error: audit.error,
      agentReport: runStoreAgent({ title: customTitle, affiliateUrl: rawUrl }, null, audit)
    });
  }

  const meta = detectPlatformFromUrl(rawUrl);
  let title = customTitle || guessTitleFromUrl(rawUrl);
  let fetchedHtml = "";
  let price = customPrice || 0;

  if (typeof fetch === "function") {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5500);
      const r = await fetch(rawUrl, {
        signal: ctrl.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9"
        }
      });
      clearTimeout(timer);
      if (r.ok) {
        fetchedHtml = await r.text();
        if (!customTitle) {
          const ogTitle = fetchedHtml.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
            || fetchedHtml.match(/<title[^>]*>([^<]+)<\/title>/i);
          if (ogTitle && ogTitle[1]) {
            const cleaned = ogTitle[1].replace(/\s*[-|–].*(Daraz|AliExpress).*$/i, "").replace(/&amp;/g, "&").trim();
            if (cleaned && !/^AliExpress\s*-\s*Online Shopping/i.test(cleaned)) {
              title = cleaned.slice(0, 110);
            }
          }
        }
        if (!price) {
          const pm = fetchedHtml.match(/(?:Rs\.?|LKR|\$)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
          if (pm && pm[1]) {
            const parsedNum = Number(pm[1].replace(/,/g, ""));
            if (!Number.isNaN(parsedNum) && parsedNum > 0) price = parsedNum;
          }
        }
      }
    } catch {}
  }

  if (!title || title.trim().length <= 3 || /^aliexpress/i.test(title)) {
    title = "AliExpress Partner Pick";
  }

  const preAgent = runStoreAgent({ title, affiliateUrl: rawUrl, price }, null, audit);
  const category = req.body?.category || preAgent.assignedCategory;
  const image = customImage || extractBestProductImage(fetchedHtml, category);
  const agentReport = runStoreAgent({ title, affiliateUrl: rawUrl, price, image, category }, null, audit);

  const item = sanitizeItem({
    title,
    category,
    listingType: "affiliate",
    merchant: audit.platform || meta.platform,
    price,
    currency: customCurrency || meta.currency || "LKR",
    flash: Boolean(req.body?.flash ?? true),
    image,
    affiliateUrl: rawUrl
  });

  const items = readItems();
  items.unshift(item);
  writeItems(items);

  res.status(201).json({
    ok: true,
    agentReport,
    deal: { ...item, goPath: `/go/${encodeURIComponent(item.id)}` }
  });
});

app.get("/robots.txt", (req, res) => {
  const baseUrl = req.protocol + "://" + req.get("host");
  res.type("text/plain").send("User-agent: *\nAllow: /\nDisallow: /owner\nDisallow: /api/\nSitemap: " + baseUrl + "/sitemap.xml\n");
});

app.get("/sitemap.xml", (req, res) => {
  const baseUrl = req.protocol + "://" + req.get("host");
  let deals = [];
  try {
    const raw = JSON.parse(fs.readFileSync("data/catalog.json", "utf8"));
    deals = Array.isArray(raw) ? raw : (Array.isArray(raw.deals) ? raw.deals : []);
  } catch {
    deals = [];
  }
  const urls = [
    "<url><loc>" + baseUrl + "/</loc><changefreq>hourly</changefreq><priority>1.0</priority></url>"
  ];
  for (const d of deals) {
    if (d && d.id) {
      urls.push("<url><loc>" + baseUrl + "/go/" + encodeURIComponent(String(d.id)) + "</loc><changefreq>daily</changefreq><priority>0.8</priority></url>");
    }
  }
  const xml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n" +
    "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n" +
    urls.join("\n") +
    "\n</urlset>";
  res.type("application/xml").send(xml);
});


const loginAttempts = new Map();

function getClientIp(req) {
  const fwd = (req.headers["x-forwarded-for"] || "").toString().split(",")[0].trim();
  return fwd || req.ip || req.socket?.remoteAddress || "unknown";
}

function isPrivateOrLocalHost(hostname) {
  const h = (hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!h || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "::1" || h === "0.0.0.0") return true;
  if (/^127\./.test(h)) return true;
  if (/^10\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  if (/^169\.254\./.test(h)) return true;
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function isSafeHttpUrl(rawUrl, allowRelativeUpload = false) {
  const val = (rawUrl || "").toString().trim();
  if (!val) return false;
  if (allowRelativeUpload && val.startsWith("/uploads/")) {
    return !val.includes("..") && !/[<>\"\x27]/.test(val);
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    if (isPrivateOrLocalHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});


function pickSmartProductImage(rawImg, category = "tech") {
  const img = String(rawImg || "").trim();
  const bad = /logo|favicon|sprite|placeholder|banner|share|promo|HTB18eCBQXXXXXXfXXXX760XFXXXa|aliexpress\.com\/static/i;
  if (/^https?:\/\//i.test(img) && !bad.test(img)) return img;
  if (img.startsWith("/uploads/")) return img;
  const map = {
    tech: "https://images.unsplash.com/photo-1606220588913-b3aacb4d2f46?auto=format&fit=crop&w=600&q=80",
    fashion: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=600&q=80",
    home: "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=600&q=80",
    essentials: "https://images.unsplash.com/photo-1583947215259-38e31be8751f?auto=format&fit=crop&w=600&q=80"
  };
  return map[String(category || "tech").toLowerCase()] || map.tech;
}


const COMMISSIONS_FILE = require("path").join(__dirname, "data", "commissions.json");

function ensureCommissionsFile() {
  const fs = require("fs");
  const path = require("path");
  fs.mkdirSync(path.dirname(COMMISSIONS_FILE), { recursive: true });
  if (!fs.existsSync(COMMISSIONS_FILE)) {
    fs.writeFileSync(COMMISSIONS_FILE, JSON.stringify({ entries: [] }, null, 2));
  }
}

function readCommissions() {
  ensureCommissionsFile();
  try {
    const raw = JSON.parse(require("fs").readFileSync(COMMISSIONS_FILE, "utf8"));
    return Array.isArray(raw.entries) ? raw.entries : [];
  } catch (_) {
    return [];
  }
}

function writeCommissions(entries) {
  try {
    ensureCommissionsFile();
    require("fs").writeFileSync(COMMISSIONS_FILE, JSON.stringify({ entries }, null, 2));
  } catch (_) {
    try { require("fs").writeFileSync("/tmp/vortex-commissions.json", JSON.stringify({ entries }, null, 2)); } catch (__) {}
  }
}

function calcItemCommission(deal = {}) {
  const ratePct = Number(deal.commissionRatePct ?? deal.commissionRate ?? 7) || 7;
  const price = Number(deal.price ?? 0) || 0;
  const estCommission = Number(((price * ratePct) / 100).toFixed(2));
  return { commissionRatePct: ratePct, estCommission };
}

app.get("/api/commissions", (req, res) => {
  const entries = readCommissions();
  const totals = entries.reduce((acc, item) => {
    const amt = Number(item.commissionAmount || 0) || 0;
    const status = String(item.status || "pending").toLowerCase();
    acc.totalOrders += 1;
    acc.totalEstimated += amt;
    if (status === "confirmed") acc.confirmed += amt;
    else if (status === "paid") acc.paid += amt;
    else acc.pending += amt;
    return acc;
  }, { totalOrders: 0, totalEstimated: 0, pending: 0, confirmed: 0, paid: 0 });

  res.json({ ok: true, totals, entries });
});

app.post("/api/commissions", (req, res) => {
  const body = req.body || {};
  const entries = readCommissions();
  const ratePct = Number(body.commissionRatePct || 7) || 7;
  const orderAmount = Number(body.orderAmount || body.price || 0) || 0;
  const commissionAmount = body.commissionAmount != null
    ? Number(body.commissionAmount) || 0
    : Number(((orderAmount * ratePct) / 100).toFixed(2));

  const record = {
    id: "cm-" + Date.now().toString(36),
    dealId: String(body.dealId || ""),
    title: String(body.title || "AliExpress Affiliate Order").trim(),
    currency: String(body.currency || "LKR").trim() || "LKR",
    orderAmount,
    ratePct,
    commissionAmount,
    status: String(body.status || "pending").toLowerCase(),
    note: String(body.note || "").trim(),
    createdAt: new Date().toISOString()
  };

  entries.unshift(record);
  writeCommissions(entries);
  res.status(201).json({ ok: true, entry: record });
});

app.patch("/api/commissions/:id", (req, res) => {
  const entries = readCommissions();
  const idx = entries.findIndex(e => e.id === req.params.id);
  if (idx === -1) return res.status(404).json({ ok: false, error: "Not found" });
  if (req.body && req.body.status) {
    entries[idx].status = String(req.body.status).toLowerCase();
  }
  if (req.body && req.body.commissionAmount != null) {
    entries[idx].commissionAmount = Number(req.body.commissionAmount) || 0;
  }
  writeCommissions(entries);
  res.json({ ok: true, entry: entries[idx] });
});



const CURATOR_RULES_FILE = path.join(
  typeof DATA_DIR !== "undefined" ? DATA_DIR : path.join(__dirname, "data"),
  "curator-rules.json"
);
const CURATOR_BACKUP_DIR = path.join(
  typeof DATA_DIR !== "undefined" ? DATA_DIR : path.join(__dirname, "data"),
  "backups"
);

function loadCuratorRules() {
  try {
    if (fs.existsSync(CURATOR_RULES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CURATOR_RULES_FILE, "utf8"));
      return {
        currency: "LKR",
        defaultPrice: Number(parsed.defaultPrice) > 0 ? Number(parsed.defaultPrice) : 1950,
        trainedRuns: Number(parsed.trainedRuns) || 0,
        lastTrainedAt: parsed.lastTrainedAt || null,
        categoryOverrides: parsed.categoryOverrides && typeof parsed.categoryOverrides === "object" ? parsed.categoryOverrides : {},
        securityAlerts: Array.isArray(parsed.securityAlerts) ? parsed.securityAlerts.slice(-30) : []
      };
    }
  } catch {}
  return {
    currency: "LKR",
    defaultPrice: 1950,
    trainedRuns: 0,
    lastTrainedAt: null,
    categoryOverrides: {},
    securityAlerts: []
  };
}

function saveCuratorRules(rules) {
  try {
    fs.mkdirSync(path.dirname(CURATOR_RULES_FILE), { recursive: true });
    fs.writeFileSync(CURATOR_RULES_FILE, JSON.stringify(rules, null, 2), "utf8");
  } catch {}
}

function createCatalogSnapshot(items) {
  try {
    fs.mkdirSync(CURATOR_BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const snapFile = path.join(CURATOR_BACKUP_DIR, `catalog-${stamp}.json`);
    fs.writeFileSync(snapFile, JSON.stringify(items, null, 2), "utf8");
    const files = fs.readdirSync(CURATOR_BACKUP_DIR)
      .filter((f) => f.startsWith("catalog-") && f.endsWith(".json"))
      .sort();
    while (files.length > 15) {
      const old = files.shift();
      if (old) fs.unlinkSync(path.join(CURATOR_BACKUP_DIR, old));
    }
  } catch {}
}

function restoreLatestCatalogSnapshot() {
  try {
    if (!fs.existsSync(CURATOR_BACKUP_DIR)) return null;
    const files = fs.readdirSync(CURATOR_BACKUP_DIR)
      .filter((f) => f.startsWith("catalog-") && f.endsWith(".json"))
      .sort();
    for (let i = files.length - 1; i >= 0; i--) {
      const candidate = JSON.parse(fs.readFileSync(path.join(CURATOR_BACKUP_DIR, files[i]), "utf8"));
      if (Array.isArray(candidate) && candidate.length > 0) {
        return candidate;
      }
    }
  } catch {}
  return null;
}

function cleanStoreTitle(rawTitle, fallbackUrl = "") {
  let t = String(rawTitle || "")
    .replace(/\s*[-|–].*(Daraz|AliExpress).*$/i, "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

  if (!t || t.length <= 2 || /^[a-z0-9]{1,3}$/i.test(t) || /^_c[a-z0-9]+$/i.test(t)) {
    const seg = decodeURIComponent(String(fallbackUrl || "").split("?")[0].split("/").filter(Boolean).pop() || "");
    t = seg.replace(/[-_]+/g, " ").replace(/\.html?$/i, "").trim();
  }
  if (!t || t.length <= 2 || /^_c[a-z0-9]+$/i.test(t)) {
    t = "Curated Affiliate Item";
  }
  return t.slice(0, 110);
}


const VM_CATALOG_PATH = (() => {
  const candidates = [
    typeof CATALOG_FILE !== "undefined" ? CATALOG_FILE : null,
    path.join(__dirname, "data", "catalog.json"),
    path.join(process.cwd(), "data", "catalog.json")
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {}
  }
  return path.join(__dirname, "data", "catalog.json");
})();

function readCatalog() {
  try {
    if (!fs.existsSync(VM_CATALOG_PATH)) return [];
    const raw = JSON.parse(fs.readFileSync(VM_CATALOG_PATH, "utf8"));
    return Array.isArray(raw) ? raw : [];
  } catch (err) {
    throw err;
  }
}

function writeCatalog(list) {
  const curatedList = Array.isArray(list) ? runCatalogAgent(list) : [];
  try {
    fs.mkdirSync(path.dirname(VM_CATALOG_PATH), { recursive: true });
    fs.writeFileSync(VM_CATALOG_PATH, JSON.stringify(curatedList, null, 2), "utf8");
  } catch (_) {
    try { fs.writeFileSync("/tmp/vortex-vm-catalog.json", JSON.stringify(Array.isArray(list) ? list : [], null, 2), "utf8"); } catch (__) {}
  }
}

function runSpecialStoreGuard(options = {}) {
  let items = [];
  let recoveredCorrupt = false;
  try {
    const raw = readCatalog();
    if (Array.isArray(raw)) {
      items = raw;
    } else {
      throw new Error("Catalog not array");
    }
  } catch {
    const backup = restoreLatestCatalogSnapshot();
    if (backup) {
      items = backup;
      recoveredCorrupt = true;
    } else {
      items = [];
    }
  }

  const rules = loadCuratorRules();
  const bodyDefaultRs = Number(options.defaultPrice);
  if (!Number.isNaN(bodyDefaultRs) && bodyDefaultRs > 0) {
    rules.defaultPrice = bodyDefaultRs;
  }

  if (items.length > 0) {
    createCatalogSnapshot(items);
  }

  let fixedTitles = 0;
  let fixedPrices = 0;
  let fixedCategories = 0;
  let removedDuplicates = 0;
  const seenKeys = new Set();
  const flaggedLinks = [];
  const nextList = [];

  for (const it of items) {
    if (!it || typeof it !== "object") continue;
    const next = { ...it };

    const cleanT = cleanStoreTitle(next.title, next.affiliateUrl || next.shopUrl || "");
    if (cleanT !== next.title) {
      next.title = cleanT;
      fixedTitles += 1;
    }

    const linkTarget = String(next.affiliateUrl || next.shopUrl || "").trim();
    const dedupKey = (linkTarget || next.title.toLowerCase()).trim();
    if (dedupKey && seenKeys.has(dedupKey)) {
      removedDuplicates += 1;
      continue;
    }
    if (dedupKey) seenKeys.add(dedupKey);

    if (!isSafeHttpUrl(linkTarget, false)) {
      flaggedLinks.push({ id: next.id || "unknown", title: next.title, url: linkTarget });
    }

    next.currency = "LKR";
    const numPrice = Number(String(next.price ?? "").replace(/,/g, ""));
    if (Number.isNaN(numPrice) || numPrice <= 0) {
      next.price = rules.defaultPrice || 1950;
      fixedPrices += 1;
    } else {
      next.price = numPrice;
    }

    const titleKey = next.title.toLowerCase().slice(0, 32);
    const learnedCat = rules.categoryOverrides && rules.categoryOverrides[titleKey];
    const autoCat = learnedCat || guessCategoryFromText(next.title + " " + linkTarget);
    if (autoCat && autoCat !== next.category) {
      next.category = autoCat;
      fixedCategories += 1;
    }

    if (!next.badge) next.badge = "AFFILIATE";
    if (!next.stockStatus) next.stockStatus = "Available now";
    if (typeof next.clicks !== "number" || Number.isNaN(next.clicks)) next.clicks = 0;
    nextList.push(next);
  }

  for (const it of nextList) {
    if (it.title && it.category) {
      rules.categoryOverrides[it.title.toLowerCase().slice(0, 32)] = it.category;
    }
  }

  nextList.sort((a, b) => {
    const aHasImg = a.image && /^https?:\/\//i.test(a.image) ? 1 : 0;
    const bHasImg = b.image && /^https?:\/\//i.test(b.image) ? 1 : 0;
    if (aHasImg !== bHasImg) return bHasImg - aHasImg;
    return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  });

  if (recoveredCorrupt || flaggedLinks.length > 0 || removedDuplicates > 0) {
    rules.securityAlerts.push({
      at: new Date().toISOString(),
      recoveredCorrupt,
      flaggedLinksCount: flaggedLinks.length,
      removedDuplicates
    });
    rules.securityAlerts = rules.securityAlerts.slice(-30);
  }

  rules.trainedRuns = (Number(rules.trainedRuns) || 0) + 1;
  rules.lastTrainedAt = new Date().toISOString();
  saveCuratorRules(rules);

  if (nextList.length > 0 || items.length === 0) {
    writeCatalog(nextList);
  }

  return {
    ok: true,
    totalItems: nextList.length,
    fixedTitles,
    fixedPrices,
    fixedCategories,
    removedDuplicates,
    recoveredCorrupt,
    flaggedLinksCount: flaggedLinks.length,
    flaggedLinks,
    trainedRuns: rules.trainedRuns
  };
}

app.post("/api/curate-store", (req, res) => {
  try {
    const report = runSpecialStoreGuard(req.body || {});
    return res.json(report);
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || "Curator guard error" });
  }
});

// Background guard check every 5 minutes while server is running
setInterval(() => {
  try {
    runSpecialStoreGuard();
  } catch {}
}, 5 * 60 * 1000);

// === SELLER EMAIL LOGIN & CABINET SYNC (MAIN STORE SHARED CATALOG) ===
const SELLERS_FILE = path.join(__dirname, "data", "sellers.json");
const SELLER_UPLOADS_DIR = path.join(__dirname, "public", "uploads", "sellers");

function readSellers() {
  try {
    if (!fs.existsSync(SELLERS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(SELLERS_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSellers(list) {
  const safeList = Array.isArray(list) ? list : [];
  try {
    fs.mkdirSync(path.dirname(SELLERS_FILE), { recursive: true });
    fs.writeFileSync(SELLERS_FILE, JSON.stringify(safeList, null, 2), "utf8");
  } catch (_) {
    try { fs.writeFileSync("/tmp/vortex-sellers.json", JSON.stringify(safeList, null, 2), "utf8"); } catch (__) {}
  }
  Promise.resolve().then(() => syncSellersToSupabase(safeList)).catch(() => {});
}


// === VORTEX SUPABASE SELLERS SYNC ===
const SELLERS_STORE_KEY = "sellers_registry";

async function syncSellersToSupabase(list) {
  try {
    const sbUrl = String(typeof SUPABASE_URL !== "undefined" ? SUPABASE_URL : (process.env.SUPABASE_URL || "")).trim().replace(/\/+$/, "");
    const sbKey = String(typeof (typeof SUPABASE_KEY !== "undefined" ? SUPABASE_KEY : (process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || "")) !== "undefined" ? (typeof SUPABASE_KEY !== "undefined" ? SUPABASE_KEY : (process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || "")) : (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || "")).trim();
    if (!sbUrl || !sbKey || typeof fetch !== "function") return false;

    const payload = [{
      store_key: SELLERS_STORE_KEY,
      payload: Array.isArray(list) ? list : [],
      updated_at: new Date().toISOString()
    }];

    const res = await fetch(sbUrl + "/rest/v1/vortex_store?on_conflict=store_key", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": sbKey,
        "Authorization": "Bearer " + sbKey,
        "Prefer": "resolution=merge-duplicates,return=minimal"
      },
      body: JSON.stringify(payload)
    });
    return res.ok;
  } catch (_) {
    return false;
  }
}

async function hydrateSellersFromSupabase() {
  try {
    const sbUrl = String(typeof SUPABASE_URL !== "undefined" ? SUPABASE_URL : (process.env.SUPABASE_URL || "")).trim().replace(/\/+$/, "");
    const sbKey = String(typeof (typeof SUPABASE_KEY !== "undefined" ? SUPABASE_KEY : (process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || "")) !== "undefined" ? (typeof SUPABASE_KEY !== "undefined" ? SUPABASE_KEY : (process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || "")) : (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || "")).trim();
    if (!sbUrl || !sbKey || typeof fetch !== "function") return null;

    const endpoint = sbUrl + "/rest/v1/vortex_store?key=eq." + encodeURIComponent(SELLERS_STORE_KEY) + "&select=value&limit=1";
    const res = await fetch(endpoint, {
      method: "GET",
      headers: {
        "apikey": sbKey,
        "Authorization": "Bearer " + sbKey
      }
    });
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows) || !rows.length || !Array.isArray(rows[0]?.payload)) return null;

    const remoteList = rows[0].value;
    const localList = readSellers();
    if (remoteList.length > 0 && localList.length === 0) {
      try {
        fs.mkdirSync(path.dirname(SELLERS_FILE), { recursive: true });
        fs.writeFileSync(SELLERS_FILE, JSON.stringify(remoteList, null, 2), "utf8");
      } catch (_) {}
      return remoteList;
    }
    return localList;
  } catch (_) {
    return null;
  }
}

function hashSecret(secret) {
  const salt = crypto.randomBytes(12).toString("hex");
  const digest = crypto.scryptSync(String(secret), salt, 32).toString("hex");
  return salt + ":" + digest;
}

function verifySecret(secret, stored) {
  if (!stored || !String(stored).includes(":")) return false;
  const parts = String(stored).split(":");
  const salt = parts[0];
  const expected = parts[1];
  const actual = crypto.scryptSync(String(secret), salt, 32).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expected, "hex"));
}


// === VORTEX SELLER AUTH GUARD ===
const SELLER_AUTH_SECRET = process.env.SELLER_AUTH_SECRET || crypto.createHash("sha256").update(((typeof SUPABASE_KEY !== "undefined" ? SUPABASE_KEY : (process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || "")) || "vortex-local-secret") + ":seller-auth").digest("hex");

function issueSellerToken(email) {
  const norm = String(email || "").trim().toLowerCase();
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7;
  const payload = Buffer.from(JSON.stringify({ email: norm, exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", SELLER_AUTH_SECRET).update(payload).digest("base64url");
  return payload + "." + sig;
}

function verifySellerRequest(req, res, expectedEmail) {
  const authHeader = String(req.headers?.authorization || "");
  const rawToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : String(req.headers?.["x-seller-token"] || req.body?.token || req.query?.token || "").trim();

  if (!rawToken || !rawToken.includes(".")) {
    res.status(401).json({ error: "Seller session token required. කරුණාකර නැවත Seller Login වන්න." });
    return null;
  }
  const [payloadB64, sig] = rawToken.split(".");
  if (!payloadB64 || !sig) {
    res.status(401).json({ error: "Invalid seller token." });
    return null;
  }
  const expectedSig = crypto.createHmac("sha256", SELLER_AUTH_SECRET).update(payloadB64).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ error: "Invalid seller signature." });
    return null;
  }
  let data;
  try {
    data = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    res.status(401).json({ error: "Malformed seller token." });
    return null;
  }
  if (!data?.email || !data?.exp || Number(data.exp) < Date.now()) {
    res.status(401).json({ error: "Seller session expired. කරුණාකර නැවත login වන්න." });
    return null;
  }
  const tokenEmail = String(data.email).trim().toLowerCase();
  if (expectedEmail && String(expectedEmail).trim().toLowerCase() !== tokenEmail) {
    res.status(403).json({ error: "Access denied: වෙනත් seller කෙනෙක්ගේ data access කළ නොහැක." });
    return null;
  }
  const sellers = readSellers();
  const seller = sellers.find((s) => String(s.email || "").toLowerCase() === tokenEmail) || null;
  if (!seller) {
    res.status(401).json({ error: "Seller account not found." });
    return null;
  }
  return { email: tokenEmail, seller };
}

function sanitizeSeller(s) {
  if (!s) return null;
  return {
    id: s.id,
    email: s.email,
    shopName: s.shopName || s.email.split("@")[0],
    whatsapp: s.whatsapp || "",
    defaultDelivery: s.defaultDelivery || "Islandwide Delivery & Pickup",
    defaultPayment: s.defaultPayment || "Cash on Delivery / Bank Transfer",
    status: s.status || "active",
    createdAt: s.createdAt
  };
}




function isSafeImageRef(raw) {
  if (!raw) return true;
  const s = String(raw).trim();
  if (s.startsWith("/uploads/")) return true;
  try {
    const u = new URL(s);
    if (!["http:", "https:"].includes(u.protocol)) return false;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h === "127.0.0.1" || h === "0.0.0.0" || h.endsWith(".local")) return false;
    return true;
  } catch {
    return false;
  }
}

function isSafeDestinationUrl(raw) {
  if (!raw) return true;
  try {
    const u = new URL(String(raw).trim());
    if (!["http:", "https:"].includes(u.protocol)) return false;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h === "127.0.0.1" || h === "0.0.0.0" || h.endsWith(".local")) return false;
    return true;
  } catch {
    return false;
  }
}

// Shop Agent: normalizes seller item fields cleanly for Main Store & flags clear seller fixes on error
function runShopAgentOnItem(rawBody, sellerRecord, prevItem) {
  const email = String(rawBody?.email || rawBody?.sellerEmail || (prevItem && prevItem.sellerEmail) || "").trim().toLowerCase();
  if (!isValidEmail(email)) {
    return { ok: false, error: "Seller session missing. Please sign in again with your seller email." };
  }

  const rawTitle = rawBody?.title !== undefined ? String(rawBody.title).trim() : (prevItem ? String(prevItem.title || "").trim() : "");
  if (!rawTitle || rawTitle.length < 2) {
    return { ok: false, error: "Item Title වැරදියි/හිස්: අඩුම තරමේ අකුරු 2ක පැහැදිලි product title එකක් ඇතුළත් කරන්න." };
  }

  const rawPrice = rawBody?.price !== undefined ? Number(rawBody.price) : Number(prevItem ? (prevItem.price ?? 0) : NaN);
  if (!Number.isFinite(rawPrice) || rawPrice < 0) {
    return { ok: false, error: "Price වැරදියි: 0 හෝ ඊට වැඩි වලංගු Rs. අගයක් (number) ඇතුළත් කරන්න." };
  }

  const rawImage = rawBody?.image !== undefined ? String(rawBody.image).trim() : (prevItem ? String(prevItem.image || "").trim() : "");
  if (!isSafeImageRef(rawImage)) {
  }

  const rawDest = rawBody?.destinationUrl !== undefined ? String(rawBody.destinationUrl).trim() : (prevItem ? String(prevItem.destinationUrl || "").trim() : "");
  if (!isSafeDestinationUrl(rawDest)) {
    return { ok: false, error: "Product Link වැරදියි: Link එකක් දානවා නම් https:// වලින් පටන් ගන්නා valid URL එකක් දෙන්න." };
  }

  const cleanTitle = rawTitle.replace(/\s+/g, " ").slice(0, 140);
  const rawCat = rawBody?.category !== undefined ? String(rawBody.category).trim() : (prevItem ? String(prevItem.category || "General").trim() : "General");
  const category = (rawCat || "General").replace(/\s+/g, " ").slice(0, 40);

  const shopName = String(
    rawBody?.sellerName ||
    (sellerRecord && sellerRecord.shopName) ||
    (prevItem && prevItem.sellerName) ||
    email.split("@")[0] ||
    "Seller"
  ).trim().slice(0, 60);

  const whatsapp = String(
    rawBody?.whatsapp !== undefined
      ? rawBody.whatsapp
      : ((sellerRecord && sellerRecord.whatsapp) || (prevItem && prevItem.whatsapp) || "")
  ).trim();

  const deliveryOption = String(
    rawBody?.deliveryOption !== undefined
      ? rawBody.deliveryOption
      : ((sellerRecord && sellerRecord.defaultDelivery) || (prevItem && prevItem.deliveryOption) || "Islandwide Delivery & Pickup")
  ).trim() || "Islandwide Delivery & Pickup";

  const paymentOption = String(
    rawBody?.paymentOption !== undefined
      ? rawBody.paymentOption
      : ((sellerRecord && sellerRecord.defaultPayment) || (prevItem && prevItem.paymentOption) || "Cash on Delivery / Bank Transfer")
  ).trim() || "Cash on Delivery / Bank Transfer";

  const description = String(
    rawBody?.description !== undefined ? rawBody.description : ((prevItem && prevItem.description) || "")
  ).trim().slice(0, 600);

  const status = rawBody?.status === "draft" ? "draft" : "active";

  return {
    ok: true,
    item: {
      email,
      title: cleanTitle,
      name: cleanTitle,
      category,
      price: Math.round(rawPrice),
      salePrice: Math.round(rawPrice),
      image: rawImage,
      destinationUrl: rawDest,
      url: rawDest,
      sellerEmail: email,
      sellerName: shopName,
      source: shopName,
      whatsapp,
      deliveryOption,
      paymentOption,
      description,
      status
    }
  };
}

function parseMultipartSingleFile(req) {
  return new Promise((resolve, reject) => {
    const ct = String(req.headers["content-type"] || "");
    const m = ct.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
    if (!m) return reject(new Error("Multipart boundary missing."));
    const boundary = Buffer.from("--" + (m[1] || m[2]));
    const chunks = [];
    req.on("data", (d) => chunks.push(d));
    req.on("end", () => {
      const buf = Buffer.concat(chunks);
      let pos = buf.indexOf(boundary);
      while (pos !== -1) {
        const partStart = pos + boundary.length;
        if (buf.slice(partStart, partStart + 2).equals(Buffer.from("--"))) break;
        const headerEnd = buf.indexOf(Buffer.from("\r\n\r\n"), partStart);
        if (headerEnd === -1) break;
        const rawHeaders = buf.slice(partStart, headerEnd).toString("utf8");
        const bodyStart = headerEnd + 4;
        const nextBoundary = buf.indexOf(boundary, bodyStart);
        if (nextBoundary === -1) break;
        const partBody = buf.slice(bodyStart, nextBoundary - 2);
        const fnMatch = rawHeaders.match(/filename="([^"]+)"/i);
        const ctMatch = rawHeaders.match(/Content-Type:\s*([^\r\n]+)/i);
        if (fnMatch) {
          return resolve({
            filename: fnMatch[1],
            mime: (ctMatch ? ctMatch[1] : "").trim().toLowerCase(),
            data: partBody
          });
        }
        pos = nextBoundary;
      }
      reject(new Error("Photo file එකක් හමුවුණේ නැහැ. PNG, JPG, WEBP හෝ GIF image එකක් තෝරන්න."));
    });
    req.on("error", reject);
  });
}



// === VORTEX PUBLIC CATALOG PRIVACY FILTER ===
function sanitizeCatalogItemForPublic(item) {
  if (!item || typeof item !== "object") return item;
  const copy = Object.assign({}, item);
  delete copy.sellerEmail;
  delete copy.seller_email;
  delete copy.passwordHash;
  delete copy.password;
  delete copy.token;
  delete copy.authToken;
  return copy;
}


// --- OWNER-ONLY VISITOR COUNTER ---
const _vmCrypto = typeof crypto !== "undefined" ? crypto : require("crypto");
const STATS_FILE = path.join(__dirname, "data", "visitor-stats.json");
const OWNER_STATS_KEY = String(process.env.VORTEX_OWNER_KEY || "vortex_owner_2026");

function loadVisitorStats() {
  try {
    if (fs.existsSync(STATS_FILE)) {
      return JSON.parse(fs.readFileSync(STATS_FILE, "utf8"));
    }
  } catch (_) {}
  return {
    totalHits: 0,
    uniqueCount: 0,
    uniqueHashes: [],
    pages: {},
    byDay: {},
    lastVisitAt: null
  };
}

function saveVisitorStats(stats) {
  try {
    fs.mkdirSync(path.dirname(STATS_FILE), { recursive: true });
    const trimmed = {
      ...stats,
      uniqueHashes: Array.isArray(stats.uniqueHashes) ? stats.uniqueHashes.slice(-5000) : []
    };
    fs.writeFileSync(STATS_FILE, JSON.stringify(trimmed, null, 2), "utf8");
  } catch (_) {}
}

app.use((req, res, next) => {
  const p = req.path || "/";
  if (p.startsWith("/api/owner/stats") || p.startsWith("/assets") || p.match(/\.(css|js|png|jpg|jpeg|webp|svg|ico|woff2?)$/i)) {
    return next();
  }
  try {
    const stats = loadVisitorStats();
    const ip = String(req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"] || req.ip || "unknown").split(",")[0].trim();
    const ua = String(req.headers["user-agent"] || "unknown");
    const visitorHash = _vmCrypto.createHash("sha256").update(ip + "|" + ua).digest("hex").slice(0, 16);
    const today = new Date().toISOString().slice(0, 10);

    stats.totalHits = Number(stats.totalHits || 0) + 1;
    if (!Array.isArray(stats.uniqueHashes)) stats.uniqueHashes = [];
    if (!stats.uniqueHashes.includes(visitorHash)) {
      stats.uniqueHashes.push(visitorHash);
      stats.uniqueCount = Number(stats.uniqueCount || 0) + 1;
    }

    stats.pages = stats.pages && typeof stats.pages === "object" ? stats.pages : {};
    stats.pages[p] = Number(stats.pages[p] || 0) + 1;

    stats.byDay = stats.byDay && typeof stats.byDay === "object" ? stats.byDay : {};
    stats.byDay[today] = Number(stats.byDay[today] || 0) + 1;

    stats.lastVisitAt = new Date().toISOString();
    saveVisitorStats(stats);
  } catch (_) {}
  next();
});

app.get("/api/owner/stats", (req, res) => {
  const providedKey = String(req.query.key || req.headers["x-owner-key"] || "");
  if (providedKey !== OWNER_STATS_KEY) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }
  const stats = loadVisitorStats();
  res.json({
    ok: true,
    totalHits: stats.totalHits,
    uniqueVisitors: stats.uniqueCount,
    lastVisitAt: stats.lastVisitAt,
    pages: stats.pages,
    byDay: stats.byDay
  });
});

app.get("/owner-stats", (req, res) => {
  const providedKey = String(req.query.key || "");
  if (providedKey !== OWNER_STATS_KEY) {
    return res.status(401).send("<h3>Unauthorized — Add ?key=YOUR_OWNER_KEY</h3>");
  }
  res.type("html").send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Vortex Mart — Owner Stats</title>
<style>
  * { box-sizing: border-box; }
  body { margin:0; font-family:system-ui,-apple-system,sans-serif; background:#070b14; color:#e5eefc; padding:16px; }
  .wrap { width:100%; max-width:960px; margin:0 auto; }
  h1 { margin:0 0 6px; font-size:24px; color:#38bdf8; }
  .sub { color:#94a3b8; font-size:13px; margin-bottom:18px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:12px; margin-bottom:18px; }
  .card { background:rgba(15,23,42,.92); border:1px solid rgba(56,189,248,.25); border-radius:14px; padding:16px; }
  .label { font-size:12px; color:#94a3b8; text-transform:uppercase; letter-spacing:.04em; }
  .val { font-size:30px; font-weight:700; color:#f8fafc; margin-top:6px; }
  .box { background:rgba(15,23,42,.92); border:1px solid rgba(148,163,184,.2); border-radius:14px; padding:16px; }
  pre { margin:0; white-space:pre-wrap; word-break:break-word; color:#a5f3fc; font-size:13px; line-height:1.5; }
  button { background:#0284c7; color:#fff; border:0; border-radius:10px; padding:10px 16px; font-weight:600; cursor:pointer; }
</style>
</head>
<body>
<div class="wrap">
  <h1>Vortex Mart — Owner Visitor Radar</h1>
  <div class="sub" id="lastVisit">Loading live traffic...</div>
  <div class="grid">
    <div class="card"><div class="label">Unique Visitors</div><div class="val" id="uniq">-</div></div>
    <div class="card"><div class="label">Total Hits</div><div class="val" id="hits">-</div></div>
  </div>
  <div class="box">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;">
      <strong>Pages & Daily Breakdown</strong>
      <button onclick="loadStats()">Refresh Now</button>
    </div>
    <pre id="details">Loading...</pre>
  </div>
</div>
<script>
const key = new URLSearchParams(location.search).get("key") || "";
async function loadStats() {
  const r = await fetch("/api/owner/stats?key=" + encodeURIComponent(key));
  const d = await r.json();
  if (!d.ok) { document.getElementById("details").textContent = "Error: " + (d.error || "Unauthorized"); return; }
  document.getElementById("uniq").textContent = d.uniqueVisitors ?? 0;
  document.getElementById("hits").textContent = d.totalHits ?? 0;
  document.getElementById("lastVisit").textContent = "Last visit: " + (d.lastVisitAt || "None yet");
  document.getElementById("details").textContent = JSON.stringify({ pages: d.pages, byDay: d.byDay }, null, 2);
}
loadStats();
setInterval(loadStats, 10000);
</script>
</body>
</html>`);
});

function vmReadCatalogSafe() {
  if (typeof readCatalog === "function") return readCatalog();
  try {
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return Array.isArray(raw) ? raw : (Array.isArray(raw.items) ? raw.items : []);
  } catch (_) {
    return [];
  }
}

function vmWriteCatalogSafe(list) {
  const safeList = Array.isArray(list) ? list : [];
  if (typeof writeCatalog === "function") {
    writeCatalog(safeList);
    return;
  }
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(safeList, null, 2), "utf8");
}

function vmIsSafeUrl(u) {
  const s = String(u || "").trim();
  if (!s) return true;
  if (typeof isSafeHttpUrl === "function") return isSafeHttpUrl(s);
  return /^https?:\/\//i.test(s);
}

app.post("/api/owner/items", (req, res) => {
  const providedKey = String(req.query.key || req.headers["x-owner-key"] || "");
  if (providedKey !== OWNER_STATS_KEY) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }
  const b = req.body || {};
  const title = String(b.title || "").trim();
  if (!title) {
    return res.status(400).json({ ok: false, error: "Item title is required." });
  }
  const affiliateUrl = String(b.affiliateUrl || b.url || "").trim();
  if (!vmIsSafeUrl(affiliateUrl)) {
    return res.status(400).json({ ok: false, error: "Affiliate link must start with http:// or https://" });
  }
  const imageUrl = String(b.imageUrl || b.image || "").trim();
  if (!vmIsSafeUrl(imageUrl)) {
  }

  const list = vmReadCatalogSafe();
  const newId = "vm_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);

  const newItem = {
    id: newId,
    title,
    price: priceNum,
    category: String(b.category || "").trim(),
    sellerName: String(b.sellerName || "Vortex Official").trim(),
    affiliateUrl,
    url: affiliateUrl,
    image: imageUrl,
    imageUrl,
    isNew: true,
    featured: Boolean(b.featured),
    clicks: 0,
    createdAt: new Date().toISOString()
  };

  list.unshift(newItem);
  vmWriteCatalogSafe(list);

  const updated = vmReadCatalogSafe();
  const saved = updated.find((x) => x.id === newId) || newItem;
  res.json({ ok: true, item: saved, count: updated.length });
});

app.patch("/api/owner/items/:id/affiliate", (req, res) => {
  const providedKey = String(req.query.key || req.headers["x-owner-key"] || "");
  if (providedKey !== OWNER_STATS_KEY) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }
  const itemId = String(req.params.id || "");
  const nextUrl = String((req.body && (req.body.affiliateUrl ?? req.body.url)) || "").trim();
  if (!vmIsSafeUrl(nextUrl)) {
    return res.status(400).json({ ok: false, error: "Affiliate link must start with http:// or https://" });
  }

  const list = vmReadCatalogSafe();
  const idx = list.findIndex((x, i) => String(x.id || i) === itemId);
  if (idx === -1) {
    return res.status(404).json({ ok: false, error: "Item not found." });
  }

  list[idx] = {
    ...list[idx],
    affiliateUrl: nextUrl,
    url: nextUrl,
    updatedAt: new Date().toISOString()
  };
  vmWriteCatalogSafe(list);

  const updated = vmReadCatalogSafe();
  const saved = updated.find((x) => String(x.id || "") === itemId) || updated[idx];
  res.json({ ok: true, item: saved });
});








app.get("/dev-room", (req, res) => {
  const providedKey = String(req.query.key || "");
  if (providedKey !== OWNER_STATS_KEY) {
    return res.status(401).type("html").send("<!doctype html><html><head><meta charset='utf-8'/><meta name='viewport' content='width=device-width,initial-scale=1'/><title>Vortex Mart — Locked</title><style>*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:radial-gradient(circle at top,#0f1f3d,#050811 70%);color:#e5eefc;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:18px}.box{width:100%;max-width:420px;background:rgba(15,23,42,.9);backdrop-filter:blur(14px);border:1px solid rgba(56,189,248,.28);border-radius:18px;padding:24px}h2{margin:0 0 8px;font-size:21px;color:#38bdf8}p{margin:0 0 16px;color:#94a3b8;font-size:13.5px;line-height:1.5}input{width:100%;padding:12px 14px;border-radius:12px;border:1px solid rgba(148,163,184,.28);background:#070d19;color:#f8fafc;font-size:14px;margin-bottom:14px}button{width:100%;padding:12px;border:0;border-radius:12px;background:linear-gradient(135deg,#0284c7,#2563eb);color:#fff;font-weight:700;font-size:14px;cursor:pointer}</style></head><body><form class='box' onsubmit='event.preventDefault();var k=document.getElementById(\"k\").value.trim();if(k)location.href=\"/dev-room?key=\"+encodeURIComponent(k);'><h2>Vortex Developer Room</h2><p>Owner access key ඇතුළත් කරන්න.</p><input id='k' type='password' placeholder='Enter owner key...' required/><button type='submit'>Unlock</button></form></body></html>");
  }
  res.type("html").send("<!doctype html><html lang='en'><head><meta charset='utf-8'/><meta name='viewport' content='width=device-width,initial-scale=1'/><title>Vortex Mart — Owner Room</title><style>*{box-sizing:border-box}html,body{max-width:100%;overflow-x:hidden}body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:radial-gradient(circle at top,#0e1d38,#050811 68%);color:#e5eefc;padding:14px 12px 48px}.wrap{width:100%;max-width:980px;margin:0 auto}.top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px}h1{margin:0;font-size:21px;color:#f8fafc}h1 span{color:#38bdf8}.sub{color:#94a3b8;font-size:12px;margin-top:3px}.pill{padding:5px 11px;border-radius:999px;background:rgba(34,197,94,.14);color:#4ade80;border:1px solid rgba(34,197,94,.35);font-size:12px;font-weight:700}.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px}@media(max-width:600px){.stats{grid-template-columns:1fr 1fr}.stats .stat:last-child{grid-column:span 2}}.stat{background:rgba(15,23,42,.88);border:1px solid rgba(56,189,248,.22);border-radius:14px;padding:13px}.stat-lbl{font-size:11px;text-transform:uppercase;color:#94a3b8}.stat-val{font-size:25px;font-weight:800;color:#fff;margin-top:4px}.card{background:rgba(15,23,42,.88);border:1px solid rgba(148,163,184,.18);border-radius:16px;padding:14px;margin-bottom:14px;overflow:hidden}.card-title{margin:0 0 12px;font-size:15px;font-weight:700;color:#f8fafc;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}.fgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}input,select{width:100%;max-width:100%;padding:10px 12px;border-radius:10px;border:1px solid rgba(148,163,184,.25);background:#070d19;color:#f8fafc;font-size:13.5px}button,a.btn{text-decoration:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:8px 12px;border-radius:10px;font-weight:700;font-size:12.5px;border:0;cursor:pointer;white-space:nowrap;flex-shrink:0}.b-green{background:#16a34a;color:#fff}.b-blue{background:#0284c7;color:#fff}.b-ghost{background:#1e293b;color:#e2e8f0;border:1px solid rgba(148,163,184,.22)}.b-small{padding:6px 10px;font-size:11.5px}.bar{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.toast{margin-top:10px;font-size:13px;font-weight:600;color:#4ade80;min-height:18px}.row-item{display:flex;justify-content:space-between;align-items:center;padding:9px 12px;border-radius:10px;background:#070d19;border:1px solid rgba(148,163,184,.14);margin-bottom:7px;font-size:13px}.row-val{font-weight:700;color:#38bdf8}.chips{display:flex;flex-wrap:wrap;gap:7px}.chip{padding:6px 11px;border-radius:999px;background:#070d19;border:1px solid rgba(56,189,248,.25);font-size:12px;color:#e2e8f0}.items-vault{display:none;margin-top:12px}.items-vault.open{display:block}.item-line{background:#070d19;border:1px solid rgba(148,163,184,.16);border-radius:12px;padding:10px 12px;margin-bottom:8px;overflow:hidden}.item-main{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%}.item-info{min-width:0;flex:1 1 auto}.item-name{font-weight:700;font-size:13.5px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.item-sub{font-size:11.5px;color:#94a3b8;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.link-drawer{display:none;margin-top:10px;padding:11px;border-radius:10px;background:#0b1324;border:1px solid rgba(56,189,248,.25)}.link-drawer.open{display:block}.saved-link-box{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:8px;background:#060a14;border:1px solid rgba(148,163,184,.16);margin-bottom:9px;font-size:12px;color:#7dd3fc;word-break:break-all}.edit-row{display:flex;flex-wrap:nowrap;align-items:center;gap:0}.edit-row input{flex:1 1 auto;min-width:0;border-top-right-radius:0;border-bottom-right-radius:0}.edit-row button{border-top-left-radius:0;border-bottom-left-radius:0}</style></head><body><div class='wrap'><div class='top'><div><h1>Vortex <span>Owner Room</span></h1><div class='sub' id='meta'>Syncing live...</div></div><div class='pill'>● LIVE</div></div><div class='stats'><div class='stat'><div class='stat-lbl'>Unique Visitors</div><div class='stat-val' id='uniq'>0</div></div><div class='stat'><div class='stat-lbl'>Total Hits</div><div class='stat-val' id='hits'>0</div></div><div class='stat'><div class='stat-lbl'>Items</div><div class='stat-val' id='itemsCount'>0</div></div></div><div class='card'><div class='card-title'><span>Sell / Add New Item</span></div><form id='sellForm' onsubmit='addNewItem(event)'><div class='fgrid'><input id='title' type='text' placeholder='Item name (e.g. Oud Perfume / Phone)' required/><input id='price' type='number' step='any' min='0' placeholder='Price LKR (e.g. 3500)' required/><select id='category'><option value=''>Auto-Detect Category</option><option value='Phones & Mobile'>Phones & Mobile</option><option value='Audio & Tech'>Audio & Tech</option><option value='Perfume & Fragrance'>Perfume & Fragrance</option><option value='Fashion & Apparel'>Fashion & Apparel</option><option value='General Picks'>General Picks</option></select><input id='sellerName' type='text' placeholder='Seller (default: Vortex Official)'/><input id='affiliateUrl' type='url' placeholder='Affiliate Link (https://...)'/><input id='imageUrl' type='url' placeholder='Image URL (optional)'/></div><div class='bar'><button class='b-green' type='submit'>+ Publish Item</button><button class='b-blue' type='button' onclick='refreshAll()'>↻ Refresh</button><a class='btn b-ghost' href='/' target='_blank'>Storefront</a><a class='btn b-ghost' href='/seller' target='_blank'>Seller Portal</a></div><div class='toast' id='toast'></div></form></div><div class='card'><div class='card-title'><span>Items & Links Vault</span><button class='b-ghost' id='toggleItemsBtn' type='button' onclick='toggleItemsVault()'>Items & Links (Hidden)</button></div><div class='items-vault' id='itemsVault'><div style='margin-bottom:10px'><input id='searchItem' type='search' placeholder='Search item...' oninput='renderFiltered()'/></div><div id='itemsList'>Loading items...</div></div></div><div class='card'><div class='card-title'><span>Traffic Summary</span></div><div class='chips' id='catsBox' style='margin-bottom:10px'></div><div id='pagesBox'></div></div></div><script>var key=new URLSearchParams(location.search).get('key')||'';var allItems=[];var openRowId='';var itemsVaultOpen=false;function toast(msg,err){var el=document.getElementById('toast');el.style.color=err?'#f87171':'#4ade80';el.textContent=msg;}function esc(s){return String(s||'').replace(/[&<>\"']/g,function(c){return({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'})[c];});}function toggleItemsVault(){itemsVaultOpen=!itemsVaultOpen;document.getElementById('itemsVault').classList.toggle('open',itemsVaultOpen);document.getElementById('toggleItemsBtn').textContent=itemsVaultOpen?'Hide Items & Links':'Items & Links (Hidden)';if(itemsVaultOpen)renderFiltered();}function renderPages(obj){var el=document.getElementById('pagesBox');var entries=Object.entries(obj||{});if(!entries.length){el.innerHTML=\"<div class='item-sub'>No page hits yet.</div>\";return;}entries.sort(function(a,b){return b[1]-a[1];});el.innerHTML=entries.slice(0,6).map(function(e){return \"<div class='row-item'><span>\"+esc(e[0])+\"</span><span class='row-val'>\"+Number(e[1]||0)+\"</span></div>\";}).join('');}function renderCats(cats){var el=document.getElementById('catsBox');var entries=Object.entries(cats||{});el.innerHTML=entries.map(function(e){return \"<span class='chip'>\"+esc(e[0])+\" <b>(\"+Number(e[1]||0)+\")</b></span>\";}).join('');}function toggleDrawer(rowKey){openRowId=(openRowId===rowKey)?'':rowKey;renderFiltered();}function copyLink(inputId){var inp=document.getElementById(inputId);if(!inp||!inp.value)return toast('No link to copy',true);if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(inp.value).then(function(){toast('Link copied!');}).catch(function(){inp.select();document.execCommand('copy');toast('Link copied!');});}else{inp.select();document.execCommand('copy');toast('Link copied!');}}async function addNewItem(ev){ev.preventDefault();toast('Publishing...');var p={title:document.getElementById('title').value.trim(),price:document.getElementById('price').value.trim(),category:document.getElementById('category').value.trim(),sellerName:document.getElementById('sellerName').value.trim()||'Vortex Official',affiliateUrl:document.getElementById('affiliateUrl').value.trim(),imageUrl:document.getElementById('imageUrl').value.trim()};try{var r=await fetch('/api/owner/items?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)});var d=await r.json();if(!d.ok)return toast(d.error||'Failed',true);document.getElementById('sellForm').reset();toast('Published: '+(d.item&&d.item.title?d.item.title:p.title));await refreshAll();}catch(e){toast('Error: '+e.message,true);}}async function updateAffiliate(id,inputId){var nextUrl=document.getElementById(inputId).value.trim();toast('Saving link...');try{var r=await fetch('/api/owner/items/'+encodeURIComponent(id)+'/affiliate?key='+encodeURIComponent(key),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({affiliateUrl:nextUrl})});var d=await r.json();if(!d.ok)return toast(d.error||'Failed',true);openRowId='';toast('Link saved & hidden!');await refreshAll();}catch(e){toast('Error: '+e.message,true);}}function renderFiltered(){if(!itemsVaultOpen)return;var q=String((document.getElementById('searchItem')&&document.getElementById('searchItem').value)||'').toLowerCase().trim();var wrap=document.getElementById('itemsList');var list=allItems.filter(function(it){if(!q)return true;return String(it.title||'').toLowerCase().includes(q)||String(it.category||'').toLowerCase().includes(q);});if(!list.length){wrap.innerHTML=\"<div class='item-sub'>No matching items.</div>\";return;}wrap.innerHTML=list.map(function(it,i){var id=String(it.id||i);var rowKey='row_'+i;var inputId='aff_'+i;var link=String(it.affiliateUrl||it.url||'');var isOpen=(openRowId===rowKey);var argId=id.replace(/\\\\/g,'\\\\\\\\').replace(/'/g,\"\\\\'\");var argRow=rowKey.replace(/'/g,\"\\\\'\");var savedView=link?\"<div class='saved-link-box'><span>\"+esc(link)+\"</span><button class='b-ghost b-small' type='button' onclick=\\\"copyLink('\"+inputId+\"')\\\">Copy</button></div>\":\"<div class='item-sub' style='margin-bottom:8px'>No affiliate link saved yet.</div>\";return \"<div class='item-line'><div class='item-main'><div class='item-info'><div class='item-name'>\"+esc(it.title||'Item')+\"</div><div class='item-sub'>Rs. \"+Number(it.price||0)+\" • \"+esc(it.category||'General')+\" • \"+(link?'Hidden link':'No link')+\"</div></div><button class='b-ghost b-small' type='button' onclick=\\\"toggleDrawer('\"+argRow+\"')\\\">\"+(isOpen?'Hide':'Open Link')+\"</button></div><div class='link-drawer\"+(isOpen?' open':'')+\"'>\"+savedView+\"<div class='edit-row'><input id='\"+inputId+\"' type='url' value='\"+esc(link)+\"' placeholder='Paste affiliate link (https://...)'/><button class='b-blue b-small' type='button' onclick=\\\"updateAffiliate('\"+argId+\"','\"+inputId+\"')\\\">Save & Hide</button></div></div></div>\";}).join('');}async function refreshAll(){try{var res=await Promise.all([fetch('/api/owner/stats?key='+encodeURIComponent(key)),fetch('/api/catalog',{headers:{'X-Vortex-Silent':'1'}})]);var st=await res[0].json();var cat=await res[1].json();if(!st.ok){toast('Error: '+(st.error||'Unauthorized'),true);return;}allItems=Array.isArray(cat.items)?cat.items:[];var categories={};for(var i=0;i<allItems.length;i++){var c=allItems[i].category||'Uncategorized';categories[c]=(categories[c]||0)+1;}document.getElementById('uniq').textContent=st.uniqueVisitors??0;document.getElementById('hits').textContent=st.totalHits??0;document.getElementById('itemsCount').textContent=allItems.length;document.getElementById('meta').textContent='Last visit: '+(st.lastVisitAt||'None');if(itemsVaultOpen)renderFiltered();renderCats(categories);renderPages(st.pages);}catch(e){toast('Sync error: '+e.message,true);}}refreshAll();setInterval(refreshAll,10000);</script></body></html>");
});

app.get("/api/catalog", (req, res) => {
  try {
    const items = typeof readCatalog === "function"
      ? readCatalog()
      : JSON.parse(fs.readFileSync(path.join(__dirname, "data", "catalog.json"), "utf8"));
    const list = Array.isArray(items) ? items : [];
    const safeItems = list.map(sanitizeCatalogItemForPublic);
    res.json({ ok: true, count: safeItems.length, items: safeItems });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "Failed to load catalog." });
  }
});

app.get("/seller", (req, res) => {
  res.setHeader("Cache-Control", "no-cache, must-revalidate");
  res.sendFile(path.join(PUBLIC_DIR, "seller.html"));
});

app.post("/api/seller/upload", async (req, res) => {
  try {
    const file = await parseMultipartSingleFile(req);
    const allowedMime = {
      "image/png": ".png",
      "image/jpeg": ".jpg",
      "image/jpg": ".jpg",
      "image/webp": ".webp",
      "image/gif": ".gif"
    };
    const ext = allowedMime[file.mime];
    if (!ext) return res.status(400).json({ error: "Photo format වැරදියි: PNG, JPG, WEBP, හෝ GIF photo එකක් පමණක් upload කරන්න." });
    if (!file.data || file.data.length === 0 || file.data.length > 5 * 1024 * 1024) {
      return res.status(400).json({ error: "Photo size වැරදියි: File size එක 5MB ට අඩු විය යුතුයි." });
    }
    fs.mkdirSync(SELLER_UPLOADS_DIR, { recursive: true });
    const safeName = "seller_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7) + ext;
    fs.writeFileSync(path.join(SELLER_UPLOADS_DIR, safeName), file.data);
    return res.status(201).json({ ok: true, url: "/uploads/sellers/" + safeName });
  } catch (err) {
    return res.status(400).json({ error: err.message || "Photo upload failed. Try again." });
  }
});

app.post("/api/seller/register", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  const shopName = String(req.body?.shopName || "").trim();
  const whatsapp = String(req.body?.whatsapp || "").trim();

  if (!email || email.length < 5 || !email.includes("@") || email.indexOf(".", email.indexOf("@")) <= email.indexOf("@") + 1) return res.status(400).json({ error: "Email වැරදියි: වලංගු email address එකක් ඇතුළත් කරන්න." });
  if (password.length < 4) return res.status(400).json({ error: "Password / PIN කෙටි වැඩියි: අවම අකුරු හෝ ඉලක්කම් 4ක් ඇතුළත් කරන්න." });

  const sellers = readSellers();
  const exists = sellers.find((s) => String(s.email || "").toLowerCase() === email);
  if (exists) {
    return res.status(409).json({ error: "මේ email එකෙන් දැනටමත් seller account එකක් තියෙනවා. Seller Sign In tab එකෙන් login වෙන්න." });
  }

  const seller = {
    id: "seller_" + Date.now(),
    email,
    passwordHash: hashSecret(password),
    shopName: shopName || email.split("@")[0],
    whatsapp,
    defaultDelivery: "Islandwide Delivery & Pickup",
    defaultPayment: "Cash on Delivery / Bank Transfer",
    status: "active",
    createdAt: new Date().toISOString()
  };
  sellers.push(seller);
  writeSellers(sellers);
  return res.status(201).json({ ok: true, isFirstTime: true, token: issueSellerToken(seller.email), seller: sanitizeSeller(seller) });
});

app.post("/api/seller/login", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  if (!email || email.length < 5 || !email.includes("@") || email.indexOf(".", email.indexOf("@")) <= email.indexOf("@") + 1) return res.status(400).json({ error: "Email වැරදියි: වලංගු seller email එකක් ඇතුළත් කරන්න." });
  if (!password) return res.status(400).json({ error: "Password / PIN හිස්: ඔයාගේ password හෝ PIN එක ඇතුළත් කරන්න." });

  const sellers = readSellers();
  const seller = sellers.find((s) => String(s.email || "").toLowerCase() === email);
  if (!seller) {
    return res.status(404).json({ error: "මේ email එකෙන් account එකක් හමුවුණේ නැහැ. Create Seller Account tab එකෙන් register වෙන්න." });
  }

  if (!seller.passwordHash) {
    if (password.length < 4) return res.status(400).json({ error: "අවම අකුරු/ඉලක්කම් 4ක password / PIN එකක් set කරන්න." });
    seller.passwordHash = hashSecret(password);
    writeSellers(sellers);
  } else if (!verifySecret(password, seller.passwordHash)) {
    return res.status(401).json({ error: "Email හෝ Password / PIN වැරදියි. නැවත පරීක්ෂා කරන්න." });
  }

  return res.json({ ok: true, isFirstTime: false, token: issueSellerToken(seller.email), seller: sanitizeSeller(seller) });
});

app.post("/api/seller/profile", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (!isValidEmail(email)) return res.status(400).json({ error: "Valid email is required." });
  const sellers = readSellers();
  const seller = sellers.find((s) => String(s.email || "").toLowerCase() === email);
  if (!seller) return res.status(404).json({ error: "Seller account not found." });

  const nextShop = String(req.body?.shopName || "").trim();
  if (!nextShop) return res.status(400).json({ error: "Shop Name හිස් විය නොහැක: ඔයාගේ shop name එක ඇතුළත් කරන්න." });

  seller.shopName = nextShop;
  seller.whatsapp = String(req.body?.whatsapp ?? seller.whatsapp ?? "").trim();
  seller.defaultDelivery = String(req.body?.defaultDelivery ?? seller.defaultDelivery ?? "Islandwide Delivery & Pickup").trim();
  seller.defaultPayment = String(req.body?.defaultPayment ?? seller.defaultPayment ?? "Cash on Delivery / Bank Transfer").trim();
  seller.updatedAt = new Date().toISOString();
  writeSellers(sellers);

  const catalog = readCatalog();
  let updated = 0;
  const nextCatalog = catalog.map((it) => {
    if (String(it.sellerEmail || "").toLowerCase() === email) {
      updated += 1;
      return {
        ...it,
        sellerName: seller.shopName,
        source: seller.shopName,
        whatsapp: seller.whatsapp || it.whatsapp || "",
        updatedAt: new Date().toISOString()
      };
    }
    return it;
  });
  if (updated > 0) writeCatalog(nextCatalog);
  return res.json({ ok: true, seller: sanitizeSeller(seller) });
});

app.get("/api/seller/items", (req, res) => {
  const reqEmail = String(req.query?.email || "").trim().toLowerCase();
  const auth = verifySellerRequest(req, res, reqEmail || null);
  if (!auth) return;
  const email = auth.email;
  const seller = auth.seller;
  const catalog = readCatalog();
  const items = catalog.filter((it) => String(it.sellerEmail || "").toLowerCase() === email);
  return res.json({ ok: true, email, seller: sanitizeSeller(seller), items });
});

app.post("/api/seller/items", (req, res) => {
  const __chk = sanitizeSellerItemPayload(req.body);
  if (!__chk.ok) return res.status(403).json({ ok: false, error: __chk.error });
  req.body = __chk.payload;
  const reqEmail = String(req.body?.email || "").trim().toLowerCase();
  const auth = verifySellerRequest(req, res, reqEmail || null);
  if (!auth) return;
  const email = auth.email;
  const seller = auth.seller;

  const agentResult = runShopAgentOnItem(req.body, seller, null);
  if (!agentResult.ok) return res.status(400).json({ error: agentResult.error });

  const catalog = readCatalog();
  const now = new Date().toISOString();
  const newItem = {
    id: "item_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    ...agentResult.item,
    clicks: 0,
    createdAt: now,
    updatedAt: now
  };
  catalog.unshift(newItem);
  writeCatalog(catalog);
  return res.status(201).json({ ok: true, item: newItem });
});

app.patch("/api/seller/items/:id", (req, res) => {
  const reqEmail = String(req.body?.email || req.query?.email || "").trim().toLowerCase();
  const auth = verifySellerRequest(req, res, reqEmail || null);
  if (!auth) return;
  const email = auth.email;
  const id = String(req.params?.id || "").trim();

  const catalog = readCatalog();
  const idx = catalog.findIndex((it) => String(it.id) === id && String(it.sellerEmail || "").toLowerCase() === email);
  if (idx === -1) return res.status(404).json({ error: "මේ item එක cabinet එකේ හමුවුණේ නැහැ." });

  const sellers = readSellers();
  const seller = sellers.find((s) => String(s.email || "").toLowerCase() === email) || null;

  const agentResult = runShopAgentOnItem(req.body, seller, catalog[idx]);
  if (!agentResult.ok) return res.status(400).json({ error: agentResult.error });

  const updated = {
    ...catalog[idx],
    ...agentResult.item,
    updatedAt: new Date().toISOString()
  };
  catalog[idx] = updated;
  writeCatalog(catalog);
  return res.json({ ok: true, item: updated });
});

app.delete("/api/seller/items/:id", (req, res) => {
  const reqEmail = String(req.query?.email || req.body?.email || "").trim().toLowerCase();
  const auth = verifySellerRequest(req, res, reqEmail || null);
  if (!auth) return;
  const email = auth.email;
  const id = String(req.params?.id || "").trim();
  const catalog = readCatalog();
  const next = catalog.filter((it) => !(String(it.id) === id && String(it.sellerEmail || "").toLowerCase() === email));
  if (next.length === catalog.length) return res.status(404).json({ error: "Item not found in cabinet." });
  writeCatalog(next);
  return res.json({ ok: true, deletedId: id });
});
// === END SELLER EMAIL LOGIN & CABINET SYNC ===
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";






// === VORTEX_LINK_PREVIEW_HELPER ===
app.post("/api/link-preview", async (req, res) => {
  try {
    const rawUrl = String(req.body?.url || "").trim();
    if (!/^https?:\/\//i.test(rawUrl)) {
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
      html.match(/"imageUrl"\s*:\s*"([^"]+)"/i);
    const titleMatch =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const priceMatch =
      html.match(/(?:LKR|Rs\.?|USD|\$)[^0-9\n]{0,8}([0-9][0-9,]{0,8}(?:\.[0-9]{1,2})?)/i) ||
      html.match(/"price"\s*:\s*"?([0-9][0-9,]{0,8}(?:\.[0-9]{1,2})?)"?/i);

    let image = imgMatch ? imgMatch[1].replace(/&amp;/g, "&").trim() : "";
    if (image && !/^https?:/i.test(image)) {
      try { image = new URL(image, resp.url || rawUrl).toString(); } catch (_) {}
    }
    const priceNum = priceMatch ? Number(String(priceMatch[1]).replace(/,/g, "")) : null;
    return res.json({
      ok: true,
      finalUrl: resp.url || rawUrl,
      title: titleMatch ? titleMatch[1].replace(/&amp;/g, "&").trim() : "",
      image,
      price: Number.isFinite(priceNum) && priceNum > 0 ? priceNum : null
    });
  } catch (err) {
    return res.status(200).json({ ok: false, error: "Could not read preview from link." });
  }
});

app.listen(PORT, HOST, () => {
  (typeof ensureDataFile === "function" ? ensureDataFile() : undefined);
  (typeof hydrateSellersFromSupabase === "function" ? hydrateSellersFromSupabase() : Promise.resolve()).catch(() => {});
  console.log(`${(typeof STORE_CONFIG !== "undefined" && STORE_CONFIG && STORE_CONFIG.brandName ? STORE_CONFIG.brandName : "VORTEX MART")} server running on http://${HOST}:${PORT}`);
});

startContinuousCurator({
  getItems: () => (typeof readCatalog === "function" ? readCatalog() : []),
  setItems: (items) => writeCatalog(items),
  intervalMs: 30000
});
