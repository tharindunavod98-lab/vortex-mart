const fs = require("fs");
let s = fs.readFileSync("server.js", "utf8");

// Ensure app.use(express.json()) is present
if (!s.includes("express.json()")) {
  s = s.replace(/(app\.listen\s*\()/, 'app.use(express.json({ limit: "10mb" }));\n$1');
}

// Replace the email check inside /api/seller/register directly
s = s.replace(
  /(\/api\/seller\/register[\s\S]{0,450}?)if\s*\(\s*!isValidEmail\s*\(\s*email\s*\)\s*\)\s*return\s*res\.status\(400\)\.json\([^)]*\);?/,
  '$1if (!email || email.length < 5 || !email.includes("@") || email.indexOf(".", email.indexOf("@")) <= email.indexOf("@") + 1) return res.status(400).json({ error: "Email වැරදියි: වලංගු email address එකක් ඇතුළත් කරන්න." });'
);

// Also check /api/seller/login email check directly
s = s.replace(
  /(\/api\/seller\/login[\s\S]{0,400}?)if\s*\(\s*!isValidEmail\s*\(\s*email\s*\)\s*\)\s*return\s*res\.status\(400\)\.json\([^)]*\);?/,
  '$1if (!email || email.length < 5 || !email.includes("@") || email.indexOf(".", email.indexOf("@")) <= email.indexOf("@") + 1) return res.status(400).json({ error: "Email වැරදියි: වලංගු seller email එකක් ඇතුළත් කරන්න." });'
);

fs.writeFileSync("server.js", s, "utf8");
console.log("Direct email check updated on /api/seller/register and /api/seller/login");
