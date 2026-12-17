window.FRUXA_STORE = {
  unlocked: new Set(JSON.parse(localStorage.getItem("fruxa_unlocked") || "[]")),
  thumbCache: {},
  thumbQueue: [],
  thumbBusy: false,
  activeItem: null,
  saveUnlock: function (id) {
    this.unlocked.add(id);
    localStorage.setItem("fruxa_unlocked", JSON.stringify(Array.from(this.unlocked)));
  },
  ensureModal: function () {
    let m = document.getElementById("storeModal");
    if (m) m.remove();
    m = document.createElement("div");
    m.id = "storeModal";
    m.style.cssText = "position:fixed;inset:0;background:radial-gradient(circle at top,#1e1b4b,#03050f 75%);display:none;flex-direction:column;z-index:100000;overflow:hidden";
    m.innerHTML = `
      <div style="height:48px;background:#090d24;border-bottom:1.5px solid #6366f1;display:flex;justify-content:space-between;align-items:center;padding:0 12px;flex-shrink:0">
        <b style="color:#fde047;font-size:13.5px">👑 Fruxa Animation ★ Store</b>
        <button class="btn btn-red" onclick="FRUXA_STORE.closeStore()">← Back to Studio</button>
      </div>
      <div id="storeStatusBar" style="font-size:10.5px;color:#38bdf8;text-align:center;padding:6px;background:#060919;border-bottom:1px solid #1e293b;flex-shrink:0">
        Tap <b>+ Add to Layer</b> to import full video • Tap <b>▶</b> to preview
      </div>
      <div id="storeBody" style="flex:1;overflow-y:auto;padding:10px;-webkit-overflow-scrolling:touch"></div>`;
    document.body.appendChild(m);
    return m;
  },
  closeStore: function () {
    this.thumbQueue = [];
    document.querySelectorAll("#storeBody video").forEach(v => { try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {} });
    const m = document.getElementById("storeModal");
    if (m) m.style.display = "none";
  },
  openStore: function () {
    const m = this.ensureModal();
    m.style.display = "flex";
    this.renderStore();
  },
  runThumbQueue: function () {
    if (this.thumbBusy || !this.thumbQueue.length) return;
    const { url, imgEl } = this.thumbQueue.shift();
    if (this.thumbCache[url]) { imgEl.src = this.thumbCache[url]; this.runThumbQueue(); return; }
    this.thumbBusy = true;
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url + "#t=0.5";
    const finish = () => {
      try {
        if (v.videoWidth > 0) {
          const c = document.createElement("canvas");
          c.width = 180; c.height = 180;
          c.getContext("2d").drawImage(v, 0, 0, 180, 180);
          const data = c.toDataURL("image/jpeg", 0.8);
          this.thumbCache[url] = data;
          imgEl.src = data;
        }
      } catch (e) {}
      v.removeAttribute("src"); v.load();
      this.thumbBusy = false;
      this.runThumbQueue();
    };
    v.onseeked = finish;
    v.onerror = finish;
    setTimeout(() => { if (this.thumbBusy) finish(); }, 3500);
  },
  previewCard: function (e, btn, url) {
    e.stopPropagation();
    const box = btn.parentElement;
    const existing = box.querySelector("video");
    if (existing) {
      existing.pause(); existing.removeAttribute("src"); existing.load(); existing.remove();
      btn.textContent = "▶";
      return;
    }
    document.querySelectorAll("#storeBody video").forEach(v => {
      const b = v.parentElement.querySelector(".prev-toggle");
      if (b) b.textContent = "▶";
      v.pause(); v.removeAttribute("src"); v.load(); v.remove();
    });
    const v = document.createElement("video");
    v.src = url; v.autoplay = true; v.loop = true; v.muted = true; v.playsInline = true;
    v.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:2";
    box.appendChild(v);
    v.play().catch(() => {});
    btn.textContent = "⏸";
  },
  renderStore: function () {
    const body = document.getElementById("storeBody");
    const cfg = window.FRUXA_STORE_DATA;
    if (!body || !cfg || !cfg.groups) return;
    this.thumbQueue = [];
    this.thumbBusy = false;
    body.innerHTML = cfg.groups.map((grp, gi) => `
      <div style="background:linear-gradient(180deg,#0f172a,#1e1b4b);border:1.5px solid ${grp.badge};border-radius:14px;padding:8px;margin-bottom:12px;max-width:520px;margin-left:auto;margin-right:auto">
        <div style="text-align:center;margin-bottom:7px">
          <span style="background:linear-gradient(90deg,#7c3aed,#ec4899);color:#fff;font-size:11.5px;font-weight:800;padding:4px 14px;border-radius:999px;border:1px solid #fde047">✨ ${grp.name} ✨</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px">
          ${grp.items.map((it, ii) => {
            const isFree = it.price === 0 || this.unlocked.has(it.id);
            const url = `${cfg.baseUrl}${it.file}`;
            return `
            <div onclick="FRUXA_STORE.handleItem(${gi},${ii})" style="background:#020617;border:1.5px solid ${isFree ? '#34d399' : '#38bdf8'};border-radius:10px;overflow:hidden;cursor:pointer;display:flex;flex-direction:column">
              <div style="width:100%;aspect-ratio:1/1;background:#090d24;position:relative;overflow:hidden">
                <img data-vurl="${url}" style="width:100%;height:100%;object-fit:cover;display:block">
                <button class="prev-toggle" onclick="FRUXA_STORE.previewCard(event,this,'${url}')" style="position:absolute;top:5px;right:5px;z-index:3;width:26px;height:26px;border-radius:50%;border:1px solid #fff;background:rgba(2,6,23,.75);color:#fff;font-size:11px;cursor:pointer">▶</button>
              </div>
              <div style="padding:5px 3px;text-align:center;background:#0b112e">
                <div style="font-size:10.5px;font-weight:700;color:#e0f2fe;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${it.label}</div>
                <div style="margin-top:3px;border-radius:6px;padding:3px 0;font-size:10.5px;font-weight:900;background:${isFree ? '#16a34a' : '#facc15'};color:${isFree ? '#fff' : '#090d24'}">
                  ${isFree ? '+ Add to Layer' : '₹' + it.price}
                </div>
              </div>
            </div>`;
          }).join("")}
        </div>
      </div>`).join("");

    body.querySelectorAll("img[data-vurl]").forEach(im => {
      this.thumbQueue.push({ url: im.dataset.vurl, imgEl: im });
    });
    this.runThumbQueue();
  },
  addStoreVideoToStage: function (fileName, url) {
    const st = document.getElementById("storeStatusBar");
    if (st) st.innerHTML = `<b style="color:#34d399">⏳ Loading "${fileName}" to Layer...</b>`;
    const v = document.createElement("video");
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    v.onloadeddata = () => {
      v.currentTime = 0.05;
      this.closeStore();
      if (window.FRUXA_NLE) {
        const dur = Math.max(3, Math.min(120, v.duration || 6));
        const start = FRUXA_NLE.curSec || 0;
        if (start + dur > FRUXA_NLE.totalSec) FRUXA_NLE.totalSec = Math.ceil(start + dur + 2);
        FRUXA_NLE.vidLib.push({ name: fileName, el: v, vid: v, dur });
        if (FRUXA_NLE.renderVidLib) FRUXA_NLE.renderVidLib();
        FRUXA_NLE.tracks.push({
          id: "tr_" + Date.now(),
          type: "vid",
          label: fileName,
          name: fileName,
          vid: v,
          el: v,
          start: start,
          dur: dur,
          x: 960,
          y: 540,
          scale: 0.85,
          flip: false,
          chroma: false,
          keys: [{ t: start, x: 960, y: 540, scale: 0.85 }]
        });
        FRUXA_NLE.renderTracks();
        FRUXA_NLE.selectLayer(FRUXA_NLE.tracks.length - 1);
        FRUXA_NLE.seek(start, false);
        FRUXA_NLE.requestDraw();
      }
    };
    v.onerror = () => {
      if (st) st.innerHTML = `<b style="color:#fb7185">❌ Video load failed. Check internet & tap again!</b>`;
    };
  },
  handleItem: function (gi, ii) {
    const cfg = window.FRUXA_STORE_DATA;
    const grp = cfg.groups[gi];
    const it = grp.items[ii];
    const url = `${cfg.baseUrl}${it.file}`;
    const isFree = it.price === 0 || this.unlocked.has(it.id);

    if (isFree) {
      this.addStoreVideoToStage(it.file, url);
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
    const { it, url } = this.activeItem;
    this.saveUnlock(it.id);
    document.getElementById("payModal").style.display = "none";
    this.addStoreVideoToStage(it.file, url);
  }
};
