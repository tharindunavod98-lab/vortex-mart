const fs = require("fs");

// 1. Inspect /api/seller/register handler in server.js
const srv = fs.readFileSync("server.js", "utf8");
const regIdx = srv.indexOf('"/api/seller/register"');
if (regIdx !== -1) {
  console.log("--- /api/seller/register snippet ---");
  console.log(srv.slice(Math.max(0, regIdx - 120), regIdx + 1400));
}

// 2. Patch seller.html signup & signin to trim email and avoid false email rejection
const p = "public/seller.html";
let h = fs.readFileSync(p, "utf8");

h = h.replace(/<script id="vm-seller-email-guard">[\s\S]*?<\/script>\s*/g, "");

const guardScript = `
<script id="vm-seller-email-guard">
(function () {
  function cleanEmailInput(el) {
    if (!el) return "";
    const cleaned = String(el.value || "").replace(/\s+/g, "").trim().toLowerCase();
    if (el.value !== cleaned) el.value = cleaned;
    return cleaned;
  }

  ["login-email", "reg-email"].forEach(function (id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.setAttribute("type", "text");
    el.setAttribute("inputmode", "email");
    el.setAttribute("autocapitalize", "none");
    el.setAttribute("autocomplete", "email");
    el.addEventListener("input", function () {
      cleanEmailInput(el);
    });
    el.addEventListener("blur", function () {
      cleanEmailInput(el);
    });
  });

  const signupForm = document.getElementById("vm-signup-form");
  if (signupForm) {
    signupForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const emailEl = document.getElementById("reg-email");
      const shopEl = document.getElementById("reg-shop");
      const waEl = document.getElementById("reg-wa");
      const passEl = document.getElementById("reg-password");
      const msgEl = document.getElementById("vm-seller-auth-msg");

      const email = cleanEmailInput(emailEl);
      const shopName = String(shopEl && shopEl.value || "").trim();
      const whatsapp = String(waEl && waEl.value || "").trim();
      const password = String(passEl && passEl.value || "");

      if (!email || !email.includes("@") || !email.includes(".")) {
        if (msgEl) { msgEl.style.color = "#f87171"; msgEl.textContent = "Please enter a valid email address."; }
        return;
      }
      if (!shopName) {
        if (msgEl) { msgEl.style.color = "#f87171"; msgEl.textContent = "Please enter a shop name."; }
        return;
      }
      if (password.length < 4) {
        if (msgEl) { msgEl.style.color = "#f87171"; msgEl.textContent = "Password / PIN must be at least 4 characters."; }
        return;
      }

      if (msgEl) { msgEl.style.color = "#94a3b8"; msgEl.textContent = "Creating account..."; }
      try {
        const res = await fetch("/api/seller/register", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Vortex-Silent": "1" },
          body: JSON.stringify({
            email: email,
            shopName: shopName,
            shop_name: shopName,
            whatsapp: whatsapp,
            password: password,
            pin: password
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.ok === false) {
          if (msgEl) { msgEl.style.color = "#f87171"; msgEl.textContent = data.error || data.message || "Registration failed (" + res.status + ")."; }
          return;
        }
        const token = data.token || data.sellerToken || "";
        const seller = data.seller || data.user || { email: email, shopName: shopName };
        if (token) {
          localStorage.setItem("vm_seller_token", token);
          localStorage.setItem("sellerToken", token);
        }
        localStorage.setItem("vm_seller_profile", JSON.stringify(seller));
        if (msgEl) {
          msgEl.style.color = "#34d399";
          msgEl.textContent = "Account created & signed in as " + (seller.shopName || shopName || email) + "!";
        }
        if (typeof window.loadCabinet === "function") {
          try { window.loadCabinet(); } catch (_) {}
        }
      } catch (err) {
        if (msgEl) { msgEl.style.color = "#f87171"; msgEl.textContent = "Network error: " + (err && err.message || "check connection"); }
      }
    }, true);
  }
})();
</script>
`;

if (h.includes("</body>")) {
  h = h.replace("</body>", `${guardScript}\n</body>`);
} else {
  h += guardScript;
}

fs.writeFileSync(p, h, "utf8");
console.log("Applied email clean & register capture guard");
