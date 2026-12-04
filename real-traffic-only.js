const fs = require("fs");
let code = fs.readFileSync("server.js", "utf8");

code = code.replace(
  /app\.use\(\(req, res, next\) => \{[\s\S]*?next\(\);\n\}\);/,
  `app.use((req, res, next) => {
  const p = req.path || "/";
  const hasOwnerKey = String(req.query.key || req.headers["x-owner-key"] || "") === OWNER_STATS_KEY;
  const isOwnerRoute = p.startsWith("/dev-room") || p.startsWith("/owner-stats") || p.startsWith("/api/owner");
  const isSilentRoomCall = String(req.headers["x-vortex-silent"] || "") === "1";

  if (hasOwnerKey || isOwnerRoute || isSilentRoomCall || p.startsWith("/assets") || p.match(/\\.(css|js|png|jpg|jpeg|webp|svg|ico|woff2?)$/i)) {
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
});`
);

code = code.replace(
  "fetch('/api/catalog')",
  "fetch('/api/catalog',{headers:{'X-Vortex-Silent':'1'}})"
);

fs.writeFileSync("server.js", code, "utf8");
console.log("Updated tracker to exclude owner & silent room traffic");
