window.FRUXA_2D_CANVAS = {
  cvs: null, ctx: null, zoom: 1, panX: 0, panY: 0,
  init: function () {
    this.cvs = document.getElementById("stage");
    this.ctx = this.cvs.getContext("2d");
    this.resize();
    window.addEventListener("resize", () => this.resize());
  },
  resize: function () {
    const wrap = this.cvs.parentElement;
    if (!wrap) return;
    const scale = Math.min((wrap.clientWidth - 24) / 1920, (wrap.clientHeight - 24) / 1080);
    this.cvs.style.width = Math.max(260, Math.floor(1920 * scale * this.zoom)) + "px";
    this.cvs.style.height = Math.max(146, Math.floor(1080 * scale * this.zoom)) + "px";
    this.render();
  },
  setZoom: function (delta) {
    this.zoom = Math.max(0.4, Math.min(3.5, +(this.zoom + delta).toFixed(2)));
    this.resize();
  },
  getPt: function (e) {
    const r = this.cvs.getBoundingClientRect();
    const t = e.touches ? e.touches[0] : e;
    return {
      x: ((t.clientX - r.left) / r.width) * 1920,
      y: ((t.clientY - r.top) / r.height) * 1080
    };
  },
  render: function () {
    if (!this.ctx) return;
    const c = this.ctx;
    c.save();
    c.clearRect(0, 0, 1920, 1080);
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, 1920, 1080);
    if (window.FRUXA_2D_CAM) FRUXA_2D_CAM.apply(c);
    if (window.FRUXA_2D_ONION) FRUXA_2D_ONION.draw(c);
    if (window.FRUXA_2D_LAYERS) FRUXA_2D_LAYERS.drawAll(c);
    c.restore();
  }
};
