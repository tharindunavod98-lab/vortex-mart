const fs = require("fs");
let code = fs.readFileSync("server.js", "utf8");

const targets = [
  "Optional Link",
  "Optional https://",
  "Image URL",
  "/uploads/...",
  "Store Status",
  "Active (Main Store)",
  "Notes / Delivery & Payment Terms",
  "Extra details..."
];

const lines = code.split(/\r?\n/);
const filtered = lines.filter((line) => {
  const hasTarget = targets.some((t) => line.includes(t));
  if (!hasTarget) return true;
  if (/^\s*(?:const|let|var|app\.|res\.|router\.|if\s*\(|function\s)/.test(line)) {
    return true;
  }
  return false;
});

fs.writeFileSync("server.js", filtered.join("\n"), "utf8");
console.log("Removed lines:", lines.length - filtered.length);
