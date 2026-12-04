const fs = require("fs");
const path = require("path");

let serverCode = fs.readFileSync("server.js", "utf8");

serverCode = serverCode.replace(
  /app\.use\(\(req, res, next\) => \{[\s\S]*?next\(\);\n\}\);/,
  `app.use((req, res, next) => {
  const p = req.path || "/";
  const hasOwnerKey = String(req.query.key || req.headers["x-owner-key"] || "") === OWNER_STATS_KEY;
  const isOwnerRoute = p.startsWith("/dev-room") || p.startsWith("/owner-stats") || p.startsWith("/api/owner");
  const isSilentRoomCall = String(req.headers["x-vortex-silent"] || "") === "1";

  if (hasOwnerKey || isOwnerRoute || isSilentRoomCall || p.startsWith("/assets") || p.match(/\\.(css|js|png|jpg|jpeg|webp|svg|ico|woff2?)$/i)) {
    return next();
  }
  try {
    const stats = loadVisitorStats();
    const ip = String(req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"] || req.ip || "unknown").split(",")[0].trim();
    const ua = String(req.headers["user-agent"] || "unknown");
    const visitorHash = _vmCrypto.createHash("sha256").update(ip + "|" + ua).digest("hex").slice(0, 16);
    const today = new Date().toISOString().slice(0, 10);

    stats.totalHits = Number(stats.totalHits || 0) + 1;
    if (!Array.isArray(stats.uniqueHashes)) stats.uniqueHashes = [];
    if (!stats.uniqueHashes.includes(visitorHash)) {
      stats.uniqueHashes.push(visitorHash);
      stats.uniqueCount = Number(stats.uniqueCount || 0) + 1;
    }

    stats.pages = stats.pages && typeof stats.pages === "object" ? stats.pages : {};
    stats.pages[p] = Number(stats.pages[p] || 0) + 1;

    stats.byDay = stats.byDay && typeof stats.byDay === "object" ? stats.byDay : {};
    stats.byDay[today] = Number(stats.byDay[today] || 0) + 1;

    stats.lastVisitAt = new Date().toISOString();
    saveVisitorStats(stats);
  } catch (_) {}
  next();
});`
);

serverCode = serverCode.replace(
  "fetch('/api/catalog')",
  "fetch('/api/catalog',{headers:{'X-Vortex-Silent':'1'}})"
);

const lockedHtml = "<!doctype html><html><head><meta charset='utf-8'/><meta name='viewport' content='width=device-width,initial-scale=1'/><title>Vortex Mart — Locked</title><style>" +
  "*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:radial-gradient(circle at top,#0f1f3d,#050811 70%);color:#e5eefc;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:18px}" +
  ".box{width:100%;max-width:420px;background:rgba(15,23,42,.9);backdrop-filter:blur(14px);border:1px solid rgba(56,189,248,.28);border-radius:18px;padding:24px}" +
  "h2{margin:0 0 8px;font-size:21px;color:#38bdf8}p{margin:0 0 16px;color:#94a3b8;font-size:13.5px;line-height:1.5}" +
  "input{width:100%;padding:12px 14px;border-radius:12px;border:1px solid rgba(148,163,184,.28);background:#070d19;color:#f8fafc;font-size:14px;margin-bottom:14px}" +
  "button{width:100%;padding:12px;border:0;border-radius:12px;background:linear-gradient(135deg,#0284c7,#2563eb);color:#fff;font-weight:700;font-size:14px;cursor:pointer}" +
  "</style></head><body><form class='box' onsubmit='event.preventDefault();var k=document.getElementById(\"k\").value.trim();if(k)location.href=\"/dev-room?key=\"+encodeURIComponent(k);'>" +
  "<h2>Vortex Developer Room</h2><p>Owner access key ඇතුළත් කරන්න.</p>" +
  "<input id='k' type='password' placeholder='Enter owner key...' required/><button type='submit'>Unlock</button></form></body></html>";

const devRoomHtml = "<!doctype html><html lang='en'><head><meta charset='utf-8'/><meta name='viewport' content='width=device-width,initial-scale=1'/><title>Vortex Mart — Owner Room</title><style>" +
  "*{box-sizing:border-box}html,body{max-width:100%;overflow-x:hidden}body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:radial-gradient(circle at top,#0e1d38,#050811 68%);color:#e5eefc;padding:14px 12px 48px}" +
  ".wrap{width:100%;max-width:980px;margin:0 auto}.top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px}" +
  "h1{margin:0;font-size:21px;color:#f8fafc}h1 span{color:#38bdf8}.sub{color:#94a3b8;font-size:12px;margin-top:3px}" +
  ".pill{padding:5px 11px;border-radius:999px;background:rgba(34,197,94,.14);color:#4ade80;border:1px solid rgba(34,197,94,.35);font-size:12px;font-weight:700}" +
  ".stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px}" +
  "@media(max-width:600px){.stats{grid-template-columns:1fr 1fr}.stats .stat:last-child{grid-column:span 2}}" +
  ".stat{background:rgba(15,23,42,.88);border:1px solid rgba(56,189,248,.22);border-radius:14px;padding:13px}" +
  ".stat-lbl{font-size:11px;text-transform:uppercase;color:#94a3b8}.stat-val{font-size:25px;font-weight:800;color:#fff;margin-top:4px}" +
  ".card{background:rgba(15,23,42,.88);border:1px solid rgba(148,163,184,.18);border-radius:16px;padding:14px;margin-bottom:14px;overflow:hidden}" +
  ".card-title{margin:0 0 12px;font-size:15px;font-weight:700;color:#f8fafc;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}" +
  ".fgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}" +
  "input,select{width:100%;max-width:100%;padding:10px 12px;border-radius:10px;border:1px solid rgba(148,163,184,.25);background:#070d19;color:#f8fafc;font-size:13.5px}" +
  "button,a.btn{text-decoration:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:8px 12px;border-radius:10px;font-weight:700;font-size:12.5px;border:0;cursor:pointer;white-space:nowrap;flex-shrink:0}" +
  ".b-green{background:#16a34a;color:#fff}.b-blue{background:#0284c7;color:#fff}.b-ghost{background:#1e293b;color:#e2e8f0;border:1px solid rgba(148,163,184,.22)}" +
  ".b-small{padding:6px 10px;font-size:11.5px}" +
  ".bar{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.toast{margin-top:10px;font-size:13px;font-weight:600;color:#4ade80;min-height:18px}" +
  ".row-item{display:flex;justify-content:space-between;align-items:center;padding:9px 12px;border-radius:10px;background:#070d19;border:1px solid rgba(148,163,184,.14);margin-bottom:7px;font-size:13px}" +
  ".row-val{font-weight:700;color:#38bdf8}.chips{display:flex;flex-wrap:wrap;gap:7px}" +
  ".chip{padding:6px 11px;border-radius:999px;background:#070d19;border:1px solid rgba(56,189,248,.25);font-size:12px;color:#e2e8f0}" +
  ".items-vault{display:none;margin-top:12px}.items-vault.open{display:block}" +
  ".item-line{background:#070d19;border:1px solid rgba(148,163,184,.16);border-radius:12px;padding:10px 12px;margin-bottom:8px;overflow:hidden}" +
  ".item-main{display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%}" +
  ".item-info{min-width:0;flex:1 1 auto}.item-name{font-weight:700;font-size:13.5px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
  ".item-sub{font-size:11.5px;color:#94a3b8;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
  ".link-drawer{display:none;margin-top:10px;padding:11px;border-radius:10px;background:#0b1324;border:1px solid rgba(56,189,248,.25)}" +
  ".link-drawer.open{display:block}" +
  ".saved-link-box{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:8px;background:#060a14;border:1px solid rgba(148,163,184,.16);margin-bottom:9px;font-size:12px;color:#7dd3fc;word-break:break-all}" +
  ".edit-row{display:flex;flex-wrap:nowrap;align-items:center;gap:0}.edit-row input{flex:1 1 auto;min-width:0;border-top-right-radius:0;border-bottom-right-radius:0}.edit-row button{border-top-left-radius:0;border-bottom-left-radius:0}" +
  "</style></head><body><div class='wrap'>" +
  "<div class='top'><div><h1>Vortex <span>Owner Room</span></h1><div class='sub' id='meta'>Syncing live...</div></div><div class='pill'>● LIVE</div></div>" +
  "<div class='stats'>" +
  "<div class='stat'><div class='stat-lbl'>Unique Visitors</div><div class='stat-val' id='uniq'>0</div></div>" +
  "<div class='stat'><div class='stat-lbl'>Total Hits</div><div class='stat-val' id='hits'>0</div></div>" +
  "<div class='stat'><div class='stat-lbl'>Items</div><div class='stat-val' id='itemsCount'>0</div></div>" +
  "</div>" +
  "<div class='card'><div class='card-title'><span>Sell / Add New Item</span></div>" +
  "<form id='sellForm' onsubmit='addNewItem(event)'><div class='fgrid'>" +
  "<input id='title' type='text' placeholder='Item name (e.g. Oud Perfume / Phone)' required/>" +
  "<input id='price' type='number' step='any' min='0' placeholder='Price LKR (e.g. 3500)' required/>" +
  "<select id='category'><option value=''>Auto-Detect Category</option><option value='Phones & Mobile'>Phones & Mobile</option><option value='Audio & Tech'>Audio & Tech</option><option value='Perfume & Fragrance'>Perfume & Fragrance</option><option value='Fashion & Apparel'>Fashion & Apparel</option><option value='General Picks'>General Picks</option></select>" +
  "<input id='sellerName' type='text' placeholder='Seller (default: Vortex Official)'/>" +
  "<input id='affiliateUrl' type='url' placeholder='Affiliate Link (https://...)'/>" +
  "<input id='imageUrl' type='url' placeholder='Image URL (optional)'/>" +
  "</div><div class='bar'>" +
  "<button class='b-green' type='submit'>+ Publish Item</button>" +
  "<button class='b-blue' type='button' onclick='refreshAll()'>↻ Refresh</button>" +
  "<a class='btn b-ghost' href='/' target='_blank'>Storefront</a>" +
  "<a class='btn b-ghost' href='/seller' target='_blank'>Seller Portal</a>" +
  "</div><div class='toast' id='toast'></div></form></div>" +
  "<div class='card'><div class='card-title'><span>Items & Links Vault</span><button class='b-ghost' id='toggleItemsBtn' type='button' onclick='toggleItemsVault()'>Items & Links (Hidden)</button></div>" +
  "<div class='items-vault' id='itemsVault'><div style='margin-bottom:10px'><input id='searchItem' type='search' placeholder='Search item...' oninput='renderFiltered()'/></div><div id='itemsList'>Loading items...</div></div></div>" +
  "<div class='card'><div class='card-title'><span>Traffic Summary</span></div>" +
  "<div class='chips' id='catsBox' style='margin-bottom:10px'></div>" +
  "<div id='pagesBox'></div></div>" +
  "</div><script>" +
  "var key=new URLSearchParams(location.search).get('key')||'';" +
  "var allItems=[];var openRowId='';var itemsVaultOpen=false;" +
  "function toast(msg,err){var el=document.getElementById('toast');el.style.color=err?'#f87171':'#4ade80';el.textContent=msg;}" +
  "function esc(s){return String(s||'').replace(/[&<>\"']/g,function(c){return({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'})[c];});}" +
  "function toggleItemsVault(){itemsVaultOpen=!itemsVaultOpen;document.getElementById('itemsVault').classList.toggle('open',itemsVaultOpen);document.getElementById('toggleItemsBtn').textContent=itemsVaultOpen?'Hide Items & Links':'Items & Links (Hidden)';if(itemsVaultOpen)renderFiltered();}" +
  "function renderPages(obj){var el=document.getElementById('pagesBox');var entries=Object.entries(obj||{});if(!entries.length){el.innerHTML=\"<div class='item-sub'>No page hits yet.</div>\";return;}entries.sort(function(a,b){return b[1]-a[1];});el.innerHTML=entries.slice(0,6).map(function(e){return \"<div class='row-item'><span>\"+esc(e[0])+\"</span><span class='row-val'>\"+Number(e[1]||0)+\"</span></div>\";}).join('');}" +
  "function renderCats(cats){var el=document.getElementById('catsBox');var entries=Object.entries(cats||{});el.innerHTML=entries.map(function(e){return \"<span class='chip'>\"+esc(e[0])+\" <b>(\"+Number(e[1]||0)+\")</b></span>\";}).join('');}" +
  "function toggleDrawer(rowKey){openRowId=(openRowId===rowKey)?'':rowKey;renderFiltered();}" +
  "function copyLink(inputId){var inp=document.getElementById(inputId);if(!inp||!inp.value)return toast('No link to copy',true);if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(inp.value).then(function(){toast('Link copied!');}).catch(function(){inp.select();document.execCommand('copy');toast('Link copied!');});}else{inp.select();document.execCommand('copy');toast('Link copied!');}}" +
  "async function addNewItem(ev){ev.preventDefault();toast('Publishing...');var p={title:document.getElementById('title').value.trim(),price:document.getElementById('price').value.trim(),category:document.getElementById('category').value.trim(),sellerName:document.getElementById('sellerName').value.trim()||'Vortex Official',affiliateUrl:document.getElementById('affiliateUrl').value.trim(),imageUrl:document.getElementById('imageUrl').value.trim()};try{var r=await fetch('/api/owner/items?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)});var d=await r.json();if(!d.ok)return toast(d.error||'Failed',true);document.getElementById('sellForm').reset();toast('Published: '+(d.item&&d.item.title?d.item.title:p.title));await refreshAll();}catch(e){toast('Error: '+e.message,true);}}" +
  "async function updateAffiliate(id,inputId){var nextUrl=document.getElementById(inputId).value.trim();toast('Saving link...');try{var r=await fetch('/api/owner/items/'+encodeURIComponent(id)+'/affiliate?key='+encodeURIComponent(key),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({affiliateUrl:nextUrl})});var d=await r.json();if(!d.ok)return toast(d.error||'Failed',true);openRowId='';toast('Link saved & hidden!');await refreshAll();}catch(e){toast('Error: '+e.message,true);}}" +
  "function renderFiltered(){if(!itemsVaultOpen)return;var q=String((document.getElementById('searchItem')&&document.getElementById('searchItem').value)||'').toLowerCase().trim();var wrap=document.getElementById('itemsList');var list=allItems.filter(function(it){if(!q)return true;return String(it.title||'').toLowerCase().includes(q)||String(it.category||'').toLowerCase().includes(q);});if(!list.length){wrap.innerHTML=\"<div class='item-sub'>No matching items.</div>\";return;}wrap.innerHTML=list.map(function(it,i){var id=String(it.id||i);var rowKey='row_'+i;var inputId='aff_'+i;var link=String(it.affiliateUrl||it.url||'');var isOpen=(openRowId===rowKey);var argId=id.replace(/\\\\/g,'\\\\\\\\').replace(/'/g,\"\\\\'\");var argRow=rowKey.replace(/'/g,\"\\\\'\");var savedView=link?\"<div class='saved-link-box'><span>\"+esc(link)+\"</span><button class='b-ghost b-small' type='button' onclick=\\\"copyLink('\"+inputId+\"')\\\">Copy</button></div>\":\"<div class='item-sub' style='margin-bottom:8px'>No affiliate link saved yet.</div>\";return \"<div class='item-line'><div class='item-main'><div class='item-info'><div class='item-name'>\"+esc(it.title||'Item')+\"</div><div class='item-sub'>Rs. \"+Number(it.price||0)+\" • \"+esc(it.category||'General')+\" • \"+(link?'Hidden link':'No link')+\"</div></div><button class='b-ghost b-small' type='button' onclick=\\\"toggleDrawer('\"+argRow+\"')\\\">\"+(isOpen?'Hide':'Open Link')+\"</button></div><div class='link-drawer\"+(isOpen?' open':'')+\"'>\"+savedView+\"<div class='edit-row'><input id='\"+inputId+\"' type='url' value='\"+esc(link)+\"' placeholder='Paste affiliate link (https://...)'/><button class='b-blue b-small' type='button' onclick=\\\"updateAffiliate('\"+argId+\"','\"+inputId+\"')\\\">Save & Hide</button></div></div></div>\";}).join('');}" +
  "async function refreshAll(){try{var res=await Promise.all([fetch('/api/owner/stats?key='+encodeURIComponent(key)),fetch('/api/catalog',{headers:{'X-Vortex-Silent':'1'}})]);var st=await res[0].json();var cat=await res[1].json();if(!st.ok){toast('Error: '+(st.error||'Unauthorized'),true);return;}allItems=Array.isArray(cat.items)?cat.items:[];var categories={};for(var i=0;i<allItems.length;i++){var c=allItems[i].category||'Uncategorized';categories[c]=(categories[c]||0)+1;}document.getElementById('uniq').textContent=st.uniqueVisitors??0;document.getElementById('hits').textContent=st.totalHits??0;document.getElementById('itemsCount').textContent=allItems.length;document.getElementById('meta').textContent='Last visit: '+(st.lastVisitAt||'None');if(itemsVaultOpen)renderFiltered();renderCats(categories);renderPages(st.pages);}catch(e){toast('Sync error: '+e.message,true);}}" +
  "refreshAll();setInterval(refreshAll,10000);" +
  "</script></body></html>";

const replacementRoute = `\napp.get("/dev-room", (req, res) => {\n  const providedKey = String(req.query.key || "");\n  if (providedKey !== OWNER_STATS_KEY) {\n    return res.status(401).type("html").send(${JSON.stringify(lockedHtml)});\n  }\n  res.type("html").send(${JSON.stringify(devRoomHtml)});\n});\n`;

if (serverCode.includes('app.get("/dev-room"')) {
  serverCode = serverCode.replace(/app\.get\("\/dev-room"[^]*?\n\}\);\n/, replacementRoute);
} else {
  serverCode += "\n" + replacementRoute;
}

fs.writeFileSync("server.js", serverCode, "utf8");

const sellerPath = path.join(process.cwd(), "public/seller.html");
if (fs.existsSync(sellerPath)) {
  let sellerHtml = fs.readFileSync(sellerPath, "utf8");
  const targetLabels = [
    "image url",
    "optional link",
    "store status",
    "notes / delivery & payment terms",
    "notes / delivery &amp; payment terms"
  ];
  for (const lbl of targetLabels) {
    const escaped = lbl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    sellerHtml = sellerHtml.replace(
      new RegExp(`<label[^>]*>[\\s\\S]*?${escaped}[\\s\\S]*?<\\/label>\\s*(?:<(?:input|select|textarea)[^>]*(?:\\/>|>[\\s\\S]*?<\\/(?:input|select|textarea)>))?`, "gi"),
      ""
    );
    sellerHtml = sellerHtml.replace(
      new RegExp(`<label[^>]*>[\\s\\S]*?${escaped}[\\s\\S]*?<\\/label>`, "gi"),
      ""
    );
  }
  sellerHtml = sellerHtml.replace(/<textarea[^>]*id=["']item-desc["'][^>]*>[\s\S]*?<\/textarea>/gi, "");
  sellerHtml = sellerHtml.replace(/<textarea[^>]*placeholder=["']Extra details\.\.\.["'][^>]*>[\s\S]*?<\/textarea>/gi, "");
  sellerHtml = sellerHtml.replace(
    /document\.getElementById\(["']item-desc["']\)\.value\s*=\s*([^;]+);/g,
    'var _d = document.getElementById("item-desc"); if (_d) _d.value = $1;'
  );
  sellerHtml = sellerHtml.replace(
    /description:\s*document\.getElementById\(["']item-desc["']\)\.value\.trim\(\)/g,
    'description: ((document.getElementById("item-desc") && document.getElementById("item-desc").value) || "").trim()'
  );
  fs.writeFileSync(sellerPath, sellerHtml, "utf8");
}

console.log("Applied all Vortex Mart settings with zero-gap link input");
