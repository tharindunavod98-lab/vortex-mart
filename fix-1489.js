const fs = require("fs");
let s = fs.readFileSync("server.js", "utf8");

s = s.replace(
  /async function \(typeof hydrateSellersFromSupabase === "function" \? hydrateSellersFromSupabase\(\) : Promise\.resolve\(\)\)/g,
  "async function hydrateSellersFromSupabase()"
);

fs.writeFileSync("server.js", s, "utf8");
console.log("Restored hydrateSellersFromSupabase declaration");
