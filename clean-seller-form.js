const fs = require("fs");
let code = fs.readFileSync("server.js", "utf8");

code = code.replace(/<label[^>]*>\s*Optional Link[\s\S]*?<\/label>\s*<input[^>]*>/gi, "");
code = code.replace(/<input[^>]*(?:id|name)=["'](?:optionalLink|affiliateUrl|link)["'][^>]*>/gi, "");
code = code.replace(/<label[^>]*>\s*Image URL[\s\S]*?<\/label>\s*<input[^>]*>/gi, "");
code = code.replace(/<input[^>]*(?:id|name)=["'](?:imageUrl|image_url)["'][^>]*>/gi, "");
code = code.replace(/<label[^>]*>\s*Store Status[\s\S]*?<\/label>\s*<select[^>]*>[\s\S]*?<\/select>/gi, "");
code = code.replace(/<select[^>]*(?:id|name)=["'](?:storeStatus|status)["'][^>]*>[\s\S]*?<\/select>/gi, "");
code = code.replace(/<label[^>]*>\s*Notes\s*\/[\s\S]*?<\/label>\s*<textarea[^>]*>[\s\S]*?<\/textarea>/gi, "");
code = code.replace(/<textarea[^>]*(?:id|name)=["'](?:notes|deliveryNotes|terms)["'][^>]*>[\s\S]*?<\/textarea>/gi, "");

code = code.replace(
  /(?:optionalLink|affiliateUrl|imageUrl|storeStatus|notes)\s*:\s*[^,\n}]+,?/g,
  ""
);

fs.writeFileSync("server.js", code, "utf8");
console.log("Cleaned unnecessary & link fields from seller form");
