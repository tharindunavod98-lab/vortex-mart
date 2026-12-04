const fs = require("fs");
const p = "public/seller.html";
let h = fs.readFileSync(p, "utf8");

// Extract existing vm-seller-auth-box + its script
const match = h.match(/<div id="vm-seller-auth-box"[\s\S]*?<\/script>\s*/);
if (!match) {
  console.error("vm-seller-auth-box not found");
  process.exit(1);
}
const authBlock = match[0];
h = h.replace(authBlock, "");

// Ensure tab bar / tabs stay cleanly side-by-side and authBlock sits right after the tab container
const tabStyle = `
<style id="vm-seller-tabs-fix">
  #tab-signin, #tab-signup {
    flex: 1 1 0 !important;
    min-width: 0 !important;
    width: 50% !important;
    box-sizing: border-box !important;
  }
  #vm-seller-auth-box {
    width: 100% !important;
    box-sizing: border-box !important;
    clear: both !important;
    margin-top: 12px !important;
    margin-bottom: 14px !important;
  }
</style>
`;

h = h.replace(/<style id="vm-seller-tabs-fix">[\s\S]*?<\/style>\s*/g, "");
if (h.includes("</head>")) {
  h = h.replace("</head>", `${tabStyle}\n</head>`);
} else {
  h = tabStyle + h;
}

// Place authBlock right after the closing tag of the element wrapping #tab-signup
const afterTabSignup = h.match(/(<button[^>]*id="tab-signup"[^>]*>[\s\S]*?<\/button>\s*<\/div>)/);
if (afterTabSignup) {
  h = h.replace(afterTabSignup[1], `${afterTabSignup[1]}\n${authBlock}`);
} else {
  h = h.replace(/(<button[^>]*id="tab-signup"[^>]*>[\s\S]*?<\/button>)/, `$1\n</div>\n${authBlock}`);
}

fs.writeFileSync(p, h, "utf8");
console.log("Moved auth box below tabs and fixed tab widths");
