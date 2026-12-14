window.FRUXA_2D_LAYERS = {
  list: [
    { id: 1, name: "Character", visible: true, locked: false, frames: { 0: [] } },
    { id: 2, name: "Background", visible: true, locked: false, frames: { 0: [] } }
  ],
  activeIdx: 0,
  add: function () {
    const n = this.list.length + 1;
    this.list.unshift({ id: Date.now(), name: "Layer " + n, visible: true, locked: false, frames: { 0: [] } });
    this.activeIdx = 0;
    this.renderUI();
    FRUXA_2D_CANVAS.render();
  },
  getStrokes: function (layer, fIdx) {
    let f = fIdx;
    while (f >= 0 && !layer.frames[f]) f--;
    return f >= 0 ? layer.frames[f] : [];
  },
  ensureKeyframe: function () {
    const l = this.list[this.activeIdx];
    const f = FRUXA_2D_TIMELINE ? FRUXA_2D_TIMELINE.curFrame : 0;
    if (!l.frames[f]) l.frames[f] = JSON.parse(JSON.stringify(this.getStrokes(l, f)));
    return l.frames[f];
  },
  drawStrokes: function (c, strokes, alpha) {
    c.save();
    c.globalAlpha = alpha;
    strokes.forEach(s => {
      c.strokeStyle = s.color; c.fillStyle = s.color; c.lineWidth = s.size;
      c.lineCap = "round"; c.lineJoin = "round";
      if (s.type === "rect") { c.strokeRect(s.x, s.y, s.w, s.h); return; }
      if (s.type === "circle") { c.beginPath(); c.arc(s.x, s.y, s.r, 0, Math.PI * 2); c.stroke(); return; }
      if (!s.pts || s.pts.length < 2) return;
      c.beginPath(); c.moveTo(s.pts[0].x, s.pts[0].y);
      for (let i = 1; i < s.pts.length; i++) c.lineTo(s.pts[i].x, s.pts[i].y);
      c.stroke();
    });
    c.restore();
  },
  drawAll: function (c) {
    const f = FRUXA_2D_TIMELINE ? FRUXA_2D_TIMELINE.curFrame : 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      if (this.list[i].visible) this.drawStrokes(c, this.getStrokes(this.list[i], f), 1);
    }
  },
  renderUI: function () {
    const box = document.getElementById("layerList");
    if (!box) return;
    box.innerHTML = this.list.map((l, i) => `<div onclick="FRUXA_2D_LAYERS.activeIdx=${i};FRUXA_2D_LAYERS.renderUI()" style="padding:5px 7px;border-radius:8px;margin-bottom:4px;cursor:pointer;display:flex;justify-content:space-between;align-items:center;background:${i===this.activeIdx?'#1e3a8a':'#0f172a'};border:1px solid ${i===this.activeIdx?'#38bdf8':'#1e293b'}"><span>${l.name}</span><span onclick="event.stopPropagation();FRUXA_2D_LAYERS.list[${i}].visible=!FRUXA_2D_LAYERS.list[${i}].visible;FRUXA_2D_LAYERS.renderUI();FRUXA_2D_CANVAS.render()">${l.visible?'👁️':'🚫'}</span></div>`).join("");
  }
};

