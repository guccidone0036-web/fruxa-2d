window.FRUXA_2D_EXPORT = {
  resW: 3840,
  resH: 2160,
  fps: 30,
  mbps: 100,
  cancelled: false,
  rec: null,
  fmtTime: function (s) {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  },
  patchDurationHeader: async function (blob, durationSec) {
    try {
      const buf = await blob.arrayBuffer();
      const u8 = new Uint8Array(buf);
      const dv = new DataView(buf);
      let movieScale = 1000;
      // First read movie timescale from mvhd.
      for (let i = 4; i < u8.length - 24; i++) {
        if (u8[i] === 0x6D && u8[i+1] === 0x76 && u8[i+2] === 0x68 && u8[i+3] === 0x64) {
          const ver = u8[i+4];
          const scaleAt = ver === 1 ? i + 24 : i + 16;
          const scale = dv.getUint32(scaleAt);
          if (scale) movieScale = scale;
          break;
        }
      }
      // Update movie, media, and track duration headers when present.
      for (let i = 4; i < u8.length - 32; i++) {
        const type = String.fromCharCode(u8[i],u8[i+1],u8[i+2],u8[i+3]);
        if (type !== "mvhd" && type !== "mdhd" && type !== "tkhd") continue;
        const ver = u8[i+4];
        if (type === "tkhd") {
          const at = ver === 1 ? i + 28 : i + 24;
          const val = Math.round(durationSec * movieScale);
          if (ver === 1 && dv.setBigUint64) dv.setBigUint64(at, BigInt(val));
          else if (ver === 0) dv.setUint32(at, val);
        } else {
          const scaleAt = ver === 1 ? i + 24 : i + 16;
          const durationAt = ver === 1 ? i + 28 : i + 20;
          const scale = dv.getUint32(scaleAt);
          if (scale) {
            const val = Math.round(durationSec * scale);
            if (ver === 1 && dv.setBigUint64) dv.setBigUint64(durationAt, BigInt(val));
            else if (ver === 0) dv.setUint32(durationAt, val);
          }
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
    this.fps = 30;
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
    const w = this.resW, h = this.resH, fps = 30, bps = 100000000;
    const activeDur = FRUXA_NLE.getActiveEnd();
    document.getElementById("expSetupBox").style.display = "none";
    document.getElementById("expProgBox").style.display = "block";

    const off = document.createElement("canvas");
    off.width = w; off.height = h;
    const ctx = off.getContext("2d", { alpha: false });
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "medium";

    const stream = off.captureStream(fps);
    const h264Mimes = [
      "video/mp4;codecs=avc1.640028",
      "video/mp4;codecs=avc1",
      "video/mp4"
    ];
    const mime = h264Mimes.find(m => MediaRecorder.isTypeSupported(m));
    if (!mime) {
      stream.getTracks().forEach(t => t.stop());
      document.getElementById("expModal").style.display = "none";
      alert("Is browser mein MP4 H.264 export support nahi hai. H.264 support wale browser/device par try karein.");
      return;
    }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bps });
    this.rec = rec;
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = async () => {
      if (this.cancelled) return;
      const rawBlob = new Blob(chunks, { type: mime });
      const finalBlob = await this.patchDurationHeader(rawBlob, activeDur);
      document.getElementById("expModal").style.display = "none";
      const actualMbps = rec.videoBitsPerSecond ? (rec.videoBitsPerSecond / 1000000).toFixed(1) : "unknown";
      const expectedMB = (Number(actualMbps) > 0 ? Number(actualMbps) : 100) * activeDur / 8;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(finalBlob);
      a.download = `fruxa-2d-${h}p-100mbps.mp4`;
      a.click();
      const info = document.getElementById("expBitInfo");
      if (info) info.innerHTML = `Export complete • ${this.fmtTime(activeDur)} • Encoder target 100 Mbps • Actual encoder: ${actualMbps} Mbps • Estimated size at actual rate: ${expectedMB.toFixed(1)} MB`;
    };

    rec.start(1000);
    const bar = document.getElementById("expProgFill"), pctLbl = document.getElementById("expProgPct");
    const stepMs = 1000 / fps;
    const t0 = performance.now();

    while (true) {
      if (this.cancelled) return;
      const elapsedSec = (performance.now() - t0) / 1000;
      const curT = Math.min(activeDur, elapsedSec);
      FRUXA_NLE.drawStageTo(ctx, w, h, curT);
      const pct = Math.min(100, Math.round((curT / activeDur) * 100));
      if (bar) bar.style.width = pct + "%";
      if (pctLbl) pctLbl.textContent = pct + "%";
      if (elapsedSec >= activeDur) break;
      await new Promise(r => setTimeout(r, Math.max(4, stepMs - 4)));
    }
    if (!this.cancelled && rec.state !== "inactive") rec.stop();
  }
};
