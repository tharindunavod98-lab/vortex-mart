const fs = require("fs");
let s = fs.readFileSync("server.js", "utf8");

// Fix unescaped \s inside regex literals introduced by nested template literals
s = s.replace(/html\.match\(\/\\"image\\"s\*:s\*\[\\"([^\\"]+)\\"\]\/i\)/g, 'html.match(/"image"\\s*:\\s*\\["([^"]+)"\\]/i)');
s = s.replace(/html\.match\(\/\\"imageUrl\\"s\*:s\*\\"([^\\"]+)\\"/i\)/g, 'html.match(/"imageUrl"\\s*:\\s*"([^"]+)"/i)');
s = s.replace(/html\.match\(\/\\"price\\"s\*:s\*\\"\?\(\[0-9\]\[0-9,\]\{0,8\}\(\?:\\.\[0-9\]\{1,2\}\)\?\)\\"\?\/i\)/g, 'html.match(/"price"\\s*:\\s*"?([0-9][0-9,]{0,8}(?:\\.[0-9]{1,2})?)"?/i)');

// Clean any residual broken regex lines containing '"image"s*:' or '"price"s*:'
s = s.split("\n").filter((line) => !line.includes('"image"s*:') && !line.includes('"imageUrl"s*:') && !line.includes('"price"s*:')).join("\n");

fs.writeFileSync("server.js", s, "utf8");
console.log("Repaired regex escapes in server.js");
