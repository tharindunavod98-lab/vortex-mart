const fs = require("fs");
const p = "public/seller.html";
let h = fs.readFileSync(p, "utf8");

// Remove any previous injected auth block
h = h.replace(/<div id="vm-seller-auth-box"[\s\S]*?<\/script>\s*/g, "");

const authBlock = `
<div id="vm-seller-auth-box" style="margin:12px 0;padding:14px;border-radius:14px;background:rgba(15,23,42,0.92);border:1px solid rgba(56,189,248,0.28);color:#f8fafc;">
  <div id="vm-seller-auth-status" style="font-size:12px;color:#94a3b8;margin-bottom:10px;">Select Seller Sign In or Create Seller Account to enter your cabinet.</div>

  <form id="vm-signin-form" style="display:flex;flex-direction:column;gap:8px;">
    <input id="login-email" type="email" required placeholder="Seller Email (e.g. seller@example.com)" style="padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#0b1220;color:#fff;font-size:14px;" />
    <input id="login-password" type="password" required placeholder="Password / PIN" style="padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#0b1220;color:#fff;font-size:14px;" />
    <button type="submit" style="padding:11px 14px;border-radius:10px;border:0;background:#10b981;color:#04130d;font-weight:700;font-size:14px;cursor:pointer;">Sign In to Seller Center</button>
  </form>

  <form id="vm-signup-form" style="display:none;flex-direction:column;gap:8px;">
    <input id="reg-email" type="email" required placeholder="Seller Email (e.g. seller@example.com)" style="padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#0b1220;color:#fff;font-size:14px;" />
    <input id="reg-shop" type="text" required placeholder="Shop Name (e.g. Navod Collection)" style="padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#0b1220;color:#fff;font-size:14px;" />
    <input id="reg-wa" type="text" placeholder="WhatsApp (e.g. 94771234567)" style="padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#0b1220;color:#fff;font-size:14px;" />
    <input id="reg-password" type="password" minlength="4" required placeholder="Create Password / PIN (min 4 chars)" style="padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#0b1220;color:#fff;font-size:14px;" />
    <button type="submit" style="padding:11px 14px;border-radius:10px;border:0;background:#38bdf8;color:#04131c;font-weight:700;font-size:14px;cursor:pointer;">Register &amp; Open Cabinet</button>
  </form>

  <div id="vm-seller-auth-msg" style="margin-top:8px;font-size:12.5px;min-height:18px;color:#fbbf24;"></div>
</div>

<script>
(function () {
  const box = document.getElementById("vm-seller-auth-box");
  const signinForm = document.getElementById("vm-signin-form");
  const signupForm = document.getElementById("vm-signup-form");
  const tabSignin = document.getElementById("tab-signin");
  const tabSignup = document.getElementById("tab-signup");
  const logoutBtn = document.getElementById("sc-logout");
  const statusEl = document.getElementById("vm-seller-auth-status");
  const msgEl = document.getElementById("vm-seller-auth-msg");

  if (!box || !signinForm || !signupForm) return;

  function showMode(mode) {
    box.style.display = "block";
    if (mode === "signup") {
      signinForm.style.display = "none";
      signupForm.style.display = "flex";
      if (tabSignup) tabSignup.classList.add("active");
      if (tabSignin) tabSignin.classList.remove("active");
      if (statusEl) statusEl.textContent = "Create a new Seller Account to sync products to Vortex Mart.";
    } else {
      signupForm.style.display = "none";
      signinForm.style.display = "flex";
      if (tabSignin) tabSignin.classList.add("active");
      if (tabSignup) tabSignup.classList.remove("active");
      if (statusEl) statusEl.textContent = "Sign in with your Seller Email & Password / PIN.";
    }
    if (msgEl) msgEl.textContent = "";
  }

  function applyLoggedInUI(data) {
    const token = data.token || data.sellerToken || "";
    const seller = data.seller || data.user || {};
    if (token) {
      localStorage.setItem("vm_seller_token", token);
      localStorage.setItem("sellerToken", token);
    }
    if (seller && (seller.email || seller.shopName)) {
      localStorage.setItem("vm_seller_profile", JSON.stringify(seller));
    }
    if (msgEl) {
      msgEl.style.color = "#34d399";
      msgEl.textContent = "Signed in as " + (seller.shopName || seller.email || "Seller") + "!";
    }
    if (logoutBtn) logoutBtn.style.display = "";
    if (typeof window.loadCabinet === "function") {
      try { window.loadCabinet(); } catch (_) {}
    }
  }

  if (tabSignin) {
    tabSignin.addEventListener("click", function (e) {
      e.preventDefault();
      showMode("signin");
      const el = document.getElementById("login-email");
      if (el) el.focus();
    });
  }

  if (tabSignup) {
    tabSignup.addEventListener("click", function (e) {
      e.preventDefault();
      showMode("signup");
      const el = document.getElementById("reg-email");
      if (el) el.focus();
    });
  }

  signinForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    const email = (document.getElementById("login-email")?.value || "").trim();
    const password = document.getElementById("login-password")?.value || "";
    if (msgEl) { msgEl.style.color = "#94a3b8"; msgEl.textContent = "Signing in..."; }
    try {
      const res = await fetch("/api/seller/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Vortex-Silent": "1" },
        body: JSON.stringify({ email: email, password: password, pin: password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        if (msgEl) { msgEl.style.color = "#f87171"; msgEl.textContent = data.error || "Invalid email or password."; }
        return;
      }
      applyLoggedInUI(data);
    } catch (err) {
      if (msgEl) { msgEl.style.color = "#f87171"; msgEl.textContent = "Network error while signing in."; }
    }
  });

  signupForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    const email = (document.getElementById("reg-email")?.value || "").trim();
    const shopName = (document.getElementById("reg-shop")?.value || "").trim();
    const whatsapp = (document.getElementById("reg-wa")?.value || "").trim();
    const password = document.getElementById("reg-password")?.value || "";
    if (msgEl) { msgEl.style.color = "#94a3b8"; msgEl.textContent = "Creating account..."; }
    try {
      const res = await fetch("/api/seller/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Vortex-Silent": "1" },
        body: JSON.stringify({ email: email, shopName: shopName, shop_name: shopName, whatsapp: whatsapp, password: password, pin: password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        if (msgEl) { msgEl.style.color = "#f87171"; msgEl.textContent = data.error || "Could not create account."; }
        return;
      }
      applyLoggedInUI(data);
    } catch (err) {
      if (msgEl) { msgEl.style.color = "#f87171"; msgEl.textContent = "Network error while registering."; }
    }
  });

  if (logoutBtn) {
    logoutBtn.addEventListener("click", function () {
      localStorage.removeItem("vm_seller_token");
      localStorage.removeItem("sellerToken");
      localStorage.removeItem("vm_seller_profile");
      showMode("signin");
    });
  }

  showMode("signin");
})();
</script>
`;

if (h.includes('id="tab-signup"')) {
  h = h.replace(/(<button[^>]*id="tab-signup"[^>]*>[\s\S]*?<\/button>)/, `$1\n${authBlock}`);
} else if (h.includes("</body>")) {
  h = h.replace("</body>", `${authBlock}\n</body>`);
} else {
  h += authBlock;
}

fs.writeFileSync(p, h, "utf8");
console.log("Added Seller Sign In & Register forms to public/seller.html");
