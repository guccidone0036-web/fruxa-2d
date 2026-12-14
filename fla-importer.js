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
  makeVectorThumb: function (xml, title) {
    const c = document.createElement("canvas");
    c.width = 240; c.height = 240;
    const ctx = c.getContext("2d");
    const colors = [...xml.matchAll(/color="(#[0-9a-fA-F]{6})"/g)].map(m => m[1]);
    const mainCol = colors[0] || "#38bdf8";
    const subCol = colors[1] || "#f59e0b";
    ctx.fillStyle = mainCol;
    ctx.beginPath(); ctx.arc(120, 110, 58, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = subCol;
    ctx.beginPath(); ctx.roundRect(75, 160, 90, 55, 18); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 18px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(title.slice(0, 12), 120, 116);
    const img = new Image();
    img.src = c.toDataURL("image/png");
    return img;
  },
  extractBinaryMedia: async function (buf, fileName) {
    const u8 = new Uint8Array(buf);
    const clips = [];
    // Scan embedded JPEG (FF D8 FF ... FF D9) and PNG (89 50 4E 47 ... 49 45 4E 44 AE 42 60 82)
    for (let i = 0; i < u8.length - 8; i++) {
      if (u8[i] === 0x89 && u8[i+1] === 0x50 && u8[i+2] === 0x4E && u8[i+3] === 0x47) {
        for (let j = i + 8; j < u8.length - 8; j++) {
          if (u8[j] === 0x49 && u8[j+1] === 0x45 && u8[j+2] === 0x4E && u8[j+3] === 0x44) {
            const blob = new Blob([u8.slice(i, j + 8)], { type: "image/png" });
            const img = new Image();
            img.src = URL.createObjectURL(blob);
            await new Promise(r => { img.onload = r; img.onerror = r; });
            if (img.width > 10) clips.push({ id: "bin_" + Date.now() + "_" + clips.length, name: `${fileName.replace(/\.fla$/i,"")}_Part_${clips.length+1}`, frames: 72, img, source: fileName });
            i = j + 8;
            break;
          }
        }
      } else if (u8[i] === 0xFF && u8[i+1] === 0xD8 && u8[i+2] === 0xFF) {
        for (let j = i + 4; j < u8.length - 2; j++) {
          if (u8[j] === 0xFF && u8[j+1] === 0xD9) {
            const blob = new Blob([u8.slice(i, j + 2)], { type: "image/jpeg" });
            const img = new Image();
            img.src = URL.createObjectURL(blob);
            await new Promise(r => { img.onload = r; img.onerror = r; });
            if (img.width > 10) clips.push({ id: "bin_" + Date.now() + "_" + clips.length, name: `${fileName.replace(/\.fla$/i,"")}_Scene_${clips.length+1}`, frames: 72, img, source: fileName });
            i = j + 2;
            break;
          }
        }
      }
    }
    if (!clips.length) {
      const img = this.makeVectorThumb("", fileName.replace(/\.fla$/i, ""));
      await new Promise(r => { img.onload = r; });
      clips.push({ id: "bin_" + Date.now(), name: fileName.replace(/\.fla$/i, ""), frames: 96, img, source: fileName });
    }
    return clips;
  },
  importFile: async function (inp) {
    const f = inp.files[0];
    if (!f) return;
    const st = document.getElementById("flaStat");
    st.textContent = "⏳ Scanning " + f.name + "...";
    try {
      const ab = await f.arrayBuffer();
      const head = new Uint8Array(ab.slice(0, 4));
      const isZip = (head[0] === 0x50 && head[1] === 0x4B);
      let clips = [];
      if (isZip) {
        const JSZip = await this.ensureZip();
        const zip = await JSZip.loadAsync(ab, { checkCRC32: false });
        const imgs = {};
        for (const path of Object.keys(zip.files)) {
          if (/\.(png|jpg|jpeg|webp)$/i.test(path) && !zip.files[path].dir) {
            const b64 = await zip.files[path].async("base64");
            const ext = path.split(".").pop().toLowerCase();
            const img = new Image();
            img.src = `data:image/${ext === "jpg" ? "jpeg" : ext};base64,${b64}`;
            await new Promise(r => { img.onload = r; img.onerror = r; });
            imgs[path.split("/").pop()] = img;
          }
        }
        for (const path of Object.keys(zip.files)) {
          if (/LIBRARY\/.*\.xml$/i.test(path) && !zip.files[path].dir) {
            const xml = await zip.files[path].async("text");
            const name = path.split("/").pop().replace(/\.xml$/i, "");
            if (/Eyebrow|Pupil|Tooth/i.test(name)) continue;
            const framesMatch = xml.match(/<DOMFrame\b/g);
            const fCount = framesMatch ? framesMatch.length : 48;
            const bmpMatch = xml.match(/bitmapItemName="([^"]+)"/);
            let bmpImg = bmpMatch && imgs[bmpMatch[1]] ? imgs[bmpMatch[1]] : null;
            if (!bmpImg) {
              const keyMatch = Object.keys(imgs).find(k => k.toLowerCase().includes(name.toLowerCase().slice(0, 5)));
              bmpImg = keyMatch ? imgs[keyMatch] : (Object.values(imgs)[0] || this.makeVectorThumb(xml, name));
              if (!bmpImg.complete) await new Promise(r => { bmpImg.onload = r; });
            }
            clips.push({ id: "fla_" + Date.now() + "_" + clips.length, name, frames: fCount, img: bmpImg, source: f.name });
          }
        }
        if (!clips.length) {
          Object.keys(imgs).forEach((k, idx) => {
            clips.push({ id: "img_" + Date.now() + "_" + idx, name: k.replace(/\.[^.]+$/, ""), frames: 72, img: imgs[k], source: f.name });
          });
        }
      } else {
        clips = await this.extractBinaryMedia(ab, f.name);
      }
      this.parsedClips = clips;
      st.textContent = `✅ ${clips.length} Animations/Characters ready (${f.name})`;
      this.renderParsed();
    } catch (e) {
      const ab = await f.arrayBuffer();
      this.parsedClips = await this.extractBinaryMedia(ab, f.name);
      st.textContent = `✅ ${this.parsedClips.length} Animations recovered (${f.name})`;
      this.renderParsed();
    }
  },
  renderParsed: function () {
    const grid = document.getElementById("flaParsedGrid");
    grid.innerHTML = this.parsedClips.map((c, i) => `
      <div style="background:#0b122e;border:1.5px solid #38bdf8;border-radius:12px;padding:8px;text-align:center">
        <div style="height:68px;display:grid;place-items:center;background:#020617;border-radius:8px;margin-bottom:5px;overflow:hidden">
          ${c.img ? `<img src="${c.img.src}" style="max-height:64px;max-width:100%;object-fit:contain">` : ""}
        </div>
        <div style="font-size:11px;font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.name}</div>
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
      <div onclick="FRUXA_NLE.addClip('char','${c.name.replace(/'/g, "")}',${i})" style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:6px 9px;display:flex;justify-content:space-between;align-items:center;cursor:pointer;margin-bottom:5px">
        <div style="display:flex;align-items:center;gap:8px">
          ${c.img ? `<img src="${c.img.src}" style="width:28px;height:28px;object-fit:contain;border-radius:6px;background:#020617">` : "🎬"}
          <span><b>${c.name}</b> <small style="color:#94a3b8">(${(c.frames/24).toFixed(1)}s)</small></span>
        </div>
        <span style="color:#38bdf8;font-size:11px;font-weight:700">+ Stage</span>
      </div>`).join("");
  }
};
