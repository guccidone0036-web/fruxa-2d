window.FRUXA_2D_EXPORT = {
  resW: 3840,
  resH: 2160,
  fps: 30,
  mbps: 90,
  cancelled: false,
  rec: null,
  fmtTime: function (s) {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  },
  patchDurationMetadata: async function (blob, durationSec) {
    try {
      const buf = await blob.arrayBuffer();
      const u8 = new Uint8Array(buf);
      const dv = new DataView(buf);
      for (let i = 0; i < u8.length - 32; i++) {
        if (u8[i] === 0x6D && u8[i + 1] === 0x76 && u8[i + 2] === 0x68 && u8[i + 3] === 0x64) {
          const ver = u8[i + 4];
          if (ver === 0) {
            const scale = dv.getUint32(i + 16);
            if (scale > 0) dv.setUint32(i + 20, Math.round(durationSec * scale));
          } else if (ver === 1) {
            const scale = dv.getUint32(i + 24);
            if (scale > 0) dv.setBigUint64(i + 28, BigInt(Math.round(durationSec * scale)));
          }
          break;
        }
      }
      return new Blob([buf], { type: "video/mp4" });
    } catch (e) { return blob; }
  },
  openModal: function () {
    document.getElementById("expModal").style.display = "grid";
    document.getElementById("expSetupBox").style.display = "block";
    document.getElementById("expProgBox").style.display = "none";
    this.updateEst();
  },
  setRes: function (w, h, el) {
    this.resW = w; this.resH = h;
    document.querySelectorAll(".exp-res").forEach(b => b.classList.remove("act"));
    if (el) el.classList.add("act");
    this.updateEst();
  },
  setFps: function (f, el) {
    this.fps = f;
    document.querySelectorAll(".exp-fps").forEach(b => b.classList.remove("act"));
    if (el) el.classList.add("act");
    this.updateEst();
  },
  updateEst: function () {
    const sl = document.getElementById("expBitSl");
    if (sl) this.mbps = +sl.value;
    const dur = (window.FRUXA_NLE && FRUXA_NLE.getActiveEnd()) || 5;
    const mb = ((this.mbps * dur) / 8).toFixed(1);
    const lbl = document.getElementById("expBitInfo");
    if (lbl) lbl.innerHTML = `Bitrate: <b>${this.mbps.toFixed(2)} Mbps</b><br><span style="color:#94a3b8">Video Length: <b>${this.fmtTime(dur)}</b> • about ${mb} MB • MP4 (H.264)</span>`;
  },
  download8KFrame: function () {
    const off = document.createElement("canvas");
    off.width = 7680; off.height = 4320;
    const ctx = off.getContext("2d");
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    FRUXA_NLE.drawStageTo(ctx, 7680, 4320, FRUXA_NLE.curSec);
    const a = document.createElement("a");
    a.href = off.toDataURL("image/png");
    a.download = `fruxa-2d-8k-${FRUXA_NLE.curSec.toFixed(1)}s.png`;
    a.click();
  },
  cancelRender: function () {
    this.cancelled = true;
    try { if (this.rec && this.rec.state !== "inactive") this.rec.stop(); } catch (e) {}
    document.getElementById("expModal").style.display = "none";
  },
  startRender: async function () {
    this.cancelled = false;
    const w = this.resW, h = this.resH, fps = this.fps, bps = Math.round(this.mbps * 1000000);
    const activeDur = FRUXA_NLE.getActiveEnd();
    document.getElementById("expSetupBox").style.display = "none";
    document.getElementById("expProgBox").style.display = "block";

    const off = document.createElement("canvas");
    off.width = w; off.height = h;
    const ctx = off.getContext("2d", { alpha: false });
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "medium";

    const stream = off.captureStream(0);
    const vTrack = stream.getVideoTracks()[0];
    const mimes = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
    const mime = mimes.find(m => MediaRecorder.isTypeSupported(m)) || "video/webm";
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bps });
    this.rec = rec;
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      if (this.cancelled) return;
      const rawBlob = new Blob(chunks, { type: "video/mp4" });
      const fixedBlob = await this.patchDurationMetadata(rawBlob, activeDur);
      document.getElementById("expModal").style.display = "none";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(fixedBlob);
      a.download = `fruxa-2d-${h}p-${this.mbps}mbps.mp4`;
      a.click();
    };

    rec.start(250);
    const bar = document.getElementById("expProgFill"), pctLbl = document.getElementById("expProgPct");
    const totalFrames = Math.max(1, Math.ceil(activeDur * fps));

    for (let f = 0; f <= totalFrames; f++) {
      if (this.cancelled) return;
      FRUXA_NLE.drawStageTo(ctx, w, h, f / fps);
      if (vTrack && vTrack.requestFrame) vTrack.requestFrame();
      if (f % 4 === 0 || f === totalFrames) {
        const pct = Math.min(100, Math.round((f / totalFrames) * 100));
        if (bar) bar.style.width = pct + "%";
        if (pctLbl) pctLbl.textContent = pct + "%";
        await new Promise(r => setTimeout(r, 0));
      }
    }
    if (!this.cancelled && rec.state !== "inactive") rec.stop();
  }
};
        
