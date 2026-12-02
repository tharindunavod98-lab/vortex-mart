require("dotenv").config();
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const { STORE_CONFIG, CATEGORIES, INITIAL_ITEMS } = require("./config/catalog");

const app = express();
// === PRIVATE DEV DESK ROUTE GUARD ===
app.use("/desk", (req, res, next) => {
  const host = String(req.hostname || "").toLowerCase();
  const isLocal = host === "127.0.0.1" || host === "localhost" || host === "::1";
  const key = String(req.query?.key || req.query?.desk || req.headers["x-desk-key"] || "");
  const expected = process.env.DESK_KEY || "vm-desk-lock";
  if (isLocal || key === expected) return next();
  return res.status(403).send("Developer Desk is private.");
});
const PORT = Number(process.env.PORT || 3000);
const DEV_PIN = String(process.env.DEV_PIN || "9999").trim();
const STAFF_PINS = String(process.env.STAFF_PINS || "")
  .split(",")
  .map((p) => p.trim())
  .filter(Boolean);
const TOKEN_SECRET = String(process.env.TOKEN_SECRET || "vortex_mart_secret");

const IS_VERCEL = Boolean(process.env.VERCEL);
const DATA_FILE = IS_VERCEL
  ? path.join("/tmp", "vortex-mart-catalog.json")
  : path.join(__dirname, "data", "catalog.json");
const PUBLIC_DIR = path.join(__dirname, "public");

const SUPABASE_URL = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
const SUPABASE_KEY = String(
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  ""
).trim();
const SUPABASE_ENABLED = Boolean(SUPABASE_URL && SUPABASE_KEY);
const SUPABASE_TABLE = "vortex_store";
const CATALOG_STORE_KEY = "catalog_items";

let memoryItemsCache = null;
let supabaseHydrating = false;

function supabaseHeaders(prefer = "") {
  const h = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json"
  };
  if (prefer) h.Prefer = prefer;
  return h;
}

async function fetchCatalogFromSupabase() {
  if (!SUPABASE_ENABLED || typeof fetch !== "function") return null;
  const endpoint = `${SUPABASE_URL}/rest/v1/${SUPABASE_TABLE}?store_key=eq.${encodeURIComponent(CATALOG_STORE_KEY)}&select=payload&limit=1`;
  const res = await fetch(endpoint, { method: "GET", headers: supabaseHeaders() });
  if (!res.ok) {
    throw new Error(`Supabase GET failed (${res.status})`);
  }
  const rows = await res.json();
  if (Array.isArray(rows) && rows.length > 0 && Array.isArray(rows[0].payload)) {
    return rows[0].payload;
  }
  return null;
}

async function pushCatalogToSupabase(items) {
  if (!SUPABASE_ENABLED || typeof fetch !== "function") return;
  const endpoint = `${SUPABASE_URL}/rest/v1/${SUPABASE_TABLE}?on_conflict=store_key`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: supabaseHeaders("resolution=merge-duplicates,return=minimal"),
    body: JSON.stringify([{
      store_key: CATALOG_STORE_KEY,
      payload: items,
      updated_at: new Date().toISOString()
    }])
  });
  if (!res.ok) {
    throw new Error(`Supabase UPSERT failed (${res.status})`);
  }
}

function hydrateCatalogFromSupabaseOnce() {
  if (!SUPABASE_ENABLED || supabaseHydrating) return;
  supabaseHydrating = true;
  fetchCatalogFromSupabase()
    .then((remoteItems) => {
      if (Array.isArray(remoteItems)) {
        memoryItemsCache = remoteItems;
        try {
          fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
          const tmpFile = `${DATA_FILE}.tmp`;
          fs.writeFileSync(tmpFile, JSON.stringify(remoteItems, null, 2) + "\n", "utf8");
          fs.renameSync(tmpFile, DATA_FILE);
        } catch (_) {}
      } else if (Array.isArray(memoryItemsCache) && memoryItemsCache.length > 0) {
        return pushCatalogToSupabase(memoryItemsCache);
      }
    })
    .catch((err) => {
      console.error("Supabase catalog sync error:", err.message);
    })
    .finally(() => {
      supabaseHydrating = false;
    });
}

app.use(express.json({ limit: "10mb" }));

// === EXTERNAL SECURITY & IMAGE AUTO-RESIZE HELPERS ===
const { execFile } = require("child_process");

function optimizeUploadedImage(absPath) {
  try {
    if (!absPath || !fs.existsSync(absPath)) return;
    if (!/\.(jpe?g|png|webp)$/i.test(absPath)) return;
    execFile("magick", [absPath, "-auto-orient", "-strip", "-resize", "1080x1080>", "-quality", "82", absPath], (err) => {
      if (err) {
        execFile("convert", [absPath, "-auto-orient", "-strip", "-resize", "1080x1080>", "-quality", "82", absPath], () => {});
      }
    });
  } catch (_) {}
}

app.use((req, res, next) => {
  const p = decodeURIComponent(req.path || "");
  if (/^\/(data|scripts|node_modules|\.git|\.env)(\/|$)/i.test(p) || /\.bak/i.test(p)) {
    return res.status(403).json({ ok: false, error: "Forbidden" });
  }
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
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
  const priceNum = Number(input.price ?? existing?.price ?? 0);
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
    price: Number.isFinite(price) && price >= 0 ? price : 0,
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
    return res.status(400).json({ error: "Image URL must be a safe public http/https or /uploads/ path." });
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
    return res.status(400).json({ error: "Image URL must be a safe public http/https or /uploads/ path." });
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

const HOST = process.env.HOST || "0.0.0.0";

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
  try {
    fs.mkdirSync(path.dirname(VM_CATALOG_PATH), { recursive: true });
    fs.writeFileSync(VM_CATALOG_PATH, JSON.stringify(Array.isArray(list) ? list : [], null, 2), "utf8");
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
    const sbKey = String(typeof SUPABASE_KEY !== "undefined" ? SUPABASE_KEY : (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || "")).trim();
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
    const sbKey = String(typeof SUPABASE_KEY !== "undefined" ? SUPABASE_KEY : (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || "")).trim();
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
const SELLER_AUTH_SECRET = process.env.SELLER_AUTH_SECRET || crypto.createHash("sha256").update((SUPABASE_KEY || "vortex-local-secret") + ":seller-auth").digest("hex");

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

function isValidEmail(val) {
  return typeof val === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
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
    return { ok: false, error: "Photo / Image URL වැරදියි: Photo එක upload කරන්න හරි valid http(s) / /uploads/... link එකක් දෙන්න." };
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

  if (!isValidEmail(email)) return res.status(400).json({ error: "Email වැරදියි: වලංගු email address එකක් ඇතුළත් කරන්න." });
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

  if (!isValidEmail(email)) return res.status(400).json({ error: "Email වැරදියි: වලංගු seller email එකක් ඇතුළත් කරන්න." });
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
app.listen(PORT, HOST, () => {
  ensureDataFile();
  hydrateSellersFromSupabase().catch(() => {});
  console.log(`${STORE_CONFIG.brandName} server running on http://${HOST}:${PORT}`);
});
