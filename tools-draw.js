window.FRUXA_2D_TOOLS = {
  tool: "brush", color: "#111827", size: 8, drawing: false, cur: null,
  setTool: function (t, el) {
    this.tool = t;
    document.querySelectorAll(".tbtn").forEach(b => b.classList.remove("act"));
    if (el) el.classList.add("act");
  },
  init: function () {
    const c = FRUXA_2D_CANVAS.cvs;
    const start = (e) => {
      e.preventDefault();
      if (window.FRUXA_2D_UNDO) FRUXA_2D_UNDO.save();
      const p = FRUXA_2D_CANVAS.getPt(e);
      this.drawing = true;
      const strokes = FRUXA_2D_LAYERS.ensureKeyframe();
      if (this.tool === "rect") this.cur = { type: "rect", x: p.x, y: p.y, w: 0, h: 0, color: this.color, size: this.size };
      else if (this.tool === "circle") this.cur = { type: "circle", x: p.x, y: p.y, r: 0, color: this.color, size: this.size };
      else this.cur = { type: "stroke", color: this.tool === "eraser" ? "#ffffff" : this.color, size: this.tool === "eraser" ? this.size * 2.5 : this.size, pts: [p] };
      strokes.push(this.cur);
      FRUXA_2D_CANVAS.render();
    };
    const move = (e) => {
      if (!this.drawing || !this.cur) return;
      e.preventDefault();
      const p = FRUXA_2D_CANVAS.getPt(e);
      if (this.cur.type === "rect") { this.cur.w = p.x - this.cur.x; this.cur.h = p.y - this.cur.y; }
      else if (this.cur.type === "circle") { this.cur.r = Math.hypot(p.x - this.cur.x, p.y - this.cur.y); }
      else { this.cur.pts.push(p); }
      FRUXA_2D_CANVAS.render();
    };
    const end = () => { this.drawing = false; this.cur = null; if (window.FRUXA_2D_TIMELINE) FRUXA_2D_TIMELINE.renderUI(); };
    c.addEventListener("mousedown", start); c.addEventListener("mousemove", move); window.addEventListener("mouseup", end);
    c.addEventListener("touchstart", start, { passive: false }); c.addEventListener("touchmove", move, { passive: false }); window.addEventListener("touchend", end);
  }
};
