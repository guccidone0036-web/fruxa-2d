window.FRUXA_NLE = {
  tracks: [],
  imagesLib: [],
  videosLib: [],
  selIdx: -1,
  curSec: 0,
  totalSec: 12,
  fps: 24,
  playing: false,
  timer: null,
  chromaCvs: document.createElement("canvas"),
  dragInfo: null,
  saveDraft: function (manual) {
    try {
      const snap = {
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        totalSec: this.totalSec,
        tracks: this.tracks.map(t => ({
          id: t.id, type: t.type, label: t.label, start: t.start, dur: t.dur,
          x: t.x, y: t.y, scale: t.scale, rot: t.rot, tilt: t.tilt || 0,
          flipX: t.flipX || 1, chroma: t.chroma || "none", opacity: t.opacity,
          keyframes: t.keyframes,
          imgSrc: t.item && t.item.img && t.item.img.src && t.item.img.src.startsWith("data:") ? t.item.img.src : ""
        }))
      };
      const list = JSON.parse(localStorage.getItem("f2d_drafts") || "[]");
      if (manual || !list.length) list.unshift(snap);
      else list[0] = snap;
      localStorage.setItem("f2d_drafts", JSON.stringify(list.slice(0, 8)));
      if (manual) alert("✅ Draft History mein save ho gaya!");
    } catch (e) {}
  },
  openHistory: function () {
    const list = JSON.parse(localStorage.getItem("f2d_drafts") || "[]");
    const box = document.getElementById("draftList");
    if (box) {
      box.innerHTML = list.length ? list.map((d, i) => `
        <div style="background:#0f172a;border:1px solid #38bdf8;border-radius:10px;padding:8px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center">
          <div><b>Draft #${i+1}</b> <small style="color:#94a3b8">(${d.time} • ${d.tracks.length} layers)</small></div>
          <button class="btn btn-grn" onclick="FRUXA_NLE.restoreDraft(${i})">Restore</button>
        </div>`).join("") : "<p style='color:#94a3b8;font-size:11px'>Abhi koi saved draft nahi hai.</p>";
    }
    document.getElementById("histModal").style.display = "grid";
  },
  restoreDraft: function (idx) {
    const list = JSON.parse(localStorage.getItem("f2d_drafts") || "[]");
    const d = list[idx];
    if (!d) return;
    this.totalSec = d.totalSec || 12;
    this.tracks = d.tracks.map(t => {
      let item = null;
      if (t.imgSrc) { const im = new Image(); im.src = t.imgSrc; item = { name: t.label, img: im }; }
      return { ...t, item };
    });
    this.selIdx = this.tracks.length - 1;
    document.getElementById("histModal").style.display = "none";
    this.renderTracks();
    setTimeout(() => this.drawStage(), 120);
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
          item: { name: f.name, img }, start: 0, dur: this.totalSec,
          x: 960, y: 540, scale: 1, rot: 0, tilt: 0, flipX: 1, chroma: "none", opacity: 1, keyframes: {}
        });
        this.selIdx = 0; this.saveDraft(false); this.renderTracks(); this.drawStage();
      };
    };
    reader.readAsDataURL(f);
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
  },
  delMedia: function (kind, idx) {
    if (kind === "img") this.imagesLib.splice(idx, 1);
    else if (kind === "vid") this.videosLib.splice(idx, 1);
    this.renderMediaLists();
  },
  renderMediaLists: function () {
    const ib = document.getElementById("imgLibList");
    if (ib) ib.innerHTML = this.imagesLib.map((im, i) => `
      <div style="background:#0f172a;border:1px solid #334155;border-radius:9px;padding:5px 8px;display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:5px">
        <span style="font-size:11px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🖼️ ${im.name}</span>
        <button class="btn btn-grn" onclick="FRUXA_NLE.addClip('img','${im.name.replace(/'/g,"")}',${i})">+ Add</button>
        <button class="btn btn-red" onclick="FRUXA_NLE.delMedia('img',${i})">🗑️</button>
      </div>`).join("");
    const vb = document.getElementById("vidLibList");
    if (vb) vb.innerHTML = this.videosLib.map((vd, i) => `
      <div style="background:#0f172a;border:1px solid #334155;border-radius:9px;padding:5px 8px;display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:5px">
        <span style="font-size:11px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🎬 ${vd.name} (${vd.dur}s)</span>
        <button class="btn btn-grn" onclick="FRUXA_NLE.addClip('vid','${vd.name.replace(/'/g,"")}',${i})">+ Add</button>
        <button class="btn btn-red" onclick="FRUXA_NLE.delMedia('vid',${i})">🗑️</button>
      </div>`).join("");
  },
    addClip: function (type, label, libIdx) {
    let item = null, dur = 5.0;
    if (type === "char") { item = FRUXA_FLA.library[libIdx]; dur = item ? Math.max(2, +(item.frames / this.fps).toFixed(1)) : 5.0; }
    else if (type === "img") { item = this.imagesLib[libIdx]; dur = 5.0; }
    else if (type === "vid") { item = this.videosLib[libIdx]; dur = item ? item.dur : 5.0; }
    this.tracks.push({
      id: "trk_" + Date.now() + Math.random(),
      type, label, item,
      start: +this.curSec.toFixed(1),
      dur, x: 960, y: 540, scale: 1, rot: 0, tilt: 0, flipX: 1, chroma: "none", opacity: 1, keyframes: {}
    });
    this.selIdx = this.tracks.length - 1;
    this.totalSec = Math.max(this.totalSec, Math.ceil(this.curSec + dur + 2));
    if (type === "vid" && item && item.vid) {
      item.vid.currentTime = 0.05;
      item.vid.onseeked = () => this.drawStage();
    }
    this.saveDraft(false);
    this.renderTracks();
    this.drawStage();
  },
  flipSel: function () {
    const t = this.tracks[this.selIdx];
    if (!t) return alert("Pehle koi layer select karein!");
    t.flipX = (t.flipX === -1) ? 1 : -1;
    this.saveDraft(false);
    this.drawStage();
  },
  toggleChroma: function () {
    const t = this.tracks[this.selIdx];
    if (!t) return alert("Pehle koi video ya image layer select karein!");
    const modes = ["none", "blue", "green"];
    const next = modes[(modes.indexOf(t.chroma || "none") + 1) % 3];
    t.chroma = next;
    const btn = document.getElementById("chromaBtn");
    if (btn) btn.textContent = next === "none" ? "🟩 Chroma" : (next === "blue" ? "🟦 Blue Off" : "🟩 Green Off");
    this.saveDraft(false);
    this.drawStage();
  },
  applyChromaKey: function (sourceEl, w, h, mode) {
    const cc = this.chromaCvs;
    cc.width = w; cc.height = h;
    const cx = cc.getContext("2d", { willReadFrequently: true });
    cx.drawImage(sourceEl, 0, 0, w, h);
    const id = cx.getImageData(0, 0, w, h);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (mode === "blue" && b > 105 && b > r * 1.45 && b > g * 1.35) d[i + 3] = 0;
      else if (mode === "green" && g > 105 && g > r * 1.4 && g > b * 1.35) d[i + 3] = 0;
    }
    cx.putImageData(id, 0, 0);
    return cc;
  },
  stageTap: function (e) {
    const cvs = document.getElementById("stage");
    if (!cvs) return;
    const r = cvs.getBoundingClientRect();
    const t = e.touches ? e.touches[0] : e;
    const sx = ((t.clientX - r.left) / r.width) * 1920;
    const sy = ((t.clientY - r.top) / r.height) * 1080;
    for (let i = this.tracks.length - 1; i >= 0; i--) {
      const tr = this.tracks[i];
      if (tr.type === "cam" || tr.type === "bg" || this.curSec < tr.start || this.curSec > tr.start + tr.dur) continue;
      if (Math.abs(sx - tr.x) < 280 * (tr.scale || 1) && Math.abs(sy - tr.y) < 280 * (tr.scale || 1)) {
        this.selectLayer(i);
        return;
      }
    }
  },
  addCameraShot: function () {
    this.addClip("cam", "3D Camera", -1);
    const cp = document.getElementById("camPanel");
    if (cp) cp.style.display = "block";
  },
  nudge: function (dx, dy) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t.x += dx; t.y += dy;
    this.saveDraft(false);
    this.drawStage();
  },
  resizeSel: function (delta) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t.scale = Math.max(0.05, Math.min(8.0, +((t.scale || 1) + delta).toFixed(2)));
    const sl = document.getElementById("sizeSl");
    if (sl) sl.value = Math.min(4, t.scale);
    this.saveDraft(false);
    this.drawStage();
  },
  setProp: function (prop, val) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t[prop] = +val;
    this.saveDraft(false);
    this.drawStage();
  },
  moveLayerOrder: function (dir) {
    const i = this.selIdx, j = i + dir;
    if (i < 0 || j < 0 || j >= this.tracks.length) return;
    const tmp = this.tracks[i]; this.tracks[i] = this.tracks[j]; this.tracks[j] = tmp;
    this.selIdx = j;
    this.saveDraft(false);
    this.renderTracks(); this.drawStage();
  },
  shiftClipTime: function (deltaSec) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t.start = Math.max(0, +(t.start + deltaSec).toFixed(1));
    this.totalSec = Math.max(this.totalSec, Math.ceil(t.start + t.dur + 2));
    this.saveDraft(false);
    this.renderTracks(); this.drawStage();
  },
  resizeDur: function (deltaSec) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t.dur = Math.max(0.5, +(t.dur + deltaSec).toFixed(1));
    this.totalSec = Math.max(this.totalSec, Math.ceil(t.start + t.dur + 2));
    this.saveDraft(false);
    this.renderTracks(); this.drawStage();
  },
  replaceSelected: async function (inp) {
    if (this.selIdx < 0 && this.tracks.length) this.selIdx = this.tracks.length - 1;
    const t = this.tracks[this.selIdx];
    const f = inp.files[0];
    if (!t || !f) return alert("Pehle koi layer select karein!");
    if (/\.(mp4|webm|mov)$/i.test(f.name)) {
      const vid = document.createElement("video");
      vid.src = URL.createObjectURL(f); vid.muted = true; vid.playsInline = true;
      vid.onloadedmetadata = () => {
        t.type = "vid"; t.label = f.name; t.item = { name: f.name, vid, dur: vid.duration || 5 };
        vid.currentTime = 0.05; vid.onseeked = () => { this.saveDraft(false); this.renderTracks(); this.drawStage(); };
      };
    } else {
      const img = /\.psd$/i.test(f.name) ? await this.decodePsdToImg(f) : new Image();
      if (!/\.psd$/i.test(f.name)) {
        img.src = await new Promise(res => { const rd = new FileReader(); rd.onload = () => res(rd.result); rd.readAsDataURL(f); });
        await new Promise(r => { img.onload = r; img.onerror = r; });
      }
      if (t.type !== "bg") t.type = "img";
      t.label = (t.type === "bg" ? "🖼️ BG: " : "") + f.name;
      t.item = { name: f.name, img };
      this.saveDraft(false); this.renderTracks(); this.drawStage();
    }
    inp.value = "";
  },
  addKeyframe: function () {
    const t = this.tracks[this.selIdx];
    if (!t) return alert("Pehle koi layer select karein!");
    const f = Math.round(this.curSec * this.fps);
    t.keyframes[f] = { x: t.x, y: t.y, scale: t.scale, rot: t.rot, tilt: t.tilt || 0, flipX: t.flipX || 1, opacity: t.opacity };
    this.saveDraft(false);
    alert(`◆ Keyframe saved at ${this.curSec.toFixed(1)}s!`);
  },
  splitClip: function () {
    const t = this.tracks[this.selIdx];
    if (!t || this.curSec <= t.start || this.curSec >= t.start + t.dur) return;
    const firstDur = +(this.curSec - t.start).toFixed(1), secondDur = +(t.dur - firstDur).toFixed(1);
    t.dur = firstDur;
    const copy = { ...t, id: "trk_" + Date.now(), start: +this.curSec.toFixed(1), dur: secondDur, keyframes: JSON.parse(JSON.stringify(t.keyframes)) };
    this.tracks.splice(this.selIdx + 1, 0, copy);
    this.saveDraft(false); this.renderTracks();
  },
  delSelected: function () {
    if (this.selIdx < 0) return;
    this.tracks.splice(this.selIdx, 1);
    this.selIdx = this.tracks.length - 1;
    this.saveDraft(false); this.renderTracks(); this.drawStage();
  },
  scrubEvent: function (e) {
    if (e.target && e.target.closest && e.target.closest(".clip-bar")) return;
    const box = document.getElementById("nleTracks");
    if (!box) return;
    const r = box.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const ratio = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    this.seek(ratio * this.totalSec);
  },
  seek: function (sec) {
    this.curSec = Math.max(0, Math.min(this.totalSec, +sec));
    const lbl = document.getElementById("timeLbl");
    if (lbl) lbl.textContent = `${this.curSec.toFixed(1)}s / ${this.totalSec.toFixed(1)}s`;
    if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au) {
      try { FRUXA_2D_AUDIO.au.currentTime = this.curSec; } catch (e) {}
    }
    this.tracks.forEach(t => {
      if (t.type === "vid" && t.item && t.item.vid && this.curSec >= t.start && this.curSec <= t.start + t.dur) {
        try { t.item.vid.currentTime = Math.max(0, this.curSec - t.start); } catch (e) {}
      }
    });
    this.renderTracks();
    this.drawStage();
  },
  togglePlay: function () {
    this.playing = !this.playing;
    const b = document.getElementById("nlePlayBtn");
    if (b) b.textContent = this.playing ? "⏸" : "▶";
    if (this.playing) {
      if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au) {
        FRUXA_2D_AUDIO.au.currentTime = this.curSec;
        FRUXA_2D_AUDIO.au.play().catch(() => {});
      }
      this.timer = setInterval(() => {
        this.curSec += 1 / this.fps;
        if (this.curSec >= this.totalSec) this.curSec = 0;
        const lbl = document.getElementById("timeLbl");
        if (lbl) lbl.textContent = `${this.curSec.toFixed(1)}s / ${this.totalSec.toFixed(1)}s`;
        this.tracks.forEach(t => {
          if (t.type === "vid" && t.item && t.item.vid && this.curSec >= t.start && this.curSec <= t.start + t.dur) {
            if (t.item.vid.paused) t.item.vid.play().catch(() => {});
          }
        });
        this.renderTracks();
        this.drawStage();
      }, 1000 / this.fps);
    } else {
      clearInterval(this.timer);
      if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au) FRUXA_2D_AUDIO.au.pause();
      this.tracks.forEach(t => { if (t.type === "vid" && t.item && t.item.vid) t.item.vid.pause(); });
    }
  },
  getInterp: function (t, f) {
    const keys = Object.keys(t.keyframes || {}).map(Number).sort((a, b) => a - b);
    if (!keys.length) return t;
    if (f <= keys[0]) return { ...t, ...t.keyframes[keys[0]] };
    if (f >= keys[keys.length - 1]) return { ...t, ...t.keyframes[keys[keys.length - 1]] };
    for (let i = 0; i < keys.length - 1; i++) {
      if (f >= keys[i] && f <= keys[i + 1]) {
        const r = (f - keys[i]) / (keys[i + 1] - keys[i]);
        const a = t.keyframes[keys[i]], b = t.keyframes[keys[i + 1]];
        return { x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r, scale: a.scale + (b.scale - a.scale) * r, rot: a.rot + (b.rot - a.rot) * r, tilt: (a.tilt||0) + ((b.tilt||0) - (a.tilt||0)) * r, flipX: a.flipX || 1, opacity: a.opacity + (b.opacity - a.opacity) * r };
      }
    }
    return t;
  },
  drawStageTo: function (c, w, h, sec) {
    c.save();
    c.clearRect(0, 0, w, h);
    c.fillStyle = "#0b1121";
    c.fillRect(0, 0, w, h);
    c.scale(w / 1920, h / 1080);
    const f = Math.round(sec * this.fps);
    const camTrack = this.tracks.find(t => t.type === "cam" && sec >= t.start && sec <= t.start + t.dur);
    const camEditing = (w === 1920 && !this.playing && this.tracks[this.selIdx] && this.tracks[this.selIdx].type === "cam");
    if (camTrack && !camEditing) {
      const cp = this.getInterp(camTrack, f);
      const tiltRad = (cp.tilt || 0) * Math.PI / 180;
      c.translate(960 + (960 - cp.x), 540 + (540 - cp.y));
      c.transform(1, Math.sin(tiltRad) * 0.25, Math.sin(tiltRad) * 0.25, Math.cos(tiltRad), 0, 0);
      c.scale(cp.scale || 1, cp.scale || 1);
      c.rotate((cp.rot || 0) * Math.PI / 180);
      c.translate(-960, -540);
      }
      this.tracks.forEach((t, idx) => {
      if (t.type === "cam" || sec < t.start || sec > t.start + t.dur) return;
      const p = this.getInterp(t, f);
      const localF = Math.round((sec - t.start) * this.fps);
      const fx = p.flipX || t.flipX || 1;
      c.save();
      c.globalAlpha = p.opacity != null ? p.opacity : 1;
      if (t.type === "char" && t.item && t.item.rig) {
        c.translate(p.x, p.y); c.scale(fx, 1); c.translate(-p.x, -p.y);
        FRUXA_RIG.drawRig(c, t.item.rig, t.item.action, localF, p.x, p.y, p.scale, p.rot, p.opacity);
      } else if ((t.type === "char" || t.type === "img" || t.type === "bg") && t.item) {
        const framesArr = t.item.animFrames && t.item.animFrames.length ? t.item.animFrames : (t.item.img ? [t.item.img] : []);
        const curImg = framesArr.length ? framesArr[Math.floor(localF / 3) % framesArr.length] : null;
        if (curImg && curImg.complete && curImg.naturalWidth > 0) {
          c.translate(p.x, p.y);
          c.rotate((p.rot || 0) * Math.PI / 180);
          c.scale((p.scale || 1) * fx, p.scale || 1);
          const iw = t.type === "bg" ? 1920 : Math.min(920, curImg.naturalWidth || 360);
          const ih = t.type === "bg" ? 1080 : (curImg.naturalHeight || 360) * (iw / (curImg.naturalWidth || 360));
          const srcEl = (t.chroma && t.chroma !== "none") ? this.applyChromaKey(curImg, Math.round(iw), Math.round(ih), t.chroma) : curImg;
          c.drawImage(srcEl, -iw / 2, -ih / 2, iw, ih);
        }
      } else if (t.type === "vid" && t.item && t.item.vid) {
        c.translate(p.x, p.y);
        c.rotate((p.rot || 0) * Math.PI / 180);
        c.scale((p.scale || 1) * fx, p.scale || 1);
        if (t.item.vid.readyState >= 2) {
          const srcEl = (t.chroma && t.chroma !== "none") ? this.applyChromaKey(t.item.vid, 640, 360, t.chroma) : t.item.vid;
          c.drawImage(srcEl, -640, -360, 1280, 720);
        }
      }
      c.restore();
      if (idx === this.selIdx && !this.playing && w === 1920 && t.type !== "bg") {
        c.save();
        c.strokeStyle = "#38bdf8"; c.lineWidth = 4;
        c.strokeRect(p.x - 160 * p.scale, p.y - 160 * p.scale, 320 * p.scale, 320 * p.scale);
        c.restore();
      }
    });
    if (camEditing && camTrack) {
      const cp = this.getInterp(camTrack, f);
      const bw = 1920 / (cp.scale || 1), bh = 1080 / (cp.scale || 1);
      const bx = cp.x - bw / 2, by = cp.y - bh / 2;
      c.save();
      c.strokeStyle = "#fde047"; c.lineWidth = 7;
      c.strokeRect(bx, by, bw, bh);
      c.fillStyle = "#fde047";
      [[bx,by],[bx+bw,by],[bx,by+bh],[bx+bw,by+bh],[bx+bw/2,by]].forEach(([hx,hy])=>{
        c.beginPath(); c.arc(hx, hy, 18, 0, Math.PI*2); c.fill();
      });
      c.restore();
    }
    c.restore();
  },
  drawStage: function () {
    const cvs = document.getElementById("stage");
    if (cvs) this.drawStageTo(cvs.getContext("2d"), 1920, 1080, this.curSec);
  },
  selectLayer: function (i) {
    this.selIdx = i;
    const t = this.tracks[i];
    const cp = document.getElementById("camPanel");
    if (cp) cp.style.display = (t && t.type === "cam") ? "block" : "none";
    const btn = document.getElementById("chromaBtn");
    if (btn && t) btn.textContent = (!t.chroma || t.chroma === "none") ? "🟩 Chroma" : (t.chroma === "blue" ? "🟦 Blue Off" : "🟩 Green Off");
    this.renderTracks();
    this.drawStage();
  },
  renderTracks: function () {
    const box = document.getElementById("nleTracks");
    if (!box) return;
    const pct = (this.curSec / this.totalSec) * 100;
    let html = `<div style="position:relative;min-height:110px;padding:4px 0">
      <div style="position:absolute;top:0;bottom:0;left:${pct}%;width:2.5px;background:#ef4444;z-index:5;pointer-events:none"><div style="width:10px;height:10px;background:#ef4444;border-radius:50%;margin-left:-3.8px"></div></div>`;
    if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au) {
      html += `<div style="height:22px;background:linear-gradient(90deg,#7c3aed,#a855f7);border-radius:8px;margin-bottom:4px;padding:2px 8px;font-size:10px;font-weight:700;display:flex;align-items:center">🎵 Voice/Music Track</div>`;
    }
    for (let i = this.tracks.length - 1; i >= 0; i--) {
      const t = this.tracks[i];
      const left = (t.start / this.totalSec) * 100;
      const width = Math.max(18, (t.dur / this.totalSec) * 100);
      const bg = t.type === "cam" ? "linear-gradient(90deg,#d97706,#f59e0b)" : (t.type === "vid" ? "linear-gradient(90deg,#059669,#10b981)" : (t.type === "bg" ? "linear-gradient(90deg,#0f766e,#14b8a6)" : "linear-gradient(90deg,#1d4ed8,#3b82f6)"));
      const bdr = i === this.selIdx ? "2.5px solid #fde047" : "1px solid rgba(255,255,255,.25)";
      html += `<div style="height:26px;position:relative;margin-bottom:4px">
        <div class="clip-bar" onclick="event.stopPropagation();FRUXA_NLE.selectLayer(${i})" ontouchstart="event.stopPropagation();FRUXA_NLE.selectLayer(${i})" style="position:absolute;left:${left}%;width:${width}%;height:100%;background:${bg};border:${bdr};border-radius:8px;padding:3px 8px;font-size:10px;font-weight:700;white-space:nowrap;overflow:hidden;cursor:pointer;z-index:2">
          ${t.label}
        </div>
      </div>`;
    }
    html += `</div>`;
    box.innerHTML = html;
  }
};
          
