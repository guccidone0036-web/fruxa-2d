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
  decodeFlaEdges: function (edgeStr, ctx) {
    const tokens = edgeStr.replace(/[!|\/\[\]#()]/g, " $& ").trim().split(/\s+/);
    let x = 0, y = 0;
    const parseVal = (v) => {
      if (!v) return 0;
      if (v.startsWith("#")) {
        const hex = v.slice(1).replace(/\./g, "");
        const n = parseInt(hex, 16);
        return (n & 0x800000 ? n - 0x1000000 : n) / 256;
      }
      return parseFloat(v) || 0;
    };
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t === "!") {
        x = parseVal(tokens[++i]);
        y = parseVal(tokens[++i]);
        ctx.moveTo(x, y);
      } else if (t === "|" || t === "/") {
        x = parseVal(tokens[++i]);
        y = parseVal(tokens[++i]);
        ctx.lineTo(x, y);
      } else if (t === "[" || t === "(") {
        const cx = parseVal(tokens[++i]);
        const cy = parseVal(tokens[++i]);
        x = parseVal(tokens[++i]);
        y = parseVal(tokens[++i]);
        ctx.quadraticCurveTo(cx, cy, x, y);
      }
    }
  },
  renderVectorFrames: function (xml, title, imgs) {
    const fills = {};
    for (const m of xml.matchAll(/<FillStyle index="(\d+)">[\s\S]*?(?:color="(#[0-9a-fA-F]{6})"|bitmapPath="([^"]+)")/g)) {
      fills[m[1]] = { color: m[2] || "#38bdf8", bmp: m[3] || null };
    }
    const strokes = {};
    for (const m of xml.matchAll(/<StrokeStyle index="(\d+)">[\s\S]*?color="(#[0-9a-fA-F]{6})"/g)) {
      strokes[m[1]] = m[2];
    }
    const frameBlocks = [...xml.matchAll(/<DOMFrame\b[^>]*>([\s\S]*?)<\/DOMFrame>/g)];
    const sourceBlocks = frameBlocks.length ? frameBlocks.map(b => b[1]) : [xml];
    const framesOut = [];
    sourceBlocks.slice(0, 36).forEach((blk) => {
      const c = document.createElement("canvas");
      c.width = 480; c.height = 480;
      const ctx = c.getContext("2d");
      const edges = [...blk.matchAll(/<Edge\b([^>]*)\/>/g)];
      let drew = false;
      if (edges.length) {
        let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
        edges.forEach(em => {
          const nums = (em[1].match(/edges="([^"]+)"/)?.[1] || "").match(/-?\d+(\.\d+)?/g);
          if (nums) {
            for (let k = 0; k < nums.length - 1; k += 2) {
              const vx = +nums[k], vy = +nums[k + 1];
              if (Math.abs(vx) < 200000 && Math.abs(vy) < 200000) {
                if (vx < minX) minX = vx; if (vx > maxX) maxX = vx;
                if (vy < minY) minY = vy; if (vy > maxY) maxY = vy;
              }
            }
          }
        });
        const span = Math.max(100, maxX - minX, maxY - minY);
        const sc = 380 / span;
        ctx.save();
        ctx.translate(240 - ((minX + maxX) / 2) * sc, 240 - ((minY + maxY) / 2) * sc);
        ctx.scale(sc, sc);
        edges.forEach(em => {
          const attr = em[1];
          const f0 = attr.match(/fillStyle0="(\d+)"/)?.[1];
          const f1 = attr.match(/fillStyle1="(\d+)"/)?.[1];
          const s1 = attr.match(/strokeStyle="(\d+)"/)?.[1];
          const ed = attr.match(/edges="([^"]+)"/)?.[1];
          if (!ed) return;
          ctx.beginPath();
          this.decodeFlaEdges(ed, ctx);
          const fObj = fills[f1] || fills[f0];
          if (fObj) {
            ctx.fillStyle = fObj.color;
            ctx.fill();
          }
          ctx.strokeStyle = strokes[s1] || (fObj ? fObj.color : "#38bdf8");
          ctx.lineWidth = Math.max(1.5 / sc, 2);
          ctx.stroke();
          drew = true;
        });
        ctx.restore();
      }
      if (!drew && imgs && Object.values(imgs)[0]) {
        const im = Object.values(imgs)[0];
        ctx.drawImage(im, 40, 40, 400, 400);
        drew = true;
      }
      if (drew) {
        const im = new Image();
        im.src = c.toDataURL("image/png");
        framesOut.push(im);
      }
    });
    return framesOut;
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
            if (img.width > 12) out.push({ name: `${fname.replace(/\.fla$/i,"")}_${out.length+1}`, frames: 72, img, animFrames: [img] });
            i = j + 8; break;
          }
        }
      } else if (u8[i] === 0xFF && u8[i+1] === 0xD8 && u8[i+2] === 0xFF) {
        for (let j = i + 4; j < u8.length - 2; j++) {
          if (u8[j] === 0xFF && u8[j+1] === 0xD9) {
            const img = new Image();
            img.src = URL.createObjectURL(new Blob([u8.slice(i, j + 2)], { type: "image/jpeg" }));
            await new Promise(r => { img.onload = r; img.onerror = r; });
            if (img.width > 12) out.push({ name: `${fname.replace(/\.fla$/i,"")}_${out.length+1}`, frames: 72, img, animFrames: [img] });
            i = j + 2; break;
          }
        }
      }
    }
    if (!out.length) {
      const txt = new TextDecoder("latin1").decode(u8);
      const vecFrames = this.renderVectorFrames(txt, fname.replace(/\.fla$/i, ""), {});
      if (vecFrames.length) {
        await new Promise(r => { vecFrames[0].onload = r; vecFrames[0].onerror = r; });
        out.push({ name: fname.replace(/\.fla$/i, ""), frames: Math.max(48, vecFrames.length * 4), img: vecFrames[0], animFrames: vecFrames });
      }
    }
    return out;
  },
  importFiles: async function (inp) {
    const files = Array.from(inp.files || []);
    if (!files.length) return;
    const st = document.getElementById("flaStat");
    if (st) st.textContent = `⏳ Reading ${files.length} FLA file(s)...`;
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
              let mainImg = bm && imgs[bm[1]] ? imgs[bm[1]] : null;
              let animFrames = mainImg ? [mainImg] : [];
              if (!mainImg) {
                const km = Object.keys(imgs).find(k => k.toLowerCase().includes(nm.toLowerCase().slice(0, 5)));
                if (km) { mainImg = imgs[km]; animFrames = [mainImg]; }
              }
              if (!mainImg) {
                const vFrames = this.renderVectorFrames(xml, nm, imgs);
                if (vFrames.length) {
                  await new Promise(r => { vFrames[0].onload = r; vFrames[0].onerror = r; });
                  mainImg = vFrames[0];
                  animFrames = vFrames;
                }
              }
              if (mainImg) {
                this.library.push({ uid: Date.now() + Math.random(), name: nm, frames: fCount, img: mainImg, animFrames });
                added++;
              }
            }
          }
          if (!added) {
            Object.keys(imgs).forEach(k => this.library.push({ uid: Date.now() + Math.random(), name: k.replace(/\.[^.]+$/, ""), frames: 72, img: imgs[k], animFrames: [imgs[k]] }));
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
    if (st) st.textContent = `✅ Total ${this.library.length} FLA Items in Folder`;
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
          ${c.img ? `<img src="${c.img.src}" style="width:32px;height:32px;object-fit:contain;border-radius:6px;background:#020617">` : "🎬"}
          <div><b style="font-size:11px">${c.name}</b><div style="font-size:9.5px;color:#94a3b8">${(c.frames/24).toFixed(1)}s • ${c.animFrames?.length||1} poses</div></div>
        </div>
        <button class="btn btn-grn" onclick="FRUXA_NLE.addClip('char','${c.name.replace(/'/g,"")}',${i})">+ Add</button>
        <button class="btn btn-red" onclick="FRUXA_FLA.delLib(${i})">🗑️</button>
      </div>`).join("");
  }
};
