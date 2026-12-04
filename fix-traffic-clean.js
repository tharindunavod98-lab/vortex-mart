const fs = require("fs");

// Reset old visitor stats to 0 so real traffic starts fresh
fs.writeFileSync(
  "data/visitor-stats.json",
  JSON.stringify({ totalHits: 0, uniqueCount: 0, uniqueHashes: [], pages: {}, byDay: {}, lastVisitAt: null }, null, 2)
);

let s = fs.readFileSync("server.js", "utf8");

// Ensure OWNER_STATS_KEY and _vmCrypto exist
if (!s.includes("const _vmCrypto")) {
  s = 'const _vmCrypto = require("crypto");\n' + s;
}

// Replace any visitor tracking middleware block cleanly using marker comment or stats.totalHits
const markerStart = "// === VORTEX_STRICT_VISITOR_GUARD ===";
const markerEnd = "// === END_VORTEX_STRICT_VISITOR_GUARD ===";

const strictGuard = `${markerStart}
app.use((req, res, next) => {
  const p = req.path || "/";
  const keyVal = String(req.query.key || req.headers["x-owner-key"] || "");
  const isOwnerKey = typeof OWNER_STATS_KEY !== "undefined" && keyVal === OWNER_STATS_KEY;
  const isOwnerPath = p.startsWith("/dev-room") || p.startsWith("/owner-stats") || p.startsWith("/api/owner");
  const isSilent = String(req.headers["x-vortex-silent"] || "") === "1";
  const isStatic = p.startsWith("/assets") || /\\.(css|js|png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(p);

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
${markerEnd}`;

if (s.includes(markerStart) && s.includes(markerEnd)) {
  s = s.replace(new RegExp(`${markerStart}[\\s\\S]*?${markerEnd}`), strictGuard);
} else if (s.includes("stats.totalHits")) {
  // Replace the app.use block that contains stats.totalHits
  s = s.replace(/app\.use\([\s\S]*?stats\.totalHits[\s\S]*?next\(\);\s*\n\}\);/, strictGuard);
} else {
  s = s.replace(/(const app = express\(\);[^\n]*\n)/, `$1\n${strictGuard}\n`);
}

fs.writeFileSync("server.js", s, "utf8");
console.log("Strict visitor guard applied & stats reset.");
