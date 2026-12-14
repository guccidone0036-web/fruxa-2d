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
  exportVideo: async function (resW) {
    const w = +resW || 3840, h = Math.round(w * 9 / 16);
    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    const ctx = off.getContext("2d");
    const stream = off.captureStream(FRUXA_NLE.fps);
    const rec = new MediaRecorder(stream, { mimeType: "video/webm" });
    const chunks = [];
    rec.ondataavailable = e => chunks.push(e.data);
    rec.onstop = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(chunks, { type: "video/webm" }));
      a.download = `fruxa-2d-${w}px-8k-master.webm`;
      a.click();
    };
    rec.start();
    const totalFrames = Math.ceil(FRUXA_NLE.totalSec * FRUXA_NLE.fps);
    for (let f = 0; f <= totalFrames; f++) {
      FRUXA_NLE.drawStageTo(ctx, w, h, f / FRUXA_NLE.fps);
      await new Promise(r => setTimeout(r, 1000 / FRUXA_NLE.fps));
    }
    rec.stop();
  }
};
