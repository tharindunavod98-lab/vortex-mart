const fs = require("fs");
let s = fs.readFileSync("server.js", "utf8");

// Remove any existing app.use(express.json(...)) lines
s = s.replace(/^\s*app\.use\(express\.json\([\s\S]*?\)\);\s*$/gm, "");

// Place express.json({ limit: "10mb" }) right after const app = express();
s = s.replace(
  /const app = express\(\);/,
  'const app = express();\napp.use(express.json({ limit: "10mb" }));'
);

fs.writeFileSync("server.js", s, "utf8");
console.log("Moved express.json() above all routes");
