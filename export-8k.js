window.FRUXA_2D_EXPORT = {
  resW: 3840,
  resH: 2160,
  fps: 30,
  mbps: 80,
  openModal: function () {
    document.getElementById("expModal").style.display = "grid";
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
    const dur = (window.FRUXA_NLE && FRUXA_NLE.totalSec) || 12;
    const mb = ((this.mbps * dur) / 8).toFixed(1);
    const lbl = document.getElementById("expBitInfo");
    if (lbl) lbl.innerHTML = `Bitrate: <b>${this.mbps.toFixed(2)} Mbps</b><br><span style="color:#94a3b8">about ${mb} MB • MP4 (H.264)</span>`;
  },
  download8KFrame: function () {
    const off = document.createElement("canvas");
    off.width = 7680; off.height = 4320;
    FRUXA_NLE.drawStageTo(off.getContext("2d"), 7680, 4320, FRUXA_NLE.curSec);
    const a = document.createElement("a");
    a.href = off.toDataURL("image/png");
    a.download = `fruxa-2d-8k-${FRUXA_NLE.curSec.toFixed(1)}s.png`;
    a.click();
  },
  startRender: async function () {
    const w = this.resW, h = this.resH, fps = this.fps, bps = Math.round(this.mbps * 1000000);
    const off = document.createElement("canvas");
    off.width = w; off.height = h;
    const ctx = off.getContext("2d");

    const tracks = [...off.captureStream(fps).getVideoTracks()];
    let auClone = null;
    if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au && FRUXA_2D_AUDIO.au.src) {
      try {
        auClone = new Audio(FRUXA_2D_AUDIO.au.src);
        auClone.currentTime = 0;
        const aStream = auClone.captureStream ? auClone.captureStream() : (auClone.mozCaptureStream ? auClone.mozCaptureStream() : null);
        if (aStream && aStream.getAudioTracks().length) tracks.push(aStream.getAudioTracks()[0]);
      } catch (e) {}
    }

    const mimes = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=h264", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
    const mime = mimes.find(m => MediaRecorder.isTypeSupported(m)) || "video/webm";
    const rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: bps });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };

    const btn = document.getElementById("expGoBtn");
    if (btn) btn.disabled = true;

    rec.onstop = () => {
      if (auClone) auClone.pause();
      if (btn) { btn.disabled = false; btn.textContent = "Save as Video (MP4)"; }
      document.getElementById("expModal").style.display = "none";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(chunks, { type: "video/mp4" }));
      a.download = `fruxa-2d-${h}p-${this.mbps}mbps.mp4`;
      a.click();
    };

    rec.start();
    if (auClone) auClone.play().catch(() => {});

    const totalFrames = Math.ceil(FRUXA_NLE.totalSec * fps);
    for (let f = 0; f <= totalFrames; f++) {
      FRUXA_NLE.drawStageTo(ctx, w, h, f / fps);
      if (btn && f % 4 === 0) btn.textContent = `⏳ Rendering ${Math.round((f / totalFrames) * 100)}% (${this.mbps} Mbps)...`;
      await new Promise(r => setTimeout(r, Math.max(8, 1000 / fps)));
    }
    rec.stop();
  }
};
