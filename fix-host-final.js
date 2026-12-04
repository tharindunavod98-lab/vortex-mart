const fs = require("fs");
let s = fs.readFileSync("server.js", "utf8");

s = s.replace(
  /const _vmPort = \(typeof PORT !== "undefined" \? PORT : Number\(process\.env\.PORT \|\| 3000\)\);\nconst _vmHost = \(typeof HOST !== "undefined" \? HOST : \(process\.env\.HOST \|\| "0\.0\.0\.0"\)\);\napp\.listen\(_vmPort, _vmHost/,
  'const PORT = (typeof PORT !== "undefined" ? PORT : Number(process.env.PORT || 3000));\nconst HOST = (typeof HOST !== "undefined" ? HOST : (process.env.HOST || "0.0.0.0"));\napp.listen(PORT, HOST'
);

s = s.replace(
  /\$\{HOST\}:\$\{PORT\}/g,
  '${HOST}:${PORT}'
);

fs.writeFileSync("server.js", s, "utf8");
console.log("HOST and PORT ready for app.listen");
