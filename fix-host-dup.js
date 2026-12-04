const fs = require("fs");
let s = fs.readFileSync("server.js", "utf8");

// Remove duplicate const HOST line if present
s = s.replace(/\nconst HOST = process\.env\.HOST \|\| "0\.0\.0\.0";/g, "");

// Safely guard PORT and HOST right before app.listen
s = s.replace(
  /app\.listen\(\s*PORT\s*,\s*HOST/,
  'const _vmPort = (typeof PORT !== "undefined" ? PORT : Number(process.env.PORT || 3000));\nconst _vmHost = (typeof HOST !== "undefined" ? HOST : (process.env.HOST || "0.0.0.0"));\napp.listen(_vmPort, _vmHost'
);

fs.writeFileSync("server.js", s, "utf8");
console.log("Fixed duplicate HOST and guarded listen args");
