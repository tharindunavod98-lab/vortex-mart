
function buildStoreCaption(deal) {
  const priceStr = formatMoney(deal.price, deal.currency);
  const src = deal.sourcePlatform || deal.merchant || "Partner";
  const tier = deal.tierBadge ? " · " + deal.tierBadge : "";
  const note = deal.qualityNote ? "\n✨ " + deal.qualityNote : "";
  const link = window.location.origin + deal.goPath;
  return "🔥 " + deal.title + "\n💰 " + priceStr + " (" + src + tier + ")" + note + "\n👉 Check it out: " + link + "\n#VorexMart #DealsSL";
}

const FALLBACK_IMG =
  "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=600&q=80";

const state = {
  mode: "all",
  category: "all",
  sort: "newest",
  q: "",
  categories: [],
  deals: []
};

const els = {
  searchInput: document.getElementById("searchInput"),
  sortSelect: document.getElementById("sortSelect"),
  categoryNav: document.getElementById("categoryNav"),
  dealsGrid: document.getElementById("dealsGrid"),
  quickModal: document.getElementById("quickModal"),
  quickModalBody: document.getElementById("quickModalBody"),
  countdown: document.getElementById("countdown"),
  toast: document.getElementById("toast"),
  hero: document.getElementById("vortexHero"),
  stage: document.getElementById("vortexStage"),
  galleryToggleBtn: document.getElementById("galleryToggleBtn")
};

let toastTimer;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.style.opacity = "1";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.style.opacity = "0";
  }, 2200);
}

// Interactive 3D tilt on VOREX MART showcase
if (els.hero && els.stage) {
  const handleTilt = (clientX, clientY) => {
    const rect = els.hero.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
    els.stage.style.setProperty("--tilt-y", `${(nx * 10).toFixed(1)}deg`);
    els.stage.style.setProperty("--tilt-x", `${(-ny * 9).toFixed(1)}deg`);
  };
  els.hero.addEventListener("pointermove", (e) => handleTilt(e.clientX, e.clientY));
  els.hero.addEventListener("pointerleave", () => {
    els.stage.style.setProperty("--tilt-y", "-5deg");
    els.stage.style.setProperty("--tilt-x", "6deg");
  });
}

let secondsLeft = 3 * 3600 + 18 * 60 + 40;
setInterval(() => {
  if (secondsLeft > 0) secondsLeft--;
  const h = String(Math.floor(secondsLeft / 3600)).padStart(2, "0");
  const m = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, "0");
  const s = String(secondsLeft % 60).padStart(2, "0");
  if (els.countdown) els.countdown.textContent = `${h}:${m}:${s}`;
}, 1000);

function formatMoney(amount, currency) {
  const num = Number(amount || 0);
  if (currency === "LKR") {
    return `Rs. ${num.toLocaleString("en-LK", { maximumFractionDigits: 0 })}`;
  }
  return `$${num.toFixed(2)}`;
}

async function copyTextSafe(text, toastMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(toastMsg);
  } catch {
    showToast(text);
  }
}

async function fetchDeals() {
  const params = new URLSearchParams({
    mode: state.mode,
    category: state.category,
    sort: state.sort,
    q: state.q
  });
  const res = await fetch(`/api/deals?${params.toString()}`);
  if (!res.ok) return;
  const data = await res.json();
  if (data.storeConfig) {
    document.title = `${data.storeConfig.brandName} — ${data.storeConfig.tagline}`;
    const tagline = document.getElementById("heroTagline");
    const notice = document.getElementById("disclosureBar");
    if (tagline && data.storeConfig.tagline) tagline.textContent = data.storeConfig.tagline;
    if (notice && data.storeConfig.notice) notice.textContent = data.storeConfig.notice;
  }
  state.categories = data.categories || [];
  const rawDeals = data.deals || [];
  state.deals = state.mode === "top_brand"
    ? rawDeals.filter((d) => (d.tierBadge || "").toLowerCase().includes("top brand") || Boolean((d.brandName || "").trim()))
    : rawDeals;
  if (state.q && state.q.trim()) {
    document.title = state.q.trim() + " — VOREX MART";
  } else if (data.storeConfig && data.storeConfig.brandName) {
    document.title = data.storeConfig.brandName + " — " + (data.storeConfig.tagline || "Smart Storefront");
  }
  renderCategories();
  renderDeals();
}

function renderCategories() {
  els.categoryNav.replaceChildren();
  for (const cat of state.categories) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `cat-chip${cat.id === state.category ? " active" : ""}`;
    btn.textContent = cat.label;
    btn.addEventListener("click", () => {
      state.category = cat.id;
      fetchDeals();
    });
    els.categoryNav.appendChild(btn);
  }
}

async function shareDeal(deal) {
  const shareUrl = `${window.location.origin}${deal.goPath}`;
  const shareText = `${deal.title} — ${formatMoney(deal.price, deal.currency)}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: deal.title, text: shareText, url: shareUrl });
      return;
    } catch {
      // Fallback to clipboard copy
    }
  }
  await copyTextSafe(`${shareText}\n${shareUrl}`, "✅ Link copied!");
}

function openQuickView(deal) {
  els.quickModalBody.replaceChildren();

  const head = document.createElement("div");
  head.className = "modal-head";
  const badge = document.createElement("span");
  badge.className = `choice-pill${deal.listingType === "affiliate" ? " affiliate-pill" : ""}`;
  badge.textContent =
    deal.listingType === "affiliate"
      ? `Affiliate · ${deal.merchant || "Partner"}`
      : `Direct Shop · ${deal.merchant || "VOREX MART"}`;

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "icon-close";
  closeBtn.textContent = "✕";
  closeBtn.onclick = () => els.quickModal.close();
  head.append(badge, closeBtn);

  const img = document.createElement("img");
  img.src = deal.image;
  img.alt = deal.title;
  img.onerror = () => {
    img.src = FALLBACK_IMG;
  };
  img.style.cssText =
    "width:100%;height:210px;object-fit:cover;border-radius:12px;margin-bottom:10px;";

  const title = document.createElement("h3");
  title.style.cssText = "margin:0 0 6px;font-size:15.5px;";
  title.textContent = deal.title;

  const meta = document.createElement("p");
  meta.className = "sub-meta";
  meta.textContent = `★ ${deal.rating} · ${deal.orders} · ${deal.shipping}`;

  const priceRow = document.createElement("div");
  priceRow.className = "price-box";
  const now = document.createElement("span");
  now.className = "now-price";
  now.textContent = formatMoney(deal.price, deal.currency);
  const was = document.createElement("span");
  was.className = "was-price";
  was.textContent = formatMoney(deal.compareAt, deal.currency);
  priceRow.append(now, was);

  els.quickModalBody.append(head, img, title, meta, priceRow);

  if (Array.isArray(deal.sizes) && deal.sizes.length) {
    const sizeRow = document.createElement("div");
    sizeRow.style.cssText = "display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;";
    for (const sz of deal.sizes) {
      const sChip = document.createElement("button");
      sChip.type = "button";
      sChip.className = "cat-chip";
      sChip.textContent = sz;
      sChip.onclick = () => {
        sizeRow.querySelectorAll(".cat-chip").forEach((b) => b.classList.remove("active"));
        sChip.classList.add("active");
        showToast(`Selected size: ${sz}`);
      };
      sizeRow.appendChild(sChip);
    }
    els.quickModalBody.appendChild(sizeRow);
  }

  if (deal.coupon) {
    const cBtn = document.createElement("button");
    cBtn.type = "button";
    cBtn.className = "cat-chip active";
    cBtn.style.marginBottom = "10px";
    cBtn.textContent = `🎟️ Copy Coupon: ${deal.coupon}`;
    cBtn.onclick = () => copyTextSafe(deal.coupon, `🎟️ Code ${deal.coupon} copied!`);
    els.quickModalBody.appendChild(cBtn);
  }

  const actions = document.createElement("div");
  actions.style.cssText = "display:flex;gap:8px;";

  const cta = document.createElement("a");
  cta.className = "cta-link";
  cta.style.padding = "11px";
  cta.href = deal.goPath;
  cta.target = "_blank";
  cta.rel = "nofollow sponsored noopener noreferrer";
  cta.textContent = deal.listingType === "affiliate" ? "Open Affiliate Deal →" : "Shop Now →";

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "info-btn";
  copyBtn.style.padding = "0 14px";
  copyBtn.textContent = "🔗 Share";
  copyBtn.onclick = () => shareDeal(deal);

  const capBtn = document.createElement("button");
  capBtn.type = "button";
  capBtn.className = "info-btn";
  capBtn.style.padding = "0 12px";
  capBtn.textContent = "📋 Caption";
  capBtn.onclick = () => copyTextSafe(buildStoreCaption(deal), "📋 Social caption + link copied!");
  actions.append(cta, capBtn, copyBtn);
  els.quickModalBody.append(actions);
  els.quickModal.showModal();
}

function renderDeals() {
  els.dealsGrid.replaceChildren();
  if (!state.deals.length) {
    const empty = document.createElement("p");
    empty.className = "sub-meta";
    empty.textContent = "No items match this filter right now.";
    els.dealsGrid.appendChild(empty);
    return;
  }

  for (const deal of state.deals) {
    const card = document.createElement("article");
    const isTopBrand = (deal.tierBadge || "").toLowerCase().includes("top brand");
    card.className = isTopBrand ? "deal-card top-brand-card" : "deal-card";

    const imgWrap = document.createElement("div");
    imgWrap.className = "img-wrap";

    const img = document.createElement("img");
    img.src = deal.image;
    img.alt = deal.title;
    img.loading = "lazy";
    img.onerror = () => {
      img.src = FALLBACK_IMG;
    };
    img.onclick = () => openQuickView(deal);

    const disc = document.createElement("span");
    disc.className = "discount-badge";
    disc.textContent = deal.discount || (deal.listingType === "affiliate" ? "AFFILIATE" : "SHOP");

    const shareBtn = document.createElement("button");
    shareBtn.type = "button";
    shareBtn.className = "wish-btn";
    shareBtn.title = "Share link";
    shareBtn.textContent = "🔗";
    shareBtn.onclick = () => shareDeal(deal);

    imgWrap.append(img, disc, shareBtn);

    const body = document.createElement("div");
    body.className = "card-body";

    const top = document.createElement("div");
    const pill = document.createElement("span");
    pill.className = `choice-pill${deal.listingType === "affiliate" ? " affiliate-pill" : ""}`;
    const srcName = deal.sourcePlatform || deal.merchant || "Partner";
    const tierTag = deal.tierBadge ? " · " + deal.tierBadge : "";
    pill.textContent =
      deal.listingType === "affiliate"
        ? "Source: " + srcName + tierTag
        : "Direct: " + srcName + tierTag;

    const h2 = document.createElement("h2");
    h2.className = "deal-title";
    h2.textContent = deal.title;

    const meta = document.createElement("div");
    meta.className = "sub-meta";
    meta.textContent = `★ ${deal.rating} · ${deal.orders}`;

    const ship = document.createElement("div");
    ship.className = "ship-tag";
    ship.textContent = deal.coupon
      ? `🎟️ Code: ${deal.coupon}`
      : Array.isArray(deal.sizes) && deal.sizes.length
      ? `👕 Sizes: ${deal.sizes.join(" · ")}`
      : `✓ ${deal.shipping}`;

    top.append(pill, h2, meta, ship);
    if (deal.qualityNote || deal.brandName) {
      const qNote = document.createElement("div");
      qNote.className = "quality-note";
      const bLabel = deal.brandName ? "Brand: " + deal.brandName + " — " : "";
      qNote.textContent = bLabel + (deal.qualityNote || "Transparent source & quality comparison.");
      top.appendChild(qNote);
    }

    const bottom = document.createElement("div");
    const priceBox = document.createElement("div");
    priceBox.className = "price-box";
    const nowPrice = document.createElement("span");
    nowPrice.className = "now-price";
    nowPrice.textContent = formatMoney(deal.price, deal.currency);
    const wasPrice = document.createElement("span");
    wasPrice.className = "was-price";
    wasPrice.textContent = formatMoney(deal.compareAt, deal.currency);
    priceBox.append(nowPrice, wasPrice);

    const btnRow = document.createElement("div");
    btnRow.className = "btn-row";

    const cta = document.createElement("a");
    cta.className = "cta-link";
    cta.href = deal.goPath;
    cta.target = "_blank";
    cta.rel = "nofollow sponsored noopener noreferrer";
    cta.textContent = deal.listingType === "affiliate" ? "Affiliate Deal" : "Get Deal";

    const infoBtn = document.createElement("button");
    infoBtn.type = "button";
    infoBtn.className = "info-btn";
    infoBtn.textContent = "👁️";
    infoBtn.onclick = () => openQuickView(deal);

    btnRow.append(cta, infoBtn);
    bottom.append(priceBox, btnRow);

    body.append(top, bottom);
    card.append(imgWrap, body);
    els.dealsGrid.appendChild(card);
  }

  const cards = [...els.dealsGrid.querySelectorAll(".deal-card")];
  cards.forEach((el, idx) => {
    el.style.setProperty("--stagger-delay", Math.min(idx * 45, 320) + "ms");
  });

  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("ag-visible");
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -20px 0px" }
    );
    cards.forEach((el) => io.observe(el));
    setTimeout(() => {
      cards.forEach((el) => el.classList.add("ag-visible"));
    }, 650);
  } else {
    cards.forEach((el) => el.classList.add("ag-visible"));
  }
}

document.querySelectorAll("#modeNav .cat-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#modeNav .cat-chip").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.mode = btn.dataset.mode;
    fetchDeals();
  });
});

if (els.galleryToggleBtn) {
  els.galleryToggleBtn.addEventListener("click", () => {
    const isGallery = document.body.classList.toggle("gallery-mode");
    els.galleryToggleBtn.classList.toggle("active", isGallery);
    els.galleryToggleBtn.textContent = isGallery ? "📋 Grid View" : "🖼️ Gallery";
  });
}

els.sortSelect.addEventListener("change", (e) => {
  state.sort = e.target.value;
  fetchDeals();
});

els.searchInput.addEventListener("input", (e) => {
  state.q = e.target.value;
  fetchDeals();
});

document.querySelectorAll(".bnav-btn[data-filter]").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".bnav-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.category = btn.dataset.filter;
    fetchDeals();
  });
});

document.getElementById("topBtn").addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
});

fetchDeals();


/* === VOREX MART Global Currency (LKR <-> USD) & Partner Showcase === */
(function initGlobalCommerceTools() {
  const LKR_PER_USD = 295;
  let activeCurrency = localStorage.getItem("VOREX_CURRENCY") || "LKR";

  function applyCurrencyToDom() {
    const btn = document.getElementById("currencyToggleBtn");
    if (btn) btn.textContent = activeCurrency === "USD" ? "🌐 USD" : "🇱🇰 LKR";

    document.querySelectorAll(".price, .compare-price").forEach((el) => {
      const raw = el.textContent.trim();
      if (!el.dataset.lkrOrig) {
        if (raw.startsWith("Rs.")) el.dataset.lkrOrig = raw;
      }
      const orig = el.dataset.lkrOrig;
      if (!orig) return;
      if (activeCurrency === "LKR") {
        el.textContent = orig;
      } else {
        const num = Number(orig.replace(/[^0-9.]/g, ""));
        if (num > 0) {
          const usd = (num / LKR_PER_USD).toFixed(2);
          el.textContent = "$" + usd;
        }
      }
    });
  }

  const grid = document.getElementById("dealsGrid");
  if (grid) {
    }

  document.addEventListener("click", (e) => {
    const cBtn = e.target.closest("#currencyToggleBtn");
    if (cBtn) {
      activeCurrency = activeCurrency === "LKR" ? "USD" : "LKR";
      localStorage.setItem("VOREX_CURRENCY", activeCurrency);
      applyCurrencyToDom();
      const toast = document.getElementById("toast");
      if (toast) {
        toast.textContent = activeCurrency === "USD"
          ? "Showing global USD estimates (~295 LKR = $1)"
          : "Showing Sri Lankan Rupees (LKR)";
        toast.classList.add("show");
        setTimeout(() => toast.classList.remove("show"), 2200);
      }
    }

    const pBtn = e.target.closest("#partnerBtn");
    if (pBtn) {
      const modal = document.getElementById("quickModal");
      const body = document.getElementById("quickModalBody");
      if (modal && body) {
        body.innerHTML = `
          <div style="padding:6px 2px;">
            <div style="font-size:11px;letter-spacing:1.2px;color:#38bdf8;font-weight:700;text-transform:uppercase;">VOREX MART · GLOBAL DISCOVERY &amp; PARTNER DESK</div>
            <h3 style="margin:6px 0 8px;font-size:18px;color:#f8fafc;">Curated Showroom for Brands &amp; Affiliate Partners</h3>
            <p style="font-size:13px;color:#cbd5e1;line-height:1.55;margin-bottom:10px;">
              VOREX MART connects high-intent local (Sri Lanka) and international shoppers with verified Daraz, AliExpress, and direct brand storefronts through transparent quality-vs-price curation.
            </p>
            <div style="display:grid;gap:8px;margin:10px 0 14px;font-size:12.5px;color:#e2e8f0;">
              <div style="background:rgba(15,23,42,0.8);border:1px solid rgba(56,189,248,0.28);padding:10px 12px;border-radius:12px;">
                <strong>✓ Multi-Region Ready:</strong> Instant LKR / USD price view, mobile-first 3D storefront, and SEO-indexed product catalog.
              </div>
              <div style="background:rgba(15,23,42,0.8);border:1px solid rgba(251,191,36,0.3);padding:10px 12px;border-radius:12px;">
                <strong>✓ Brand-Safe Redirects:</strong> Strict HTTPS allowlist, transparent affiliate disclosure, and zero spam links.
              </div>
              <div style="background:rgba(15,23,42,0.8);border:1px solid rgba(34,197,94,0.3);padding:10px 12px;border-radius:12px;">
                <strong>✓ Showroom Placements:</strong> Top Brand gold spotlight badges, flash deal drops, and social reel distribution.
              </div>
            </div>
            <a href="/owner" style="display:inline-block;padding:9px 14px;border-radius:10px;background:linear-gradient(135deg,#06b6d4,#3b82f6);color:#fff;font-weight:600;font-size:13px;text-decoration:none;">Open Merchandising Desk →</a>
          </div>
        `;
        modal.classList.remove("hidden");
        modal.setAttribute("aria-hidden", "false");
      }
    }
  });

  setTimeout(applyCurrencyToDom, 250);
})();


/* === VOREX_WEB_TOOL_V2: Live Result Counter & Seller Showroom Pitch Helper === */
(function initStorefrontWebTool() {
  const grid = document.getElementById("dealsGrid");
  if (!grid) return;

  const counterBar = document.createElement("div");
  counterBar.id = "vortexResultBar";
  counterBar.className = "vortex-result-bar";
  grid.parentNode.insertBefore(counterBar, grid);

  function updateResultCount() {
    const cards = Array.from(grid.querySelectorAll(".deal-card, .card, article"));
    const visibleCount = cards.filter((el) => {
      const style = window.getComputedStyle(el);
      return style.display !== "none" && style.visibility !== "hidden" && el.offsetParent !== null;
    }).length;
    const totalCount = cards.length;
    const label = totalCount > 0
      ? `⚡ Showing ${visibleCount} of ${totalCount} curated VOREX MART items`
      : "⚡ VOREX MART Curated Discovery Engine";
    counterBar.innerHTML = `
      <span>${label}</span>
      <button type="button" id="resetCatalogFiltersBtn" class="vortex-mini-btn">Reset View</button>
    `;
  }

  setTimeout(updateResultCount, 300);

  document.addEventListener("click", (e) => {
    if (e.target.closest("#resetCatalogFiltersBtn")) {
      const search = document.getElementById("searchInput");
      if (search && search.value) {
        search.value = "";
        search.dispatchEvent(new Event("input", { bubbles: true }));
      }
      const allChip = document.querySelector('[data-category="all"], .cat-btn[data-cat="all"]');
      if (allChip) allChip.click();
      setTimeout(updateResultCount, 120);
    }

    if (e.target.closest("#partnerBtn")) {
      setTimeout(() => {
        const body = document.getElementById("quickModalBody");
        if (!body || body.dataset.pitchReady) return;
        body.dataset.pitchReady = "1";
        const box = document.createElement("div");
        box.style.marginTop = "12px";
        box.style.paddingTop = "12px";
        box.style.borderTop = "1px solid rgba(148,163,184,0.2)";
        box.innerHTML = `
          <div style="font-size:12px;font-weight:700;color:#fbbf24;margin-bottom:6px;">Quick Seller / Brand Listing Pitch</div>
          <input id="pitchBrand" placeholder="Brand / Store Name" style="width:100%;margin-bottom:6px;padding:7px 9px;border-radius:8px;border:1px solid rgba(148,163,184,0.3);background:#0f172a;color:#f8fafc;font-size:12px;" />
          <input id="pitchItem" placeholder="Product Name & Price (e.g. Chrono Watch - Rs. 4,500)" style="width:100%;margin-bottom:8px;padding:7px 9px;border-radius:8px;border:1px solid rgba(148,163,184,0.3);background:#0f172a;color:#f8fafc;font-size:12px;" />
          <button type="button" id="copySellerPitchBtn" style="padding:7px 12px;border-radius:8px;border:none;background:#f59e0b;color:#090d16;font-weight:700;font-size:12px;cursor:pointer;">Copy Showroom Request</button>
        `;
        body.appendChild(box);
      }, 60);
    }

    if (e.target.closest("#copySellerPitchBtn")) {
      const brand = (document.getElementById("pitchBrand")?.value || "My Brand").trim();
      const item = (document.getElementById("pitchItem")?.value || "Featured Product").trim();
      const msg = `Hello VOREX MART, I would like to showcase "${item}" under "${brand}" in the VOREX MART storefront.`;
      navigator.clipboard?.writeText(msg).catch(() => {});
      const toast = document.getElementById("toast");
      if (toast) {
        toast.textContent = "Seller showroom request copied to clipboard!";
        toast.classList.add("show");
        setTimeout(() => toast.classList.remove("show"), 2200);
      }
    }
  });
})();


/* === VOREX_QUICK_SHARE_V3: One-Tap Deal Link & Summary Share Tool === */
(function initQuickShareTool() {
  const grid = document.getElementById("dealsGrid");
  if (!grid) return;

  function showShareToast(msg) {
    const toast = document.getElementById("toast");
    if (toast) {
      toast.textContent = msg;
      toast.classList.add("show");
      setTimeout(() => toast.classList.remove("show"), 2300);
    }
  }

  function enhanceCardsWithShare() {
    const cards = grid.querySelectorAll(".deal-card, .card, article");
    cards.forEach((card) => {
      if (card.dataset.shareReady) return;
      card.dataset.shareReady = "1";

      const titleEl = card.querySelector("h2, h3, .deal-title, .title");
      const priceEl = card.querySelector(".price");
      const linkEl = card.querySelector("a[href]");

      const title = (titleEl?.textContent || "VOREX MART Pick").trim();
      const price = (priceEl?.textContent || "").trim();
      const href = linkEl?.getAttribute("href") || "/";
      const fullUrl = new URL(href, window.location.origin).href;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "vortex-share-btn";
      btn.textContent = "🔗 Share";
      btn.title = "Copy deal link & summary";
      btn.dataset.shareText = price
        ? `${title} (${price}) — ${fullUrl}`
        : `${title} — ${fullUrl}`;
      btn.dataset.shareUrl = fullUrl;
      btn.dataset.shareTitle = title;

      const actionHost = card.querySelector(".card-actions, .actions, .deal-footer") || card;
      actionHost.appendChild(btn);
    });
  }

  setTimeout(enhanceCardsWithShare, 320);

  document.addEventListener("click", async (e) => {
    const shareBtn = e.target.closest(".vortex-share-btn");
    if (!shareBtn) return;
    e.preventDefault();
    e.stopPropagation();

    const text = shareBtn.dataset.shareText || window.location.href;
    const url = shareBtn.dataset.shareUrl || window.location.href;
    const title = shareBtn.dataset.shareTitle || "VOREX MART";

    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        showShareToast("Shared deal!");
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    showShareToast("Deal link & summary copied!");
  });
})();


/* === VOREX_BUDGET_FILTER_V4: One-Tap Price Tier Filter Chips === */
(function initBudgetQuickFilter() {
  const grid = document.getElementById("dealsGrid");
  if (!grid) return;

  let activeTier = "all";

  function parseCardPrice(card) {
    const priceEl = card.querySelector(".price");
    if (!priceEl) return null;
    const raw = (priceEl.dataset.lkrOrig || priceEl.textContent || "").replace(/[^0-9.]/g, "");
    const val = Number(raw);
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  function applyBudgetFilter() {
    const cards = grid.querySelectorAll(".deal-card, .card, article");
    cards.forEach((card) => {
      if (card.dataset.hiddenBySearch === "1" || card.dataset.hiddenByCat === "1") return;
      const price = parseCardPrice(card);
      let show = true;
      if (activeTier === "under2k") {
        show = price !== null && price < 2000;
      } else if (activeTier === "2kplus") {
        show = price !== null && price >= 2000;
      }
      card.style.display = show ? "" : "none";
    });
  }

  function ensureBudgetChips() {
    const bar = document.getElementById("vortexResultBar");
    if (!bar || document.getElementById("vortexBudgetChips")) return;

    const wrap = document.createElement("div");
    wrap.id = "vortexBudgetChips";
    wrap.className = "vortex-budget-chips";
    wrap.innerHTML = `
      <button type="button" class="vortex-chip ${activeTier === "all" ? "active" : ""}" data-tier="all">All Prices</button>
      <button type="button" class="vortex-chip ${activeTier === "under2k" ? "active" : ""}" data-tier="under2k">Under Rs. 2,000</button>
      <button type="button" class="vortex-chip ${activeTier === "2kplus" ? "active" : ""}" data-tier="2kplus">Rs. 2,000+</button>
    `;
    bar.insertAdjacentElement("afterend", wrap);
  }

  setTimeout(() => {
    ensureBudgetChips();
    applyBudgetFilter();
  }, 350);

  document.addEventListener("click", (e) => {
    const chip = e.target.closest(".vortex-chip[data-tier]");
    if (chip) {
      activeTier = chip.dataset.tier || "all";
      document.querySelectorAll(".vortex-chip[data-tier]").forEach((el) => {
        el.classList.toggle("active", el.dataset.tier === activeTier);
      });
      applyBudgetFilter();
      setTimeout(() => {
        const resetBtn = document.getElementById("resetCatalogFiltersBtn");
        if (resetBtn && activeTier === "all") resetBtn.click();
      }, 20);
    }

    if (e.target.closest("#resetCatalogFiltersBtn")) {
      activeTier = "all";
      document.querySelectorAll(".vortex-chip[data-tier]").forEach((el) => {
        el.classList.toggle("active", el.dataset.tier === "all");
      });
      setTimeout(applyBudgetFilter, 60);
    }
  });
})();


/* === VOREX_SAFE_SYNC_V5: Loop-Free Debounced UI Sync === */
(function initSafeUiSync() {
  let syncing = false;
  let timer = null;

  function runOnce() {
    if (syncing) return;
    syncing = true;
    try {
      const grid = document.getElementById("dealsGrid");
      if (!grid) return;

      // 1. Ensure budget chips exist once
      const bar = document.getElementById("vortexResultBar");
      if (bar && !document.getElementById("vortexBudgetChips")) {
        const wrap = document.createElement("div");
        wrap.id = "vortexBudgetChips";
        wrap.className = "vortex-budget-chips";
        wrap.innerHTML = `
          <button type="button" class="vortex-chip active" data-tier="all">All Prices</button>
          <button type="button" class="vortex-chip" data-tier="under2k">Under Rs. 2,000</button>
          <button type="button" class="vortex-chip" data-tier="2kplus">Rs. 2,000+</button>
        `;
        bar.insertAdjacentElement("afterend", wrap);
      }

      // 2. Ensure share button on cards once
      const cards = grid.querySelectorAll(".deal-card, .card, article");
      cards.forEach((card) => {
        if (card.dataset.shareReady === "1") return;
        card.dataset.shareReady = "1";

        const titleEl = card.querySelector("h2, h3, .deal-title, .title");
        const priceEl = card.querySelector(".price");
        const linkEl = card.querySelector("a[href]");

        const title = (titleEl?.textContent || "VOREX MART Pick").trim();
        const price = (priceEl?.textContent || "").trim();
        const href = linkEl?.getAttribute("href") || "/";
        const fullUrl = new URL(href, window.location.origin).href;

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "vortex-share-btn";
        btn.textContent = "🔗 Share";
        btn.title = "Copy deal link & summary";
        btn.dataset.shareText = price ? `${title} (${price}) — ${fullUrl}` : `${title} — ${fullUrl}`;
        btn.dataset.shareUrl = fullUrl;
        btn.dataset.shareTitle = title;

        const host = card.querySelector(".card-actions, .actions, .deal-footer") || card;
        host.appendChild(btn);
      });

      // 3. Update visible count text cleanly
      const countText = document.getElementById("vortexResultCount");
      if (countText) {
        const visibleCount = Array.from(cards).filter((c) => c.style.display !== "none").length;
        countText.textContent = `Showing ${visibleCount} of ${cards.length} picks`;
      }
    } finally {
      setTimeout(() => { syncing = false; }, 120);
    }
  }

  function scheduleSync(delay = 180) {
    clearTimeout(timer);
    timer = setTimeout(runOnce, delay);
  }

  window.addEventListener("DOMContentLoaded", () => scheduleSync(200));
  document.addEventListener("click", (e) => {
    if (e.target.closest(".vortex-chip[data-tier], .cat-btn, #resetCatalogFiltersBtn")) {
      scheduleSync(120);
    }
  });
  // Bounded periodic check (every 1.5s, light & loop-free)
  setInterval(runOnce, 1500);
})();
