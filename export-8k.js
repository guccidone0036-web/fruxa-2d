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
      const dv = new DataView(buf);
      const u8 = new Uint8Array(buf);
      let movieScale = 1000;
      const readBox = (start, end, depth) => {
        if (depth > 5) return;
        let pos = start;
        while (pos + 8 <= end) {
          let size = dv.getUint32(pos);
          const type = String.fromCharCode(u8[pos+4],u8[pos+5],u8[pos+6],u8[pos+7]);
          let header = 8;
          if (size === 1) {
            if (pos + 16 > end) break;
            const big = dv.getBigUint64(pos + 8);
            if (big > BigInt(Number.MAX_SAFE_INTEGER)) break;
            size = Number(big); header = 16;
          } else if (size === 0) size = end - pos;
          if (size < header || pos + size > end) break;
          const typeAt = pos + 4;
          const version = u8[typeAt + 4];
          if (type === "mvhd" || type === "mdhd") {
            const scaleAt = version === 1 ? typeAt + 24 : typeAt + 16;
            const durationAt = version === 1 ? typeAt + 28 : typeAt + 20;
            if (scaleAt + 4 <= pos + size) {
              const scale = dv.getUint32(scaleAt);
              if (type === "mvhd" && scale) movieScale = scale;
              if (scale && durationAt + (version === 1 ? 8 : 4) <= pos + size) {
                const value = Math.round(durationSec * scale);
                if (version === 1 && dv.setBigUint64) dv.setBigUint64(durationAt, BigInt(value));
                else if (version === 0) dv.setUint32(durationAt, value);
              }
            }
          } else if (type === "tkhd") {
            const durationAt = version === 1 ? typeAt + 28 : typeAt + 24;
            if (durationAt + (version === 1 ? 8 : 4) <= pos + size) {
              const value = Math.round(durationSec * movieScale);
              if (version === 1 && dv.setBigUint64) dv.setBigUint64(durationAt, BigInt(value));
              else if (version === 0) dv.setUint32(durationAt, value);
            }
          }
          if (type === "moov" || type === "trak" || type === "mdia") {
            readBox(pos + header, pos + size, depth + 1);
          }
          pos += size;
        }
      };
      readBox(0, u8.length, 0);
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
