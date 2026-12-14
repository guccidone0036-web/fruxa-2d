window.FRUXA_2D_EXPORT = {
  renderHiResFrame: function (fIdx, w, h) {
    const off = document.createElement("canvas");
    off.width = w; off.height = h;
    const c = off.getContext("2d");
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, w, h);
    c.scale(w / 1920, h / 1080);
    if (window.FRUXA_2D_CAM) FRUXA_2D_CAM.apply(c);
    for (let i = FRUXA_2D_LAYERS.list.length - 1; i >= 0; i--) {
      const l = FRUXA_2D_LAYERS.list[i];
      if (l.visible) FRUXA_2D_LAYERS.drawStrokes(c, FRUXA_2D_LAYERS.getStrokes(l, fIdx), 1);
    }
    return off;
  },
  download8KFrame: function () {
    const off = this.renderHiResFrame(FRUXA_2D_TIMELINE.curFrame, 7680, 4320);
    const a = document.createElement("a");
    a.href = off.toDataURL("image/png");
    a.download = `fruxa-2d-8k-frame-${FRUXA_2D_TIMELINE.curFrame + 1}.png`;
    a.click();
  },
  exportVideo: async function (resW) {
    const w = +resW || 3840, h = Math.round(w * 9 / 16);
    const off = document.createElement("canvas");
    off.width = w; off.height = h;
    const ctx = off.getContext("2d");
    const stream = off.captureStream(FRUXA_2D_TIMELINE.fps);
    const rec = new MediaRecorder(stream, { mimeType: "video/webm" });
    const chunks = [];
    rec.ondataavailable = e => chunks.push(e.data);
    rec.onstop = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(chunks, { type: "video/webm" }));
      a.download = `fruxa-2d-${w}px-animation.webm`;
      a.click();
    };
    rec.start();
    for (let f = 0; f < FRUXA_2D_TIMELINE.totalFrames; f++) {
      const frameCvs = this.renderHiResFrame(f, w, h);
      ctx.drawImage(frameCvs, 0, 0);
      await new Promise(r => setTimeout(r, 1000 / FRUXA_2D_TIMELINE.fps));
    }
    rec.stop();
  }
};

