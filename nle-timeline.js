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
  bgImg: null,
  bgName: "None",
  addBg: function (inp) {
    const f = inp.files[0];
    if (!f) return;
    const img = new Image();
    img.src = URL.createObjectURL(f);
    img.onload = () => {
      this.bgImg = img;
      this.bgName = f.name;
      this.renderTracks();
      this.drawStage();
    };
  },
  clearBg: function () {
    this.bgImg = null;
    this.bgName = "None";
    this.renderTracks();
    this.drawStage();
  },
  addImageMedia: async function (inp) {
    const files = Array.from(inp.files || []);
    for (const f of files) {
      let img = new Image();
      if (/\.psd$/i.test(f.name)) {
        const u8 = new Uint8Array(await f.arrayBuffer());
        let found = false;
        for (let i = 0; i < u8.length - 4; i++) {
          if (u8[i] === 0xFF && u8[i+1] === 0xD8 && u8[i+2] === 0xFF) {
            for (let j = i + 4; j < u8.length - 2; j++) {
              if (u8[j] === 0xFF && u8[j+1] === 0xD9) {
                img.src = URL.createObjectURL(new Blob([u8.slice(i, j + 2)], { type: "image/jpeg" }));
                found = true; break;
              }
            }
            if (found) break;
          }
        }
        if (!found) {
          const c = document.createElement("canvas"); c.width = 400; c.height = 400;
          const x = c.getContext("2d"); x.fillStyle = "#1e3a8a"; x.fillRect(0, 0, 400, 400);
          x.fillStyle = "#fff"; x.font = "bold 26px system-ui"; x.textAlign = "center";
          x.fillText(f.name.slice(0, 16), 200, 210);
          img.src = c.toDataURL();
        }
      } else {
        img.src = URL.createObjectURL(f);
      }
      await new Promise(r => { img.onload = r; img.onerror = r; });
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
      dur, x: 960, y: 560, scale: 1, rot: 0, tilt: 0, opacity: 1, keyframes: {}
    });
    this.selIdx = this.tracks.length - 1;
    this.totalSec = Math.max(this.totalSec, Math.ceil(this.curSec + dur + 2));
    this.renderTracks();
    this.drawStage();
  },
  addCameraShot: function () { this.addClip("cam", "3D Camera", -1); },
  nudge: function (dx, dy) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t.x += dx; t.y += dy;
    this.drawStage();
  },
  resizeSel: function (delta) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t.scale = Math.max(0.05, Math.min(8.0, +((t.scale || 1) + delta).toFixed(2)));
    const sl = document.getElementById("sizeSl");
    if (sl) sl.value = Math.min(4, t.scale);
    this.drawStage();
  },
  setProp: function (prop, val) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t[prop] = +val;
    this.drawStage();
  },
  moveLayerOrder: function (dir) {
    const i = this.selIdx, j = i + dir;
    if (i < 0 || j < 0 || j >= this.tracks.length) return;
    const tmp = this.tracks[i]; this.tracks[i] = this.tracks[j]; this.tracks[j] = tmp;
    this.selIdx = j;
    this.renderTracks(); this.drawStage();
  },
  shiftClipTime: function (deltaSec) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t.start = Math.max(0, +(t.start + deltaSec).toFixed(1));
    this.totalSec = Math.max(this.totalSec, Math.ceil(t.start + t.dur + 2));
    this.renderTracks(); this.drawStage();
  },
  replaceSelected: function (inp) {
    const t = this.tracks[this.selIdx], f = inp.files[0];
    if (!t || !f) return;
    const img = new Image();
    img.src = URL.createObjectURL(f);
    img.onload = () => {
      t.type = "img"; t.label = f.name; t.item = { name: f.name, img };
      this.renderTracks(); this.drawStage();
    };
  },
  addKeyframe: function () {
    const t = this.tracks[this.selIdx];
    if (!t) return alert("Pehle timeline par koi layer select karein!");
    const f = Math.round(this.curSec * this.fps);
    t.keyframes[f] = { x: t.x, y: t.y, scale: t.scale, rot: t.rot, tilt: t.tilt || 0, opacity: t.opacity };
    alert(`◆ Keyframe saved at ${this.curSec.toFixed(1)}s!`);
  },
  splitClip: function () {
    const t = this.tracks[this.selIdx];
    if (!t || this.curSec <= t.start || this.curSec >= t.start + t.dur) return;
    const firstDur = +(this.curSec - t.start).toFixed(1), secondDur = +(t.dur - firstDur).toFixed(1);
    t.dur = firstDur;
    const copy = { ...t, id: "trk_" + Date.now(), start: +this.curSec.toFixed(1), dur: secondDur, keyframes: JSON.parse(JSON.stringify(t.keyframes)) };
    this.tracks.splice(this.selIdx + 1, 0, copy);
    this.renderTracks();
  },
  delSelected: function () {
    if (this.selIdx < 0) return;
    this.tracks.splice(this.selIdx, 1);
    this.selIdx = this.tracks.length - 1;
    this.renderTracks(); this.drawStage();
  },
    scrubEvent: function (e) {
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
        return { x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r, scale: a.scale + (b.scale - a.scale) * r, rot: a.rot + (b.rot - a.rot) * r, tilt: (a.tilt||0) + ((b.tilt||0) - (a.tilt||0)) * r, opacity: a.opacity + (b.opacity - a.opacity) * r };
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
    if (camTrack) {
      const cp = this.getInterp(camTrack, f);
      const tiltRad = (cp.tilt || 0) * Math.PI / 180;
      c.translate(960 + (960 - cp.x), 540 + (560 - cp.y));
      c.transform(1, Math.sin(tiltRad) * 0.25, Math.sin(tiltRad) * 0.25, Math.cos(tiltRad), 0, 0);
      c.scale(cp.scale || 1, cp.scale || 1);
      c.rotate((cp.rot || 0) * Math.PI / 180);
      c.translate(-960, -540);
    }
    if (this.bgImg) c.drawImage(this.bgImg, 0, 0, 1920, 1080);
    this.tracks.forEach((t, idx) => {
      if (t.type === "cam" || sec < t.start || sec > t.start + t.dur) return;
      const p = this.getInterp(t, f);
      const localF = Math.round((sec - t.start) * this.fps);
      c.save();
      c.globalAlpha = p.opacity != null ? p.opacity : 1;
      if (t.type === "char" && t.item && t.item.rig) {
        FRUXA_RIG.drawRig(c, t.item.rig, t.item.action, localF, p.x, p.y, p.scale, p.rot, p.opacity);
      } else if ((t.type === "char" || t.type === "img") && t.item && t.item.img) {
        c.translate(p.x, p.y);
        c.rotate((p.rot || 0) * Math.PI / 180);
        c.scale(p.scale || 1, p.scale || 1);
        const iw = Math.min(900, t.item.img.width || 320);
        const ih = (t.item.img.height || 320) * (iw / (t.item.img.width || 320));
        c.drawImage(t.item.img, -iw / 2, -ih / 2, iw, ih);
      } else if (t.type === "vid" && t.item && t.item.vid && t.item.vid.readyState >= 2) {
        c.translate(p.x, p.y);
        c.rotate((p.rot || 0) * Math.PI / 180);
        c.scale(p.scale || 1, p.scale || 1);
        c.drawImage(t.item.vid, -480, -270, 960, 540);
      }
      c.restore();
      if (idx === this.selIdx && !this.playing && w === 1920) {
        c.save();
        c.strokeStyle = "#38bdf8"; c.lineWidth = 4;
        c.strokeRect(p.x - 140 * p.scale, p.y - 140 * p.scale, 280 * p.scale, 280 * p.scale);
        c.restore();
      }
    });
    c.restore();
  },
  drawStage: function () {
    const cvs = document.getElementById("stage");
    if (cvs) this.drawStageTo(cvs.getContext("2d"), 1920, 1080, this.curSec);
  },
  renderTracks: function () {
    const box = document.getElementById("nleTracks");
    if (!box) return;
    const pct = (this.curSec / this.totalSec) * 100;
    let html = `<div style="position:relative;min-height:110px;padding:4px 0">
      <div style="position:absolute;top:0;bottom:0;left:${pct}%;width:2.5px;background:#ef4444;z-index:5;pointer-events:none"><div style="width:10px;height:10px;background:#ef4444;border-radius:50%;margin-left:-3.8px"></div></div>`;
    if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au) {
      html += `<div style="height:23px;background:linear-gradient(90deg,#7c3aed,#a855f7);border-radius:8px;margin-bottom:4px;padding:2px 8px;font-size:10px;font-weight:700;display:flex;align-items:center">🎵 Voice/Music Track</div>`;
    }
    this.tracks.forEach((t, i) => {
      const left = (t.start / this.totalSec) * 100;
      const width = Math.max(14, (t.dur / this.totalSec) * 100);
      const bg = t.type === "cam" ? "linear-gradient(90deg,#d97706,#f59e0b)" : (t.type === "vid" ? "linear-gradient(90deg,#059669,#10b981)" : "linear-gradient(90deg,#1d4ed8,#3b82f6)");
      const bdr = i === this.selIdx ? "2px solid #fde047" : "1px solid rgba(255,255,255,.25)";
      html += `<div onclick="event.stopPropagation();FRUXA_NLE.selIdx=${i};FRUXA_NLE.renderTracks();FRUXA_NLE.drawStage()" style="height:25px;position:relative;margin-bottom:4px">
        <div style="position:absolute;left:${left}%;width:${width}%;height:100%;background:${bg};border:${bdr};border-radius:8px;padding:2px 8px;font-size:10px;font-weight:700;white-space:nowrap;overflow:hidden;cursor:pointer">
          ${t.label}
        </div>
      </div>`;
    });
    html += `<div style="height:22px;background:linear-gradient(90deg,#0f766e,#14b8a6);border-radius:8px;padding:2px 8px;font-size:10px;font-weight:700;display:flex;justify-content:space-between;align-items:center"><span>🖼️ Background: ${this.bgName}</span>${this.bgImg?'<span onclick="event.stopPropagation();FRUXA_NLE.clearBg()" style="cursor:pointer">🗑️</span>':''}</div></div>`;
    box.innerHTML = html;
  }
};
  
