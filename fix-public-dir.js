const fs = require("fs");
const path = require("path");

let s = fs.readFileSync("server.js", "utf8");

if (!s.includes("const path = require(") && !s.includes("var path = require(")) {
  s = 'const path = require("path");\n' + s;
}

if (!/const\s+PUBLIC_DIR\s*=/.test(s)) {
  const pubDef = 'const PUBLIC_DIR = path.join(__dirname, "public");\n';
  if (s.includes("const app = express()")) {
    s = s.replace(/(const app = express\(\)[^\n]*\n)/, `$1${pubDef}`);
  } else {
    s = pubDef + s;
  }
}

fs.writeFileSync("server.js", s, "utf8");
console.log("PUBLIC_DIR ensured in server.js");
