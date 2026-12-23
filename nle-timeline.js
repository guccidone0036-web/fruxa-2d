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
  projId: (() => { try { return localStorage.getItem("fruxa_nle_proj_id") || ("proj_" + Date.now()); } catch (e) { return "proj_" + Date.now(); } })(),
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
    // Include audio duration even when no visual layers have been added yet.
    let maxEnd = 0.5;
    this.tracks.forEach(t => {
      const end = (t.start || 0) + (t.dur || 0);
      if (end > maxEnd) maxEnd = end;
    });
    if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au && isFinite(FRUXA_2D_AUDIO.au.duration)) {
      maxEnd = Math.max(maxEnd, FRUXA_2D_AUDIO.au.duration);
    }
    return Math.ceil(maxEnd * 10) / 10;
  },
  syncTimelineEnd: function () {
    this.totalSec = Math.max(2, this.getActiveEnd());
    if (this.curSec > this.totalSec) this.curSec = this.totalSec;
    const lbl = document.getElementById("timeLbl");
    if (lbl) lbl.textContent = `${this.fmtClock(this.curSec)} / ${this.fmtClock(this.totalSec)}`;
  },
  _historyStack: [],
  _historyIndex: -1,
  _historyApplying: false,
  cloneHistoryTrack: function (t) {
    const copy = { ...t, item: t.item };
    ["keyframes", "camPathA", "camPathZ"].forEach(k => {
      if (t[k] && typeof t[k] === "object") copy[k] = JSON.parse(JSON.stringify(t[k]));
    });
    return copy;
  },
  makeHistoryState: function () {
    return {
      tracks: this.tracks.map(t => this.cloneHistoryTrack(t)),
      selIdx: this.selIdx,
      curSec: this.curSec,
      totalSec: this.totalSec
    };
  },
  resetHistory: function () {
    this._historyStack = [this.makeHistoryState()];
    this._historyIndex = 0;
    this._historyApplying = false;
    this.updateHistoryButtons();
  },
  recordHistory: function () {
    if (this._historyApplying) return;
    const state = this.makeHistoryState();
    if (this._historyIndex >= 0) {
      const current = this._historyStack[this._historyIndex];
      // Avoid duplicate entries when multiple controls save the same state.
      const signature = x => JSON.stringify({
        tracks: x.tracks.map(t => {
          const y = {};
          ["id","type","label","start","dur","x","y","scale","rot","flipX","chroma","blend","animIn","animLoop","animOut","cropMask","cropW","cropH","cropL","cropR","cropT","cropB","cropX1","cropX2","cropY1","cropY2","speed","pingPong","fxBright","fxCont","fxSat","fxBlur","parentId","parentOffX","parentOffY","txtText","txtColor","txtBg","opacity","keyframes","camPathA","camPathZ"].forEach(k => { if (t[k] !== undefined) y[k] = t[k]; });
          return y;
        }),
        selIdx: x.selIdx, curSec: x.curSec, totalSec: x.totalSec
      });
      if (signature(current) === signature(state)) return;
      this._historyStack = this._historyStack.slice(0, this._historyIndex + 1);
    } else this._historyStack = [];
    this._historyStack.push(state);
    if (this._historyStack.length > 80) this._historyStack.shift();
    this._historyIndex = this._historyStack.length - 1;
    this.updateHistoryButtons();
  },
  restoreHistoryState: function (state) {
    if (!state) return;
    this._historyApplying = true;
    this.tracks = state.tracks.map(t => this.cloneHistoryTrack(t));
    this.selIdx = state.selIdx;
    this.curSec = state.curSec;
    this.totalSec = state.totalSec;
    this.syncTimelineEnd();
    this.renderTracks();
    this.requestDraw();
    this.queueSave();
    this._historyApplying = false;
    this.updateHistoryButtons();
  },
  undo: function () {
    if (this._historyIndex <= 0) return;
    this._historyIndex--;
    this.restoreHistoryState(this._historyStack[this._historyIndex]);
  },
  redo: function () {
    if (this._historyIndex < 0 || this._historyIndex >= this._historyStack.length - 1) return;
    this._historyIndex++;
    this.restoreHistoryState(this._historyStack[this._historyIndex]);
  },
  updateHistoryButtons: function () {
    const undo = document.getElementById("nleUndoBtn");
    const redo = document.getElementById("nleRedoBtn");
    if (undo) undo.disabled = this._historyIndex <= 0;
    if (redo) redo.disabled = this._historyIndex < 0 || this._historyIndex >= this._historyStack.length - 1;
  },
  queueSave: function () {
    this.recordHistory();
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveDraft(false), 450);
  },
  flushSave: function () {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    return this.saveDraft(false);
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
        curSec: this.curSec,
        thumb,
        audioTracks: window.FRUXA_2D_AUDIO ? FRUXA_2D_AUDIO.tracks.map(t => ({ name:t.name, blob:t.blob || null, dataUrl:t.blob ? "" : (t.dataUrl || "") })) : [],
        audioCuts: window.FRUXA_2D_AUDIO ? (FRUXA_2D_AUDIO._timelineCuts || []) : [],
        audioActiveIndex: window.FRUXA_2D_AUDIO ? FRUXA_2D_AUDIO.tracks.findIndex(t => t.url === (FRUXA_2D_AUDIO.au && (FRUXA_2D_AUDIO.au.currentSrc || FRUXA_2D_AUDIO.au.src))) : -1,
        audioVol: window.FRUXA_2D_AUDIO ? FRUXA_2D_AUDIO.vol : 1,
        audioPitch: window.FRUXA_2D_AUDIO ? FRUXA_2D_AUDIO.pitch : 1,
        tracks: this.tracks.map(t => ({
          id: t.id, type: t.type, label: t.label, start: t.start, dur: t.dur,
          x: t.x, y: t.y, scale: t.scale, rot: t.rot, flipX: t.flipX || 1,
          chroma: t.chroma || "none", blend: t.blend || "source-over",
          animIn: t.animIn || "none", animLoop: t.animLoop || "none", animOut: t.animOut || "none",
          cropMask: t.cropMask || "none", cropW: t.cropW || 1, cropH: t.cropH || 1,
          cropL: t.cropL ?? 1, cropR: t.cropR ?? 1, cropT: t.cropT ?? 1, cropB: t.cropB ?? 1,
          cropX1: t.cropX1 ?? -(t.cropL ?? t.cropW ?? 1), cropX2: t.cropX2 ?? (t.cropR ?? t.cropW ?? 1),
          cropY1: t.cropY1 ?? -(t.cropT ?? t.cropH ?? 1), cropY2: t.cropY2 ?? (t.cropB ?? t.cropH ?? 1),
          speed: t.speed || 1, pingPong: !!t.pingPong,
          fxBright: t.fxBright ?? 100, fxCont: t.fxCont ?? 100, fxSat: t.fxSat ?? 100, fxBlur: t.fxBlur ?? 0,
          parentId: t.parentId || "", parentOffX: t.parentOffX || 0, parentOffY: t.parentOffY || 0,
          txtText: t.txtText || "", txtColor: t.txtColor || "#ffffff", txtBg: t.txtBg || "#1e1b4b",
          opacity: t.opacity, keyframes: t.keyframes,
          camPathA: t.camPathA || null, camPathZ: t.camPathZ || null,
          imgSrc: t.item && t.item.img ? this.imgToData(t.item.img) : "",
          videoSrc: t.type === "vid" && t.item ? (t.item.srcData || "") : "",
          flaData: t.type === "char" && t.item && t.item.liveFla ? t.item.liveFla.persistData || null : null
        }))
      };
      const db = await this.openDB();
      const tx = db.transaction("drafts", "readwrite");
      tx.objectStore("drafts").put(snap);
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
      if (manual) alert("✅ Project Draft History mein save ho gaya!");
    } catch (e) {
      console.error("Fruxa draft save failed:", e);
      if (manual) alert("Draft save nahi ho payi: " + (e && e.message ? e.message : "Storage error"));
      const st = document.getElementById("audioStat");
      if (st && !manual) st.textContent = "⚠️ Draft save failed — storage check karein.";
      return false;
    }
    return true;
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
      const savedId = (() => { try { return localStorage.getItem("fruxa_nle_proj_id"); } catch (e) { return null; } })();
      all.sort((a, b) => (b.updated || 0) - (a.updated || 0));
      const current = savedId ? all.find(d => d.id === savedId) : null;
      this.applySnap(current || all[0]);
    } catch (e) {}
  },
  applySnap: async function (d) {
    if (!d) return;
    this.projId = d.id || ("proj_" + Date.now());
    try { localStorage.setItem("fruxa_nle_proj_id", this.projId); } catch (e) {}
    this.tracks = await Promise.all((d.tracks || []).map(async t => {
      let item = null;
      if (t.type === "vid" && t.videoSrc) {
        const vid = document.createElement("video");
        vid.muted = true; vid.playsInline = true; vid.preload = "auto";
        vid.src = t.videoSrc;
        item = { name: t.label, vid, dur: t.dur, srcData: t.videoSrc };
      } else if ((t.type === "img" || t.type === "bg") && t.imgSrc) {
        const im = new Image();
        im.onload = () => this.requestDraw();
        im.src = t.imgSrc;
        item = { name: t.label, img: im };
      } else if (t.type === "char" && t.flaData && window.FRUXA_FLA) {
        item = await FRUXA_FLA.restoreLiveCharacter(t.flaData, t.label);
      } else if (t.type === "char" && t.imgSrc) {
        const im = new Image();
        im.onload = () => this.requestDraw();
        im.src = t.imgSrc;
        item = { name: t.label, img: im, animFrames: [] };
      }
      return { ...t, item };
    }));
    this.selIdx = -1;
    if (window.FRUXA_2D_AUDIO && Array.isArray(d.audioTracks)) {
      const audio = FRUXA_2D_AUDIO;
      audio._timelineCuts = Array.isArray(d.audioCuts) ? d.audioCuts.slice().map(Number).filter(Number.isFinite).sort((a,b)=>a-b) : [];
      if (audio.au) { try { audio.au.pause(); } catch (e) {} audio.au = null; }
      audio.tracks = d.audioTracks.filter(t => t && (t.dataUrl || t.blob)).map(t => {
        const parts = t.dataUrl.split(",");
        const mime = (parts[0].match(/data:([^;]+)/) || [,"audio/mpeg"])[1];
        const raw = atob(parts[1] || ""), bytes = new Uint8Array(raw.length);
        for (let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i);
        const blob = t.blob instanceof Blob ? t.blob : new Blob([bytes], {type:mime});
        return { name:t.name || "Audio", url:URL.createObjectURL(blob), blob, dataUrl:t.dataUrl || "" };
      });
      audio.vol = Number(d.audioVol) || 1;
      audio.pitch = Number(d.audioPitch) || 1;
      if (d.audioActiveIndex >= 0 && audio.tracks[d.audioActiveIndex]) audio.useTrack(d.audioActiveIndex);
      audio.renderList();
    }
    this.curSec = Math.max(0, Math.min(this.totalSec || d.totalSec || 12, Number(d.curSec) || 0));
    this.syncTimelineEnd();
    this.renderTracks();
    this.requestDraw();
    this.resetHistory();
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
      const now = Date.now();
      const expired = all.filter(d => d.deletedAt && now - d.deletedAt >= 86400000);
      if (expired.length) await new Promise(resolve => {
        const tx = db.transaction("drafts", "readwrite");
        expired.forEach(d => tx.objectStore("drafts").delete(d.id));
        tx.oncomplete = resolve;
      });
      const active = all.filter(d => !d.deletedAt);
      active.sort((a, b) => (b.updated || 0) - (a.updated || 0));
      if (box) {
        box.innerHTML = active.length ? active.map(d => `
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
    await new Promise((resolve, reject) => {
      const tx = db.transaction("drafts", "readwrite");
      const store = tx.objectStore("drafts");
      const req = store.get(id);
      req.onsuccess = () => {
        if (req.result) { req.result.deletedAt = Date.now(); store.put(req.result); }
      };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    this.openHistory();
  },
  newProject: function () {
    this.projId = "proj_" + Date.now();
    try { localStorage.setItem("fruxa_nle_proj_id", this.projId); } catch (e) {}
    this.tracks = [];
    this.selIdx = -1;
    this.curSec = 0;
    this.syncTimelineEnd();
    document.getElementById("histModal").style.display = "none";
    this.closeAllPanels();
    this.renderTracks();
    this.requestDraw();
    this.resetHistory();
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
      const libIdx = this.imagesLib.push({ name: f.name, img }) - 1;
      this.addClip("img", f.name, libIdx);
    }
    inp.value = "";
  },
  addVideoMedia: function (inp) {
    Array.from(inp.files || []).forEach(f => {
      const vid = document.createElement("video");
      vid.src = URL.createObjectURL(f);
      vid.muted = true; vid.playsInline = true; vid.preload = "auto";
      const dataPromise = new Promise(resolve => {
        const rd = new FileReader();
        rd.onload = () => resolve(String(rd.result || ""));
        rd.onerror = () => resolve("");
        rd.readAsDataURL(f);
      });
      vid.onloadedmetadata = async () => {
        const srcData = await dataPromise;
        const libIdx = this.videosLib.push({ name: f.name, vid, dur: Math.max(2, +(vid.duration || 5).toFixed(1)), srcData }) - 1;
        this.addClip("vid", f.name, libIdx);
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
  addClip: function (type, label, libIdx) {
    let item = null, dur = 5.0;
    if (type === "char") { item = FRUXA_FLA.library[libIdx]; dur = item ? Math.max(2, +(item.frames / this.fps).toFixed(1)) : 5.0; }
    else if (type === "img") { item = this.imagesLib[libIdx]; dur = 5.0; }
    else if (type === "vid") { item = this.videosLib[libIdx]; dur = item ? item.dur : 5.0; }
    this.tracks.push({
      id: "trk_" + Date.now() + Math.random(),
      type, label, item: item && type === "vid" ? { ...item, srcData: item.srcData || "" } : item,
      start: +this.curSec.toFixed(1),
      dur, x: 960, y: 540, scale: 1, rot: 0, flipX: 1,
      chroma: "none", blend: "source-over",
      animIn: "none", animLoop: "none", animOut: "none",
      cropMask: "none", cropW: 1, cropH: 1, speed: 1, pingPong: false,
      fxBright: 100, fxCont: 100, fxSat: 100, fxBlur: 0,
      parentId: "", parentOffX: 0, parentOffY: 0,
      opacity: 1, keyframes: {},
      camPathA: type === "cam" ? { x: 960, y: 540, scale: 1 } : null,
      camPathZ: type === "cam" ? { x: 960, y: 540, scale: 1.45 } : null,
      camEditNode: "A"
    });
    if (type === "bg") {
      const bgItem = this.tracks.pop();
      this.tracks.unshift(bgItem);
      this.selectLayer(0);
    } else this.selectLayer(this.tracks.length - 1);
    this.syncTimelineEnd();
    this.queueSave(); this.renderTracks(); this.requestDraw();
  },
  closeAllPanels: function () {
    ["camPanel", "animPanel", "blendPanel", "fxPanel", "attachPanel", "cropPanel", "speedPanel", "txtPanel"].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = "none";
    });
    this.requestDraw();
  },
  togglePanel: function (id) {
    const el = document.getElementById(id);
    if (!el) return;
    const vis = el.style.display === "block";
    this.closeAllPanels();
    if (!vis) {
      if (id === "attachPanel") this.populateAttachList();
      el.style.display = "block";
    }
    this.requestDraw();
  },
  deselectAll: function () {
    this.selIdx = -1;
    if (window.FRUXA_2D_AUDIO) FRUXA_2D_AUDIO._timelineSelected = false;
    this.closeAllPanels();
    const ctxBar = document.getElementById("selCtxBar");
    if (ctxBar) ctxBar.style.display = "none";
    this.renderTracks();
    this.requestDraw();
  },
  selectLayer: function (i, skipRender) {
    this.selIdx = i;
    if (window.FRUXA_2D_AUDIO) FRUXA_2D_AUDIO._timelineSelected = false;
    this.closeAllPanels();
    const t = this.tracks[i];
    const ctxBar = document.getElementById("selCtxBar");
    if (!t) {
      if (ctxBar) ctxBar.style.display = "none";
      if (!skipRender) this.renderTracks();
      this.requestDraw();
      return;
    }
    if (ctxBar) ctxBar.style.display = (t.type === "cam") ? "none" : "flex";
    const cp = document.getElementById("camPanel");
    if (cp) cp.style.display = (t.type === "cam") ? "block" : "none";
    const tb = document.getElementById("txtEditBtn");
    if (tb) tb.style.display = (t.type === "txt") ? "inline-flex" : "none";
    const btn = document.getElementById("chromaBtn");
    if (btn) btn.textContent = (!t.chroma || t.chroma === "none") ? "Chroma Key" : (t.chroma === "blue" ? "Blue Off" : "Green Off");
    const sl = document.getElementById("sizeSl");
    if (sl) sl.value = Math.min(4, t.scale || 1);
    if (!skipRender) this.renderTracks();
    this.requestDraw();
  },
  setCamNode: function (node) {
    const t = this.tracks[this.selIdx];
    if (!t || t.type !== "cam") return;
    t.camEditNode = node;
    const p = node === "Z" ? (t.camPathZ || { x: 960, y: 540, scale: 1 }) : (t.camPathA || { x: 960, y: 540, scale: 1 });
    t.x = p.x; t.y = p.y; t.scale = p.scale;
    const bA = document.getElementById("camNodeA"), bZ = document.getElementById("camNodeZ");
    if (bA) bA.classList.toggle("btn-org", node === "A");
    if (bZ) bZ.classList.toggle("btn-org", node === "Z");
    this.requestDraw();
  },
  syncCamNode: function () {
    const t = this.tracks[this.selIdx];
    if (!t || t.type !== "cam") return;
    const snap = { x: t.x, y: t.y, scale: t.scale };
    if (t.camEditNode === "Z") t.camPathZ = snap;
    else t.camPathA = snap;
  },
  stageDown: function (e) {
    const cvs = document.getElementById("stage");
    if (!cvs) return;
    const r = cvs.getBoundingClientRect();
    const pt = e.touches ? e.touches[0] : e;
    const sx = ((pt.clientX - r.left) / r.width) * 1920;
    const sy = ((pt.clientY - r.top) / r.height) * 1080;
    const sel = this.tracks[this.selIdx];

    if (sel && sel.type === "cam") {
      const checkCam = (nodeName, obj) => {
        if (!obj) return false;
        const bw = 1920 / (obj.scale || 1), bh = 1080 / (obj.scale || 1);
        const rx = obj.x + bw / 2, by = obj.y + bh / 2;
        if (Math.hypot(sx - rx, sy - by) < 105) {
          this.setCamNode(nodeName);
          this.dragInfo = { kind: "camResize", node: nodeName, sx, sy, origScale: obj.scale };
          return true;
        }
        if (Math.abs(sx - obj.x) < bw / 2 && Math.abs(sy - obj.y) < bh / 2) {
          this.setCamNode(nodeName);
          this.dragInfo = { kind: "camMove", node: nodeName, sx, sy, ox: obj.x, oy: obj.y };
          return true;
        }
        return false;
      };
      if (checkCam("Z", sel.camPathZ) || checkCam("A", sel.camPathA)) return;
    }

    if (sel && sel.type !== "cam" && sel.type !== "bg") {
      const cropOpen = document.getElementById("cropPanel") && document.getElementById("cropPanel").style.display === "block";
      const img = sel.item && (sel.item.img || (sel.item.animFrames && sel.item.animFrames[0]));
      const iw = sel.type === "bg" ? 1920 : (sel.type === "vid" ? 1280 : Math.min(1080, img && (img.naturalWidth || img.width) || 1080));
      const ih = sel.type === "bg" ? 1080 : (sel.type === "vid" ? 720 : (img && (img.naturalHeight || img.height) || iw));
      const baseX = iw * 0.5 * (sel.scale || 1), baseY = ih * 0.5 * (sel.scale || 1);
      const x1 = sel.cropX1 ?? -(sel.cropL ?? sel.cropW ?? 1), x2 = sel.cropX2 ?? (sel.cropR ?? sel.cropW ?? 1);
      const y1 = sel.cropY1 ?? -(sel.cropT ?? sel.cropH ?? 1), y2 = sel.cropY2 ?? (sel.cropB ?? sel.cropH ?? 1);
      const left = sel.x + baseX * x1, right = sel.x + baseX * x2;
      const top = sel.y + baseY * y1, bottom = sel.y + baseY * y2;
      if (cropOpen) {
        const midX = (left + right) / 2, midY = (top + bottom) / 2;
        // Four edges and four corners remain independently draggable, including after crossing the layer center.
        const handles = [
          ["cropTopLeft", left, top, right, bottom, "xy"],
          ["cropTop", midX, top, 0, bottom, "y"],
          ["cropTopRight", right, top, left, bottom, "xy"],
          ["cropRight", right, midY, left, 0, "x"],
          ["cropBottomRight", right, bottom, left, top, "xy"],
          ["cropBottom", midX, bottom, 0, top, "y"],
          ["cropBottomLeft", left, bottom, right, top, "xy"],
          ["cropLeft", left, midY, right, 0, "x"]
        ];
        const hitRadius = Math.max(70, 30 * 1920 / Math.max(1, r.width));
        const cornerRadius = Math.min(42, hitRadius * 0.6);
        let picked = null, best = Infinity;
        // Use corner handles only while the crop box is large enough to keep
        // the four corners distinct. Tiny crops use edge hit-testing instead.
        if (Math.abs(right-left) > cornerRadius*2 && Math.abs(bottom-top) > cornerRadius*2) {
          for (const [kind, hx, hy, anchorX, anchorY, axes] of handles) {
            const dist = Math.hypot(sx-hx, sy-hy);
            if (dist < cornerRadius && dist < best) {
              best = dist; picked = { kind, anchorX, anchorY, axes };
            }
          }
        }
        const edgeHits = [
          { kind:"cropTop", dist:Math.abs(sy-top), along:sx, lo:left, hi:right, anchorX:0, anchorY:bottom, axes:"y" },
          { kind:"cropBottom", dist:Math.abs(sy-bottom), along:sx, lo:left, hi:right, anchorX:0, anchorY:top, axes:"y" },
          { kind:"cropLeft", dist:Math.abs(sx-left), along:sy, lo:top, hi:bottom, anchorX:right, anchorY:0, axes:"x" },
          { kind:"cropRight", dist:Math.abs(sx-right), along:sy, lo:top, hi:bottom, anchorX:left, anchorY:0, axes:"x" }
        ];
        for (const edge of edgeHits) {
          const dist = edge.dist;
          if (edge.along >= edge.lo-hitRadius && edge.along <= edge.hi+hitRadius && dist < hitRadius && dist < best) {
            best = dist; picked = { kind:edge.kind, anchorX:edge.anchorX, anchorY:edge.anchorY, axes:edge.axes };
          }
        }
        if (picked) {
          // Keep the original finger-to-edge offset so a touch inside the hit
          // area does not snap the boundary to the finger and collapse the crop.
          const edgeX = picked.kind.includes("Left") ? left :
            (picked.kind.includes("Right") ? right : midX);
          const edgeY = picked.kind.includes("Top") ? top :
            (picked.kind.includes("Bottom") ? bottom : midY);
          this.dragInfo = {
            kind:picked.kind, sx, sy, baseX, baseY,
            anchorX:picked.anchorX, anchorY:picked.anchorY, axes:picked.axes,
            offsetX: picked.axes.includes("x") ? edgeX-sx : 0,
            offsetY: picked.axes.includes("y") ? edgeY-sy : 0
          };
          if (e.pointerId != null && cvs.setPointerCapture) {
            try { cvs.setPointerCapture(e.pointerId); } catch (err) {}
          }
          return;
        }
      }
      const hw = baseX * (sel.cropW || 1), hh = baseY * (sel.cropH || 1);
      if (!cropOpen && Math.hypot(sx - (sel.x + hw), sy - (sel.y + hh)) < 100) {
        this.dragInfo = { kind: "layerResize", sx, sy, ox: sel.x, oy: sel.y, origScale: sel.scale || 1 };
        return;
      }
      if (Math.abs(sx - sel.x) < hw && Math.abs(sy - sel.y) < hh) {
        this.dragInfo = { kind: "layerMove", sx, sy, ox: sel.x, oy: sel.y };
        return;
      }
    }

    for (let i = this.tracks.length - 1; i >= 0; i--) {
      const tr = this.tracks[i];
      if (tr.type === "cam" || tr.type === "bg" || this.curSec < tr.start || this.curSec > tr.start + tr.dur) continue;
      if (Math.abs(sx - tr.x) < 250 * (tr.scale || 1) && Math.abs(sy - tr.y) < 250 * (tr.scale || 1)) {
        this.selectLayer(i);
        this.dragInfo = { kind: "layerMove", sx, sy, ox: tr.x, oy: tr.y };
        return;
      }
    }
    this.deselectAll();
  },
  stageMove: function (e) {
    if (!this.dragInfo) return;
    if (e.cancelable) e.preventDefault();
    const cvs = document.getElementById("stage");
    const r = cvs.getBoundingClientRect();
    const pt = e.touches ? e.touches[0] : e;
    const sx = ((pt.clientX - r.left) / r.width) * 1920;
    const sy = ((pt.clientY - r.top) / r.height) * 1080;
    const d = this.dragInfo, sel = this.tracks[this.selIdx];
    if (!sel) return;

    if (d.kind === "layerMove") {
      sel.x = Math.round(d.ox + (sx - d.sx));
      sel.y = Math.round(d.oy + (sy - d.sy));
    } else if (d.kind === "layerResize") {
      const delta = ((sx - d.sx) + (sy - d.sy)) / 380;
      sel.scale = Math.max(0.01, Math.min(1000, +(d.origScale + delta).toFixed(3)));
      const sl = document.getElementById("sizeSl");
      if (sl) sl.value = Math.min(4, sel.scale);
    } else if (d.kind.startsWith("crop")) {
      const bx = d.baseX, by = d.baseY, minExtent = 0.000000001;
      sel.cropMask = "manual";
      // Store signed coordinates relative to the layer center. This lets either
      // crop edge pass completely across the center without hitting a hard stop.
      if (d.axes.includes("x")) {
        const anchor = (d.anchorX - sel.x) / bx;
        const pointer = (sx + (d.offsetX || 0) - sel.x) / bx;
        sel.cropX1 = Math.min(pointer, anchor);
        sel.cropX2 = Math.max(pointer, anchor);
      }
      if (d.axes.includes("y")) {
        const anchor = (d.anchorY - sel.y) / by;
        const pointer = (sy + (d.offsetY || 0) - sel.y) / by;
        sel.cropY1 = Math.min(pointer, anchor);
        sel.cropY2 = Math.max(pointer, anchor);
      }
      // Keep legacy fields populated for old project compatibility; rendering
      // now uses the signed crop coordinates above.
      sel.cropL = Math.max(minExtent, -sel.cropX1);
      sel.cropR = Math.max(minExtent, sel.cropX2);
      sel.cropT = Math.max(minExtent, -sel.cropY1);
      sel.cropB = Math.max(minExtent, sel.cropY2);
      sel.cropW = Math.max(minExtent, (sel.cropX2-sel.cropX1)/2);
      sel.cropH = Math.max(minExtent, (sel.cropY2-sel.cropY1)/2);
    } else if (d.kind === "camMove") {
      const obj = d.node === "Z" ? sel.camPathZ : sel.camPathA;
      obj.x = Math.round(d.ox + (sx - d.sx));
      obj.y = Math.round(d.oy + (sy - d.sy));
      sel.x = obj.x; sel.y = obj.y;
    } else if (d.kind === "camResize") {
      const obj = d.node === "Z" ? sel.camPathZ : sel.camPathA;
      const halfW = Math.max(120, Math.abs(sx - obj.x));
      obj.scale = Math.max(0.4, Math.min(4.5, +(960 / halfW).toFixed(2)));
      sel.scale = obj.scale;
    }
    this.requestDraw();
  },
  stageUp: function () {
    if (this._cropOutsideMove) {
      window.removeEventListener("mousemove", this._cropOutsideMove);
      window.removeEventListener("touchmove", this._cropOutsideMove);
      this._cropOutsideMove = null;
    }
    if (this.dragInfo) {
      this.dragInfo = null;
      this.queueSave();
    }
  },
  flipSel: function () {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t.flipX = (t.flipX === -1) ? 1 : -1;
    this.queueSave(); this.requestDraw();
  },
  toggleChroma: function () {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    const modes = ["none", "blue", "green"];
    const next = modes[(modes.indexOf(t.chroma || "none") + 1) % 3];
    t.chroma = next;
    const btn = document.getElementById("chromaBtn");
    if (btn) btn.textContent = next === "none" ? "Chroma Key" : (next === "blue" ? "Blue Off" : "Green Off");
    this.queueSave(); this.requestDraw();
  },
  applyChromaKey: function (sourceEl, w, h, mode) {
    const cc = this.chromaCvs;
    cc.width = w; cc.height = h;
    const cx = cc.getContext("2d", { willReadFrequently: true });
    cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = "high";
    cx.drawImage(sourceEl, 0, 0, w, h);
    const id = cx.getImageData(0, 0, w, h);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (mode === "blue") {
        const diff = b - Math.max(r, g);
        if (b > 95 && diff > 25) {
          d[i + 3] = diff > 65 ? 0 : Math.round(255 * (1 - (diff - 25) / 40));
          d[i + 2] = Math.min(b, Math.max(r, g));
        }
      } else if (mode === "green") {
        const diff = g - Math.max(r, b);
        if (g > 95 && diff > 25) {
          d[i + 3] = diff > 65 ? 0 : Math.round(255 * (1 - (diff - 25) / 40));
          d[i + 1] = Math.min(g, Math.max(r, b));
        }
      }
    }
    cx.putImageData(id, 0, 0);
    return cc;
  },
  addCameraShot: function () {
    this.addClip("cam", "2D Camera (A→Z)", -1);
    this.setCamNode("A");
  },
  nudge: function (dx, dy) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t.x += dx; t.y += dy;
    this.syncCamNode(); this.queueSave(); this.requestDraw();
  },
  resizeSel: function (delta) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t.scale = Math.max(0.05, Math.min(8.0, +((t.scale || 1) + delta).toFixed(2)));
    const sl = document.getElementById("sizeSl");
    if (sl) sl.value = Math.min(4, t.scale);
    this.syncCamNode(); this.queueSave(); this.requestDraw();
  },
  setProp: function (prop, val) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t[prop] = (typeof val === "string" && isNaN(val)) ? val : +val;
    if (prop === "cropMask" && val === "none") {
      t.cropL = t.cropR = t.cropT = t.cropB = 1;
      t.cropX1 = t.cropY1 = -1; t.cropX2 = t.cropY2 = 1;
      t.cropW = t.cropH = 1;
    }
    if (prop === "txtText") t.label = "💬 " + val.slice(0, 14);
    if (prop === "cropMask" && val === "none") { t.cropW = 1; t.cropH = 1; }
    this.syncCamNode(); this.queueSave(); this.renderTracks(); this.requestDraw();
  },
  populateAttachList: function () {
    const sel = document.getElementById("attachTargetSel");
    const cur = this.tracks[this.selIdx];
    if (!sel || !cur) return;
    sel.innerHTML = `<option value="">-- None (Free Layer) --</option>` +
      this.tracks.filter(x => x.id !== cur.id && x.type !== "cam" && x.type !== "bg")
        .map(x => `<option value="${x.id}" ${cur.parentId === x.id ? "selected" : ""}>${x.label}</option>`).join("");
  },
  setAttach: function (parentId) {
    const cur = this.tracks[this.selIdx];
    if (!cur) return;
    cur.parentId = parentId || "";
    const par = this.tracks.find(x => x.id === parentId);
    if (par) {
      cur.parentOffX = cur.x - par.x;
      cur.parentOffY = cur.y - par.y;
    }
    this.queueSave(); this.requestDraw();
  },
  moveLayerOrder: function (dir) {
    const i = this.selIdx, j = i + dir;
    if (i < 0 || j < 0 || j >= this.tracks.length) return;
    const tmp = this.tracks[i]; this.tracks[i] = this.tracks[j]; this.tracks[j] = tmp;
    this.selIdx = j;
    this.queueSave(); this.renderTracks(); this.requestDraw();
  },
  shiftClipTime: function (deltaSec) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t.start = Math.max(0, +(t.start + deltaSec).toFixed(1));
    this.syncTimelineEnd(); this.queueSave(); this.renderTracks(); this.requestDraw();
  },
  resizeDur: function (deltaSec) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t.dur = Math.max(0.5, +(t.dur + deltaSec).toFixed(1));
    this.syncTimelineEnd(); this.queueSave(); this.renderTracks(); this.requestDraw();
  },
  replaceSelected: async function (inp) {
    const t = this.tracks[this.selIdx];
    const f = inp.files[0];
    if (!t || !f) return;
    if (/\.(mp4|webm|mov)$/i.test(f.name)) {
      const vid = document.createElement("video");
      vid.src = URL.createObjectURL(f); vid.muted = true; vid.playsInline = true;
      vid.onloadedmetadata = () => {
        t.type = "vid"; t.label = f.name; t.item = { name: f.name, vid, dur: vid.duration || 5 }; t.lastCvs = null;
        vid.currentTime = 0.05; vid.onseeked = () => { this.queueSave(); this.renderTracks(); this.requestDraw(); };
      };
    } else {
      const img = /\.psd$/i.test(f.name) ? await this.decodePsdToImg(f) : new Image();
      if (!/\.psd$/i.test(f.name)) {
        img.src = await new Promise(res => { const rd = new FileReader(); rd.onload = () => res(rd.result); rd.readAsDataURL(f); });
        await new Promise(r => { img.onload = r; img.onerror = r; });
      }
      if (t.type !== "bg") t.type = "img";
      t.label = (t.type === "bg" ? "🖼️ BG: " : "") + f.name;
      t.item = { name: f.name, img }; t.lastCvs = null;
      this.queueSave(); this.renderTracks(); this.requestDraw();
    }
    inp.value = "";
  },
  setPathPoint: function (point) {
    const t = this.tracks[this.selIdx];
    if (!t || t.type === "cam") return alert("Pehle koi non-camera layer select karein!");
    const pose = { x: t.x, y: t.y, scale: t.scale, rot: t.rot || 0, flipX: t.flipX || 1, opacity: t.opacity == null ? 1 : t.opacity };
    if (point === "A") t.pathA = pose;
    else t.pathZ = pose;
    this.queueSave(); this.renderTracks(); this.requestDraw();
  },
  clearPath: function () {
    const t = this.tracks[this.selIdx];
    if (!t) return alert("Pehle koi layer select karein!");
    if (!t.pathA && !t.pathZ) return;
    if (!confirm("Is layer ki Path A / Path Z animation hata dein?")) return;
    delete t.pathA; delete t.pathZ;
    this.queueSave(); this.renderTracks(); this.requestDraw();
  },
  addKeyframe: function () {
    const t = this.tracks[this.selIdx];
    if (!t) return alert("Pehle koi layer select karein!");
    const f = Math.round(this.curSec * this.fps);
    t.keyframes[f] = { x: t.x, y: t.y, scale: t.scale, rot: t.rot, flipX: t.flipX || 1, opacity: t.opacity };
    this.queueSave(); this.renderTracks();
  },
  delKeyframe: function () {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    const f = Math.round(this.curSec * this.fps);
    const keys = Object.keys(t.keyframes || {}).map(Number);
    if (!keys.length) return;
    let near = keys[0];
    keys.forEach(k => { if (Math.abs(k - f) < Math.abs(near - f)) near = k; });
    if (Math.abs(near - f) <= 8) {
      delete t.keyframes[near];
      this.queueSave(); this.renderTracks(); this.requestDraw();
    }
  },
  splitClip: function () {
    if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO._timelineSelected && FRUXA_2D_AUDIO.au) {
      const duration = Number(FRUXA_2D_AUDIO.au.duration);
      const cut = +this.curSec.toFixed(2);
      if (!isFinite(duration) || cut <= 0 || cut >= duration) {
        const st = document.getElementById("audioStat");
        if (st) st.textContent = "Split ke liye playhead ko Music Layer ke andar rakhein.";
        return;
      }
      const cuts = FRUXA_2D_AUDIO._timelineCuts || (FRUXA_2D_AUDIO._timelineCuts = []);
      if (cuts.some(v => Math.abs(v - cut) < 0.04)) return;
      cuts.push(cut); cuts.sort((a,b)=>a-b);
      this.queueSave(); this.renderTracks();
      const st = document.getElementById("audioStat");
      if (st) st.textContent = "✂️ Music Layer split ho gayi.";
      return;
    }
    const t = this.tracks[this.selIdx];
    const cut = +this.curSec.toFixed(2);
    if (!t || !Number.isFinite(Number(t.start)) || !Number.isFinite(Number(t.dur)) ||
        cut <= Number(t.start) + 0.04 || cut >= Number(t.start) + Number(t.dur) - 0.04) {
      const lbl = document.getElementById("timeLbl");
      if (lbl) lbl.textContent = "Playhead ko selected layer ke andar rakhein";
      return;
    }
    const firstDur = +(cut - Number(t.start)).toFixed(2);
    const secondDur = +(Number(t.dur) - firstDur).toFixed(2);
    const copy = { ...t, id: "trk_" + Date.now() + "_" + this.selIdx,
      start: cut, dur: secondDur,
      keyframes: JSON.parse(JSON.stringify(t.keyframes || {})) };
    t.dur = firstDur;
    this.tracks.splice(this.selIdx + 1, 0, copy);
    this.syncTimelineEnd(); this.queueSave(); this.renderTracks(); this.requestDraw();
  },
  delSelected: function () {
    if (this.selIdx < 0) return;
    this.tracks.splice(this.selIdx, 1);
    this.deselectAll();
    this.syncTimelineEnd(); this.queueSave(); this.renderTracks(); this.requestDraw();
  },
  scrubEvent: function (e) {
    if (e.type === "touchmove" && e.cancelable) e.preventDefault();
    if (e.target && e.target.closest && e.target.closest(".clip-bar") && e.type === "click") return;
    const box = document.getElementById("nleTracks");
    if (!box) return;
    const r = box.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const ratio = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    this.seek(ratio * this.totalSec, true);
  },
  seek: function (sec, fastScrub) {
    this.curSec = Math.max(0, Math.min(this.totalSec, +sec));
    const lbl = document.getElementById("timeLbl");
    if (lbl) lbl.textContent = `${this.fmtClock(this.curSec)} / ${this.fmtClock(this.totalSec)}`;
    const timelineBox = document.getElementById("nleTracks");
    if (timelineBox) {
      this._timelineProgramScroll = true;
      timelineBox.scrollLeft = this.curSec * 70;
      requestAnimationFrame(() => { this._timelineProgramScroll = false; });
    }
    if (!fastScrub && window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au) {
      try { FRUXA_2D_AUDIO.au.currentTime = this.curSec; } catch (e) {}
    }
    this.tracks.forEach(t => {
      if (t.type === "vid" && t.item && t.item.vid && this.curSec >= t.start && this.curSec <= t.start + t.dur) {
        try {
          const spd = t.speed || 1;
          let rel = (this.curSec - t.start) * spd;
          const vd = t.item.vid.duration || t.dur;
          if (t.pingPong) {
            const cyc = rel % (vd * 2);
            rel = cyc > vd ? (vd * 2 - cyc) : cyc;
          } else rel = rel % vd;
          t.item.vid.currentTime = Math.max(0, rel);
        } catch (e) {}
      }
    });
    if (!fastScrub) this.renderTracks();
    this.requestDraw();
  },
  togglePlay: function () {
    this.playing = !this.playing;
    const b = document.getElementById("nlePlayBtn");
    if (b) b.textContent = this.playing ? "⏸" : "▶";
    if (!this.playing) {
      cancelAnimationFrame(this.rafId);
      if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au) FRUXA_2D_AUDIO.au.pause();
      this.tracks.forEach(t => {
        if (t.type === "vid" && t.item && t.item.vid) {
          t.item.vid.pause();
          t._nleWasActive = false;
        }
      });
      this.renderTracks();
      this.requestDraw();
      return;
    }
    const au = window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au;
    if (au) {
      try {
        au.currentTime = Math.min(this.curSec, isFinite(au.duration) ? au.duration : this.curSec);
        const pp = au.play();
        if (pp && pp.catch) pp.catch(() => {});
      } catch (e) {}
    }
    this.lastTick = performance.now();
    this._lastPlaybackPaint = 0;
    const loop = (now) => {
      if (!this.playing) return;
      const dt = Math.max(0, (now - this.lastTick) / 1000);
      this.lastTick = now;
      // Audio's native clock is the master whenever it is actively playing.
      if (au && !au.paused && !au.ended && isFinite(au.currentTime)) this.curSec = au.currentTime;
      else this.curSec += dt;
      if (this.curSec >= this.totalSec) {
        this.curSec = 0;
        if (au) {
          try { au.currentTime = 0; const pp = au.play(); if (pp && pp.catch) pp.catch(() => {}); } catch (e) {}
        }
      }
      if (now - this._lastPlaybackPaint >= 16) {
        this._lastPlaybackPaint = now;
        const lbl = document.getElementById("timeLbl");
        if (lbl) lbl.textContent = `${this.fmtClock(this.curSec)} / ${this.fmtClock(this.totalSec)}`;
        const scrollBox = document.getElementById("nleTracks");
        if (scrollBox) {
          const targetScroll = Math.max(0, this.curSec * 70);
          if (Math.abs(scrollBox.scrollLeft - targetScroll) > 1.5) {
            this._timelineProgramScroll = true;
            scrollBox.scrollLeft = targetScroll;
            requestAnimationFrame(() => { this._timelineProgramScroll = false; });
          }
        }
        this.tracks.forEach(t => {
          if (t.type !== "vid" || !t.item || !t.item.vid) return;
          const v = t.item.vid;
          const active = this.curSec >= t.start && this.curSec < t.start + t.dur;
          if (active) {
            const rel = Math.max(0, (this.curSec - t.start) * (t.speed || 1));
            if (!t._nleWasActive || Math.abs((v.currentTime || 0) - rel) > 0.45) {
              try { v.currentTime = Math.min(rel, Math.max(0, (v.duration || rel) - 0.04)); } catch (e) {}
            }
            v.playbackRate = t.speed || 1;
            if (v.paused) { const pp = v.play(); if (pp && pp.catch) pp.catch(() => {}); }
          } else if (!v.paused) v.pause();
          t._nleWasActive = active;
        });
        this.drawStage();
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  },
  getInterp: function (t, f) {
    if (t.pathA && t.pathZ) {
      const sec = f / this.fps;
      const raw = Math.max(0, Math.min(1, (sec - t.start) / Math.max(0.1, t.dur)));
      const r = raw * raw * (3 - 2 * raw);
      const a = t.pathA, z = t.pathZ;
      return { ...t,
        x: a.x + (z.x - a.x) * r,
        y: a.y + (z.y - a.y) * r,
        scale: a.scale + (z.scale - a.scale) * r,
        rot: (a.rot || 0) + ((z.rot || 0) - (a.rot || 0)) * r,
        flipX: raw < 1 ? (a.flipX || 1) : (z.flipX || 1),
        opacity: (a.opacity == null ? 1 : a.opacity) + ((z.opacity == null ? 1 : z.opacity) - (a.opacity == null ? 1 : a.opacity)) * r
      };
    }
    const keys = Object.keys(t.keyframes || {}).map(Number).sort((a, b) => a - b);
    if (!keys.length) return { ...t };
    if (f <= keys[0]) return { ...t, ...t.keyframes[keys[0]] };
    if (f >= keys[keys.length - 1]) return { ...t, ...t.keyframes[keys[keys.length - 1]] };
    for (let i = 0; i < keys.length - 1; i++) {
      if (f >= keys[i] && f <= keys[i + 1]) {
        const r = (f - keys[i]) / (keys[i + 1] - keys[i]);
        const a = t.keyframes[keys[i]], b = t.keyframes[keys[i + 1]];
        return { ...t, x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r, scale: a.scale + (b.scale - a.scale) * r, rot: a.rot + (b.rot - a.rot) * r, flipX: a.flipX || 1, opacity: a.opacity + (b.opacity - a.opacity) * r };
      }
    }
    return { ...t };
  },
  getCamAZ: function (camTrack, sec) {
    const a = camTrack.camPathA || { x: 960, y: 540, scale: 1 };
    const z = camTrack.camPathZ || a;
    const raw = Math.max(0, Math.min(1, (sec - camTrack.start) / Math.max(0.1, camTrack.dur)));
    const r = raw * raw * (3 - 2 * raw);
    return { x: a.x + (z.x - a.x) * r, y: a.y + (z.y - a.y) * r, scale: a.scale + (z.scale - a.scale) * r };
  },
  applyLayerAnim: function (t, p, sec) {
    const rel = sec - t.start;
    const rem = (t.start + t.dur) - sec;
    const inDur = Math.min(0.6, t.dur * 0.35), outDur = Math.min(0.6, t.dur * 0.35);
    if (t.animIn && t.animIn !== "none" && rel < inDur) {
      const k = Math.max(0, rel / inDur);
      if (t.animIn === "fade") p.opacity *= k;
      else if (t.animIn === "pop") p.scale *= (0.2 + 0.8 * k);
      else if (t.animIn === "slideR") p.x -= (1 - k) * 450;
      else if (t.animIn === "slideL") p.x += (1 - k) * 450;
      else if (t.animIn === "slideU") p.y += (1 - k) * 350;
    }
    if (t.animOut && t.animOut !== "none" && rem < outDur) {
      const k = Math.max(0, rem / outDur);
      if (t.animOut === "fade") p.opacity *= k;
      else if (t.animOut === "slideR") p.x += (1 - k) * 450;
      else if (t.animOut === "slideL") p.x -= (1 - k) * 450;
      else if (t.animOut === "slideU") p.y -= (1 - k) * 350;
    }
    if (t.animLoop && t.animLoop !== "none") {
      if (t.animLoop === "pulse") p.scale *= (1 + 0.08 * Math.sin(rel * 6));
      else if (t.animLoop === "float") p.y += Math.sin(rel * 4) * 22;
      else if (t.animLoop === "shake") p.x += Math.sin(rel * 28) * 14;
    }
    if (t.parentId) {
      const par = this.tracks.find(x => x.id === t.parentId);
      if (par) {
        const pp = this.getInterp(par, Math.round(sec * this.fps));
        p.x = pp.x + (t.parentOffX || 0);
        p.y = pp.y + (t.parentOffY || 0);
      }
    }
  },
  cacheSource: function (t, src, w, h) {
    if (!src || !w || !h) return;
    const isVideo = src.tagName === "VIDEO";
    const now = performance.now();
    if (t._lastCacheSource === src && t._lastCacheW === w && t._lastCacheH === h) {
      if (!isVideo || now - (t._lastCacheAt || 0) < 250) return;
    }
    if (!t.lastCvs) t.lastCvs = document.createElement("canvas");
    if (t.lastCvs.width !== w) t.lastCvs.width = w;
    if (t.lastCvs.height !== h) t.lastCvs.height = h;
    const cacheCtx = t.lastCvs.getContext("2d");
    if (!cacheCtx) return;
    cacheCtx.drawImage(src, 0, 0, w, h);
    t._lastCacheSource = src;
    t._lastCacheW = w;
    t._lastCacheH = h;
    t._lastCacheAt = now;
  },
  drawStageTo: function (c, w, h, sec) {
    c.save();
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";
    c.clearRect(0, 0, w, h);
    c.fillStyle = "#0b1121";
    c.fillRect(0, 0, w, h);
    c.scale(w / 1920, h / 1080);
    const f = Math.round(sec * this.fps);
    const camTrack = this.tracks.find(t => t.type === "cam" && sec >= t.start && sec <= t.start + t.dur);
    const camEditing = (w === 1280 && !this.playing && this.tracks[this.selIdx] && this.tracks[this.selIdx].type === "cam");
    if (camTrack && !camEditing) {
      const cp = Object.keys(camTrack.keyframes || {}).length ? this.getInterp(camTrack, f) : this.getCamAZ(camTrack, sec);
      c.translate(960, 540);
      c.scale(cp.scale || 1, cp.scale || 1);
      c.translate(-(cp.x || 960), -(cp.y || 540));
    }
    this.tracks.forEach((t, idx) => {
      if (t.type === "cam") return;
      const isSelectedLayer = idx === this.selIdx;
      const canvasEditMode = !this.playing && w === 1280;
      const outsideClip = sec < t.start || sec > t.start + t.dur;
      if (!canvasEditMode && outsideClip) return;
      const layerSec = canvasEditMode
        ? Math.max(t.start, Math.min(sec, t.start + t.dur))
        : sec;
      const p = this.getInterp(t, Math.round(layerSec * this.fps));
      // In edit mode, keep every existing layer visible on the canvas,
      // without applying timeline entrance/exit fades while outside its clip.
      if (!(canvasEditMode && outsideClip)) this.applyLayerAnim(t, p, layerSec);
      const localF = Math.max(0, Math.round((layerSec - t.start) * this.fps * (t.speed || 1)));
      const fx = p.flipX || t.flipX || 1;
      c.save();
      c.globalAlpha = Math.max(0, Math.min(1, p.opacity != null ? p.opacity : 1));
      c.globalCompositeOperation = t.blend || "source-over";
      const br = t.fxBright ?? 100, ct = t.fxCont ?? 100, st = t.fxSat ?? 100, bl = t.fxBlur ?? 0;
      if (br !== 100 || ct !== 100 || st !== 100 || bl !== 0) {
        c.filter = `brightness(${br}%) contrast(${ct}%) saturate(${st}%) blur(${bl}px)`;
      }
      if (t.cropMask === "circle") {
        c.beginPath(); c.arc(p.x, p.y, 260 * (p.scale || 1), 0, Math.PI * 2); c.clip();
      } else if (t.cropMask === "box" || t.cropMask === "manual") {
        const img = t.item && (t.item.img || (t.item.animFrames && t.item.animFrames[0]));
        const iw = t.type === "bg" ? 1920 : (t.type === "vid" ? 1280 : Math.min(1080, img && (img.naturalWidth || img.width) || 1080));
        const ih = t.type === "bg" ? 1080 : (t.type === "vid" ? 720 : (img && (img.naturalHeight || img.height) || iw));
        const bx = iw * 0.5 * (p.scale || 1), by = ih * 0.5 * (p.scale || 1);
        const x1 = t.cropX1 ?? -(t.cropL ?? t.cropW ?? 0.8), x2 = t.cropX2 ?? (t.cropR ?? t.cropW ?? 0.8);
        const y1 = t.cropY1 ?? -(t.cropT ?? t.cropH ?? 0.8), y2 = t.cropY2 ?? (t.cropB ?? t.cropH ?? 0.8);
        c.beginPath(); c.rect(p.x + bx*x1, p.y + by*y1, bx*(x2-x1), by*(y2-y1)); c.clip();
      }
      if (t.type === "txt") {
        c.translate(p.x, p.y); c.scale(p.scale || 1, p.scale || 1);
        const msg = t.txtText || "Hello!";
        c.font = "bold 46px system-ui";
        const tw = Math.max(220, c.measureText(msg).width + 70);
        c.fillStyle = t.txtBg || "#fde047";
        c.beginPath(); c.roundRect(-tw / 2, -55, tw, 110, 28); c.fill();
        c.strokeStyle = "#0f172a"; c.lineWidth = 5; c.stroke();
        c.fillStyle = t.txtColor || "#0f172a"; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(msg, 0, 0);
      } else if (t.type === "char" && t.item && t.item.liveFla) {
        c.translate(p.x, p.y); c.rotate((p.rot || 0) * Math.PI / 180); c.scale((p.scale || 1) * fx, p.scale || 1);
        t.item.liveFla.drawAt(c, localF, 650, 650);
      } else if (t.type === "char" && t.item && t.item.rig) {
        c.translate(p.x, p.y); c.scale(fx, 1); c.translate(-p.x, -p.y);
        FRUXA_RIG.drawRig(c, t.item.rig, t.item.action, localF, p.x, p.y, p.scale, p.rot, p.opacity);
      } else if ((t.type === "char" || t.type === "img" || t.type === "bg") && t.item) {
        const framesArr = t.item.animFrames && t.item.animFrames.length ? t.item.animFrames : (t.item.img ? [t.item.img] : []);
        const curImg = framesArr.length ? framesArr[Math.floor(localF / 3) % framesArr.length] : null;
        const readyImg = (curImg && curImg.complete && curImg.naturalWidth > 0) ? curImg : t.lastCvs;
        if (readyImg) {
          c.translate(p.x, p.y); c.rotate((p.rot || 0) * Math.PI / 180); c.scale((p.scale || 1) * fx, p.scale || 1);
          const iw = t.type === "bg" ? 1920 : Math.min(1080, readyImg.naturalWidth || readyImg.width || 420);
          const ih = t.type === "bg" ? 1080 : (readyImg.naturalHeight || readyImg.height || 420) * (iw / (readyImg.naturalWidth || readyImg.width || 420));
          if (curImg && curImg.complete && curImg.naturalWidth > 0) this.cacheSource(t, curImg, Math.round(iw), Math.round(ih));
          const srcEl = (t.chroma && t.chroma !== "none") ? this.applyChromaKey(readyImg, Math.round(iw), Math.round(ih), t.chroma) : readyImg;
          c.drawImage(srcEl, -iw / 2, -ih / 2, iw, ih);
        }
      } else if (t.type === "vid" && t.item && t.item.vid) {
        c.translate(p.x, p.y); c.rotate((p.rot || 0) * Math.PI / 180); c.scale((p.scale || 1) * fx, p.scale || 1);
        const vReady = t.item.vid.readyState >= 2;
        if (vReady) this.cacheSource(t, t.item.vid, 1280, 720);
        const drawVid = vReady ? t.item.vid : t.lastCvs;
        if (drawVid) {
          const srcEl = (t.chroma && t.chroma !== "none") ? this.applyChromaKey(drawVid, 1280, 720, t.chroma) : drawVid;
          c.drawImage(srcEl, -640, -360, 1280, 720);
        }
      }
      c.restore();
      if (idx === this.selIdx && !this.playing && w === 1280 && t.type !== "bg") {
        const img = t.item && (t.item.img || (t.item.animFrames && t.item.animFrames[0]));
        const iw = t.type === "bg" ? 1920 : (t.type === "vid" ? 1280 : Math.min(1080, img && (img.naturalWidth || img.width) || 1080));
        const ih = t.type === "bg" ? 1080 : (t.type === "vid" ? 720 : (img && (img.naturalHeight || img.height) || iw));
        const bx = iw * 0.5 * (p.scale || 1), by = ih * 0.5 * (p.scale || 1);
        const x1 = t.cropX1 ?? -(t.cropL ?? t.cropW ?? 1), x2 = t.cropX2 ?? (t.cropR ?? t.cropW ?? 1);
        const y1 = t.cropY1 ?? -(t.cropT ?? t.cropH ?? 1), y2 = t.cropY2 ?? (t.cropB ?? t.cropH ?? 1);
        const left = p.x+bx*x1, right = p.x+bx*x2, upper = p.y+by*y1, lower = p.y+by*y2;
        c.save();
        c.setLineDash([12, 8]); c.strokeStyle = "#fde047"; c.lineWidth = 4;
        c.strokeRect(left, upper, right-left, lower-upper); c.setLineDash([]);
        c.fillStyle = "#fde047";
        const handles = [
          [left,upper,"↖"], [(left+right)/2,upper,"↕"], [right,upper,"↗"],
          [right,(upper+lower)/2,"↔"], [right,lower,"↘"], [(left+right)/2,lower,"↕"],
          [left,lower,"↙"], [left,(upper+lower)/2,"↔"]
        ];
        const radius = 22;
        handles.forEach(([hx,hy])=>{c.beginPath();c.arc(hx,hy,radius,0,Math.PI*2);c.fill();});
        c.fillStyle = "#020617"; c.font = "bold 18px system-ui"; c.textAlign = "center"; c.textBaseline = "middle";
        handles.forEach(([hx,hy,symbol])=>c.fillText(symbol,hx,hy));
        c.restore();
      }
    });
    if (camEditing && camTrack) {
      const drawBox = (nodeObj, col, tag) => {
        const bw = 1920 / (nodeObj.scale || 1), bh = 1080 / (nodeObj.scale || 1);
        const bx = nodeObj.x - bw / 2, by = nodeObj.y - bh / 2;
        c.save();
        c.strokeStyle = col; c.lineWidth = 6;
        c.strokeRect(bx, by, bw, bh);
        c.fillStyle = col; c.beginPath(); c.roundRect(bx, by, 140, 48, 10); c.fill();
        c.fillStyle = "#020617"; c.font = "bold 30px system-ui"; c.fillText("Path " + tag, bx + 16, by + 34);
        c.fillStyle = col; c.beginPath(); c.arc(bx + bw, by + bh, 24, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#020617"; c.font = "bold 22px system-ui"; c.textAlign = "center"; c.fillText("↔", bx + bw, by + bh + 7);
        c.restore();
      };
      if (camTrack.camPathA) drawBox(camTrack.camPathA, "#fde047", "A");
      if (camTrack.camPathZ) drawBox(camTrack.camPathZ, "#38bdf8", "Z");
    }
    c.restore();
  },
  drawStage: function () {
    const cvs = document.getElementById("stage");
    if (!cvs) return;
    if (cvs.width !== 1280) { cvs.width = 1280; cvs.height = 720; }
    this.drawStageTo(cvs.getContext("2d", { alpha: false }), 1280, 720, this.curSec);
  },
  timelineScroll: function () {
    const box = document.getElementById("nleTracks");
    if (!box || this._timelineProgramScroll) return;
    const sec = Math.max(0, Math.min(this.totalSec, box.scrollLeft / 70));
    this.curSec = sec;
    const lbl = document.getElementById("timeLbl");
    if (lbl) lbl.textContent = `${this.fmtClock(this.curSec)} / ${this.fmtClock(this.totalSec)}`;
    if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au) {
      try { if (Math.abs(FRUXA_2D_AUDIO.au.currentTime - sec) > 0.18) FRUXA_2D_AUDIO.au.currentTime = sec; } catch (e) {}
    }
    this.requestDraw();
  },
  timelinePanDown: function (e) {
    // Empty timeline area is the dedicated horizontal pan surface.
    // Layer clips keep their own move/trim pointer handling.
    if (e.target.closest && e.target.closest(".clip-bar")) return;
    if (e.button !== undefined && e.button !== 0) return;
    this._timelinePan = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, startScroll: e.currentTarget.scrollLeft, moved: false };
    if (e.pointerType === "touch") e.preventDefault();
    if (e.currentTarget.setPointerCapture && e.pointerId !== undefined) e.currentTarget.setPointerCapture(e.pointerId);
  },
  timelinePanMove: function (e) {
    const p = this._timelinePan;
    if (!p || (e.pointerId !== undefined && e.pointerId !== p.pointerId)) return;
    const dx = e.clientX - p.startX;
    if (Math.abs(dx) > 4) p.moved = true;
    if (p.moved) {
      e.preventDefault();
      e.currentTarget.scrollLeft = Math.max(0, p.startScroll - dx);
    }
  },
  timelinePanUp: function (e) {
    if (this._timelinePan && (e.pointerId === undefined || e.pointerId === this._timelinePan.pointerId)) {
      const pan = this._timelinePan;
      this._timelinePan = null;
      if (pan.moved) this._suppressTimelineClick = true;
      else {
        const box = document.getElementById("nleTracks");
        if (box && e.clientX != null) {
          const sec = Math.max(0, Math.min(this.totalSec,
            (box.scrollLeft + e.clientX - box.getBoundingClientRect().left - box.clientWidth / 2) / 70));
          this.deselectAll();
          this.seek(sec, false);
        }
      }
    }
  },
  clipPointerDown: function (e, index) {
    const t = this.tracks[index];
    if (!t) return;
    e.preventDefault();
    e.stopPropagation();
    // Keep the active pointer target attached while changing layer selection.
    // Every timeline layer, including camera and background, uses the same
    // select / move / right-edge trim interaction.
    this.selectLayer(index, true);
    const liveEl = e.currentTarget;
    if (!liveEl) return;
    liveEl.style.border = "2.5px solid #fde047";
    const rect = liveEl.getBoundingClientRect();
    const edge = Math.min(38, Math.max(22, rect.width * 0.16));
    const localX = e.clientX - rect.left;
    // Only the final/right edge trims duration; the beginning always moves the layer.
    const mode = localX >= rect.width - edge ? "right" : "move";
    const scrollBox = document.getElementById("nleTracks");
    const touchLongMove = e.pointerType === "touch" && mode === "move";
    const drag = this._clipPointer = { index, mode: touchLongMove ? "pending" : mode, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX,
      originalStart: t.start || 0, originalDur: t.dur || 0,
      startScroll: scrollBox ? scrollBox.scrollLeft : 0, autoScrollFrame: 0, pendingLongPress: touchLongMove };
    if (liveEl.setPointerCapture) liveEl.setPointerCapture(e.pointerId);
    liveEl.style.touchAction = "none";
    if (touchLongMove) {
      drag.longPressTimer = setTimeout(() => {
        if (this._clipPointer !== drag || !drag.pendingLongPress) return;
        drag.pendingLongPress = false;
        drag.mode = "move";
        drag.longPressed = true;
        drag.startX = drag.lastX;
        drag.originalStart = t.start || 0;
        drag.originalDur = t.dur || 0;
        drag.startScroll = scrollBox ? scrollBox.scrollLeft : 0;
        liveEl.style.cursor = "grabbing";
        liveEl.style.filter = "brightness(1.2)";
      }, 380);
    }
  },
  clipPointerMove: function (e) {
    const d = this._clipPointer;
    if (!d || e.pointerId !== d.pointerId) return;
    e.preventDefault(); e.stopPropagation();
    const t = this.tracks[d.index];
    if (!t) return;
    if (d.pendingLongPress) {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 12) {
        // A normal finger swipe over a clip pans the timeline. A long press
        // still picks the layer up and moves it.
        clearTimeout(d.longPressTimer);
        d.pendingLongPress = false;
        d.mode = "pan";
      } else return;
    }
    d.lastX = e.clientX;
    if (d.mode === "pan") {
      const panBox = document.getElementById("nleTracks");
      if (panBox) panBox.scrollLeft = Math.max(0, d.startScroll - (e.clientX - d.startX));
      return;
    }
    // Keep scrolling while the pointer stays near a viewport edge, even if
    // the finger/mouse pauses there; movement is recalculated every frame.
    const scrollBox = document.getElementById("nleTracks");
    const applyDragPosition = () => {
      if (this._clipPointer !== d || !scrollBox) return;
      const vr = scrollBox.getBoundingClientRect();
      const edgeZone = Math.min(88, Math.max(58, vr.width * 0.14));
      let speed = 0;
      if (d.lastX > vr.right - edgeZone) speed = Math.min(34, 5 + (d.lastX - (vr.right - edgeZone)) * 0.7);
      else if (d.lastX < vr.left + edgeZone) speed = -Math.min(34, 5 + ((vr.left + edgeZone) - d.lastX) * 0.7);
      if (speed && (speed > 0 || scrollBox.scrollLeft > 0)) {
        const before = scrollBox.scrollLeft;
        scrollBox.scrollLeft = Math.max(0, before + speed);
      }
      const scrollDelta = scrollBox.scrollLeft - (d.startScroll || 0);
      const delta = (d.lastX - d.startX + scrollDelta) / 70;
      const minDur = 0.1;
      if (d.mode === "move") t.start = Math.max(0, d.originalStart + delta);
      else if (d.mode === "left") {
        const end = d.originalStart + d.originalDur;
        t.start = Math.max(0, Math.min(end - minDur, d.originalStart + delta));
        t.dur = end - t.start;
      } else t.dur = Math.max(minDur, d.originalDur + delta);
      const neededEnd = t.start + t.dur;
      if (neededEnd > this.totalSec) {
        this.totalSec = Math.ceil(neededEnd * 10) / 10;
        const inner = document.querySelector("#nleTracks .nle-timeline-inner");
        if (inner) { inner.style.width = (scrollBox.clientWidth + this.totalSec * 70) + "px"; inner.style.minWidth = inner.style.width; }
        const lbl = document.getElementById("timeLbl");
        if (lbl) lbl.textContent = `${this.fmtClock(this.curSec)} / ${this.fmtClock(this.totalSec)}`;
      }
      const el = document.querySelector('.clip-bar[data-layer-index="' + d.index + '"]');
      if (el) {
        el.style.left = (Math.round(scrollBox.clientWidth / 2) + t.start * 70) + "px";
        el.style.width = Math.max(12, t.dur * 70) + "px";
      }
      d.autoScrollFrame = requestAnimationFrame(applyDragPosition);
    };
    if (!d.autoScrollFrame) d.autoScrollFrame = requestAnimationFrame(applyDragPosition);

  },
  clipPointerUp: function (e) {
    const d = this._clipPointer;
    if (!d || (e.pointerId !== undefined && e.pointerId !== d.pointerId)) return;
    if (d.longPressTimer) clearTimeout(d.longPressTimer);
    if (d.autoScrollFrame) cancelAnimationFrame(d.autoScrollFrame);
    this._clipPointer = null;
    this.syncTimelineEnd(); this.queueSave(); this.renderTracks(); this.requestDraw();
  },
  renderTracks: function () {
    const box = document.getElementById("nleTracks");
    if (!box) return;
    const pxPerSec = 70;
    const offsetX = Math.round(box.clientWidth / 2);
    // Keep half a viewport of empty runway at both timeline ends.
    // This lets the fixed center playhead travel from the first frame to the
    // actual end while the user swipes the timeline left or right.
    // Exactly one viewport of centering space plus the real timeline duration.
    // This prevents scrolling the playhead beyond the end into empty timeline.
    const timelineWidth = Math.max(1, box.clientWidth) + Math.max(0, this.totalSec) * pxPerSec;
    const oldScroll = box.scrollLeft;
    const contentHeight = Math.max(110, this.tracks.length * 31 + (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au ? 58 : 0) + 12);
    let html = `<div class="nle-timeline-inner" style="position:relative;width:${timelineWidth}px;min-width:${timelineWidth}px;height:${contentHeight}px;min-height:${contentHeight}px;padding:4px 0;box-sizing:border-box">
      <div id="nlePlayhead" style="position:sticky;left:50%;top:0;display:block;width:2.5px;height:110px;margin-left:-1px;margin-bottom:-110px;background:#ef4444;z-index:20;pointer-events:none"><div style="width:10px;height:10px;background:#ef4444;border-radius:50%;margin-left:-3.8px"></div></div>`;
    if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au) {
      const au = FRUXA_2D_AUDIO.au;
      const src = au.currentSrc || au.src || "";
      const peaks = FRUXA_2D_AUDIO._visualPeaks;
      // Calculate width before building fallback waveform bars.
      const audioWidth = Math.max(120, Math.ceil((isFinite(au.duration) && au.duration > 0 ? au.duration : this.totalSec) * pxPerSec));
      const ready = FRUXA_2D_AUDIO._visualPeaksSrc === src && Array.isArray(peaks) && peaks.length;
      const waveCount = Math.max(120, Math.min(480, Math.ceil(audioWidth / 4)));
      const bars = Array.from({length:waveCount},(_,i)=>{
        let v = 0;
        if (ready) {
          const from = Math.floor(i * peaks.length / waveCount);
          const to = Math.max(from + 1, Math.floor((i + 1) * peaks.length / waveCount));
          for (let j = from; j < to && j < peaks.length; j++) v = Math.max(v, peaks[j] || 0);
        } else v = i % 9 === 0 ? 0.012 : 0;
        const amp = v < 0.006 ? 2 : Math.max(3, Math.min(44, Math.round(Math.sqrt(v) * 48)));
        return `<i style="display:block;flex:1;min-width:1px;max-width:3px;height:${amp}px;background:${v < 0.006 ? "rgba(220,252,247,.24)" : "rgba(204,251,241,.98)"};border-radius:2px"></i>`;
      }).join("");
      const track = (FRUXA_2D_AUDIO.tracks || []).find(t => t.url === src || t.url === au.src || t.url === au.currentSrc);
      const name = track && track.name ? track.name : "Voice / Music";
      const audioSelected = !!FRUXA_2D_AUDIO._timelineSelected;
      const cutPoints = [0, ...(FRUXA_2D_AUDIO._timelineCuts || []).filter(v => v > 0 && v < (isFinite(au.duration) ? au.duration : this.totalSec)).sort((a,b)=>a-b), isFinite(au.duration) && au.duration > 0 ? au.duration : this.totalSec];
      for (let si = 0; si < cutPoints.length - 1; si++) {
        const segStart = cutPoints[si], segEnd = cutPoints[si + 1];
        const segWidth = Math.max(12, Math.ceil((segEnd - segStart) * pxPerSec));
        const fromIdx = ready ? Math.floor(segStart / Math.max(0.001, au.duration) * peaks.length) : 0;
        const toIdx = ready ? Math.max(fromIdx + 1, Math.ceil(segEnd / Math.max(0.001, au.duration) * peaks.length)) : waveCount;
        const segPeaks = ready ? peaks.slice(fromIdx, toIdx) : [];
        const segCount = Math.max(1, Math.min(480, Math.ceil(segWidth / 4)));
        const segBars = Array.from({length:segCount},(_,i)=>{
          const v = ready ? (segPeaks[Math.min(segPeaks.length-1,Math.floor(i*segPeaks.length/segCount))] || 0) : (i%9===0?0.012:0);
          const amp = v < 0.006 ? 2 : Math.max(3,Math.min(44,Math.round(Math.sqrt(v)*48)));
          return `<i style="display:block;flex:1;min-width:1px;max-width:3px;height:${amp}px;background:${v < 0.006 ? "rgba(220,252,247,.24)" : "rgba(204,251,241,.98)"};border-radius:2px"></i>`;
        }).join("");
        html += `<div class="clip-bar audio-clip-bar" onclick="FRUXA_2D_AUDIO.toggleTimelineSelect()" style="height:50px;width:${segWidth}px;left:${offsetX + Math.round(segStart * pxPerSec)}px;top:0;box-sizing:border-box;position:absolute;background:linear-gradient(90deg,#0f9f91,#0d9488);border:${audioSelected ? "2.5px solid #fde047" : "1px solid #2dd4bf"};border-radius:5px;padding:3px 7px;overflow:hidden;cursor:pointer;touch-action:pan-y;user-select:none">
          <div style="position:absolute;inset:0;display:flex;align-items:center;gap:1px;padding:3px 7px;pointer-events:none">${segBars}</div>
          <span style="position:relative;z-index:1;font-size:9px;font-weight:800;color:#fff;text-shadow:0 1px 3px #3b0764;white-space:nowrap;overflow:hidden;pointer-events:none">${si===0?String(name).replace(/[&<>"]/g,""):"✂ "+String(name).replace(/[&<>"]/g,"")}</span>
        </div>`;
      }
      if (!ready && src && FRUXA_2D_AUDIO._visualPeaksSrc !== src && !FRUXA_2D_AUDIO._visualPeaksLoading) {
        FRUXA_2D_AUDIO._visualPeaksLoading = true;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          fetch(src).then(res => { if (!res.ok) throw new Error("Audio fetch failed"); return res.arrayBuffer(); })
            .then(buf => {
              const ctx = new AudioCtx();
              return ctx.decodeAudioData(buf).then(decoded => {
                const channels = Array.from({length:decoded.numberOfChannels},(_,ch)=>decoded.getChannelData(ch));
                const count = Math.max(180, Math.min(2400, Math.ceil(audioWidth / 2)));
                const step = Math.max(1, Math.floor(decoded.length / count)), result = [];
                for (let i = 0; i < count; i++) {
                  let peak = 0, sum = 0, samples = 0;
                  const from = i * step, to = Math.min(decoded.length, (i + 1) * step);
                  for (const data of channels) for (let j = from; j < to; j++) {
                    const value = Math.abs(data[j]);
                    if (value > peak) peak = value;
                    sum += value * value; samples++;
                  }
                  // Blend peak and RMS so short beats stay visible while quiet gaps remain small.
                  result.push(Math.max(peak * 0.82, Math.sqrt(sum / Math.max(1, samples)) * 1.25));
                }
                FRUXA_2D_AUDIO._visualPeaks = result;
                FRUXA_2D_AUDIO._visualPeaksSrc = src;
                return ctx.close();
              });
            }).catch(() => {})
            .finally(() => {
              FRUXA_2D_AUDIO._visualPeaksLoading = false;
              if (FRUXA_2D_AUDIO.au && (FRUXA_2D_AUDIO.au.currentSrc || FRUXA_2D_AUDIO.au.src) === src) this.renderTracks();
            });
        } else FRUXA_2D_AUDIO._visualPeaksLoading = false;
      }
    }
    for (let i = this.tracks.length - 1; i >= 0; i--) {
      const t = this.tracks[i];
      const left = offsetX + t.start * pxPerSec;
      const width = Math.max(12, t.dur * pxPerSec);
      const bg = t.type === "cam" ? "linear-gradient(90deg,#d97706,#f59e0b)" : (t.type === "vid" ? "linear-gradient(90deg,#059669,#10b981)" : (t.type === "bg" ? "linear-gradient(90deg,#0f766e,#14b8a6)" : (t.type === "txt" ? "linear-gradient(90deg,#ca8a04,#eab308)" : "linear-gradient(90deg,#1d4ed8,#3b82f6)")));
      const bdr = i === this.selIdx ? "2.5px solid #fde047" : "1px solid rgba(255,255,255,.25)";
      // Visual-only layer preview: image, video frame, or FLA character snapshot.
      let layerPreview = "";
      try {
        if (t._timelinePreviewItem !== t.item) {
          t._timelinePreviewItem = t.item;
          t._timelinePreviewData = "";
        }
        if (!t._timelinePreviewData) {
          const pc = document.createElement("canvas");
          pc.width = 96; pc.height = 54;
          const px = pc.getContext("2d");
          px.clearRect(0, 0, 96, 54);
          if (t.type === "img" || t.type === "bg") {
            const im = t.item && (t.item.img || (t.item.animFrames && t.item.animFrames[0]));
            if (im && im.complete && im.naturalWidth > 0) px.drawImage(im, 0, 0, 96, 54);
          } else if (t.type === "vid") {
            const vd = t.item && t.item.vid;
            if (vd && vd.readyState >= 2 && vd.videoWidth) px.drawImage(vd, 0, 0, 96, 54);
            else if (t.lastCvs) px.drawImage(t.lastCvs, 0, 0, 96, 54);
          } else if (t.type === "char" && t.item && t.item.liveFla && typeof t.item.liveFla.drawAt === "function") {
            px.save(); px.translate(48, 27); px.scale(0.083, 0.083);
            t.item.liveFla.drawAt(px, 0, 650, 650);
            px.restore();
          } else if (t.type === "char" && t.item && t.item.img && t.item.img.complete) {
            px.drawImage(t.item.img, 0, 0, 96, 54);
          }
          if (px.getImageData(0, 0, 96, 54).data.some((v, n) => n % 4 === 3 && v > 0)) {
            t._timelinePreviewData = pc.toDataURL("image/jpeg", 0.72);
          }
        }
        layerPreview = t._timelinePreviewData || "";
      } catch (e) {}
      const kDots = Object.keys(t.keyframes || {}).map(kf => {
        const kp = Math.min(96, Math.max(2, ((kf / this.fps) / this.totalSec) * 100));
        return `<span style="position:absolute;left:${kp}%;top:-6px;color:#ef4444;font-size:12px;z-index:4;pointer-events:none">◆</span>`;
      }).join("");
      html += `<div style="height:26px;position:relative;margin-bottom:5px;margin-top:${(i === this.tracks.length - 1 && window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au) ? 56 : 0}px">${kDots}
              <div class="clip-bar" data-layer-index="${i}" onpointerdown="FRUXA_NLE.clipPointerDown(event,${i})" onpointermove="FRUXA_NLE.clipPointerMove(event)" onpointerup="FRUXA_NLE.clipPointerUp(event)" onpointercancel="FRUXA_NLE.clipPointerUp(event)" style="position:absolute;left:${left}px;width:${width}px;height:100%;background:${bg};border:${bdr};border-radius:8px;padding:3px 12px;font-size:10px;font-weight:700;white-space:nowrap;overflow:hidden;cursor:grab;z-index:2;box-sizing:border-box;touch-action:none;user-select:none">
          ${layerPreview ? `<span aria-hidden="true" style="position:absolute;left:30px;right:30px;top:2px;bottom:2px;background-image:url('${layerPreview}');background-repeat:repeat-x;background-size:54px 100%;background-position:left center;opacity:.95;pointer-events:none;border-radius:4px"></span>` : ""}
          <span style="display:block;padding:0 22px 0 ${layerPreview ? "58px" : "22px"};overflow:hidden;text-overflow:ellipsis;position:relative;z-index:1;text-shadow:0 1px 2px #000">${t.label}</span>
          <span style="position:absolute;right:0;top:0;bottom:0;width:36px;background:rgba(255,255,255,.30);border-left:3px solid rgba(255,255,255,.8);cursor:ew-resize;z-index:3;touch-action:none"></span>
        </div>
      </div>`;
    }
    html += `</div>`;
    box.innerHTML = html;
    if (!this._timelineScrollBound) {
      box.addEventListener("scroll", () => this.timelineScroll(), { passive: true });
      this._timelineScrollBound = true;
    }
    this._timelineProgramScroll = true;
    box.scrollLeft = Math.min(oldScroll, Math.max(0, timelineWidth - box.clientWidth));
    requestAnimationFrame(() => { this._timelineProgramScroll = false; });
  }
};
window.addEventListener("visibilitychange", () => {
  if (document.hidden && window.FRUXA_NLE) FRUXA_NLE.flushSave();
  if (!document.hidden && window.FRUXA_NLE) {
    FRUXA_NLE.seek(FRUXA_NLE.curSec, false);
    setTimeout(() => FRUXA_NLE.requestDraw(), 120);
  }
});
window.addEventListener("pagehide", () => {
  if (window.FRUXA_NLE) FRUXA_NLE.flushSave();
});
window.addEventListener("beforeunload", () => {
  if (window.FRUXA_NLE) FRUXA_NLE.flushSave();
});
window.addEventListener("focus", () => {
  if (window.FRUXA_NLE) FRUXA_NLE.requestDraw();
});
FRUXA_NLE.scrubEvent = function (e) {
  if (this._suppressTimelineClick) { this._suppressTimelineClick = false; return; }
  if (e.target && e.target.closest && e.target.closest(".clip-bar") && e.type === "click") return;
  const box = document.getElementById("nleTracks");
  if (!box) return;
  if (e.type === "touchstart" && e.touches) {
    this._scStartX = e.touches[0].clientX;
    this._scStartY = e.touches[0].clientY;
  } else if (e.type === "touchmove" && e.touches) {
    const dx = Math.abs(e.touches[0].clientX - (this._scStartX || 0));
    const dy = Math.abs(e.touches[0].clientY - (this._scStartY || 0));
    if (dy > dx) return;
    if (e.cancelable) e.preventDefault();
  }
  const inner = box.querySelector(".nle-timeline-inner") || box;
  const r = inner.getBoundingClientRect();
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const pxPerSec = 70;
  const sec = Math.max(0, Math.min(this.totalSec, (box.scrollLeft + clientX - box.getBoundingClientRect().left - box.clientWidth / 2) / pxPerSec));
  this.seek(sec, true);
};
