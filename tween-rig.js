window.FRUXA_2D_TWEEN = {
  moveActive: function (dx, dy) {
    if (window.FRUXA_2D_UNDO) FRUXA_2D_UNDO.save();
    const strokes = FRUXA_2D_LAYERS.ensureKeyframe();
    strokes.forEach(s => {
      if (s.pts) s.pts.forEach(p => { p.x += dx; p.y += dy; });
      if (s.x != null) { s.x += dx; s.y += dy; }
    });
    FRUXA_2D_CANVAS.render();
  },
  autoTween: function () {
    const l = FRUXA_2D_LAYERS.list[FRUXA_2D_LAYERS.activeIdx];
    const keys = Object.keys(l.frames).map(Number).sort((a, b) => a - b);
    if (keys.length < 2) return alert("Kam se kam 2 keyframes banayein (e.g. Frame 1 aur Frame 12)!");
    const f1 = keys[0], f2 = keys[keys.length - 1];
    const s1 = l.frames[f1], s2 = l.frames[f2];
    if (s1.length !== s2.length) return alert("Dono keyframes me same object hona chahiye!");
    for (let f = f1 + 1; f < f2; f++) {
      const t = (f - f1) / (f2 - f1);
      l.frames[f] = s1.map((st, idx) => {
        const end = s2[idx];
        const copy = JSON.parse(JSON.stringify(st));
        if (copy.pts && end.pts && copy.pts.length === end.pts.length) {
          copy.pts.forEach((p, pi) => {
            p.x = st.pts[pi].x + (end.pts[pi].x - st.pts[pi].x) * t;
            p.y = st.pts[pi].y + (end.pts[pi].y - st.pts[pi].y) * t;
          });
        } else if (copy.x != null && end.x != null) {
          copy.x = st.x + (end.x - st.x) * t;
          copy.y = st.y + (end.y - st.y) * t;
        }
        return copy;
      });
    }
    FRUXA_2D_TIMELINE.renderUI();
    FRUXA_2D_CANVAS.render();
    alert(`Auto-Tween ready: Frame ${f1 + 1} se Frame ${f2 + 1} tak!`);
  }
};
