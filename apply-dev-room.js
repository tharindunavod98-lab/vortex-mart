const fs = require("fs");
let code = fs.readFileSync("server.js", "utf8");

const ownerSellApi = `
function vmReadCatalogSafe() {
  if (typeof readCatalog === "function") return readCatalog();
  try {
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return Array.isArray(raw) ? raw : (Array.isArray(raw.items) ? raw.items : []);
  } catch (_) {
    return [];
  }
}

function vmWriteCatalogSafe(list) {
  const safeList = Array.isArray(list) ? list : [];
  if (typeof writeCatalog === "function") {
    writeCatalog(safeList);
    return;
  }
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(safeList, null, 2), "utf8");
}

function vmIsSafeUrl(u) {
  const s = String(u || "").trim();
  if (!s) return true;
  if (typeof isSafeHttpUrl === "function") return isSafeHttpUrl(s);
  return /^https?:\\/\\//i.test(s);
}

app.post("/api/owner/items", (req, res) => {
  const providedKey = String(req.query.key || req.headers["x-owner-key"] || "");
  if (providedKey !== OWNER_STATS_KEY) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }
  const b = req.body || {};
  const title = String(b.title || "").trim();
  if (!title) {
    return res.status(400).json({ ok: false, error: "Item title is required." });
  }
  const affiliateUrl = String(b.affiliateUrl || b.url || "").trim();
  if (!vmIsSafeUrl(affiliateUrl)) {
    return res.status(400).json({ ok: false, error: "Affiliate link must start with http:// or https://" });
  }
  const imageUrl = String(b.imageUrl || b.image || "").trim();
  if (!vmIsSafeUrl(imageUrl)) {
    return res.status(400).json({ ok: false, error: "Image URL must start with http:// or https://" });
  }

  const priceNum = Number(String(b.price ?? "0").replace(/[^0-9.]/g, "")) || 0;
  const list = vmReadCatalogSafe();
  const newId = "vm_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);

  const newItem = {
    id: newId,
    title,
    price: priceNum,
    category: String(b.category || "").trim(),
    sellerName: String(b.sellerName || "Vortex Official").trim(),
    affiliateUrl,
    url: affiliateUrl,
    image: imageUrl,
    imageUrl,
    isNew: true,
    featured: Boolean(b.featured),
    clicks: 0,
    createdAt: new Date().toISOString()
  };

  list.unshift(newItem);
  vmWriteCatalogSafe(list);

  const updated = vmReadCatalogSafe();
  const saved = updated.find((x) => x.id === newId) || newItem;
  res.json({ ok: true, item: saved, count: updated.length });
});

app.patch("/api/owner/items/:id/affiliate", (req, res) => {
  const providedKey = String(req.query.key || req.headers["x-owner-key"] || "");
  if (providedKey !== OWNER_STATS_KEY) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }
  const itemId = String(req.params.id || "");
  const nextUrl = String((req.body && (req.body.affiliateUrl ?? req.body.url)) || "").trim();
  if (!vmIsSafeUrl(nextUrl)) {
    return res.status(400).json({ ok: false, error: "Affiliate link must start with http:// or https://" });
  }

  const list = vmReadCatalogSafe();
  const idx = list.findIndex((x, i) => String(x.id || i) === itemId);
  if (idx === -1) {
    return res.status(404).json({ ok: false, error: "Item not found." });
  }

  list[idx] = {
    ...list[idx],
    affiliateUrl: nextUrl,
    url: nextUrl,
    updatedAt: new Date().toISOString()
  };
  vmWriteCatalogSafe(list);

  const updated = vmReadCatalogSafe();
  const saved = updated.find((x) => String(x.id || "") === itemId) || updated[idx];
  res.json({ ok: true, item: saved });
});
`;

const lockedHtml = "<!doctype html><html><head><meta charset='utf-8'/><meta name='viewport' content='width=device-width,initial-scale=1'/><title>Locked</title><style>body{margin:0;font-family:system-ui;background:#050811;color:#e5eefc;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:16px}.box{width:100%;max-width:420px;background:#0f172a;border:1px solid rgba(56,189,248,.25);border-radius:16px;padding:22px}h2{margin:0 0 8px;color:#38bdf8}p{margin:0 0 14px;color:#94a3b8;font-size:13px}input{width:100%;padding:11px;border-radius:10px;border:1px solid #334155;background:#0b1220;color:#fff;margin-bottom:12px}button{width:100%;padding:11px;border:0;border-radius:10px;background:#0284c7;color:#fff;font-weight:700;cursor:pointer}</style></head><body><form class='box' onsubmit='event.preventDefault();var k=document.getElementById(\"k\").value.trim();if(k)location.href=\"/dev-room?key=\"+encodeURIComponent(k);'><h2>Developer Room — Locked</h2><p>Owner access key ඇතුළත් කරන්න.</p><input id='k' type='password' placeholder='Enter owner key...' required/><button type='submit'>Unlock Developer Room</button></form></body></html>";

const roomHtml = "<!doctype html><html lang='en'><head><meta charset='utf-8'/><meta name='viewport' content='width=device-width,initial-scale=1'/><title>Vortex Mart — Developer Room</title><style>" +
  "*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#050811;color:#e5eefc;padding:16px}" +
  ".wrap{width:100%;max-width:1020px;margin:0 auto}.top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px}" +
  "h1{margin:0;font-size:22px;color:#38bdf8}h2{margin:0 0 12px;font-size:16px;color:#f8fafc}" +
  ".badge{display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(34,197,94,.15);color:#4ade80;border:1px solid rgba(34,197,94,.35);font-size:12px;font-weight:600}" +
  ".grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:16px}" +
  ".card{background:rgba(15,23,42,.92);border:1px solid rgba(56,189,248,.22);border-radius:14px;padding:14px}" +
  ".lbl{font-size:11px;color:#94a3b8;text-transform:uppercase}.val{font-size:26px;font-weight:700;color:#f8fafc;margin-top:4px}" +
  ".panel{background:rgba(15,23,42,.92);border:1px solid rgba(148,163,184,.2);border-radius:14px;padding:16px;margin-bottom:14px}" +
  ".form-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}" +
  "input,select{width:100%;padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#0b1220;color:#f8fafc;font-size:13px}" +
  "button,a.btn{text-decoration:none;display:inline-flex;align-items:center;justify-content:center;padding:10px 14px;border-radius:10px;font-weight:600;font-size:13px;border:0;cursor:pointer}" +
  ".btn-pri{background:#0284c7;color:#fff}.btn-ok{background:#16a34a;color:#fff}.btn-sec{background:#1e293b;color:#e2e8f0;border:1px solid #334155}" +
  ".actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:10px}.msg{margin-top:10px;font-size:13px;color:#4ade80;min-height:18px}" +
  ".item-row{border:1px solid rgba(148,163,184,.18);background:#09101d;border-radius:12px;padding:12px;margin-bottom:10px}" +
  ".item-head{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;margin-bottom:8px}" +
  ".item-title{font-weight:700;color:#f8fafc}.item-meta{font-size:12px;color:#94a3b8}" +
  ".link-edit{display:flex;flex-wrap:wrap;gap:8px}.link-edit input{flex:1 1 260px}" +
  "pre{margin:0;white-space:pre-wrap;word-break:break-word;color:#a5f3fc;font-size:12px;line-height:1.45}" +
  "</style></head><body><div class='wrap'>" +
  "<div class='top'><div><h1>Vortex Mart — Developer Room</h1><div style='color:#94a3b8;font-size:12.5px;margin-top:4px' id='meta'>Syncing live telemetry...</div></div><span class='badge'>OWNER ONLY • SELL & AFFILIATE</span></div>" +
  "<div class='grid'><div class='card'><div class='lbl'>Unique Visitors</div><div class='val' id='uniq'>-</div></div><div class='card'><div class='lbl'>Total Hits</div><div class='val' id='hits'>-</div></div><div class='card'><div class='lbl'>Catalog Items</div><div class='val' id='itemsCount'>-</div></div></div>" +
  "<div class='panel'><h2>Sell / Add New Item (Auto-Curated)</h2><form id='sellForm' onsubmit='addNewItem(event)'><div class='form-grid'>" +
  "<input id='title' type='text' placeholder='Item name (e.g. Lenovo / Perfume / Phone)' required/>" +
  "<input id='price' type='number' step='any' min='0' placeholder='Price (LKR e.g. 2500)' required/>" +
  "<select id='category'><option value=''>Auto-Detect Category</option><option value='Phones & Mobile'>Phones & Mobile</option><option value='Audio & Tech'>Audio & Tech</option><option value='Perfume & Fragrance'>Perfume & Fragrance</option><option value='Fashion & Apparel'>Fashion & Apparel</option><option value='General Picks'>General Picks</option></select>" +
  "<input id='sellerName' type='text' placeholder='Seller name (default: Vortex Official)'/>" +
  "<input id='affiliateUrl' type='url' placeholder='Affiliate / Buy Link (https://...)'/>" +
  "<input id='imageUrl' type='url' placeholder='Image URL (https://... optional)'/>" +
  "</div><div class='actions'><button class='btn-ok' type='submit'>Publish Item</button><button class='btn-pri' type='button' onclick='refreshAll()'>Refresh</button><a class='btn btn-sec' href='/' target='_blank'>Storefront</a><a class='btn btn-sec' href='/seller' target='_blank'>Seller Portal</a><a class='btn btn-sec' id='statsLink' href='#'>Raw Stats</a></div><div class='msg' id='statusMsg'></div></form></div>" +
  "<div class='panel'><h2>Manage Items & Affiliate Links</h2><div id='itemsList'>Loading catalog items...</div></div>" +
  "<div class='panel'><h2>Traffic & Category Telemetry</h2><pre id='telemetry'>Loading...</pre></div>" +
  "</div><script>" +
  "var key=new URLSearchParams(location.search).get('key')||'';" +
  "document.getElementById('statsLink').href='/owner-stats?key='+encodeURIComponent(key);" +
  "function setMsg(t,err){var el=document.getElementById('statusMsg');el.style.color=err?'#f87171':'#4ade80';el.textContent=t;}" +
  "function esc(s){return String(s||'').replace(/[&<>\"']/g,function(c){return({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'})[c];});}" +
  "async function addNewItem(ev){ev.preventDefault();setMsg('Publishing item...');var p={title:document.getElementById('title').value.trim(),price:document.getElementById('price').value.trim(),category:document.getElementById('category').value.trim(),sellerName:document.getElementById('sellerName').value.trim()||'Vortex Official',affiliateUrl:document.getElementById('affiliateUrl').value.trim(),imageUrl:document.getElementById('imageUrl').value.trim()};try{var r=await fetch('/api/owner/items?key='+encodeURIComponent(key),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)});var d=await r.json();if(!d.ok)return setMsg(d.error||'Failed',true);document.getElementById('sellForm').reset();setMsg('Added: '+(d.item&&d.item.title?d.item.title:p.title));await refreshAll();}catch(e){setMsg('Error: '+e.message,true);}}" +
  "async function updateAffiliate(id,inputId){var nextUrl=document.getElementById(inputId).value.trim();setMsg('Updating link...');try{var r=await fetch('/api/owner/items/'+encodeURIComponent(id)+'/affiliate?key='+encodeURIComponent(key),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({affiliateUrl:nextUrl})});var d=await r.json();if(!d.ok)return setMsg(d.error||'Failed',true);setMsg('Link updated: '+(d.item&&d.item.title?d.item.title:id));await refreshAll();}catch(e){setMsg('Error: '+e.message,true);}}" +
  "function renderItems(items){var wrap=document.getElementById('itemsList');if(!Array.isArray(items)||!items.length){wrap.innerHTML=\"<div class='item-meta'>No items yet.</div>\";return;}wrap.innerHTML=items.map(function(it,i){var id=String(it.id||i);var inputId='aff_'+i;var link=String(it.affiliateUrl||it.url||'');var argId=id.replace(/\\\\/g,'\\\\\\\\').replace(/'/g,\"\\\\'\");return \"<div class='item-row'><div class='item-head'><div class='item-title'>\"+esc(it.title||'Item')+\" — Rs. \"+Number(it.price||0)+\"</div><div class='item-meta'>Category: <strong>\"+esc(it.category||'General')+\"</strong> • Seller: \"+esc(it.sellerName||'Vortex Seller')+\"</div></div><div class='link-edit'><input id='\"+inputId+\"' type='url' value='\"+esc(link)+\"' placeholder='Paste affiliate link (https://...)'/><button class='btn-pri' type='button' onclick=\\\"updateAffiliate('\"+argId+\"','\"+inputId+\"')\\\">Update Link</button></div></div>\";}).join('');}" +
  "async function refreshAll(){try{var res=await Promise.all([fetch('/api/owner/stats?key='+encodeURIComponent(key)),fetch('/api/catalog')]);var st=await res[0].json();var cat=await res[1].json();if(!st.ok){document.getElementById('telemetry').textContent='Error: '+(st.error||'Unauthorized');return;}var list=Array.isArray(cat.items)?cat.items:[];var categories={};for(var i=0;i<list.length;i++){var c=list[i].category||'Uncategorized';categories[c]=(categories[c]||0)+1;}document.getElementById('uniq').textContent=st.uniqueVisitors??0;document.getElementById('hits').textContent=st.totalHits??0;document.getElementById('itemsCount').textContent=list.length;document.getElementById('meta').textContent='Last visit: '+(st.lastVisitAt||'None')+' • Auto-refresh: 10s';renderItems(list);document.getElementById('telemetry').textContent=JSON.stringify({pages:st.pages,byDay:st.byDay,categories:categories},null,2);}catch(e){document.getElementById('telemetry').textContent='Error: '+e.message;}}" +
  "refreshAll();setInterval(refreshAll,10000);" +
  "</script></body></html>";

const newDevRoomRoute = `\napp.get("/dev-room", (req, res) => {\n  const providedKey = String(req.query.key || "");\n  if (providedKey !== OWNER_STATS_KEY) {\n    return res.status(401).type("html").send(${JSON.stringify(lockedHtml)});\n  }\n  res.type("html").send(${JSON.stringify(roomHtml)});\n});\n`;

if (!code.includes("/api/owner/items")) {
  code = code.replace(
    /app\.get\("\/owner-stats"[^]*?\n\}\);\n/,
    (match) => match + ownerSellApi
  );
}

if (code.includes('app.get("/dev-room"')) {
  code = code.replace(
    /app\.get\("\/dev-room"[^]*?\n\}\);\n/,
    newDevRoomRoute
  );
} else {
  code += "\n" + newDevRoomRoute;
}

fs.writeFileSync("server.js", code, "utf8");
console.log("Applied cleanly");
