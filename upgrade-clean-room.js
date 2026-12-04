const fs = require("fs");
let code = fs.readFileSync("server.js", "utf8");

const cleanLockedHtml = "<!doctype html><html><head><meta charset='utf-8'/><meta name='viewport' content='width=device-width,initial-scale=1'/><title>Vortex Mart — Locked</title><style>" +
  "*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:radial-gradient(circle at top,#0f1f3d,#050811 70%);color:#e5eefc;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:18px}" +
  ".box{width:100%;max-width:420px;background:rgba(15,23,42,.88);backdrop-filter:blur(14px);border:1px solid rgba(56,189,248,.28);border-radius:18px;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,.55)}" +
  "h2{margin:0 0 8px;font-size:21px;color:#38bdf8}p{margin:0 0 16px;color:#94a3b8;font-size:13.5px;line-height:1.5}" +
  "input{width:100%;padding:12px 14px;border-radius:12px;border:1px solid rgba(148,163,184,.28);background:#070d19;color:#f8fafc;font-size:14px;margin-bottom:14px}" +
  "button{width:100%;padding:12px;border:0;border-radius:12px;background:linear-gradient(135deg,#0284c7,#2563eb);color:#fff;font-weight:700;font-size:14px;cursor:pointer}" +
  "</style></head><body><form class='box' onsubmit='event.preventDefault();var k=document.getElementById(\"k\").value.trim();if(k)location.href=\"/dev-room?key=\"+encodeURIComponent(k);'>" +
  "<h2>Vortex Developer Room</h2><p>Owner access key ඇතුළත් කරලා ඔයාගේ control room එකට යන්න.</p>" +
  "<input id='k' type='password' placeholder='Enter owner key...' required/><button type='submit'>Unlock Control Room</button></form></body></html>";

const cleanRoomHtml = "<!doctype html><html lang='en'><head><meta charset='utf-8'/><meta name='viewport' content='width=device-width,initial-scale=1'/><title>Vortex Mart — Command Center</title><style>" +
  "*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:radial-gradient(circle at top,#0e1d38,#050811 68%);color:#e5eefc;padding:18px 16px 48px}" +
  ".wrap{width:100%;max-width:1040px;margin:0 auto}.top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px}" +
  "h1{margin:0;font-size:24px;letter-spacing:-.02em;color:#f8fafc}h1 span{color:#38bdf8}.sub{color:#94a3b8;font-size:13px;margin-top:4px}" +
  ".pill{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:rgba(34,197,94,.14);color:#4ade80;border:1px solid rgba(34,197,94,.35);font-size:12px;font-weight:700}" +
  ".stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:12px;margin-bottom:16px}" +
  ".stat{background:rgba(15,23,42,.85);backdrop-filter:blur(12px);border:1px solid rgba(56,189,248,.22);border-radius:16px;padding:16px}" +
  ".stat-lbl{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#94a3b8}.stat-val{font-size:30px;font-weight:800;color:#fff;margin-top:6px}" +
  ".card{background:rgba(15,23,42,.85);backdrop-filter:blur(12px);border:1px solid rgba(148,163,184,.18);border-radius:18px;padding:18px;margin-bottom:16px}" +
  ".card-title{margin:0 0 14px;font-size:16px;font-weight:700;color:#f8fafc;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}" +
  ".grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px}" +
  ".fgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}" +
  "input,select{width:100%;padding:11px 13px;border-radius:11px;border:1px solid rgba(148,163,184,.25);background:#070d19;color:#f8fafc;font-size:13.5px}" +
  "button,a.btn{text-decoration:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:10px 15px;border-radius:11px;font-weight:700;font-size:13px;border:0;cursor:pointer}" +
  ".b-green{background:linear-gradient(135deg,#16a34a,#15803d);color:#fff}.b-blue{background:linear-gradient(135deg,#0284c7,#2563eb);color:#fff}" +
  ".b-ghost{background:rgba(30,41,59,.9);color:#e2e8f0;border:1px solid rgba(148,163,184,.25)}" +
  ".bar{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}.toast{margin-top:10px;font-size:13px;font-weight:600;color:#4ade80;min-height:18px}" +
  ".row-item{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:11px;background:#070d19;border:1px solid rgba(148,163,184,.14);margin-bottom:8px;font-size:13px}" +
  ".row-val{font-weight:700;color:#38bdf8}.chips{display:flex;flex-wrap:wrap;gap:8px}" +
  ".chip{padding:7px 12px;border-radius:999px;background:#070d19;border:1px solid rgba(56,189,248,.28);font-size:12.5px;color:#e2e8f0}" +
  ".prod{background:#070d19;border:1px solid rgba(148,163,184,.18);border-radius:14px;padding:14px;margin-bottom:10px}" +
  ".prod-top{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;margin-bottom:10px}" +
  ".prod-name{font-weight:700;font-size:15px;color:#fff}.prod-meta{font-size:12px;color:#94a3b8}" +
  ".aff-row{display:flex;flex-wrap:wrap;gap:8px}.aff-row input{flex:1 1 260px}" +
  "</style></head><body><div class='wrap'>" +
  "<div class='top'><div><h1>Vortex <span>Command Center</span></h1><div class='sub' id='meta'>Connecting to live store...</div></div><div class='pill'>● LIVE • OWNER ONLY</div></div>" +
  "<div class='stats'>" +
  "<div class='stat'><div class='stat-lbl'>Unique Visitors</div><div class='stat-val' id='uniq'>0</div></div>" +
  "<div class='stat'><div class='stat-lbl'>Total Hits</div><div class='stat-val' id='hits'>0</div></div>" +
  "<div class='stat'><div class='stat-lbl'>Active Items</div><div class='stat-val' id='itemsCount'>0</div></div>" +
  "</div>" +
  "<div class='card'><div class='card-title'><span>Sell / Publish New Item</span><span class='prod-meta'>Auto-curated by Curator Agent</span></div>" +
  "<form id='sellForm' onsubmit='addNewItem(event)'><div class='fgrid'>" +
  "<input id='title' type='text' placeholder='Item name (e.g. Oud Perfume / Redmi 5G)' required/>" +
  "<input id='price' type='number' step='any' min='0' placeholder='Price LKR (e.g. 3500)' required/>" +
  "<select id='category'><option value=''>Auto-Detect Category</option><option value='Phones & Mobile'>Phones & Mobile</option><option value='Audio & Tech'>Audio & Tech</option><option value='Perfume & Fragrance'>Perfume & Fragrance</option><option value='Fashion & Apparel'>Fashion & Apparel</option><option value='General Picks'>General Picks</option></select>" +
  "<input id='sellerName' type='text' placeholder='Seller name (default: Vortex Official)'/>" +
  "<input id='affiliateUrl' type='url' placeholder='Affiliate / Buy Link (https://...)'/>" +
  "<input id='imageUrl' type='url' placeholder='Image URL (https://... optional)'/>" +
  "</div><div class='bar'>" +
  "<button class='b-green' type='submit'>+ Publish to Store</button>" +
  "<button class='b-blue' type='button' onclick='refreshAll()'>↻ Sync Live</button>" +
  "<a class='btn b-ghost' href='/' target='_blank'>Storefront</a>" +
  "<a class='btn b-ghost' href='/seller' target='_blank'>Seller Portal</a>" +
  "<a class='btn b-ghost' id='statsLink' href='#'>Stats View</a>" +
  "</div><div class='toast' id='toast'></div></form></div>" +
  "<div class='grid2'>" +
  "<div class='card'><div class='card-title'><span>Pages Traffic</span></div><div id='pagesBox'>Loading...</div></div>" +
  "<div class='card'><div class='card-title'><span>Categories & Days</span></div><div class='chips' id='catsBox' style='margin-bottom:10px'></div><div id='daysBox'></div></div>" +
  "</div>" +
  "<div class='card'><div class='card-title'><span>Catalog Items & Affiliate Links</span></div><div id='itemsList'>Loading items...</div></div>" +
  "</div><script>" +
  "var key=new URLSearchParams(location.search).get('key')||'';" +
  "document.getElementById('statsLink').href='/owner-stats?key='+encodeURIComponent(key);" +
  "function toast(msg,err){var el=document.getElementById('toast');el.style.color=err?'#f87171':'#4ade80';el.textContent=msg;}" +
  "function esc(s){return String(s||'').replace(/[&<>\"']/g,function(c){return({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'})[c];});}" +
  "function renderKeyValRows(obj,targetId){var el=document.getElementById(targetId);var entries=Object.entries(obj||{});if(!entries.length){el.innerHTML=\"<div class='prod-meta'>No records yet.</div>\";return;}entries.sort(function(a,b){return b[1]-a[1];});el.innerHTML=entries.map(function(e){return \"<div class='row-item'><span>\"+esc(e[0])+\"</span><span class='row-val'>\"+Number(e[1]||0)+\"</span></div>\";}).join('');}" +
  "function renderCats(cats){var el=document.getElementById('catsBox');var entries=Object.entries(cats||{});if(!entries.length){el.innerHTML=\"<span class='prod-meta'>No categories yet.</span>\";return;}el.innerHTML=entries.map(function(e){return \"<span class='chip'>\"+esc(e[0])+\" <b>(\"+Number(e[1]||0)+\")</b></span>\";}).join('');}" +
  "async function addNewItem(ev){ev.preventDefault();toast('Publishing item...');var p={title:document.getElementById('title').value.trim(),price:document.getElementById('price').value.trim(),category:document.getElementById('category').value.trim(),sellerName:document.getElementById('sellerName').value.trim()||'Vortex Official',affiliateUrl:document.getElementById('affiliateUrl').value.trim(),imageUrl:document.getElementById('imageUrl').value.trim()};try{var r=await fetch('/api/owner/items?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)});var d=await r.json();if(!d.ok)return toast(d.error||'Failed',true);document.getElementById('sellForm').reset();toast('Published: '+(d.item&&d.item.title?d.item.title:p.title));await refreshAll();}catch(e){toast('Error: '+e.message,true);}}" +
  "async function updateAffiliate(id,inputId){var nextUrl=document.getElementById(inputId).value.trim();toast('Saving affiliate link...');try{var r=await fetch('/api/owner/items/'+encodeURIComponent(id)+'/affiliate?key='+encodeURIComponent(key),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({affiliateUrl:nextUrl})});var d=await r.json();if(!d.ok)return toast(d.error||'Failed',true);toast('Link updated: '+(d.item&&d.item.title?d.item.title:id));await refreshAll();}catch(e){toast('Error: '+e.message,true);}}" +
  "function renderItems(items){var wrap=document.getElementById('itemsList');if(!Array.isArray(items)||!items.length){wrap.innerHTML=\"<div class='prod-meta'>No items published yet. Add your first item above.</div>\";return;}wrap.innerHTML=items.map(function(it,i){var id=String(it.id||i);var inputId='aff_'+i;var link=String(it.affiliateUrl||it.url||'');var argId=id.replace(/\\\\/g,'\\\\\\\\').replace(/'/g,\"\\\\'\");return \"<div class='prod'><div class='prod-top'><div class='prod-name'>\"+esc(it.title||'Item')+\" • Rs. \"+Number(it.price||0)+\"</div><div class='prod-meta'>\"+esc(it.category||'General')+\" • \"+esc(it.sellerName||'Vortex Seller')+\"</div></div><div class='aff-row'><input id='\"+inputId+\"' type='url' value='\"+esc(link)+\"' placeholder='Paste affiliate link (https://...)'/><button class='b-blue' type='button' onclick=\\\"updateAffiliate('\"+argId+\"','\"+inputId+\"')\\\">Save Link</button></div></div>\";}).join('');}" +
  "async function refreshAll(){try{var res=await Promise.all([fetch('/api/owner/stats?key='+encodeURIComponent(key)),fetch('/api/catalog')]);var st=await res[0].json();var cat=await res[1].json();if(!st.ok){toast('Error: '+(st.error||'Unauthorized'),true);return;}var list=Array.isArray(cat.items)?cat.items:[];var categories={};for(var i=0;i<list.length;i++){var c=list[i].category||'Uncategorized';categories[c]=(categories[c]||0)+1;}document.getElementById('uniq').textContent=st.uniqueVisitors??0;document.getElementById('hits').textContent=st.totalHits??0;document.getElementById('itemsCount').textContent=list.length;document.getElementById('meta').textContent='Last activity: '+(st.lastVisitAt||'None')+' • Auto-sync 10s';renderKeyValRows(st.pages,'pagesBox');renderCats(categories);renderKeyValRows(st.byDay,'daysBox');renderItems(list);}catch(e){toast('Sync error: '+e.message,true);}}" +
  "refreshAll();setInterval(refreshAll,10000);" +
  "</script></body></html>";

const replacementRoute = `\napp.get("/dev-room", (req, res) => {\n  const providedKey = String(req.query.key || "");\n  if (providedKey !== OWNER_STATS_KEY) {\n    return res.status(401).type("html").send(${JSON.stringify(cleanLockedHtml)});\n  }\n  res.type("html").send(${JSON.stringify(cleanRoomHtml)});\n});\n`;

if (code.includes('app.get("/dev-room"')) {
  code = code.replace(/app\.get\("\/dev-room"[^]*?\n\}\);\n/, replacementRoute);
} else {
  code += "\n" + replacementRoute;
}

fs.writeFileSync("server.js", code, "utf8");
console.log("Upgraded /dev-room UI cleanly");
