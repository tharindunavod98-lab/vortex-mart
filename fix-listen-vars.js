const fs = require("fs");
let s = fs.readFileSync("server.js", "utf8");

if (!/\bPORT\b/.test(s) || !s.includes("const PORT =")) {
  s = s.replace(
    /app\.listen\(\s*PORT\s*,\s*HOST/,
    'const PORT = Number(process.env.PORT || 3000);\nconst HOST = process.env.HOST || "0.0.0.0";\napp.listen(PORT, HOST'
  );
}

if (!/\bHOST\b/.test(s) || !s.includes("const HOST =")) {
  s = s.replace(
    /app\.listen\(\s*PORT\s*,\s*HOST/,
    'const HOST = process.env.HOST || "0.0.0.0";\napp.listen(PORT, HOST'
  );
}

s = s.replace(
  /\bSTORE_CONFIG\.brandName\b/g,
  '(typeof STORE_CONFIG !== "undefined" && STORE_CONFIG && STORE_CONFIG.brandName ? STORE_CONFIG.brandName : "VORTEX MART")'
);

s = s.replace(
  /\bensureDataFile\(\s*\)/g,
  '(typeof ensureDataFile === "function" ? ensureDataFile() : undefined)'
);

s = s.replace(
  /\bhydrateSellersFromSupabase\(\s*\)/g,
  '(typeof hydrateSellersFromSupabase === "function" ? hydrateSellersFromSupabase() : Promise.resolve())'
);

fs.writeFileSync("server.js", s, "utf8");
console.log("Applied PORT/HOST/helper guards in server.js");
