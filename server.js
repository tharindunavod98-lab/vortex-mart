require("dotenv").config();
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const { STORE_CONFIG, CATEGORIES, INITIAL_ITEMS } = require("./config/catalog");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DEV_PIN = String(process.env.DEV_PIN || "9999").trim();
const STAFF_PINS = String(process.env.STAFF_PINS || "")
  .split(",")
  .map((p) => p.trim())
  .filter(Boolean);
const TOKEN_SECRET = String(process.env.TOKEN_SECRET || "vortex_mart_secret");

const DATA_FILE = path.join(__dirname, "data", "catalog.json");
const PUBLIC_DIR = path.join(__dirname, "public");

app.use(express.json({ limit: "10mb" }));
app.use("/uploads", (req, res, next) => {
  res.setHeader("Cache-Control", "public, max-age=86400");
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

function ensureDataFile() {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFile(DATA_FILE, JSON.stringify(items, null, 2) + "\n", "utf8", () => {});
  }
}

function readItems() {
  ensureDataFile();
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
  } catch (err) {
    console.error("Failed reading catalog.json, resetting to INITIAL_ITEMS:", err.message);
  }
  writeItems(INITIAL_ITEMS);
  return [...INITIAL_ITEMS];
}

function writeItems(items) {
  ensureDataFile();
  const tmpFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(items, null, 2) + "\n", "utf8");
  fs.renameSync(tmpFile, DATA_FILE);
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
  const item = sanitizeItem(req.body || {});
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
  fs.writeFileSync(TELEMETRY_FILE, JSON.stringify(t, null, 2), "utf8");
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
  writeItems(items);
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
    if (h.includes("aliexpress")) return { platform: "AliExpress", currency: "USD", listingType: "affiliate" };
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
  let image = "";
  let price = "";
  let compareAt = "";
  let discount = "";

  if (typeof fetch === "function") {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const r = await fetch(rawUrl, {
        signal: ctrl.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9"
        }
      });
      clearTimeout(timer);
      if (r.ok) {
        const html = await r.text();
        const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
          || html.match(/<meta[^>]+name=["']og:title["'][^>]+content=["']([^"']+)["']/i)
          || html.match(/<title[^>]*>([^<]+)<\/title>/i);
        const ogImg = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
          || html.match(/<meta[^>]+name=["']og:image["'][^>]+content=["']([^"']+)["']/i);
        const priceMatch = html.match(/(?:Rs\.?|LKR|\$)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);

        if (ogTitle && ogTitle[1]) {
          title = ogTitle[1].replace(/\s*[-|–].*(Daraz|AliExpress).*$/i, "").replace(/&amp;/g, "&").trim().slice(0, 110);
        }
        if (ogImg && ogImg[1]) {
          const cand = ogImg[1].trim();
          if (/^https?:\/\//i.test(cand)) image = cand;
        }
        if (priceMatch && priceMatch[1]) {
          const parsed = Number(priceMatch[1].replace(/,/g, ""));
          if (!Number.isNaN(parsed) && parsed > 0) price = parsed;
        }
      }
    } catch {
      // Fallback gracefully to URL-derived metadata
    }
  }

  const category = guessCategoryFromText(title + " " + rawUrl);
  res.json({
    ok: true,
    title,
    merchant: meta.platform,
    sourcePlatform: meta.platform,
    listingType: meta.listingType,
    currency: meta.currency,
    price,
    compareAt,
    discount,
    category,
    image,
    affiliateUrl: rawUrl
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
app.listen(PORT, HOST, () => {
  ensureDataFile();
  console.log(`${STORE_CONFIG.brandName} server running on http://${HOST}:${PORT}`);
});
