const fs = require("fs");
const path = require("path");

const targetLabels = [
  "image url",
  "optional link",
  "store status",
  "notes / delivery & payment terms",
  "notes / delivery &amp; payment terms"
];

function cleanHtmlString(html) {
  let out = html;

  // Remove <label ...>...target...</label> followed by its immediate input/select/textarea
  for (const lbl of targetLabels) {
    const escaped = lbl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    const labelThenControl = new RegExp(
      `<label[^>]*>[\\s\\S]*?${escaped}[\\s\\S]*?<\\/label>\\s*(?:<(?:input|select|textarea)[^>]*(?:\\/>|>[\\s\\S]*?<\\/(?:input|select|textarea)>))?`,
      "gi"
    );
    out = out.replace(labelThenControl, "");

    const standaloneLabel = new RegExp(`<label[^>]*>[\\s\\S]*?${escaped}[\\s\\S]*?<\\/label>`, "gi");
    out = out.replace(standaloneLabel, "");
  }

  // Also remove standalone #item-desc textarea or placeholder="Extra details..."
  out = out.replace(/<textarea[^>]*id=["']item-desc["'][^>]*>[\s\S]*?<\/textarea>/gi, "");
  out = out.replace(/<textarea[^>]*placeholder=["']Extra details\.\.\.["'][^>]*>[\s\S]*?<\/textarea>/gi, "");

  return out;
}

const candidates = ["server.js", "public/seller.html", "public/index.html", "seller.html"];
let touched = 0;

for (const rel of candidates) {
  const full = path.join(process.cwd(), rel);
  if (!fs.existsSync(full)) continue;
  const orig = fs.readFileSync(full, "utf8");
  const updated = cleanHtmlString(orig);
  if (updated !== orig) {
    fs.writeFileSync(full, updated, "utf8");
    console.log("Updated:", rel);
    touched++;
  }
}

console.log("Total files updated:", touched);
