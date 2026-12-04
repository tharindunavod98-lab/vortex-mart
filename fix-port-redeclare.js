const fs = require("fs");
let s = fs.readFileSync("server.js", "utf8");

s = s.replace(
  /const PORT = \(typeof PORT !== "undefined" \? PORT : Number\(process\.env\.PORT \|\| 3000\)\);\nconst HOST = \(typeof HOST !== "undefined" \? HOST : \(process\.env\.HOST \|\| "0\.0\.0\.0"\)\);\napp\.listen\(PORT, HOST/,
  'const HOST = process.env.HOST || "0.0.0.0";\napp.listen(PORT, HOST'
);

fs.writeFileSync("server.js", s, "utf8");
console.log("Removed duplicate PORT declaration");
