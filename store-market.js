window.FRUXA_STORE = {
  adminEmail: "guccidone0036@gmail.com",
  upiId: "fruxastudio@okaxis",
  payeeName: "Fruxa Animation Store",
  pendingItem: null,
  isAdmin: function () {
    const em = (localStorage.getItem("f2d_user_email") || "").toLowerCase();
    return em === this.adminEmail || (window.FRUXA_2D_CFG && FRUXA_2D_CFG.ADMIN_EMAIL && em === FRUXA_2D_CFG.ADMIN_EMAIL.toLowerCase());
  },
  getTokenKey: function () {
    const em = localStorage.getItem("f2d_user_email") || "guest";
    return "f2d_unlock_" + btoa(em).replace(/=/g, "");
  },
  getUnlocked: function () {
    try { return JSON.parse(localStorage.getItem(this.getTokenKey()) || "[]"); } catch (e) { return []; }
  },
  unlockItem: function (id) {
    const list = this.getUnlocked();
    if (!list.includes(id)) list.push(id);
    localStorage.setItem(this.getTokenKey(), JSON.stringify(list));
  },
  loadCatalog: function () {
    const savedUpi = localStorage.getItem("f2d_store_upi");
    if (savedUpi) this.upiId = savedUpi;
    const raw = localStorage.getItem("f2d_store_catalog");
    if (raw) { try { return JSON.parse(raw); } catch (e) {} }
    return [
      {
        catId: "cat_girl", title: "Girl Animation", type: "char", color: "#c084fc",
        items: [
          { id: "g_idle", name: "Idle", price: 0, url: "", preview: "💃" },
          { id: "g_walk", name: "Walk", price: 25, url: "", preview: "🚶‍♀️" },
          { id: "g_talk", name: "Talk", price: 25, url: "", preview: "🗣️" },
          { id: "g_sit", name: "Sitting", price: 25, url: "", preview: "🧘‍♀️" },
          { id: "g_sittalk", name: "Sitting+Talk", price: 25, url: "", preview: "💁‍♀️" }
        ]
      },
      {
        catId: "cat_sadhu", title: "Sadhu Animation", type: "char", color: "#34d399",
        items: [
          { id: "s_idle", name: "Idle", price: 0, url: "", preview: "🧘‍♂️" },
          { id: "s_walk", name: "Walk", price: 20, url: "", preview: "🚶‍♂️" },
          { id: "s_talk", name: "Talk", price: 20, url: "", preview: "🗣️" },
          { id: "s_sit", name: "Sitting", price: 20, url: "", preview: "🪷" },
          { id: "s_sittalk", name: "Sitting+Talk", price: 20, url: "", preview: "🙏" }
        ]
      },
      {
        catId: "cat_music", title: "Background Music", type: "aud", color: "#a855f7",
        items: [
          { id: "m_morn", name: "Morning", price: 0, url: "", preview: "🎵" },
          { id: "m_susp", name: "Suspense", price: 0, url: "", preview: "🎶" },
          { id: "m_dram", name: "Dramatic", price: 0, url: "", preview: "🎼" },
          { id: "m_bans", name: "Bansuri", price: 0, url: "", preview: "🪈" },
          { id: "m_horr", name: "Horror", price: 0, url: "", preview: "👻" },
          { id: "m_mora", name: "Moral", price: 0, url: "", preview: "✨" }
        ]
      },
      {
        catId: "cat_bg", title: "Cartoon Backgrounds", type: "bg", color: "#fbbf24",
        items: [
          { id: "b_jung1", name: "Jungle BG", price: 0, url: "", preview: "🌳" },
          { id: "b_home1", name: "Premium Home", price: 10, url: "", preview: "🏛️" },
          { id: "b_vill", name: "Village Home", price: 10, url: "", preview: "🏡" },
          { id: "b_jung2", name: "Forest Path", price: 0, url: "", preview: "🌲" },
          { id: "b_mora", name: "Moral Garden", price: 10, url: "", preview: "🏞️" }
        ]
      }
    ];
  },
  saveCatalog: function (cat) {
    localStorage.setItem("f2d_store_catalog", JSON.stringify(cat));
  },
  openStore: function () {
    document.getElementById("storeModal").style.display = "grid";
    this.renderStore();
  },
  openPay: function (catIdx, itemIdx) {
    const cat = this.loadCatalog();
    const item = cat[catIdx].items[itemIdx];
    this.pendingItem = { catIdx, itemIdx, item, type: cat[catIdx].type };
    const upiLink = `upi://pay?pa=${encodeURIComponent(this.upiId)}&pn=${encodeURIComponent(this.payeeName)}&am=${item.price}&cu=INR&tn=${encodeURIComponent(item.name)}`;
    document.getElementById("payTitle").textContent = `Unlock "${item.name}" • ₹${item.price}`;
    document.getElementById("payQrImg").src = `https://qrserver.com{encodeURIComponent(upiLink)}`;
    document.getElementById("payPhonePe").href = upiLink;
    document.getElementById("payGPay").href = upiLink;
    document.getElementById("payUpi").href = upiLink;
    document.getElementById("payUtrInp").value = "";
    document.getElementById("payModal").style.display = "grid";
  },
  confirmPayment: function () {
    const utr = (document.getElementById("payUtrInp").value || "").trim();
    if (utr.length < 6) return alert("Pehle payment karke apna 12-digit UTR / Transaction ID dalein!");
    if (this.pendingItem) {
      this.unlockItem(this.pendingItem.item.id);
      document.getElementById("payModal").style.display = "none";
      this.renderStore();
      alert(`✅ "${this.pendingItem.item.name}" Unlock ho gaya hai! Ab aap ise Stage par add ya Gallery mein download kar sakte hain.`);
    }
  },
  useAsset: async function (catIdx, itemIdx, downloadOnly) {
    const cat = this.loadCatalog();
    const row = cat[catIdx];
    const item = row.items[itemIdx];
    const unlocked = item.price === 0 || this.isAdmin() || this.getUnlocked().includes(item.id);
    if (!unlocked) return this.openPay(catIdx, itemIdx);

    if (downloadOnly) {
      const a = document.createElement("a");
      if (item.url) { a.href = item.url; a.download = item.name; a.click(); return; }
      const c = document.createElement("canvas"); c.width = 1920; c.height = 1080;
      const x = c.getContext("2d"); x.fillStyle = "#1e1b4b"; x.fillRect(0, 0, 1920, 1080);
      x.fillStyle = "#fde047"; x.font = "bold 72px system-ui"; x.textAlign = "center";
      x.fillText(`${item.preview} ${item.name}`, 960, 540);
      a.href = c.toDataURL("image/png"); a.download = `${item.name}.png`; a.click();
      return;
    }

    if (row.type === "aud") {
      if (!item.url) return alert(`🎵 "${item.name}" ke liye Admin se audio file link/upload karein.`);
      if (window.FRUXA_2D_AUDIO) {
        FRUXA_2D_AUDIO.tracks.push({ name: item.name, url: item.url });
        FRUXA_2D_AUDIO.useTrack(FRUXA_2D_AUDIO.tracks.length - 1);
      }
    } else {
      const im = new Image();
      if (item.url) { im.crossOrigin = "anonymous"; im.src = item.url; }
      else {
        const c = document.createElement("canvas"); c.width = 480; c.height = 480;
        const x = c.getContext("2d"); x.fillStyle = row.type === "bg" ? "#064e3b" : "#312e81"; x.fillRect(0, 0, 480, 480);
        x.fillStyle = "#fff"; x.font = "bold 36px system-ui"; x.textAlign = "center";
        x.fillText(`${item.preview} ${item.name}`, 240, 250);
        im.src = c.toDataURL();
      }
      await new Promise(r => { im.onload = r; im.onerror = r; });
      if (window.FRUXA_NLE) {
        FRUXA_NLE.tracks.push({
          id: "trk_" + Date.now(), type: row.type === "bg" ? "bg" : "img",
          label: (row.type === "bg" ? "🖼️ BG: " : "⭐ ") + item.name,
          item: { name: item.name, img: im },
          start: row.type === "bg" ? 0 : +FRUXA_NLE.curSec.toFixed(1),
          dur: row.type === "bg" ? FRUXA_NLE.totalSec : 5,
          x: 960, y: 540, scale: 1, rot: 0, flipX: 1, chroma: "none", blend: "source-over",
          animIn: "none", animLoop: "none", animOut: "none",
          fxBright: 100, fxCont: 100, fxSat: 100, fxBlur: 0, opacity: 1, keyframes: {}
        });
        FRUXA_NLE.selIdx = FRUXA_NLE.tracks.length - 1;
        FRUXA_NLE.syncTimelineEnd(); FRUXA_NLE.renderTracks(); FRUXA_NLE.requestDraw();
      }
    }
    document.getElementById("storeModal").style.display = "none";
  },
  adminEditItem: function (cIdx, iIdx) {
    const cat = this.loadCatalog();
    const it = cat[cIdx].items[iIdx];
    const nName = prompt("Item ka naya naam:", it.name);
    if (nName === null) return;
    const nPrice = prompt("Price daalein (0 = FREE):", it.price);
    if (nPrice === null) return;
    const nUrl = prompt("Asset File URL / Data link (ya khali chhodein):", it.url || "");
    it.name = nName.trim() || it.name;
    it.price = Math.max(0, +nPrice || 0);
    if (nUrl !== null) it.url = nUrl.trim();
    this.saveCatalog(cat);
    this.renderStore();
  },
  adminDelItem: function (cIdx, iIdx) {
    const cat = this.loadCatalog();
    cat[cIdx].items.splice(iIdx, 1);
    this.saveCatalog(cat);
    this.renderStore();
  },
  adminAddItem: function (cIdx) {
    const name = prompt("Naye asset ka naam:");
    if (!name) return;
    const price = Math.max(0, +(prompt("Price (0 = FREE):", "20") || 0));
    const url = prompt("File URL (PNG / MP4 / MP3):", "") || "";
    const cat = this.loadCatalog();
    cat[cIdx].items.push({ id: "it_" + Date.now(), name: name.trim(), price, url: url.trim(), preview: "⭐" });
    this.saveCatalog(cat);
    this.renderStore();
  },
  adminAddRow: function () {
    const title = prompt("Nayi Category Row ka naam (e.g. Raja Animation):");
    if (!title) return;
    const type = prompt("Type likhein (char / bg / aud):", "char") || "char";
    const cat = this.loadCatalog();
    cat.push({ catId: "cat_" + Date.now(), title: title.trim(), type, color: "#38bdf8", items: [{ id: "it_" + Date.now(), name: "Idle", price: 0, url: "", preview: "🎭" }] });
    this.saveCatalog(cat);
    this.renderStore();
  },
  adminSetUpi: function () {
    const u = prompt("Apni UPI ID daalein (PhonePe / GPay / UPI):", this.upiId);
    if (!u) return;
    this.upiId = u.trim();
    localStorage.setItem("f2d_store_upi", this.upiId);
    alert("✅ UPI ID update ho gayi: " + this.upiId);
  },
  renderStore: function () {
    const box = document.getElementById("storeBody");
    if (!box) return;
    const cat = this.loadCatalog();
    const admin = this.isAdmin();
    const unlockedList = this.getUnlocked();
    let html = admin ? `
      <div style="display:flex;gap:5px;margin-bottom:8px;flex-wrap:wrap">
        <button class="btn btn-org" onclick="FRUXA_STORE.adminAddRow()">+ Add Category Row</button>
        <button class="btn btn-purp" onclick="FRUXA_STORE.adminSetUpi()">⚙️ Change UPI (${this.upiId})</button>
      </div>` : "";
    html += cat.map((row, cIdx) => `
      <div style="background:#080d24;border:1.5px solid ${row.color};border-radius:14px;padding:8px;margin-bottom:10px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
          <span style="background:${row.color};color:#020617;font-weight:800;font-size:11px;padding:2px 10px;border-radius:999px">✨ ${row.title} ✨</span>
          ${admin ? `<button class="btn btn-grn" onclick="FRUXA_STORE.adminAddItem(${cIdx})">+ Item</button>` : ""}
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">
          ${row.items.map((it, iIdx) => {
            const isFree = it.price === 0;
            const isOpen = isFree || admin || unlockedList.includes(it.id);
            const badge = isFree ? `<span style="background:#22c55e;color:#020617;padding:2px 6px;border-radius:999px;font-weight:800;font-size:9px">FREE ✅</span>`
              : (isOpen ? `<span style="background:#38bdf8;color:#020617;padding:2px 6px;border-radius:999px;font-weight:800;font-size:9px">UNLOCKED</span>`
              : `<span style="background:#facc15;color:#020617;padding:2px 7px;border-radius:999px;font-weight:800;font-size:9.5px">₹${it.price}</span>`);
            return `<div style="background:#0f172a;border:1px solid ${isOpen ? '#34d399' : '#6366f1'};border-radius:10px;padding:6px;text-align:center;display:flex;flex-direction:column;gap:4px">
              <div style="font-size:22px">${it.url && /\.(png|jpg|webp)/i.test(it.url) ? `<img src="${it.url}" style="width:42px;height:42px;object-fit:contain">` : it.preview}</div>
              <div style="font-size:10px;font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${it.name}</div>
              <div>${badge}</div>
              <div style="display:flex;gap:3px;justify-content:center;margin-top:2px">
                <button class="btn ${isOpen ? 'btn-grn' : 'btn-org'}" style="padding:3px 6px;font-size:9px" onclick="FRUXA_STORE.useAsset(${cIdx},${iIdx},false)">${isOpen ? '+ Stage' : 'Buy'}</button>
                ${isOpen ? `<button class="btn" style="padding:3px 5px;font-size:9px" title="Save to Gallery" onclick="FRUXA_STORE.useAsset(${cIdx},${iIdx},true)">⬇️</button>` : ""}
              </div>
              ${admin ? `<div style="display:flex;gap:3px;justify-content:center;margin-top:2px">
                <button class="btn" style="padding:2px 5px;font-size:8px" onclick="FRUXA_STORE.adminEditItem(${cIdx},${iIdx})">✏️</button>
                <button class="btn btn-red" style="padding:2px 5px;font-size:8px" onclick="FRUXA_STORE.adminDelItem(${cIdx},${iIdx})">🗑️</button>
              </div>` : ""}
            </div>`;
          }).join("")}
        </div>
      </div>`).join("");
    box.innerHTML = html;
  }
};
                                        
