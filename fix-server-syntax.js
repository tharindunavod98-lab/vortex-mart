const fs = require("fs");
let s = fs.readFileSync("server.js", "utf8");

// Cleanly replace the broken isValidEmail line/block
s = s.replace(
  /function isValidEmail[\s\S]*?(?=\nfunction\s+[a-zA-Z0-9_]+|\nconst\s+|\nlet\s+|\napp\.)/,
  'function isValidEmail(val) {\n  const v = String(val || "").trim().toLowerCase();\n  return v.length >= 5 && v.includes("@") && v.indexOf(".", v.indexOf("@")) > v.indexOf("@") + 1;\n}\n\n'
);

fs.writeFileSync("server.js", s, "utf8");
console.log("Repaired isValidEmail cleanly");
