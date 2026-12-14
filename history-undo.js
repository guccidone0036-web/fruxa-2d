window.FRUXA_2D_UNDO = {
  past: [], future: [],
  save: function () {
    this.past.push(JSON.stringify(FRUXA_2D_LAYERS.list));
    if (this.past.length > 25) this.past.shift();
    this.future = [];
  },
  undo: function () {
    if (!this.past.length) return;
    this.future.push(JSON.stringify(FRUXA_2D_LAYERS.list));
    FRUXA_2D_LAYERS.list = JSON.parse(this.past.pop());
    FRUXA_2D_LAYERS.renderUI();
    FRUXA_2D_CANVAS.render();
  },
  redo: function () {
    if (!this.future.length) return;
    this.past.push(JSON.stringify(FRUXA_2D_LAYERS.list));
    FRUXA_2D_LAYERS.list = JSON.parse(this.future.pop());
    FRUXA_2D_LAYERS.renderUI();
    FRUXA_2D_CANVAS.render();
  },
  saveLocal: function () {
    localStorage.setItem("f2d_proj", JSON.stringify({ layers: FRUXA_2D_LAYERS.list, total: FRUXA_2D_TIMELINE.totalFrames }));
    alert("Project saved in browser!");
  },
  loadLocal: function () {
    const raw = localStorage.getItem("f2d_proj");
    if (!raw) return;
    const d = JSON.parse(raw);
    if (d.layers) FRUXA_2D_LAYERS.list = d.layers;
    if (d.total) FRUXA_2D_TIMELINE.totalFrames = d.total;
  }
};
