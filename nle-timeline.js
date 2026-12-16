window.FRUXA_NLE = {
  tracks: [],
  imagesLib: [],
  videosLib: [],
  imgSel: new Set(),
  vidSel: new Set(),
  selIdx: -1,
  curSec: 0,
  totalSec: 12,
  fps: 24,
  playing: false,
  rafId: null,
  lastTick: 0,
  saveTimer: null,
  drawQueued: false,
  chromaCvs: document.createElement("canvas"),
  projId: "proj_" + Date.now(),
  dragInfo: null,
  fmtClock: function (s) {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  },
  requestDraw: function () {
    if (this.drawQueued) return;
    this.drawQueued = true;
    requestAnimationFrame(() => {
      this.drawQueued = false;
      this.drawStage();
    });
  },
  getActiveEnd: function () {
    if (!this.tracks.length) return 5.0;
    let maxEnd = 0.5;
    this.tracks.forEach(t => {
      const end = (t.start || 0) + (t.dur || 0);
      if (end > maxEnd) maxEnd = end;
    });
    if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au && isFinite(FRUXA_2D_AUDIO.au.duration)) {
      maxEnd = Math.max(maxEnd, FRUXA_2D_AUDIO.au.duration);
    }
    return +maxEnd.toFixed(1);
  },
  syncTimelineEnd: function () {
    this.totalSec = Math.max(2, this.getActiveEnd());
    if (this.curSec > this.totalSec) this.curSec = this.totalSec;
    const lbl = document.getElementById("timeLbl");
    if (lbl) lbl.textContent = `${this.fmtClock(this.curSec)} / ${this.fmtClock(this.totalSec)}`;
  },
  queueSave: function () {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveDraft(false), 3000);
  },
  openDB: function () {
    return new Promise((res, rej) => {
      const req = indexedDB.open("Fruxa2DDraftsDB", 1);
      req.onupgradeneeded = e => e.target.result.createObjectStore("drafts", { keyPath: "id" });
      req.onsuccess = e => res(e.target.result);
      req.onerror = () => rej();
    });
  },
  imgToData: function (img) {
    try {
      if (!img) return "";
      if (img.src && img.src.startsWith("data:")) return img.src;
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) return "";
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0);
      return c.toDataURL("image/png");
    } catch (e) { return ""; }
  },
  saveDraft: async function (manual) {
    try {
      if (!this.tracks.length) return;
      const cvs = document.getElementById("stage");
      let thumb = "";
      if (cvs) {
        const tc = document.createElement("canvas"); tc.width = 240; tc.height = 135;
        tc.getContext("2d").drawImage(cvs, 0, 0, 240, 135);
        thumb = tc.toDataURL("image/jpeg", 0.72);
      }
      const snap = {
        id: manual ? ("proj_" + Date.now()) : this.projId,
        updated: Date.now(),
        dateStr: new Date().toLocaleString([], { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }),
        totalSec: this.totalSec,
        thumb,
        tracks: this.tracks.map(t => ({
          id: t.id, type: t.type, label: t.label, start: t.start, dur: t.dur,
          x: t.x, y: t.y, scale: t.scale, rot: t.rot, flipX: t.flipX || 1,
          chroma: t.chroma || "none", blend: t.blend || "source-over",
          animIn: t.animIn || "none", animLoop: t.animLoop || "none", animOut: t.animOut || "none",
          cropMask: t.cropMask || "none", cropW: t.cropW || 1, cropH: t.cropH || 1,
          speed: t.speed || 1, pingPong: !!t.pingPong,
          fxBright: t.fxBright ?? 100, fxCont: t.fxCont ?? 100, fxSat: t.fxSat ?? 100, fxBlur: t.fxBlur ?? 0,
          parentId: t.parentId || "", parentOffX: t.parentOffX || 0, parentOffY: t.parentOffY || 0,
          txtText: t.txtText || "", txtColor: t.txtColor || "#ffffff", txtBg: t.txtBg || "#1e1b4b",
          opacity: t.opacity, keyframes: t.keyframes,
          camPathA: t.camPathA || null, camPathZ: t.camPathZ || null,
          imgSrc: t.item && t.item.img ? this.imgToData(t.item.img) : (t.lastCvs ? t.lastCvs.toDataURL("image/png") : "")
        }))
      };
      const db = await this.openDB();
      const tx = db.transaction("drafts", "readwrite");
      tx.objectStore("drafts").put(snap);
      if (manual) alert("✅ Project Draft History mein save ho gaya!");
    } catch (e) {}
  },
  autoRestoreLast: async function () {
    try {
      const db = await this.openDB();
      const all = await new Promise(res => {
        const r = db.transaction("drafts", "readonly").objectStore("drafts").getAll();
        r.onsuccess = () => res(r.result || []);
        r.onerror = () => res([]);
      });
      if (!all.length) return;
      all.sort((a, b) => (b.updated || 0) - (a.updated || 0));
      this.applySnap(all[0]);
    } catch (e) {}
  },
  applySnap: function (d) {
    if (!d) return;
    this.projId = d.id || ("proj_" + Date.now());
    this.tracks = (d.tracks || []).map(t => {
      let item = null;
      if (t.imgSrc) {
        const im = new Image();
        im.onload = () => this.requestDraw();
        im.src = t.imgSrc;
        item = { name: t.label, img: im };
      }
      return { ...t, item };
    });
    this.selIdx = -1;
    this.syncTimelineEnd();
    this.renderTracks();
    this.requestDraw();
  },
  openHistory: async function () {
    const box = document.getElementById("draftList");
    try {
      const db = await this.openDB();
      const all = await new Promise(res => {
        const r = db.transaction("drafts", "readonly").objectStore("drafts").getAll();
        r.onsuccess = () => res(r.result || []);
        r.onerror = () => res([]);
      });
      all.sort((a, b) => (b.updated || 0) - (a.updated || 0));
      if (box) {
        box.innerHTML = all.length ? all.map(d => `
          <div style="background:#0f172a;border:1px solid #38bdf8;border-radius:12px;padding:7px;margin-bottom:7px;display:flex;align-items:center;gap:8px">
            <img src="${d.thumb || ''}" style="width:72px;height:42px;object-fit:cover;border-radius:7px;background:#020617;border:1px solid #334155">
            <div style="flex:1;min-width:0">
              <div style="font-size:11px;font-weight:700;color:#f8fafc">${d.id.replace('proj_','Draft ')}</div>
              <div style="font-size:9.5px;color:#94a3b8">${d.dateStr || ''} • 16:9 • ${this.fmtClock(d.totalSec || 5)}</div>
            </div>
            <button class="btn btn-grn" onclick="FRUXA_NLE.restoreById('${d.id}')">Open</button>
            <button class="btn btn-red" onclick="FRUXA_NLE.delDraft('${d.id}')">🗑️</button>
          </div>`).join("") : "<p style='color:#94a3b8;font-size:11px'>Abhi koi saved draft nahi hai.</p>";
      }
    } catch (e) {}
    document.getElementById("histModal").style.display = "grid";
  },
  restoreById: async function (id) {
    const db = await this.openDB();
    const d = await new Promise(res => {
      const r = db.transaction("drafts", "readonly").objectStore("drafts").get(id);
      r.onsuccess = () => res(r.result);
    });
    this.applySnap(d);
    document.getElementById("histModal").style.display = "none";
  },
  delDraft: async function (id) {
    const db = await this.openDB();
    await new Promise(res => {
      const tx = db.transaction("drafts", "readwrite");
      tx.objectStore("drafts").delete(id);
      tx.oncomplete = res;
    });
    this.openHistory();
  },
  newProject: function () {
    this.projId = "proj_" + Date.now();
    this.tracks = [];
    this.selIdx = -1;
    this.curSec = 0;
    this.syncTimelineEnd();
    document.getElementById("histModal").style.display = "none";
    this.closeAllPanels();
    this.renderTracks();
    this.requestDraw();
  },
  addBg: function (inp) {
    const f = inp.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.src = reader.result;
      img.onload = () => {
        this.tracks.unshift({
          id: "bg_" + Date.now(), type: "bg", label: "🖼️ BG: " + f.name,
          item: { name: f.name, img }, start: 0, dur: Math.max(5, this.totalSec),
          x: 960, y: 540, scale: 1, rot: 0, flipX: 1, chroma: "none", blend: "source-over",
          animIn: "none", animLoop: "none", animOut: "none", cropMask: "none", cropW: 1, cropH: 1,
          speed: 1, pingPong: false, fxBright: 100, fxCont: 100, fxSat: 100, fxBlur: 0, opacity: 1, keyframes: {}
        });
        this.selectLayer(0);
        this.syncTimelineEnd(); this.queueSave(); this.renderTracks(); this.requestDraw();
      };
    };
    reader.readAsDataURL(f);
  },
  addTextBubble: function () {
    const txt = prompt("Cartoon Dialogue / Text likhein:", "Namaste Dosto!");
    if (!txt) return;
    this.tracks.push({
      id: "txt_" + Date.now(), type: "txt", label: "💬 " + txt.slice(0, 14),
      item: null, start: +this.curSec.toFixed(1), dur: 4.0,
      x: 960, y: 320, scale: 1, rot: 0, flipX: 1, chroma: "none", blend: "source-over",
      animIn: "pop", animLoop: "none", animOut: "fade", cropMask: "none", cropW: 1, cropH: 1,
      speed: 1, pingPong: false, fxBright: 100, fxCont: 100, fxSat: 100, fxBlur: 0,
      txtText: txt, txtColor: "#0f172a", txtBg: "#fde047", opacity: 1, keyframes: {}
    });
    this.selectLayer(this.tracks.length - 1);
    this.syncTimelineEnd(); this.queueSave(); this.renderTracks(); this.requestDraw();
  },
  decodePsdToImg: async function (file) {
    const u8 = new Uint8Array(await file.arrayBuffer());
    const img = new Image();
    for (let i = 0; i < u8.length - 4; i++) {
      if (u8[i] === 0xFF && u8[i+1] === 0xD8 && u8[i+2] === 0xFF) {
        for (let j = i + 4; j < u8.length - 2; j++) {
          if (u8[j] === 0xFF && u8[j+1] === 0xD9) {
            img.src = URL.createObjectURL(new Blob([u8.slice(i, j + 2)], { type: "image/jpeg" }));
            await new Promise(r => { img.onload = r; img.onerror = r; });
            if (img.width > 10) return img;
          }
        }
      }
    }
    const c = document.createElement("canvas"); c.width = 480; c.height = 480;
    const x = c.getContext("2d"); x.fillStyle = "#1e3a8a"; x.fillRect(0, 0, 480, 480);
    x.fillStyle = "#fff"; x.font = "bold 28px system-ui"; x.textAlign = "center";
    x.fillText(file.name.slice(0, 18), 240, 250);
    img.src = c.toDataURL();
    await new Promise(r => { img.onload = r; });
    return img;
  },
  addImageMedia: async function (inp) {
    for (const f of Array.from(inp.files || [])) {
      let img;
      if (/\.psd$/i.test(f.name)) img = await this.decodePsdToImg(f);
      else {
        img = new Image();
        img.src = await new Promise(res => { const rd = new FileReader(); rd.onload = () => res(rd.result); rd.readAsDataURL(f); });
        await new Promise(r => { img.onload = r; img.onerror = r; });
      }
      this.imagesLib.push({ name: f.name, img });
    }
    inp.value = "";
    this.renderMediaLists();
  },
  addVideoMedia: function (inp) {
    Array.from(inp.files || []).forEach(f => {
      const vid = document.createElement("video");
      vid.src = URL.createObjectURL(f);
      vid.muted = true; vid.playsInline = true; vid.preload = "auto";
      vid.onloadedmetadata = () => {
        this.videosLib.push({ name: f.name, vid, dur: Math.max(2, +(vid.duration || 5).toFixed(1)) });
        this.renderMediaLists();
      };
    });
    inp.value = "";
  },
  toggleMediaSel: function (kind, i) {
    const s = kind === "img" ? this.imgSel : this.vidSel;
    if (s.has(i)) s.delete(i); else s.add(i);
    this.renderMediaLists();
  },
  delSelectedMedia: function (kind) {
    if (kind === "img") { this.imagesLib = this.imagesLib.filter((_, i) => !this.imgSel.has(i)); this.imgSel.clear(); }
    else { this.videosLib = this.videosLib.filter((_, i) => !this.vidSel.has(i)); this.vidSel.clear(); }
    this.renderMediaLists();
  },
  clearAllMedia: function (kind) {
    if (kind === "img") { this.imagesLib = []; this.imgSel.clear(); }
    else { this.videosLib = []; this.vidSel.clear(); }
    this.renderMediaLists();
  },
  delMedia: function (kind, idx) {
    if (kind === "img") { this.imagesLib.splice(idx, 1); this.imgSel.clear(); }
    else { this.videosLib.splice(idx, 1); this.vidSel.clear(); }
    this.renderMediaLists();
  },
  renderMediaLists: function () {
    const renderBlock = (arr, selSet, kind, icon) => {
      let bar = arr.length ? `<div style="display:flex;gap:4px;margin-bottom:4px;justify-content:flex-end">
        ${selSet.size ? `<button class="btn btn-red" onclick="FRUXA_NLE.delSelectedMedia('${kind}')">🗑️ Delete (${selSet.size})</button>` : ""}
        <button class="btn btn-red" onclick="FRUXA_NLE.clearAllMedia('${kind}')">🧹 Clear All</button>
      </div>` : "";
      return bar + arr.map((it, i) => `
        <div style="background:${selSet.has(i)?'#1e1b4b':'#0f172a'};border:1px solid ${selSet.has(i)?'#fde047':'#334155'};border-radius:9px;padding:6px 8px;display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:6px">
          <input type="checkbox" ${selSet.has(i)?"checked":""} onchange="FRUXA_NLE.toggleMediaSel('${kind}',${i})" style="accent-color:#fde047;width:16px;height:16px">
          <span style="font-size:11px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${icon} ${it.name}</span>
          <button class="btn btn-grn" style="padding:5px 9px" onclick="FRUXA_NLE.addClip('${kind}','${it.name.replace(/'/g,"")}',${i})">+ Add</button>
          <button class="btn btn-red" style="padding:5px 8px" onclick="FRUXA_NLE.delMedia('${kind}',${i})">🗑️</button>
        </div>`).join("");
    };
    const ib = document.getElementById("imgLibList");
    if (ib) ib.innerHTML = renderBlock(this.imagesLib, this.imgSel, "img", "🖼️");
    const vb = document.getElementById("vidLibList");
    if (vb) vb.innerHTML = renderBlock(this.videosLib, this.vidSel, "vid", "🎬");
  },
                                        
