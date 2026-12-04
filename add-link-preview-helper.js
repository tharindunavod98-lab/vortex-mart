const fs = require("fs");
let s = fs.readFileSync("server.js", "utf8");

if (!s.includes("/api/link-preview")) {
  const routeCode = `
app.post("/api/link-preview", async (req, res) => {
  try {
    const rawUrl = String(req.body?.url || "").trim();
    if (!/^https?:\\/\\//i.test(rawUrl)) {
      return res.status(400).json({ ok: false, error: "Valid http/https URL required." });
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    const resp = await fetch(rawUrl, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0 (Mobile; Android)" }
    });
    clearTimeout(timer);
    const html = await resp.text();
    const imgMatch =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
    const titleMatch =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<title[^>]*>([^<]+)<\\/title>/i);
    const priceMatch = html.match(/(?:LKR|Rs\\.?|USD|\\$)[^0-9\\n]{0,6}([0-9][0-9,]{1,8}(?:\\.[0-9]{1,2})?)/i);

    let image = imgMatch ? imgMatch[1].trim() : "";
    if (image && !/^https?:/i.test(image)) {
      try { image = new URL(image, resp.url || rawUrl).toString(); } catch (_) {}
    }
    const priceNum = priceMatch ? Number(String(priceMatch[1]).replace(/,/g, "")) : null;

    return res.json({
      ok: true,
      finalUrl: resp.url || rawUrl,
      title: titleMatch ? titleMatch[1].trim() : "",
      image,
      price: Number.isFinite(priceNum) && priceNum > 0 ? priceNum : null
    });
  } catch (err) {
    return res.status(200).json({ ok: false, error: "Could not read preview from link." });
  }
});
`;
  s = s.replace(/(app\.listen\s*\()/, routeCode + "\n$1");
  fs.writeFileSync("server.js", s, "utf8");
  console.log("Added /api/link-preview endpoint to server.js");
} else {
  console.log("/api/link-preview already exists");
}
