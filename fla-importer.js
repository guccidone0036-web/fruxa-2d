window.FRUXA_FLA = {
  library: [],
  parsedClips: [],
  ensureZip: function () {
    return new Promise((res, rej) => {
      if (window.JSZip) return res(window.JSZip);
      const s = document.createElement("script");
      s.src = "https://" + ["cdnjs", "cloudflare", "com"].join(".") + "/ajax/libs/jszip/3.10.1/jszip.min.js";
      s.onload = () => res(window.JSZip);
      s.onerror = () => rej("JSZip load failed");
      document.head.appendChild(s);
    });
  },
  openModal: function () {
    document.getElementById("flaModal").style.display = "grid";
  },
  importFile: async function (inp) {
    const f = inp.files[0];
    if (!f) return;
    const st = document.getElementById("flaStat");
    st.textContent = "⏳ Reading " + f.name + "...";
    try {
      const JSZip = await this.ensureZip();
      const zip = await JSZip.loadAsync(f);
      const clips = [];
      const imgs = {};
      for (const path of Object.keys(zip.files)) {
        if (/\.(png|jpg|jpeg|webp)$/i.test(path)) {
          const b64 = await zip.files[path].async("base64");
          const ext = path.split(".").pop().toLowerCase();
          const img = new Image();
          img.src = `data:image/${ext === "jpg" ? "jpeg" : ext};base64,${b64}`;
          await new Promise(r => { img.onload = r; img.onerror = r; });
          imgs[path.split("/").pop()] = img;
        }
      }
      for (const path of Object.keys(zip.files)) {
        if (/LIBRARY\/.*\.xml$/i.test(path)) {
          const xml = await zip.files[path].async("text");
          const name = path.split("/").pop().replace(/\.xml$/i, "");
          const framesMatch = xml.match(/<DOMFrame\b/g);
          const fCount = framesMatch ? framesMatch.length : 24;
          const bmpMatch = xml.match(/bitmapItemName="([^"]+)"/);
          const bmpImg = bmpMatch && imgs[bmpMatch[1]] ? imgs[bmpMatch[1]] : Object.values(imgs)[0] || null;
          clips.push({ id: "fla_" + Date.now() + "_" + clips.length, name, frames: fCount, img: bmpImg, source: f.name });
        }
      }
      if (!clips.length) {
        const firstImg = Object.values(imgs)[0] || null;
        clips.push({ id: "fla_" + Date.now(), name: f.name.replace(/\.(fla|zip)$/i, ""), frames: 60, img: firstImg, source: f.name });
      }
      this.parsedClips = clips;
      st.textContent = `✅ ${clips.length} Animations/Poses mile (${f.name})`;
      this.renderParsed();
    } catch (e) {
      st.textContent = "❌ Error reading FLA: " + e;
    }
  },
  renderParsed: function () {
    const grid = document.getElementById("flaParsedGrid");
    grid.innerHTML = this.parsedClips.map((c, i) => `
      <div style="background:#111827;border:1.5px solid #38bdf8;border-radius:12px;padding:8px;text-align:center">
        <div style="height:64px;display:grid;place-items:center;background:#030712;border-radius:8px;margin-bottom:5px">
          ${c.img ? `<img src="${c.img.src}" style="max-height:58px;max-width:100%">` : `<span style="font-size:28px">🐤</span>`}
        </div>
        <div style="font-size:11px;font-weight:700;color:#f8fafc">${c.name}</div>
        <div style="font-size:9.5px;color:#94a3b8">${(c.frames / 24).toFixed(1)}s • ${c.frames} frames</div>
        <button class="btn btn-grn" style="margin-top:5px;width:100%;justify-content:center" onclick="FRUXA_FLA.addToLib(${i})">+ Add</button>
      </div>`).join("");
  },
  addToLib: function (idx) {
    const c = this.parsedClips[idx];
    if (!c) return;
    this.library.push({ ...c, uid: Date.now() + Math.random() });
    this.renderLibrary();
  },
  addAllToLib: function () {
    this.parsedClips.forEach((_, i) => this.addToLib(i));
    document.getElementById("flaModal").style.display = "none";
  },
  renderLibrary: function () {
    const box = document.getElementById("charLibList");
    if (!box) return;
    box.innerHTML = this.library.map((c, i) => `
      <div onclick="FRUXA_NLE.addClip('char','${c.name.replace(/'/g, "")}',${i})" style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:7px 10px;display:flex;justify-content:space-between;align-items:center;cursor:pointer;margin-bottom:5px">
        <span>🎬 <b>${c.name}</b> <small style="color:#94a3b8">(${(c.frames/24).toFixed(1)}s)</small></span>
        <span style="color:#38bdf8;font-size:11px;font-weight:700">+ Timeline</span>
      </div>`).join("");
  }
};
        
