window.FRUXA_2D_TIMELINE = {
  totalFrames: 48, curFrame: 0, fps: 24, playing: false, timer: null,
  go: function (f) {
    this.curFrame = Math.max(0, Math.min(this.totalFrames - 1, f));
    if (window.FRUXA_2D_AUDIO) FRUXA_2D_AUDIO.syncFrame(this.curFrame, this.fps);
    this.renderUI();
    FRUXA_2D_CANVAS.render();
  },
  addFrames: function (n) { this.totalFrames += n; this.renderUI(); },
  insertKeyframe: function () {
    FRUXA_2D_LAYERS.ensureKeyframe();
    this.renderUI();
    FRUXA_2D_CANVAS.render();
  },
  togglePlay: function () {
    this.playing = !this.playing;
    const btn = document.getElementById("playBtn");
    if (btn) btn.textContent = this.playing ? "⏸ Pause" : "▶ Play";
    if (this.playing) {
      if (window.FRUXA_2D_AUDIO) FRUXA_2D_AUDIO.playFrom(this.curFrame, this.fps);
      this.timer = setInterval(() => {
        this.curFrame = (this.curFrame + 1) % this.totalFrames;
        this.renderUI();
        FRUXA_2D_CANVAS.render();
      }, 1000 / this.fps);
    } else {
      clearInterval(this.timer);
      if (window.FRUXA_2D_AUDIO) FRUXA_2D_AUDIO.stop();
    }
  },
  renderUI: function () {
    const strip = document.getElementById("frameStrip");
    const lbl = document.getElementById("frameInfo");
    if (lbl) lbl.textContent = `Frame: ${this.curFrame + 1}/${this.totalFrames} (${this.fps} FPS)`;
    if (!strip) return;
    const l = FRUXA_2D_LAYERS.list[FRUXA_2D_LAYERS.activeIdx];
    let h = "";
    for (let i = 0; i < this.totalFrames; i++) {
      const isKey = l && l.frames[i];
      const act = i === this.curFrame;
      h += `<div onclick="FRUXA_2D_TIMELINE.go(${i})" style="min-width:26px;height:46px;border-radius:7px;border:1.5px solid ${act?'#38bdf8':'#1e293b'};background:${act?'#1e3a8a':'#0b122e'};display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:10px;cursor:pointer;flex-shrink:0"><span>${i+1}</span><span style="width:6px;height:6px;border-radius:50%;margin-top:4px;background:${isKey?'#10b981':'transparent'}"></span></div>`;
    }
    strip.innerHTML = h;
  }
};
