const fs = require("fs");
let s = fs.readFileSync("server.js", "utf8");

s = s.replace(
  /\bSUPABASE_KEY\b/g,
  '(typeof SUPABASE_KEY !== "undefined" ? SUPABASE_KEY : (process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || ""))'
);

fs.writeFileSync("server.js", s, "utf8");
console.log("SUPABASE_KEY safely guarded in server.js");
