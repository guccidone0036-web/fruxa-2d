window.FRUXA_2D_EXPORT = {
  download8KFrame: function () {
    const off = document.createElement("canvas");
    off.width = 7680;
    off.height = 4320;
    FRUXA_NLE.drawStageTo(off.getContext("2d"), 7680, 4320, FRUXA_NLE.curSec);
    const a = document.createElement("a");
    a.href = off.toDataURL("image/png");
    a.download = `fruxa-2d-8k-${FRUXA_NLE.curSec.toFixed(1)}s.png`;
    a.click();
  },
  exportVideo: async function () {
    const choice = prompt("Quality chunein:\n1 = 4K Ultra-HD (3840x2160 • Fast)\n2 = 8K Master (7680x4320 • Heavy)", "1");
    if (choice === null) return;
    const is8K = choice.trim() === "2";
    const w = is8K ? 7680 : 3840;
    const h = is8K ? 4320 : 2160;
    const tag = is8K ? "8K" : "4K";

    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    const ctx = off.getContext("2d");

    const tracks = [...off.captureStream(FRUXA_NLE.fps).getVideoTracks()];
    let auClone = null;
    if (window.FRUXA_2D_AUDIO && FRUXA_2D_AUDIO.au && FRUXA_2D_AUDIO.au.src) {
      try {
        auClone = new Audio(FRUXA_2D_AUDIO.au.src);
        auClone.currentTime = 0;
        const aStream = auClone.captureStream ? auClone.captureStream() : (auClone.mozCaptureStream ? auClone.mozCaptureStream() : null);
        if (aStream && aStream.getAudioTracks().length) tracks.push(aStream.getAudioTracks()[0]);
      } catch (e) {}
    }

    const combined = new MediaStream(tracks);
    const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus") ? "video/webm;codecs=vp9,opus" : "video/webm";
    const rec = new MediaRecorder(combined, { mimeType: mime, videoBitsPerSecond: is8K ? 45000000 : 18000000 });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };

    const btn = document.querySelector("button[onclick*='exportVideo']");
    const origTxt = btn ? btn.textContent : "🎥 4K/8K Video";

    rec.onstop = () => {
      if (auClone) auClone.pause();
      if (btn) btn.textContent = origTxt;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(chunks, { type: "video/webm" }));
      a.download = `fruxa-2d-${tag}-animation.webm`;
      a.click();
    };

    rec.start();
    if (auClone) auClone.play().catch(() => {});

    const totalFrames = Math.ceil(FRUXA_NLE.totalSec * FRUXA_NLE.fps);
    for (let f = 0; f <= totalFrames; f++) {
      FRUXA_NLE.drawStageTo(ctx, w, h, f / FRUXA_NLE.fps);
      if (btn && f % 6 === 0) btn.textContent = `⏳ ${tag} ${Math.round((f / totalFrames) * 100)}%`;
      await new Promise(r => setTimeout(r, 1000 / FRUXA_NLE.fps));
    }
    rec.stop();
  }
};
