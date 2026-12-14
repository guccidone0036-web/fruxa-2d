window.FRUXA_FLA = {
  library: [],
  ensureZip: function () {
    return new Promise((res, rej) => {
      if (window.JSZip) return res(window.JSZip);
      const s = document.createElement("script");
      s.src = "https://" + ["cdnjs", "cloudflare", "com"].join(".") + "/ajax/libs/jszip/3.10.1/jszip.min.js";
      s.onload = () => res(window.JSZip);
      s.onerror = () => rej("JSZip failed");
      document.head.appendChild(s);
    });
  },
  renderVectorFromXml: function (xml, title) {
    const c = document.createElement("canvas");
    c.width = 360; c.height = 360;
    const ctx = c.getContext("2d");
    const fills = {};
    for (const m of xml.matchAll(/<FillStyle index="(\d+)">[\s\S]*?color="(#[0-9a-fA-F]{6})"/g)) {
      fills[m[1]] = m[2];
    }
    const edgeMatches = [...xml.matchAll(/edges="([^"]+)"/g)];
    let drew = false;
    if (edgeMatches.length) {
      ctx.save();
      ctx.translate(180, 180);
      ctx.scale(0.035, 0.035);
      edgeMatches.slice(0, 120).forEach((em, idx) => {
        const nums = em[1].match(/-?\d+/g);
        if (nums && nums.length >= 4) {
          ctx.strokeStyle = Object.values(fills)[idx % Math.max(1, Object.keys(fills).length)] || "#38bdf8";
          ctx.lineWidth = 45;
          ctx.beginPath();
          ctx.moveTo(+nums[0], +nums[1]);
          for (let i = 2; i < nums.length - 1; i += 2) ctx.lineTo(+nums[i], +nums[i + 1]);
          ctx.stroke();
          drew = true;
        }
      });
      ctx.restore();
    }
    if (!drew) {
      const cols = Object.values(fills);
      ctx.fillStyle = cols[0] || "#38bdf8";
      ctx.beginPath(); ctx.arc(180, 125, 58, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = cols[1] || "#8b5cf6";
      ctx.beginPath(); ctx.roundRect(122, 188, 116, 110, 24); ctx.fill();
    }
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 20px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(title.slice(0, 15), 180, 342);
    const img = new Image();
    img.src = c.toDataURL("image/png");
    return img;
  },
  extractBinary: async function (ab, fname) {
    const u8 = new Uint8Array(ab);
    const out = [];
    for (let i = 0; i < u8.length - 8; i++) {
      if (u8[i] === 0x89 && u8[i+1] === 0x50 && u8[i+2] === 0x4E && u8[i+3] === 0x47) {
        for (let j = i + 8; j < u8.length - 8; j++) {
          if (u8[j] === 0x49 && u8[j+1] === 0x45 && u8[j+2] === 0x4E && u8[j+3] === 0x44) {
            const img = new Image();
            img.src = URL.createObjectURL(new Blob([u8.slice(i, j + 8)], { type: "image/png" }));
            await new Promise(r => { img.onload = r; img.onerror = r; });
            if (img.width > 12) out.push({ name: `${fname.replace(/\.fla$/i,"")}_${out.length+1}`, frames: 72, img });
            i = j + 8; break;
          }
        }
      } else if (u8[i] === 0xFF && u8[i+1] === 0xD8 && u8[i+2] === 0xFF) {
        for (let j = i + 4; j < u8.length - 2; j++) {
          if (u8[j] === 0xFF && u8[j+1] === 0xD9) {
            const img = new Image();
            img.src = URL.createObjectURL(new Blob([u8.slice(i, j + 2)], { type: "image/jpeg" }));
            await new Promise(r => { img.onload = r; img.onerror = r; });
            if (img.width > 12) out.push({ name: `${fname.replace(/\.fla$/i,"")}_${out.length+1}`, frames: 72, img });
            i = j + 2; break;
          }
        }
      }
    }
    if (!out.length) {
      const txt = new TextDecoder("latin1").decode(u8);
      const img = this.renderVectorFromXml(txt, fname.replace(/\.fla$/i, ""));
      await new Promise(r => { img.onload = r; });
      out.push({ name: fname.replace(/\.fla$/i, ""), frames: 96, img });
    }
    return out;
  },
  importFiles: async function (inp) {
    const files = Array.from(inp.files || []);
    if (!files.length) return;
    const st = document.getElementById("flaStat");
    if (st) st.textContent = `⏳ Importing ${files.length} FLA file(s)...`;
    for (const f of files) {
      const ab = await f.arrayBuffer();
      const h = new Uint8Array(ab.slice(0, 4));
      if (h[0] === 0x50 && h[1] === 0x4B) {
        try {
          const JSZip = await this.ensureZip();
          const zip = await JSZip.loadAsync(ab, { checkCRC32: false });
          const imgs = {};
          for (const p of Object.keys(zip.files)) {
            if (/\.(png|jpg|jpeg|webp)$/i.test(p) && !zip.files[p].dir) {
              const b64 = await zip.files[p].async("base64");
              const ext = p.split(".").pop().toLowerCase();
              const img = new Image();
              img.src = `data:image/${ext === "jpg" ? "jpeg" : ext};base64,${b64}`;
              await new Promise(r => { img.onload = r; img.onerror = r; });
              imgs[p.split("/").pop()] = img;
            }
          }
          let added = 0;
          for (const p of Object.keys(zip.files)) {
            if (/LIBRARY\/.*\.xml$/i.test(p) && !zip.files[p].dir) {
              const xml = await zip.files[p].async("text");
              const nm = p.split("/").pop().replace(/\.xml$/i, "");
              if (/Eyebrow|Pupil|Tooth|Mouth_/i.test(nm)) continue;
              const fm = xml.match(/<DOMFrame\b/g);
              const fCount = fm ? fm.length : 60;
              const bm = xml.match(/bitmapItemName="([^"]+)"/);
              let img = bm && imgs[bm[1]] ? imgs[bm[1]] : null;
              if (!img) {
                const km = Object.keys(imgs).find(k => k.toLowerCase().includes(nm.toLowerCase().slice(0, 5)));
                img = km ? imgs[km] : (Object.values(imgs)[0] || this.renderVectorFromXml(xml, nm));
                if (!img.complete) await new Promise(r => { img.onload = r; });
              }
              this.library.push({ uid: Date.now() + Math.random(), name: nm, frames: fCount, img });
              added++;
            }
          }
          if (!added) {
            Object.keys(imgs).forEach(k => this.library.push({ uid: Date.now() + Math.random(), name: k.replace(/\.[^.]+$/, ""), frames: 72, img: imgs[k] }));
          }
        } catch (e) {
          const items = await this.extractBinary(ab, f.name);
          items.forEach(it => this.library.push({ uid: Date.now() + Math.random(), ...it }));
        }
      } else {
        const items = await this.extractBinary(ab, f.name);
        items.forEach(it => this.library.push({ uid: Date.now() + Math.random(), ...it }));
      }
    }
    if (st) st.textContent = `✅ Total ${this.library.length} FLA Characters in Folder`;
    this.renderLibrary();
  },
  delLib: function (idx) {
    this.library.splice(idx, 1);
    this.renderLibrary();
  },
  renderLibrary: function () {
    const box = document.getElementById("charLibList");
    if (!box) return;
    box.innerHTML = this.library.map((c, i) => `
      <div style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:6px 8px;display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;gap:6px">
        <div onclick="FRUXA_NLE.addClip('char','${c.name.replace(/'/g,"")}',${i})" style="display:flex;align-items:center;gap:8px;flex:1;cursor:pointer">
          ${c.img ? `<img src="${c.img.src}" style="width:30px;height:30px;object-fit:contain;border-radius:6px;background:#020617">` : "🎬"}
          <div><b style="font-size:11px">${c.name}</b><div style="font-size:9.5px;color:#94a3b8">${(c.frames/24).toFixed(1)}s • Tap to Add</div></div>
        </div>
        <button class="btn btn-grn" onclick="FRUXA_NLE.addClip('char','${c.name.replace(/'/g,"")}',${i})">+ Add</button>
        <button class="btn btn-red" onclick="FRUXA_FLA.delLib(${i})">🗑️</button>
      </div>`).join("");
  }
};
