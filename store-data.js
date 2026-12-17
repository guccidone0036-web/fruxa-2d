window.FRUXA_STORE = {
  unlocked: new Set(JSON.parse(localStorage.getItem("fruxa_unlocked") || "[]")),
  activeItem: null,
  saveUnlock: function (id) {
    this.unlocked.add(id);
    localStorage.setItem("fruxa_unlocked", JSON.stringify(Array.from(this.unlocked)));
  },
  openStore: function () {
    const m = document.getElementById("storeModal");
    if (m) m.style.display = "grid";
    this.renderStore();
  },
  renderStore: function () {
    const body = document.getElementById("storeBody");
    const cfg = window.FRUXA_STORE_DATA;
    if (!body || !cfg) return;
    body.innerHTML = cfg.groups.map((grp, gi) => `
      <div style="background:linear-gradient(180deg,#0f172a,#1e1b4b);border:1.5px solid ${grp.badge};border-radius:14px;padding:8px;margin-bottom:10px;box-shadow:0 0 14px rgba(56,189,248,.2)">
        <div style="text-align:center;margin-bottom:6px">
          <span style="background:linear-gradient(90deg,#7c3aed,#ec4899);color:#fff;font-size:11px;font-weight:800;padding:3px 12px;border-radius:999px;border:1px solid #fde047">✨ ${grp.name} ✨</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">
          ${grp.items.map((it, ii) => {
            const isFree = it.price === 0 || this.unlocked.has(it.id);
            const url = `${cfg.baseUrl}${it.file}`;
            return `
            <div onclick="FRUXA_STORE.handleItem(${gi},${ii})" style="background:#020617;border:1.5px solid ${isFree ? '#34d399' : '#38bdf8'};border-radius:10px;overflow:hidden;cursor:pointer;display:flex;flex-direction:column">
              <div style="width:100%;aspect-ratio:1/1;background:#090d24;position:relative;overflow:hidden">
                <video src="${url}" autoplay loop muted playsinline preload="auto" onloadeddata="this.play()" style="width:100%;height:100%;object-fit:cover"></video>
              </div>
              <div style="padding:4px 2px;text-align:center;background:#0b112e">
                <div style="font-size:10px;font-weight:700;color:#e0f2fe;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${it.label}</div>
                <div style="margin-top:3px;border-radius:6px;padding:2px 0;font-size:10.5px;font-weight:900;background:${isFree ? '#16a34a' : '#facc15'};color:${isFree ? '#fff' : '#090d24'}">
                  ${isFree ? 'FREE ✓' : '₹' + it.price}
                </div>
              </div>
            </div>`;
          }).join("")}
        </div>
      </div>`).join("");
  },
  handleItem: function (gi, ii) {
    const cfg = window.FRUXA_STORE_DATA;
    const grp = cfg.groups[gi];
    const it = grp.items[ii];
    const url = `${cfg.baseUrl}${it.file}`;
    const isFree = it.price === 0 || this.unlocked.has(it.id);

    if (isFree) {
      document.getElementById("storeModal").style.display = "none";
      if (window.FRUXA_NLE) {
        FRUXA_NLE.vidLib.push({ name: `${grp.name.split(" ")[0]} - ${it.label}`, url });
        FRUXA_NLE.renderVidLib();
        FRUXA_NLE.addClip("vid", `${grp.name.split(" ")[0]} - ${it.label}`, FRUXA_NLE.vidLib.length - 1);
      }
      return;
    }

    this.activeItem = { it, grp, url };
    const upiLink = `upi://pay?pa=${encodeURIComponent(cfg.upiId)}&pn=${encodeURIComponent(cfg.payeeName)}&am=${it.price}&cu=INR&tn=${encodeURIComponent(it.id)}`;
    const qrHost = "api." + "qrserver.com";
    document.getElementById("payTitle").textContent = `${grp.name.split(" ")[0]} (${it.label}) • ₹${it.price}`;
    document.getElementById("payQrImg").src = `https://${qrHost}/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(upiLink)}`;
    document.getElementById("payPhonePe").href = upiLink.replace("upi://", "phonepe://");
    document.getElementById("payGPay").href = upiLink.replace("upi://", "tez://upi/");
    document.getElementById("payUpi").href = upiLink;
    document.getElementById("payUtrInp").value = "";
    document.getElementById("payModal").style.display = "grid";
  },
  confirmPayment: function () {
    const utr = (document.getElementById("payUtrInp").value || "").trim();
    if (utr.length < 8) return alert("Kripya sahi 12-digit UTR / Transaction ID dalein!");
    if (!this.activeItem) return;
    const { it, grp, url } = this.activeItem;
    this.saveUnlock(it.id);
    document.getElementById("payModal").style.display = "none";
    document.getElementById("storeModal").style.display = "none";
    this.renderStore();
    if (window.FRUXA_NLE) {
      FRUXA_NLE.vidLib.push({ name: `${grp.name.split(" ")[0]} - ${it.label}`, url });
      FRUXA_NLE.renderVidLib();
      FRUXA_NLE.addClip("vid", `${grp.name.split(" ")[0]} - ${it.label}`, FRUXA_NLE.vidLib.length - 1);
    }
  }
};
