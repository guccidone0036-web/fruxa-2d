window.FRUXA_2D_CAM = {
  zoom: 1, x: 0, y: 0,
  setZoom: function (z) {
    this.zoom = Math.max(0.5, Math.min(3.0, +z));
    FRUXA_2D_CANVAS.render();
  },
  pan: function (dx, dy) {
    this.x += dx;
    this.y += dy;
    FRUXA_2D_CANVAS.render();
  },
  reset: function () {
    this.zoom = 1;
    this.x = 0;
    this.y = 0;
    const sl = document.getElementById("camZoomSl");
    if (sl) sl.value = 1;
    FRUXA_2D_CANVAS.render();
  },
  apply: function (c) {
    c.translate(960 + this.x, 540 + this.y);
    c.scale(this.zoom, this.zoom);
    c.translate(-960, -540);
  }
};
