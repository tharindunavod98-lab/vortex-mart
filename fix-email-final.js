const fs = require("fs");
let s = fs.readFileSync("server.js", "utf8");

// Remove ALL function isValidEmail(...) declarations anywhere in server.js
s = s.replace(/function isValidEmail\s*\([^)]*\)\s*\{[\s\S]*?\n\}/g, "");

// Inject one single clean isValidEmail right after express() app initialization
const cleanFn = `
function isValidEmail(val) {
  const v = String(val || "").trim().toLowerCase();
  return v.length >= 5 && v.includes("@") && v.indexOf(".", v.indexOf("@")) > v.indexOf("@") + 1;
}
`;

if (s.includes("const app = express()")) {
  s = s.replace("const app = express()", "const app = express();\n" + cleanFn);
} else {
  s = cleanFn + "\n" + s;
}

fs.writeFileSync("server.js", s, "utf8");
console.log("Single clean isValidEmail installed in server.js");
