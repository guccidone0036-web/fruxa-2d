window.FRUXA_STORE = {
  adminEmail: "guccidone0036@gmail.com",
  pendingItem: null,
  getData: function () {
    return window.FRUXA_STORE_DATA || { upiId: "6283277025@ibl", payeeName: "Fruxa Animation Store", qrImage: "/qr.jpg", sections: [] };
  },
  isAdmin: function () {
    const em = (localStorage.getItem("f2d_user_email") || "").toLowerCase();
    return em === this.adminEmail || (window.FRUXA_2D_CFG && Object.values(FRUXA_2D_CFG).some(v => String(v).toLowerCase() === em));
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
  openStore: function () {
    document.getElementById("storeModal").style.display = "grid";
    this.renderStore();
  },
  openPay: function (catIdx, itemIdx) {
    const data = this.getData();
    const row = data.sections[catIdx];
    const item = row.items[itemIdx];
    this.pendingItem = { catIdx, itemIdx, item, type: row.type };
    const upiLink = `upi://pay?pa=${encodeURIComponent(data.upiId)}&pn=${encodeURIComponent(data.payeeName)}&am=${item.price}&cu=INR&tn=${encodeURIComponent(item.name)}`;
    document.getElementById("payTitle").textContent = `Unlock "${item.name}" • ₹${item.price}`;
    const qrEl = document.getElementById("payQrImg");
    qrEl.onerror = () => { qrEl.src = `https://qrserver.com{encodeURIComponent(upiLink)}`; };
    qrEl.src = data.qrImage || `https://qrserver.com{encodeURIComponent(upiLink)}`;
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
      alert(`✅ "${this.pendingItem.item.name}" Unlock ho gaya hai!`);
    }
  },
  useAsset: async function (catIdx, itemIdx, downloadOnly) {
    const data = this.getData();
    const row = data.sections[catIdx];
    const item = row.items[itemIdx];
    const unlocked = item.price === 0 || this.isAdmin() || this.getUnlocked().includes(item.id);
    if (!unlocked) return this.openPay(catIdx, itemIdx);

    if (downloadOnly) {
      const a = document.createElement("a");
      if (item.file) { a.href = item.file; a.download = item.name; a.click(); return; }
      const c = document.createElement("canvas"); c.width = 1920; c.height = 1080;
      const x = c.getContext("2d"); x.fillStyle = "#1e1b4b"; x.fillRect(0, 0, 1920, 1080);
      x.fillStyle = "#fde047"; x.font = "bold 72px system-ui"; x.textAlign = "center";
      x.fillText(`${item.icon} ${item.name}`, 960, 540);
      a.href = c.toDataURL("image/png"); a.download = `${item.name}.png`; a.click();
      return;
    }

    if (row.type === "aud") {
      if (!item.file) return alert(`🎵 "${item.name}" ke liye store-data.js mein MP3 file path dalein.`);
      if (window.FRUXA_2D_AUDIO) {
        FRUXA_2D_AUDIO.tracks.push({ name: item.name, url: item.file });
        FRUXA_2D_AUDIO.useTrack(FRUXA_2D_AUDIO.tracks.length - 1);
      }
    } else if (item.file && /\.(mp4|webm|mov)$/i.test(item.file)) {
      const vid = document.createElement("video");
      vid.src = item.file; vid.muted = true; vid.playsInline = true;
      await new Promise(r => { vid.onloadedmetadata = r; vid.onerror = r; });
      FRUXA_NLE.tracks.push({
        id: "trk_" + Date.now(), type: "vid", label: "⭐ " + item.name,
        item: { name: item.name, vid, dur: vid.duration || 5 },
        start: +FRUXA_NLE.curSec.toFixed(1), dur: Math.max(2, +(vid.duration || 5).toFixed(1)),
        x: 960, y: 540, scale: 1, rot: 0, flipX: 1, chroma: "none", blend: "source-over",
        animIn: "none", animLoop: "none", animOut: "none", cropMask: "none", speed: 1, pingPong: false,
        fxBright: 100, fxCont: 100, fxSat: 100, fxBlur: 0, opacity: 1, keyframes: {}
      });
      FRUXA_NLE.selectLayer(FRUXA_NLE.tracks.length - 1);
      FRUXA_NLE.syncTimelineEnd(); FRUXA_NLE.renderTracks(); FRUXA_NLE.requestDraw();
    } else if (item.file && /\.(fla|zip)$/i.test(item.file) && window.FRUXA_FLA) {
      const resp = await fetch(item.file);
      const blob = await resp.blob();
      const f = new File([blob], item.name + ".fla");
      await FRUXA_FLA.importFiles({ files: [f] });
      FRUXA_NLE.addClip("char", item.name, FRUXA_FLA.library.length - 1);
    } else {
      const im = new Image();
      if (item.file) { im.crossOrigin = "anonymous"; im.src = item.file; }
      else {
        const c = document.createElement("canvas"); c.width = 480; c.height = 480;
        const x = c.getContext("2d"); x.fillStyle = row.type === "bg" ? "#064e3b" : "#312e81"; x.fillRect(0, 0, 480, 480);
        x.fillStyle = "#fff"; x.font = "bold 36px system-ui"; x.textAlign = "center";
        x.fillText(`${item.icon} ${item.name}`, 240, 250);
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
          animIn: "none", animLoop: "none", animOut: "none", cropMask: "none", speed: 1, pingPong: false,
          fxBright: 100, fxCont: 100, fxSat: 100, fxBlur: 0, opacity: 1, keyframes: {}
        });
        FRUXA_NLE.selectLayer(FRUXA_NLE.tracks.length - 1);
        FRUXA_NLE.syncTimelineEnd(); FRUXA_NLE.renderTracks(); FRUXA_NLE.requestDraw();
      }
    }
    document.getElementById("storeModal").style.display = "none";
  },
  renderStore: function () {
    const box = document.getElementById("storeBody");
    if (!box) return;
    const data = this.getData();
    const admin = this.isAdmin();
    const unlockedList = this.getUnlocked();
    box.innerHTML = (data.sections || []).map((row, cIdx) => `
      <div style="background:#080d24;border:1.5px solid ${row.color};border-radius:14px;padding:8px;margin-bottom:10px">
        <div style="margin-bottom:6px">
          <span style="background:${row.color};color:#020617;font-weight:800;font-size:11px;padding:2px 10px;border-radius:999px">✨ ${row.title} ✨</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">
          ${(row.items || []).map((it, iIdx) => {
            const isFree = it.price === 0;
            const isOpen = isFree || admin || unlockedList.includes(it.id);
            const badge = isFree ? `<span style="background:#22c55e;color:#020617;padding:2px 6px;border-radius:999px;font-weight:800;font-size:9px">FREE ✅</span>`
              : (isOpen ? `<span style="background:#38bdf8;color:#020617;padding:2px 6px;border-radius:999px;font-weight:800;font-size:9px">UNLOCKED</span>`
              : `<span style="background:#facc15;color:#020617;padding:2px 7px;border-radius:999px;font-weight:800;font-size:9.5px">₹${it.price}</span>`);
            return `<div style="background:#0f172a;border:1px solid ${isOpen ? '#34d399' : '#6366f1'};border-radius:10px;padding:6px;text-align:center;display:flex;flex-direction:column;gap:4px">
              <div style="font-size:22px">${it.file && /\.(png|jpg|webp)/i.test(it.file) ? `<img src="${it.file}" style="width:42px;height:42px;object-fit:contain">` : it.icon}</div>
              <div style="font-size:10px;font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${it.name}</div>
              <div>${badge}</div>
              <div style="display:flex;gap:3px;justify-content:center;margin-top:2px">
                <button class="btn ${isOpen ? 'btn-grn' : 'btn-org'}" style="padding:3px 6px;font-size:9px" onclick="FRUXA_STORE.useAsset(${cIdx},${iIdx},false)">${isOpen ? '+ Stage' : 'Buy'}</button>
                ${isOpen ? `<button class="btn" style="padding:3px 5px;font-size:9px" onclick="FRUXA_STORE.useAsset(${cIdx},${iIdx},true)">⬇️</button>` : ""}
              </div>
            </div>`;
          }).join("")}
        </div>
      </div>`).join("");
  }
};
      
