window.FRUXA_2D_AUDIO = {
  au: null, buf: null,
  loadFile: async function (inp) {
    const f = inp.files[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    this.au = new Audio(url);
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    this.buf = await ac.decodeAudioData(await f.arrayBuffer());
    const st = document.getElementById("audioStat");
    if (st) st.textContent = "🔊 " + f.name.slice(0, 18);
  },
  playFrom: function (frame, fps) {
    if (!this.au) return;
    this.au.currentTime = frame / fps;
    this.au.play();
  },
  stop: function () {
    if (this.au) this.au.pause();
  },
  syncFrame: function (frame, fps) {
    if (this.au) this.au.currentTime = frame / fps;
  },
  autoLipSync: function () {
    if (!this.buf) return alert("Pehle Fruxa Voice Studio ki .wav audio upload karein!");
    const fps = FRUXA_2D_TIMELINE.fps;
    const data = this.buf.getChannelData(0);
    const spf = Math.floor(this.buf.sampleRate / fps);
    const needed = Math.ceil(this.buf.duration * fps);
    if (FRUXA_2D_TIMELINE.totalFrames < needed) FRUXA_2D_TIMELINE.totalFrames = needed;
    const mouthLayer = { id: Date.now(), name: "Auto LipSync", visible: true, locked: false, frames: {} };
    for (let f = 0; f < needed; f++) {
      let sum = 0;
      for (let i = f * spf; i < Math.min(data.length, (f + 1) * spf); i++) sum += Math.abs(data[i]);
      const open = Math.min(28, Math.max(2, (sum / spf) * 260));
      mouthLayer.frames[f] = [{ type: "circle", x: 960, y: 560, r: open, color: "#be123c", size: 5 }];
    }
    FRUXA_2D_LAYERS.list.unshift(mouthLayer);
    FRUXA_2D_LAYERS.activeIdx = 0;
    FRUXA_2D_LAYERS.renderUI();
    FRUXA_2D_TIMELINE.renderUI();
    FRUXA_2D_CANVAS.render();
    alert("Auto Lip-Sync layer ready!");
  }
};
