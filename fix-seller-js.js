const fs = require("fs");
const p = "public/seller.html";
let html = fs.readFileSync(p, "utf8");

html = html.replace(
  /document\.getElementById\(["']item-desc["']\)\.value\s*=\s*([^;]+);/g,
  'var _d = document.getElementById("item-desc"); if (_d) _d.value = $1;'
);
html = html.replace(
  /description:\s*document\.getElementById\(["']item-desc["']\)\.value\.trim\(\)/g,
  'description: ((document.getElementById("item-desc") && document.getElementById("item-desc").value) || "").trim()'
);

fs.writeFileSync(p, html, "utf8");
console.log("Guarded item-desc references in public/seller.html");
