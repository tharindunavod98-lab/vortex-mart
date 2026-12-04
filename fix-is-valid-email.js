const fs = require("fs");
let s = fs.readFileSync("server.js", "utf8");

const idx = s.indexOf("function isValidEmail");
if (idx !== -1) {
  console.log("--- Current isValidEmail ---");
  console.log(s.slice(idx, idx + 350));
}

s = s.replace(
  /function isValidEmail\s*\([^)]*\)\s*\{[\s\S]*?\n\}/,
  `function isValidEmail(email) {
  const v = String(email || "").trim().toLowerCase();
  return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(v);
}`
);

fs.writeFileSync("server.js", s, "utf8");
console.log("Updated isValidEmail in server.js");
