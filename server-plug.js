window.FRUXA_2D_PLUG = {
  getUrl: function () {
    return (localStorage.getItem("f2d_plug") || localStorage.getItem("fplug_url") || "").trim().replace(/\/+$/, "");
  },
  setUrl: function (u) {
    const clean = (u || "").trim().replace(/\/+$/, "");
    localStorage.setItem("f2d_plug", clean);
    alert(clean ? "Kaggle Plug Connected: " + clean : "Plug URL cleared");
  },
  promptPlug: function () {
    const cur = this.getUrl();
    const u = prompt("Kaggle TryCloudflare Plug URL paste karein:", cur);
    if (u !== null) this.setUrl(u);
  }
};
