window.FRUXA_2D_ONION = {
  enabled: true,
  toggle: function () {
    this.enabled = !this.enabled;
    const b = document.getElementById("onionBtn");
    if (b) b.style.borderColor = this.enabled ? "#38bdf8" : "#334155";
    FRUXA_2D_CANVAS.render();
  },
  draw: function (c) {
    if (!this.enabled || !window.FRUXA_2D_TIMELINE || FRUXA_2D_TIMELINE.playing) return;
    const f = FRUXA_2D_TIMELINE.curFrame;
    const l = FRUXA_2D_LAYERS.list[FRUXA_2D_LAYERS.activeIdx];
    if (!l || !l.visible) return;
    if (f > 0) {
      const prev = FRUXA_2D_LAYERS.getStrokes(l, f - 1).map(s => ({ ...s, color: "rgba(239,68,68,0.35)" }));
      FRUXA_2D_LAYERS.drawStrokes(c, prev, 0.45);
    }
    if (f + 1 < FRUXA_2D_TIMELINE.totalFrames && l.frames[f + 1]) {
      const next = l.frames[f + 1].map(s => ({ ...s, color: "rgba(16,185,129,0.35)" }));
      FRUXA_2D_LAYERS.drawStrokes(c, next, 0.45);
    }
  }
};


