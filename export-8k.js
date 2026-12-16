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
  loadMp4Muxer: function () {
    return new Promise((res) => {
      if (window.Mp4Muxer) return res(window.Mp4Muxer);
      const s = document.createElement("script");
      s.src = ["https:", "", "cdn.jsdelivr.net", "npm", "mp4-muxer@5.1.3", "build", "mp4-muxer.min.js"].join("/");
      s.onload = () => res(window.Mp4Muxer);
      s.onerror = () => res(null);
      document.head.appendChild(s);
    });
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
    const bar = document.getElementById("expProgFill"), pctLbl = document.getElementById("expProgPct");
    const totalFrames = Math.max(1, Math.ceil(activeDur * fps));

    const MuxerLib = await this.loadMp4Muxer();
    if (MuxerLib && window.VideoEncoder && window.VideoFrame) {
      try {
        const target = new MuxerLib.ArrayBufferTarget();
        const muxer = new MuxerLib.Muxer({
          target,
          video: { codec: "avc", width: w, height: h },
          firstTimestampBehavior: "offset",
          fastStart: "in-memory"
        });
        const enc = new VideoEncoder({
          output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
          error: () => {}
        });
        const candidates = w > 2560
          ? ["avc1.420033", "avc1.4d0033", "avc1.640033"]
          : ["avc1.420028", "avc1.42E02A", "avc1.4d002a"];
        let chosenCodec = candidates[0];
        for (const c of candidates) {
          const sup = await VideoEncoder.isConfigSupported({ codec: c, width: w, height: h, bitrate: bps, framerate: fps, bitrateMode: "constant" });
          if (sup && sup.supported) { chosenCodec = c; break; }
        }
        enc.configure({
          codec: chosenCodec,
          width: w,
          height: h,
          bitrate: bps,
          bitrateMode: "constant",
          framerate: fps,
          latencyMode: "realtime"
        });

        const frameDurUs = Math.round(1000000 / fps);
        for (let f = 0; f < totalFrames; f++) {
          if (this.cancelled) { try { enc.close(); } catch (e) {} return; }
          FRUXA_NLE.drawStageTo(ctx, w, h, f / fps);
          const vf = new VideoFrame(off, { timestamp: f * frameDurUs, duration: frameDurUs });
          enc.encode(vf, { keyFrame: f === 0 || f % fps === 0 });
          vf.close();
          if (f % 4 === 0) {
            const pct = Math.min(99, Math.round((f / totalFrames) * 100));
            if (bar) bar.style.width = pct + "%";
            if (pctLbl) pctLbl.textContent = pct + "%";
            await new Promise(r => setTimeout(r, 0));
          }
        }
        await enc.flush();
        enc.close();
        muxer.finalize();
        if (bar) bar.style.width = "100%";
        if (pctLbl) pctLbl.textContent = "100%";
        document.getElementById("expModal").style.display = "none";
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([target.buffer], { type: "video/mp4" }));
        a.download = `fruxa-2d-${h}p-${this.mbps}mbps.mp4`;
        a.click();
        return;
      } catch (e) {}
    }

    const stream = off.captureStream(fps);
    const rec = new MediaRecorder(stream, { mimeType: "video/webm", videoBitsPerSecond: bps });
    this.rec = rec;
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      if (this.cancelled) return;
      document.getElementById("expModal").style.display = "none";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(chunks, { type: "video/mp4" }));
      a.download = `fruxa-2d-${h}p-${this.mbps}mbps.mp4`;
      a.click();
    };
    rec.start();
    for (let f = 0; f <= totalFrames; f++) {
      if (this.cancelled) return;
      FRUXA_NLE.drawStageTo(ctx, w, h, f / fps);
      const pct = Math.min(100, Math.round((f / totalFrames) * 100));
      if (bar) bar.style.width = pct + "%";
      if (pctLbl) pctLbl.textContent = pct + "%";
      await new Promise(r => setTimeout(r, Math.round(1000 / fps)));
    }
    if (!this.cancelled && rec.state !== "inactive") rec.stop();
  }
};
