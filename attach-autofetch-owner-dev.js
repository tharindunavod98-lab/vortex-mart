const fs = require("fs");
const path = require("path");

const helperBlock = `
<!-- VORTEX_AUTO_FETCH_LINK_HELPER -->
<script>
(function () {
  if (window.__vortexOwnerAutoFetch) return;
  window.__vortexOwnerAutoFetch = true;

  function setVal(inp, v) {
    if (!inp || v === undefined || v === null || String(v).trim() === "") return;
    inp.value = String(v).trim();
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    inp.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function attach() {
    document.querySelectorAll("input").forEach((inp) => {
      if (inp.dataset.vortexAutoFetchBound) return;
      const meta = ((inp.name || "") + " " + (inp.id || "") + " " + (inp.placeholder || "")).toLowerCase();
      if (!meta.includes("affiliate") && !(meta.includes("link") && !meta.includes("image"))) return;
      inp.dataset.vortexAutoFetchBound = "1";

      const scope = inp.closest("form, .modal, .card, .panel, .drawer, section, div") || document;
      const imgInp = scope.querySelector('input[name*="image" i], input[id*="image" i], input[name*="img" i], input[id*="img" i], input[placeholder*="image" i], input[placeholder*="photo" i]');
      const priceInp = scope.querySelector('input[name*="price" i], input[id*="price" i], input[placeholder*="price" i], input[placeholder*="lkr" i], input[placeholder*="rs" i]');
      const titleInp = scope.querySelector('input[name*="title" i], input[id*="title" i], input[name*="name" i], input[placeholder*="title" i]');

      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Auto Fetch Photo & Price";
      btn.style.cssText = "margin-top:6px;padding:7px 12px;border-radius:8px;border:1px solid #0284c7;background:#0369a1;color:#fff;font-size:12px;font-weight:600;cursor:pointer;";

      const st = document.createElement("div");
      st.style.cssText = "margin-top:4px;font-size:12px;color:#94a3b8;";

      btn.addEventListener("click", async () => {
        const url = String(inp.value || "").trim();
        if (!/^https?:\/\//i.test(url)) {
          st.style.color = "#f87171";
          st.textContent = "මුලින්ම http:// හෝ https:// affiliate link එකක් paste කරන්න.";
          return;
        }
        btn.disabled = true;
        btn.textContent = "Fetching...";
        st.style.color = "#38bdf8";
        st.textContent = "Photo එකයි price එකයි ගනිමින් පවතී...";
        try {
          const r = await fetch("/api/link-preview", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url })
          });
          const data = await r.json();
          const done = [];
          if (data && data.image && imgInp) { setVal(imgInp, data.image); done.push("Photo"); }
          if (data && data.price && priceInp) { setVal(priceInp, data.price); done.push("Price"); }
          if (data && data.title && titleInp && !String(titleInp.value || "").trim()) { setVal(titleInp, data.title); }
          if (done.length) {
            st.style.color = "#4ade80";
            st.textContent = "Auto-filled: " + done.join(" & ") + ".";
          } else {
            st.style.color = "#fbbf24";
            st.textContent = "Auto photo/price ගන්න බැරි වුණා — Image URL/Upload හෝ Price manually දාන්න.";
          }
        } catch (e) {
          st.style.color = "#f87171";
          st.textContent = "Fetch error: " + (e.message || "Try again");
        } finally {
          btn.disabled = false;
          btn.textContent = "Auto Fetch Photo & Price";
        }
      });

      inp.insertAdjacentElement("afterend", btn);
      btn.insertAdjacentElement("afterend", st);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", attach);
  else attach();
  new MutationObserver(attach).observe(document.documentElement, { childList: true, subtree: true });
})();
</script>
`;

for (const fname of ["dev.html", "owner.html"]) {
  const fpath = path.join("public", fname);
  if (!fs.existsSync(fpath)) continue;
  let html = fs.readFileSync(fpath, "utf8");
  if (!html.includes("VORTEX_AUTO_FETCH_LINK_HELPER")) {
    html = html.includes("</body>") ? html.replace("</body>", helperBlock + "\n</body>") : html + helperBlock;
    fs.writeFileSync(fpath, html, "utf8");
    console.log("Added Auto Fetch button to public/" + fname);
  } else {
    console.log("Already in public/" + fname);
  }
}
