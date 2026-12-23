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
    try { if (window.FRUXA_NLE && FRUXA_NLE.playing) FRUXA_NLE.togglePlay(); } catch (e) {}
    try { if (this.stream) this.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    this.rendering = false;
    this.rec = null;
    this.stream = null;
    const go = document.getElementById("expGoBtn");
    if (go) go.disabled = false;
    document.getElementById("expModal").style.display = "none";
  },
  startRender: async function () {
    if (this.rendering) return;
    this.cancelled = false;
    this.rendering = true;
    const nle = window.FRUXA_NLE;
    const modal = document.getElementById("expModal");
    const setup = document.getElementById("expSetupBox");
    const progress = document.getElementById("expProgBox");
    const go = document.getElementById("expGoBtn");
    const info = document.getElementById("expBitInfo");
    const bar = document.getElementById("expProgFill");
    const pctLbl = document.getElementById("expProgPct");
    let stream = null;
    let rec = null;
    const stopTimeline = () => {
      try { if (nle && nle.playing) nle.togglePlay(); } catch (e) {}
    };
    const cleanup = () => {
      stopTimeline();
      if (stream) stream.getTracks().forEach(t => { try { t.stop(); } catch (e) {} });
      this.stream = null;
      this.rec = null;
      this.rendering = false;
      if (go) go.disabled = false;
    };
    try {
      if (!nle || typeof nle.drawStageTo !== "function") throw new Error("Timeline load nahi hui. Page refresh karke dobara try karein.");
      if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw new Error("Is browser mein video recording support nahi hai. Chrome ke latest version mein try karein.");
      const w = this.resW, h = this.resH, fps = 30;
      const slider = document.getElementById("expBitSl");
      const mbps = slider ? Math.max(10, Math.min(100, Number(slider.value) || 30)) : 30;
      const bps = Math.round(mbps * 1000000);
      const activeDur = Math.max(0.5, nle.getActiveEnd());
      nle.totalSec = activeDur;
      nle.syncTimelineEnd();
      if (setup) setup.style.display = "none";
      if (progress) progress.style.display = "block";
      if (go) go.disabled = true;
      if (bar) bar.style.width = "0%";
      if (pctLbl) pctLbl.textContent = "0%";

      const off = document.createElement("canvas");
      off.width = w; off.height = h;
      const ctx = off.getContext("2d", { alpha: false });
      if (!ctx) throw new Error("Export canvas start nahi ho paya.");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      stream = off.captureStream(fps);
      this.stream = stream;

      // Keep MP4 where supported; otherwise use a browser-supported WebM encoder.
      const candidates = [
        // H.264 High Profile Level 5.1 supports 4K at 30 FPS and is
        // preferred for broadly compatible MP4 playback.
        'video/mp4;codecs="avc1.640033"',
        'video/mp4;codecs="avc1.4d4033"',
        'video/mp4;codecs="avc1.42e033"',
        "video/mp4;codecs=avc1",
        "video/mp4",
        // Fallback only on browsers that cannot record H.264 MP4.
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm"
      ];
      const supported = candidates.filter(m => {
        try { return !MediaRecorder.isTypeSupported || MediaRecorder.isTypeSupported(m); } catch (e) { return false; }
      });
      if (!supported.length) supported.push("");
      const au = window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au;
      let audioIncluded = false;
      if (au) {
        try {
          const capture = au.captureStream || au.mozCaptureStream;
          if (capture) {
            const audioStream = capture.call(au);
            audioStream.getAudioTracks().forEach(track => {
              if (!stream.getTracks().some(existing => existing.id === track.id)) stream.addTrack(track);
              audioIncluded = true;
            });
          }
        } catch (e) {}
      }

      let chosenMime = "";
      let lastRecorderError = null;
      for (const type of supported) {
        try {
          rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: bps } : { videoBitsPerSecond: bps });
          chosenMime = type || rec.mimeType || "";
          break;
        } catch (e) { lastRecorderError = e; }
      }
      if (!rec) throw lastRecorderError || new Error("Video encoder start nahi ho paya.");
      this.rec = rec;
      const chunks = [];
      let finishResolve;
      const finished = new Promise(resolve => { finishResolve = resolve; });
      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onerror = e => {
        this.cancelled = true;
        finishResolve({ error: e.error || new Error("Recording mein error aa gaya.") });
      };
      rec.onstop = () => finishResolve({ stopped: true });

      // Start the actual Fruxa timeline so FLA, rig, video clips and music advance together.
      if (nle.playing) nle.togglePlay();
      nle.curSec = 0;
      nle.seek(0, false);
      nle.togglePlay();
      await new Promise(resolve => setTimeout(resolve, 120));
      if (rec.state === "inactive") rec.start(1000);

      const startedAt = performance.now();
      let lastPaint = 0;
      let previousSec = 0;
      while (!this.cancelled) {
        const now = performance.now();
        const sec = Math.max(0, Math.min(activeDur, nle.curSec || 0));
        // Fruxa playback loops back to zero at the timeline end; detect that wrap
        // so the export finishes instead of accidentally recording a second loop.
        if (previousSec > activeDur * 0.7 && sec + 0.12 < previousSec) {
          nle.drawStageTo(ctx, w, h, Math.max(0, activeDur - 1 / fps));
          if (bar) bar.style.width = "100%";
          if (pctLbl) pctLbl.textContent = "100%";
          break;
        }
        if (now - lastPaint >= 1000 / fps) {
          nle.drawStageTo(ctx, w, h, sec);
          lastPaint = now;
          const pct = Math.min(100, Math.round(sec / activeDur * 100));
          if (bar) bar.style.width = pct + "%";
          if (pctLbl) pctLbl.textContent = pct + "%";
        }
        if (sec >= activeDur - 0.025) break;
        previousSec = sec;
        if ((now - startedAt) > (activeDur + 8) * 1000) throw new Error("Timeline playback ruk gayi. Dobara export try karein.");
        await new Promise(resolve => setTimeout(resolve, 8));
      }
      stopTimeline();
      if (rec.state !== "inactive") rec.stop();
      const result = await finished;
      if (result.error) throw result.error;
      if (this.cancelled) { cleanup(); return; }

      const actualType = rec.mimeType || chosenMime || "video/webm";
      const isMp4 = actualType.toLowerCase().includes("mp4");
      const rawBlob = new Blob(chunks, { type: actualType });
      if (!rawBlob.size) throw new Error("Video file create nahi hui. Dobara export try karein.");
      const finalBlob = isMp4 ? await this.patchDurationHeader(rawBlob, activeDur) : rawBlob;
      const actualMbps = rec.videoBitsPerSecond ? (rec.videoBitsPerSecond / 1000000).toFixed(1) : "unknown";
      const ext = isMp4 ? "mp4" : "webm";
      const a = document.createElement("a");
      const objectUrl = URL.createObjectURL(finalBlob);
      a.href = objectUrl;
      a.download = `fruxa-2d-${h}p.${ext}`;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
      if (modal) modal.style.display = "none";
      if (info) info.innerHTML = `Export complete • ${this.fmtTime(activeDur)} • ${isMp4 ? "H.264 MP4 (Most Compatible)" : "WebM fallback (H.264 MP4 unavailable)"} • ${actualMbps} Mbps actual • ${(finalBlob.size / 1048576).toFixed(1)} MB • ${audioIncluded ? "Music included" : (au ? "Music capture not supported by this browser" : "No music track")}`;
      cleanup();
    } catch (err) {
      cleanup();
      if (modal) modal.style.display = "grid";
      if (setup) setup.style.display = "block";
      if (progress) progress.style.display = "none";
      if (info) info.textContent = "Export error: " + (err && err.message ? err.message : "Unknown error");
      alert("Video export nahi ho paya: " + (err && err.message ? err.message : "Unknown error"));
    }
  }
};
