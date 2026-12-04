const fs = require("fs");
let s = fs.readFileSync("server.js", "utf8");

// Show all occurrences of isValidEmail
const matches = [...s.matchAll(/function isValidEmail[\s\S]{0,180}/g)];
console.log("Found isValidEmail count:", matches.length);
matches.forEach((m, i) => console.log(`[${i}]`, m[0]));

// Replace every function isValidEmail(...) { ... } block with a clean single-line check
s = s.replace(
  /function isValidEmail\s*\([^)]*\)\s*\{[^}]*\}/g,
  'function isValidEmail(val) { const v = String(val || "").trim().toLowerCase(); return v.length >= 5 && v.includes("@") && v.indexOf(".", v.indexOf("@")) > v.indexOf("@") + 1; }'
);

fs.writeFileSync("server.js", s, "utf8");
console.log("All isValidEmail functions updated cleanly");
