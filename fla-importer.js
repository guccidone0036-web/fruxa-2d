window.FRUXA_FLA = {
  library: [],
  selSet: new Set(),
  loadJSZip: function () {
    return new Promise((res, rej) => {
      if (window.JSZip) return res(window.JSZip);
      const s = document.createElement("script");
      s.src = "https://cloudflare.com";
      s.onload = () => res(window.JSZip);
      s.onerror = rej;
      document.head.appendChild(s);
    });
  },
  importFiles: async function (inp) {
    const files = Array.from(inp.files || []);
    if (!files.length) return;
    const st = document.getElementById("flaStat");
    if (st) st.textContent = `⏳ ${files.length} FLA files scan ho rahi hain...`;
    const JSZip = await this.loadJSZip();

    for (const file of files) {
      try {
        const zip = await JSZip.loadAsync(file);
        const imgs = [];
        for (const path of Object.keys(zip.files)) {
          const entry = zip.files[path];
          if (entry.dir) continue;
          if (/\.(png|jpg|jpeg|webp)$/i.test(path)) {
            const b64 = await entry.async("base64");
            const mime = /\.png$/i.test(path) ? "image/png" : "image/jpeg";
            const im = new Image();
            im.src = `data:${mime};base64,${b64}`;
            await new Promise(r => { im.onload = r; im.onerror = r; });
            if (im.width > 12) imgs.push({ area: im.width * im.height, im });
          }
        }
        imgs.sort((a, b) => b.area - a.area);
        const cleanName = file.name.replace(/\.(fla|zip)$/i, "");
        if (imgs.length) {
          this.library.push({
            id: "fla_" + Date.now() + Math.random(),
            name: cleanName,
            img: imgs[0].im,
            animFrames: imgs.slice(0, 24).map(x => x.im),
            frames: Math.max(48, imgs.length * 4)
          });
        } else {
          const c = document.createElement("canvas"); c.width = 360; c.height = 360;
          const x = c.getContext("2d"); x.fillStyle = "#312e81"; x.fillRect(0, 0, 360, 360);
          x.fillStyle = "#fff"; x.font = "bold 24px system-ui"; x.textAlign = "center";
          x.fillText(cleanName.slice(0, 16), 180, 185);
          const im = new Image(); im.src = c.toDataURL();
          await new Promise(r => { im.onload = r; });
          this.library.push({ id: "fla_" + Date.now() + Math.random(), name: cleanName, img: im, animFrames: [im], frames: 60 });
        }
      } catch (e) {}
    }
    inp.value = "";
    if (st) st.textContent = `✅ ${this.library.length} Characters ready!`;
    this.renderLibrary();
  },
  toggleSel: function (i) {
    if (this.selSet.has(i)) this.selSet.delete(i);
    else this.selSet.add(i);
    this.renderLibrary();
  },
  deleteSelected: function () {
    if (!this.selSet.size) return;
    this.library = this.library.filter((_, i) => !this.selSet.has(i));
    this.selSet.clear();
    this.renderLibrary();
  },
  clearAll: function () {
    if (!this.library.length) return;
    this.library = [];
    this.selSet.clear();
    this.renderLibrary();
  },
  delOne: function (i) {
    this.library.splice(i, 1);
    this.selSet.clear();
    this.renderLibrary();
  },
  renderLibrary: function () {
    const box = document.getElementById("charLibList");
    if (!box) return;
    let bar = this.library.length ? `
      <div style="display:flex;gap:5px;margin-bottom:5px;justify-content:flex-end">
        ${this.selSet.size ? `<button class="btn btn-red" onclick="FRUXA_FLA.deleteSelected()">🗑️ Delete Selected (${this.selSet.size})</button>` : ""}
        <button class="btn btn-red" onclick="FRUXA_FLA.clearAll()">🧹 Clear All</button>
      </div>` : "";
    box.innerHTML = bar + this.library.map((c, i) => `
      <div style="background:${this.selSet.has(i) ? '#1e1b4b' : '#0f172a'};border:1px solid ${this.selSet.has(i) ? '#fde047' : '#334155'};border-radius:9px;padding:5px 8px;display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:5px">
        <input type="checkbox" ${this.selSet.has(i) ? "checked" : ""} onchange="FRUXA_FLA.toggleSel(${i})" style="accent-color:#fde047">
        <span style="font-size:11px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🎭 ${c.name}</span>
        <button class="btn btn-grn" onclick="FRUXA_NLE.addClip('char','${c.name.replace(/'/g,"")}',${i})">+ Stage</button>
        <button class="btn btn-red" onclick="FRUXA_FLA.delOne(${i})">🗑️</button>
      </div>`).join("");
  }
};
