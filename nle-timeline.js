window.FRUXA_NLE = {
  tracks: [],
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
  addClip: function (type, label, libIdx) {
    const item = type === "char" ? FRUXA_FLA.library[libIdx] : null;
    const dur = item ? Math.max(2, +(item.frames / this.fps).toFixed(1)) : 5.0;
    this.tracks.push({
      id: "trk_" + Date.now() + Math.random(),
      type: type,
      label: label,
      item: item,
      start: +this.curSec.toFixed(1),
      dur: dur,
      x: 960,
      y: 620,
      scale: 1,
      rot: 0,
      opacity: 1,
      keyframes: {}
    });
    this.selIdx = this.tracks.length - 1;
    this.totalSec = Math.max(this.totalSec, Math.ceil(this.curSec + dur + 2));
    this.renderTracks();
    this.drawStage();
  },
  addCameraShot: function () {
    this.addClip("cam", "Camera Shot", -1);
  },
  nudge: function (dx, dy) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t.x += dx;
    t.y += dy;
    this.drawStage();
  },
  setProp: function (prop, val) {
    const t = this.tracks[this.selIdx];
    if (!t) return;
    t[prop] = +val;
    this.drawStage();
  },
  addKeyframe: function () {
    const t = this.tracks[this.selIdx];
    if (!t) return alert("Pehle timeline par koi clip select karein!");
    const f = Math.round(this.curSec * this.fps);
    t.keyframes[f] = { x: t.x, y: t.y, scale: t.scale, rot: t.rot, opacity: t.opacity };
    alert(`🔑 Keyframe saved at ${this.curSec.toFixed(1)}s!`);
  },
  splitClip: function () {
    const t = this.tracks[this.selIdx];
    if (!t || this.curSec <= t.start || this.curSec >= t.start + t.dur) return;
    const firstDur = +(this.curSec - t.start).toFixed(1);
    const secondDur = +(t.dur - firstDur).toFixed(1);
    t.dur = firstDur;
    const copy = JSON.parse(JSON.stringify({ ...t, item: undefined }));
    copy.item = t.item;
    copy.id = "trk_" + Date.now();
    copy.start = +this.curSec.toFixed(1);
    copy.dur = secondDur;
    this.tracks.splice(this.selIdx + 1, 0, copy);
    this.renderTracks();
  },
  delSelected: function () {
    if (this.selIdx < 0) return;
    this.tracks.splice(this.selIdx, 1);
    this.selIdx = this.tracks.length - 1;
    this.renderTracks();
    this.drawStage();
  },
  seek: function (sec) {
    this.curSec = Math.max(0, Math.min(this.totalSec, +sec));
    const lbl = document.getElementById("timeLbl");
    if (lbl) lbl.textContent = `${this.curSec.toFixed(1)}s / ${this.totalSec.toFixed(1)}s`;
    if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au) FRUXA_2D_AUDIO.au.currentTime = this.curSec;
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
        FRUXA_2D_AUDIO.au.play();
      }
      this.timer = setInterval(() => {
        this.curSec += 1 / this.fps;
        if (this.curSec >= this.totalSec) this.curSec = 0;
        this.seek(this.curSec);
      }, 1000 / this.fps);
    } else {
      clearInterval(this.timer);
      if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au) FRUXA_2D_AUDIO.au.pause();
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
        return {
          x: a.x + (b.x - a.x) * r,
          y: a.y + (b.y - a.y) * r,
          scale: a.scale + (b.scale - a.scale) * r,
          rot: a.rot + (b.rot - a.rot) * r,
          opacity: a.opacity + (b.opacity - a.opacity) * r
        };
      }
    }
    return t;
  },
  drawStageTo: function (c, w, h, sec) {
    c.save();
    c.clearRect(0, 0, w, h);
    c.fillStyle = "#0f172a";
    c.fillRect(0, 0, w, h);
    c.scale(w / 1920, h / 1080);

    const f = Math.round(sec * this.fps);
    const camTrack = this.tracks.find(t => t.type === "cam" && sec >= t.start && sec <= t.start + t.dur);
    if (camTrack) {
      const cp = this.getInterp(camTrack, f);
      c.translate(960 + (960 - cp.x), 540 + (620 - cp.y));
      c.scale(cp.scale || 1, cp.scale || 1);
      c.rotate((cp.rot || 0) * Math.PI / 180);
      c.translate(-960, -540);
    }

    if (this.bgImg) c.drawImage(this.bgImg, 0, 0, 1920, 1080);

    this.tracks.forEach((t, idx) => {
      if (t.type !== "char" || sec < t.start || sec > t.start + t.dur) return;
      const p = this.getInterp(t, f);
      const localF = Math.round((sec - t.start) * this.fps);
      if (t.item && t.item.rig) {
        FRUXA_RIG.drawRig(c, t.item.rig, t.item.action, localF, p.x, p.y, p.scale, p.rot, p.opacity);
      } else if (t.item && t.item.img) {
        c.save();
        c.globalAlpha = p.opacity != null ? p.opacity : 1;
        c.translate(p.x, p.y);
        c.rotate((p.rot || 0) * Math.PI / 180);
        c.scale(p.scale || 1, p.scale || 1);
        const iw = t.item.img.width || 240, ih = t.item.img.height || 240;
        c.drawImage(t.item.img, -iw / 2, -ih / 2, iw, ih);
        c.restore();
      }
      if (idx === this.selIdx && !this.playing && w === 1920) {
        c.save();
        c.strokeStyle = "#38bdf8";
        c.lineWidth = 4;
        c.strokeRect(p.x - 110 * p.scale, p.y - 130 * p.scale, 220 * p.scale, 250 * p.scale);
        c.restore();
      }
    });
    c.restore();
  },
  drawStage: function () {
    const cvs = document.getElementById("stage");
    if (!cvs) return;
    this.drawStageTo(cvs.getContext("2d"), 1920, 1080, this.curSec);
  },
  renderTracks: function () {
    const box = document.getElementById("nleTracks");
    if (!box) return;
    const pct = (this.curSec / this.totalSec) * 100;
    let html = `<div style="position:relative;min-height:115px;padding:4px 0">
      <div style="position:absolute;top:0;bottom:0;left:${pct}%;width:2px;background:#ef4444;z-index:5;pointer-events:none"></div>`;
    if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au) {
      html += `<div style="height:24px;background:linear-gradient(90deg,#7c3aed,#a855f7);border-radius:8px;margin-bottom:4px;padding:3px 8px;font-size:10px;font-weight:700;display:flex;align-items:center">🎵 Voice Track (Fruxa Audio)</div>`;
    }
    this.tracks.forEach((t, i) => {
      const left = (t.start / this.totalSec) * 100;
      const width = Math.max(12, (t.dur / this.totalSec) * 100);
      const bg = t.type === "cam" ? "linear-gradient(90deg,#d97706,#f59e0b)" : "linear-gradient(90deg,#1d4ed8,#3b82f6)";
      const bdr = i === this.selIdx ? "2px solid #fde047" : "1px solid rgba(255,255,255,.3)";
      html += `<div onclick="FRUXA_NLE.selIdx=${i};FRUXA_NLE.renderTracks();FRUXA_NLE.drawStage()" style="height:26px;position:relative;margin-bottom:4px">
        <div style="position:absolute;left:${left}%;width:${width}%;height:100%;background:${bg};border:${bdr};border-radius:8px;padding:3px 8px;font-size:10px;font-weight:700;white-space:nowrap;overflow:hidden;cursor:pointer">
          ${t.type === "cam" ? "🎥" : "▶"} ${t.label}
        </div>
      </div>`;
    });
    html += `<div style="height:24px;background:linear-gradient(90deg,#0f766e,#14b8a6);border-radius:8px;padding:3px 8px;font-size:10px;font-weight:700">🖼️ Background: ${this.bgName}</div></div>`;
    box.innerHTML = html;
  }
};
