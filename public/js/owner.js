
function buildSocialCaption(item) {
  const priceStr = item.currency === "LKR"
    ? "Rs. " + Number(item.price || 0).toLocaleString("en-LK", { maximumFractionDigits: 0 })
    : "$" + Number(item.price || 0).toFixed(2);
  const src = item.sourcePlatform || item.merchant || "Verified Partner";
  const tier = item.tierBadge ? " (" + item.tierBadge + ")" : "";
  const brandLine = item.brandName ? "🏷️ Brand: " + item.brandName + "\n" : "";
  const noteLine = item.qualityNote ? "✨ " + item.qualityNote + "\n" : "";
  const link = window.location.origin + "/go/" + encodeURIComponent(item.id);
  return (
    "🔥 " + item.title + tier + "\n" +
    "💰 Price: " + priceStr + " | Source: " + src + "\n" +
    brandLine +
    noteLine +
    "👉 Grab this deal on VOREX MART: " + link + "\n\n" +
    "#VorexMart #SriLankaDeals #DarazLK #AliExpressFinds #BestDeals #OnlineShoppingSL"
  );
}

const TOKEN_KEY = "vortex_mart_auth_token";
const ROLE_KEY = "vortex_mart_auth_role";

const els = {
  authCard: document.getElementById("authCard"),
  deskPanel: document.getElementById("deskPanel"),
  loginForm: document.getElementById("loginForm"),
  pinInput: document.getElementById("pinInput"),
  authMsg: document.getElementById("authMsg"),
  logoutBtn: document.getElementById("logoutBtn"),
  roleBadge: document.getElementById("roleBadge"),
  formHeading: document.getElementById("formHeading"),
  itemForm: document.getElementById("itemForm"),
  editId: document.getElementById("editId"),
  titleInput: document.getElementById("titleInput"),
  listingTypeInput: document.getElementById("listingTypeInput"),
  categoryInput: document.getElementById("categoryInput"),
  merchantInput: document.getElementById("merchantInput"),
  priceInput: document.getElementById("priceInput"),
  compareAtInput: document.getElementById("compareAtInput"),
  currencyInput: document.getElementById("currencyInput"),
  discountInput: document.getElementById("discountInput"),
  sizesInput: document.getElementById("sizesInput"),
  couponInput: document.getElementById("couponInput"),
  shippingInput: document.getElementById("shippingInput"),
  ordersInput: document.getElementById("ordersInput"),
  imageInput: document.getElementById("imageInput"),
  affiliateUrlInput: document.getElementById("affiliateUrlInput"),
  flashInput: document.getElementById("flashInput"),
  brandNameInput: document.getElementById("brandNameInput"),
  tierBadgeInput: document.getElementById("tierBadgeInput"),
  qualityNoteInput: document.getElementById("qualityNoteInput"),
  autoFillLinkBtn: document.getElementById("autoFillLinkBtn"),
  importStatus: document.getElementById("importStatus"),
  submitBtn: document.getElementById("submitBtn"),
  cancelEditBtn: document.getElementById("cancelEditBtn"),
  formMsg: document.getElementById("formMsg"),
  catalogList: document.getElementById("catalogList")
};

let currentItems = [];

function getToken() {
  return sessionStorage.getItem(TOKEN_KEY) || "";
}

function setSession(token, role) {
  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem(ROLE_KEY, role);
}

function clearSession() {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(ROLE_KEY);
}

function syncAuthUI() {
  const token = getToken();
  const role = sessionStorage.getItem(ROLE_KEY) || "";
  const authed = Boolean(token);
  els.authCard.style.display = authed ? "none" : "block";
  els.deskPanel.style.display = authed ? "block" : "none";
  els.logoutBtn.style.display = authed ? "inline-block" : "none";
  if (authed) {
    els.roleBadge.textContent =
      role === "developer" ? "🛠️ Developer Access" : "👤 Authorized Staff";
    loadCatalog();
  }
}

function resetForm() {
  els.editId.value = "";
  els.itemForm.reset();
  els.formHeading.textContent = "➕ Add Store / Affiliate Item";
  els.submitBtn.textContent = "Save Item";
  els.cancelEditBtn.style.display = "none";
}

function startEdit(item) {
  els.editId.value = item.id;
  els.titleInput.value = item.title || "";
  els.listingTypeInput.value = item.listingType || "affiliate";
  els.categoryInput.value = item.category || "apparel";
  els.merchantInput.value = item.merchant || "";
  els.priceInput.value = item.price ?? "";
  els.compareAtInput.value = item.compareAt ?? "";
  els.currencyInput.value = item.currency || "USD";
  els.discountInput.value = item.discount || "";
  els.sizesInput.value = Array.isArray(item.sizes) ? item.sizes.join(", ") : "";
  els.couponInput.value = item.coupon || "";
  els.shippingInput.value = item.shipping || "";
  els.ordersInput.value = item.orders || "";
  els.imageInput.value = item.image || "";
  els.affiliateUrlInput.value = item.affiliateUrl || "";
  els.flashInput.checked = Boolean(item.flash);
  if (els.brandNameInput) els.brandNameInput.value = item.brandName || "";
  if (els.tierBadgeInput) els.tierBadgeInput.value = item.tierBadge || "Top Brand Pick";
  if (els.qualityNoteInput) els.qualityNoteInput.value = item.qualityNote || "";
  els.formHeading.textContent = `✏️ Edit Item (${item.id})`;
  els.submitBtn.textContent = "Update Item";
  els.cancelEditBtn.style.display = "inline-block";
  els.formMsg.textContent = "";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function loadCatalog() {
  const res = await fetch("/api/deals");
  if (!res.ok) return;
  const data = await res.json();
  currentItems = data.deals || [];
  renderCatalogList();
}

function renderCatalogList() {
  els.catalogList.replaceChildren();
  if (!currentItems.length) {
    const p = document.createElement("p");
    p.className = "sub-meta";
    p.textContent = "No items in catalog yet.";
    els.catalogList.appendChild(p);
    return;
  }

  for (const item of currentItems) {
    const row = document.createElement("div");
    row.className = "item-row";

    const info = document.createElement("div");
    const title = document.createElement("div");
    title.style.fontWeight = "800";
    title.style.fontSize = "13.5px";
    title.textContent = item.title;

    const meta = document.createElement("div");
    meta.className = "sub-meta";
    meta.textContent = `[${item.listingType}] ${item.category} · ${item.currency} ${item.price} · 🔗 ${Number(
      item.clicks || 0
    )} clicks`;

    info.append(title, meta);

    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.gap = "6px";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn-secondary";
    editBtn.textContent = "Edit";
    editBtn.onclick = () => startEdit(item);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-secondary";
    delBtn.style.color = "#b91c1c";
    delBtn.textContent = "Delete";
    delBtn.onclick = () => deleteItem(item.id);

    const capBtn = document.createElement("button");
    capBtn.type = "button";
    capBtn.className = "btn-secondary";
    capBtn.textContent = "📋 Caption";
    capBtn.onclick = async () => {
      const txt = buildSocialCaption(item);
      try {
        await navigator.clipboard.writeText(txt);
        els.formMsg.style.color = "#047857";
        els.formMsg.textContent = "📋 TikTok/FB/WhatsApp caption + link copied for: " + item.title;
      } catch {
        els.formMsg.style.color = "#047857";
        els.formMsg.textContent = txt;
      }
    };
    actions.append(capBtn, editBtn, delBtn);
    row.append(info, actions);
    els.catalogList.appendChild(row);
  }
}

async function deleteItem(id) {
  els.formMsg.textContent = "";
  const res = await fetch(`/api/deals/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${getToken()}` }
  });
  const data = await res.json();
  if (!res.ok) {
    els.formMsg.style.color = "#b91c1c";
    els.formMsg.textContent = data.error || "Delete failed.";
    if (res.status === 401) {
      clearSession();
      syncAuthUI();
    }
    return;
  }
  els.formMsg.style.color = "#047857";
  els.formMsg.textContent = "Deleted item.";
  loadCatalog();
}

els.loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  els.authMsg.textContent = "";
  const pin = els.pinInput.value.trim();
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin })
  });
  const data = await res.json();
  if (!res.ok || !data.token) {
    els.authMsg.textContent = data.error || "Invalid PIN.";
    return;
  }
  setSession(data.token, data.role);
  els.pinInput.value = "";
  syncAuthUI();
});

els.logoutBtn.addEventListener("click", () => {
  clearSession();
  resetForm();
  syncAuthUI();
});

els.cancelEditBtn.addEventListener("click", resetForm);

els.itemForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  els.formMsg.textContent = "";

  const payload = {
    title: els.titleInput.value.trim(),
    listingType: els.listingTypeInput.value,
    category: els.categoryInput.value,
    merchant: els.merchantInput.value.trim(),
    price: Number(els.priceInput.value),
    compareAt: Number(els.compareAtInput.value || els.priceInput.value || 0),
    currency: els.currencyInput.value,
    discount: els.discountInput.value.trim(),
    sizes: els.sizesInput.value.trim(),
    coupon: els.couponInput.value.trim(),
    shipping: els.shippingInput.value.trim(),
    orders: els.ordersInput.value.trim(),
    image: els.imageInput.value.trim(),
    affiliateUrl: els.affiliateUrlInput.value.trim(),
    flash: els.flashInput.checked,
    brandName: els.brandNameInput ? els.brandNameInput.value.trim() : "",
    sourcePlatform: els.merchantInput.value.trim(),
    tierBadge: els.tierBadgeInput ? els.tierBadgeInput.value : "Top Brand Pick",
    qualityNote: els.qualityNoteInput ? els.qualityNoteInput.value.trim() : ""
  };

  const editingId = els.editId.value.trim();
  const url = editingId ? `/api/deals/${encodeURIComponent(editingId)}` : "/api/deals";
  const method = editingId ? "PUT" : "POST";

  const res = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getToken()}`
    },
    body: JSON.stringify(payload)
  });

  const data = await res.json();
  if (!res.ok) {
    els.formMsg.style.color = "#b91c1c";
    els.formMsg.textContent = data.error || "Could not save item.";
    if (res.status === 401) {
      clearSession();
      syncAuthUI();
    }
    return;
  }

  els.formMsg.style.color = "#047857";
  els.formMsg.textContent = editingId ? "Updated item!" : "Added new item!";
  resetForm();
  loadCatalog();
});

syncAuthUI();


if (els.autoFillLinkBtn) {
  els.autoFillLinkBtn.addEventListener("click", async () => {
    const url = (els.affiliateUrlInput && els.affiliateUrlInput.value || "").trim();
    if (!url) {
      if (els.importStatus) {
        els.importStatus.style.color = "#b91c1c";
        els.importStatus.textContent = "Paste a Daraz or AliExpress URL first.";
      }
      return;
    }
    els.autoFillLinkBtn.disabled = true;
    els.autoFillLinkBtn.textContent = "⏳ Fetching...";
    if (els.importStatus) {
      els.importStatus.style.color = "#047857";
      els.importStatus.textContent = "Reading product details from link...";
    }
    try {
      const res = await fetch("/api/import-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url })
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        if (data.title && !els.titleInput.value.trim()) els.titleInput.value = data.title;
        if (data.merchant) els.merchantInput.value = data.merchant;
        els.currencyInput.value = "LKR";
        if (data.price) {
          els.priceInput.value = data.price;
          els.priceInput.dispatchEvent(new Event("input", { bubbles: true }));
          els.priceInput.dispatchEvent(new Event("change", { bubbles: true }));
        }
        if (data.category) els.categoryInput.value = data.category;
        if (data.image) {
          els.imageInput.value = data.image;
          els.imageInput.dispatchEvent(new Event("input", { bubbles: true }));
          els.imageInput.dispatchEvent(new Event("change", { bubbles: true }));
        }
        if (data.title && (!els.titleInput.value.trim() || els.titleInput.value.trim().length <= 2)) {
          els.titleInput.value = data.title;
        }
        if (els.importStatus) {
          els.importStatus.style.color = "#047857";
          els.importStatus.textContent = "Auto-filled from " + (data.merchant || "link") + ". Review price & save!";
        }
      } else if (els.importStatus) {
        els.importStatus.style.color = "#b91c1c";
        els.importStatus.textContent = data.error || "Could not auto-read link; fill manually.";
      }
    } catch {
      if (els.importStatus) {
        els.importStatus.style.color = "#b91c1c";
        els.importStatus.textContent = "Network error while fetching link.";
      }
    } finally {
      els.autoFillLinkBtn.disabled = false;
      els.autoFillLinkBtn.textContent = "⚡ Auto-Fill from Link";
    }
  });
}
