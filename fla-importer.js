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
  drawVectorNode: function (doc, symbolsMap, bitmapsMap, ctx, depth) {
    if (depth > 6) return false;
    let drew = false;
    const fills = {};
    doc.querySelectorAll("FillStyle").forEach(fs => {
      const idx = fs.getAttribute("index");
      const sc = fs.querySelector("SolidColor");
      const gf = fs.querySelector("LinearGradient, RadialGradient");
      if (sc) fills[idx] = sc.getAttribute("color") || "#fbbf24";
      else if (gf) {
        const ge = gf.querySelector("GradientEntry");
        fills[idx] = ge ? (ge.getAttribute("color") || "#f59e0b") : "#f59e0b";
      } else fills[idx] = "#e2e8f0";
    });
    const strokes = {};
    doc.querySelectorAll("StrokeStyle").forEach(ss => {
      const idx = ss.getAttribute("index");
      const sc = ss.querySelector("SolidColor");
      strokes[idx] = { color: sc ? (sc.getAttribute("color") || "#1e293b") : "#1e293b", w: Math.max(1, +(ss.getAttribute("weight") || 2)) };
    });

    doc.querySelectorAll("Edge").forEach(ed => {
      const raw = ed.getAttribute("edges") || "";
      const f1 = ed.getAttribute("fillStyle1") || ed.getAttribute("fillStyle0");
      const st = ed.getAttribute("strokeStyle");
      const tokens = raw.match(/[!|/[\]()]|[+-]?\d*\.?\d+/g);
      if (!tokens || tokens.length < 3) return;
      ctx.beginPath();
      let i = 0, cx = 0, cy = 0;
      while (i < tokens.length) {
        const tk = tokens[i];
        if (tk === "!" && i + 2 < tokens.length) {
          cx = parseFloat(tokens[i + 1]) / 20; cy = parseFloat(tokens[i + 2]) / 20;
          ctx.moveTo(cx, cy); i += 3;
        } else if ((tk === "|" || tk === "/") && i + 2 < tokens.length) {
          cx = parseFloat(tokens[i + 1]) / 20; cy = parseFloat(tokens[i + 2]) / 20;
          ctx.lineTo(cx, cy); i += 3;
        } else if ((tk === "[" || tk === "(") && i + 4 < tokens.length) {
          const qx = parseFloat(tokens[i + 1]) / 20, qy = parseFloat(tokens[i + 2]) / 20;
          cx = parseFloat(tokens[i + 3]) / 20; cy = parseFloat(tokens[i + 4]) / 20;
          ctx.quadraticCurveTo(qx, qy, cx, cy); i += 5;
        } else i++;
      }
      if (f1 && fills[f1]) { ctx.fillStyle = fills[f1]; ctx.fill(); drew = true; }
      if (st && strokes[st]) { ctx.strokeStyle = strokes[st].color; ctx.lineWidth = strokes[st].w; ctx.stroke(); drew = true; }
    });

    doc.querySelectorAll("DOMBitmapInstance").forEach(bi => {
      const ref = bi.getAttribute("libraryItemName") || "";
      const im = bitmapsMap[ref] || Object.values(bitmapsMap).find(x => ref.includes(x._short));
      if (im && im.complete && im.naturalWidth > 0) {
        const m = bi.querySelector("Matrix");
        ctx.save();
        if (m) ctx.transform(+(m.getAttribute("a")||1), +(m.getAttribute("b")||0), +(m.getAttribute("c")||0), +(m.getAttribute("d")||1), +(m.getAttribute("tx")||0), +(m.getAttribute("ty")||0));
        ctx.drawImage(im, 0, 0);
        ctx.restore();
        drew = true;
      }
    });

    doc.querySelectorAll("DOMSymbolInstance").forEach(si => {
      const ref = si.getAttribute("libraryItemName") || "";
      const subDoc = symbolsMap[ref];
      if (subDoc) {
        const m = si.querySelector("Matrix");
        ctx.save();
        if (m) ctx.transform(+(m.getAttribute("a")||1), +(m.getAttribute("b")||0), +(m.getAttribute("c")||0), +(m.getAttribute("d")||1), +(m.getAttribute("tx")||0), +(m.getAttribute("ty")||0));
        if (this.drawVectorNode(subDoc, symbolsMap, bitmapsMap, ctx, depth + 1)) drew = true;
        ctx.restore();
      }
    });
    return drew;
  },
  trimTransparent: function (srcCvs) {
    const w = srcCvs.width, h = srcCvs.height;
    const cx = srcCvs.getContext("2d", { willReadFrequently: true });
    const d = cx.getImageData(0, 0, w, h).data;
    let minX = w, minY = h, maxX = 0, maxY = 0, found = false;
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        if (d[(y * w + x) * 4 + 3] > 15) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
          found = true;
        }
      }
    }
    if (!found) return null;
    const pad = 16;
    minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
    maxX = Math.min(w, maxX + pad); maxY = Math.min(h, maxY + pad);
    const out = document.createElement("canvas");
    out.width = Math.max(40, maxX - minX); out.height = Math.max(40, maxY - minY);
    out.getContext("2d").drawImage(srcCvs, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  },
  importFiles: async function (inp) {
    const files = Array.from(inp.files || []);
    if (!files.length) return;
    const st = document.getElementById("flaStat");
    if (st) st.textContent = `⏳ ${files.length} FLA/XFL files compile ho rahi hain...`;
    const JSZip = await this.loadJSZip();

    for (const file of files) {
      try {
        const zip = await JSZip.loadAsync(file);
        const symbolsMap = {}, bitmapsMap = {}, rawImgs = [];
        let domXml = "";
        for (const path of Object.keys(zip.files)) {
          const entry = zip.files[path];
          if (entry.dir) continue;
          if (/DOMDocument\.xml$/i.test(path)) domXml = await entry.async("text");
          else if (/LIBRARY\/.*\.xml$/i.test(path)) {
            const txt = await entry.async("text");
            const symName = path.replace(/^.*LIBRARY\//i, "").replace(/\.xml$/i, "");
            symbolsMap[symName] = new DOMParser().parseFromString(txt, "text/xml");
          } else if (/\.(png|jpg|jpeg|webp)$/i.test(path)) {
            const b64 = await entry.async("base64");
            const mime = /\.png$/i.test(path) ? "image/png" : "image/jpeg";
            const im = new Image();
            im.src = `data:${mime};base64,${b64}`;
            await new Promise(r => { im.onload = r; im.onerror = r; });
            if (im.width > 12) {
              const sName = path.split("/").pop();
              im._short = sName;
              bitmapsMap[sName] = im;
              rawImgs.push({ area: im.width * im.height, im });
            }
          }
        }

        const cleanName = file.name.replace(/\.(fla|xfl|zip)$/i, "");
        const animFrames = [];
        if (domXml) {
          const domDoc = new DOMParser().parseFromString(domXml, "text/xml");
          const layers = Array.from(domDoc.querySelectorAll("DOMTimeline > layers > DOMLayer"));
          let maxF = 1;
          layers.forEach(l => l.querySelectorAll("DOMFrame").forEach(fr => {
            const end = (+(fr.getAttribute("index")||0)) + (+(fr.getAttribute("duration")||1));
            if (end > maxF) maxF = end;
          }));
          const step = Math.max(1, Math.ceil(maxF / 36));
          for (let fIdx = 0; fIdx < maxF; fIdx += step) {
            const c = document.createElement("canvas"); c.width = 1280; c.height = 1280;
            const cx = c.getContext("2d");
            cx.translate(640, 640);
            let any = false;
            for (let li = layers.length - 1; li >= 0; li--) {
              const frames = Array.from(layers[li].querySelectorAll("DOMFrame"));
              const curF = frames.find(fr => {
                const s = +(fr.getAttribute("index")||0), d = +(fr.getAttribute("duration")||1);
                return fIdx >= s && fIdx < s + d;
              });
              if (curF && this.drawVectorNode(curF, symbolsMap, bitmapsMap, cx, 0)) any = true;
            }
            if (any) {
              const trimmed = this.trimTransparent(c) || c;
              const im = new Image(); im.src = trimmed.toDataURL("image/png");
              await new Promise(r => { im.onload = r; });
              animFrames.push(im);
            }
          }
        }

        if (!animFrames.length && Object.keys(symbolsMap).length) {
          const mainKey = Object.keys(symbolsMap).sort((a, b) => (symbolsMap[b].querySelectorAll("Edge").length) - (symbolsMap[a].querySelectorAll("Edge").length))[0];
          const c = document.createElement("canvas"); c.width = 1280; c.height = 1280;
          const cx = c.getContext("2d"); cx.translate(640, 640);
          if (this.drawVectorNode(symbolsMap[mainKey], symbolsMap, bitmapsMap, cx, 0)) {
            const trimmed = this.trimTransparent(c) || c;
            const im = new Image(); im.src = trimmed.toDataURL("image/png");
            await new Promise(r => { im.onload = r; });
            animFrames.push(im);
          }
        }

        if (!animFrames.length && rawImgs.length) {
          rawImgs.sort((a, b) => b.area - a.area);
          rawImgs.slice(0, 24).forEach(x => animFrames.push(x.im));
        }

        if (animFrames.length) {
          this.library.push({
            id: "fla_" + Date.now() + Math.random(),
            name: cleanName,
            img: animFrames[0],
            animFrames,
            frames: Math.max(60, animFrames.length * 3)
          });
        }
      } catch (e) {}
    }
    inp.value = "";
    if (st) st.textContent = `✅ ${this.library.length} Ready Animated Characters loaded!`;
    this.renderLibrary();
  },
  toggleSel: function (i) {
    if (this.selSet.has(i)) this.selSet.delete(i); else this.selSet.add(i);
    this.renderLibrary();
  },
  deleteSelected: function () {
    this.library = this.library.filter((_, i) => !this.selSet.has(i));
    this.selSet.clear(); this.renderLibrary();
  },
  clearAll: function () {
    this.library = []; this.selSet.clear(); this.renderLibrary();
  },
  delOne: function (i) {
    this.library.splice(i, 1); this.selSet.clear(); this.renderLibrary();
  },
  renderLibrary: function () {
    const box = document.getElementById("charLibList");
    if (!box) return;
    let bar = this.library.length ? `
      <div style="display:flex;gap:5px;margin-bottom:5px;justify-content:flex-end">
        ${this.selSet.size ? `<button class="btn btn-red" onclick="FRUXA_FLA.deleteSelected()">🗑️ Delete (${this.selSet.size})</button>` : ""}
        <button class="btn btn-red" onclick="FRUXA_FLA.clearAll()">🧹 Clear All</button>
      </div>` : "";
    box.innerHTML = bar + this.library.map((c, i) => `
      <div style="background:${this.selSet.has(i)?'#1e1b4b':'#0f172a'};border:1px solid ${this.selSet.has(i)?'#fde047':'#334155'};border-radius:10px;padding:6px 8px;display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;gap:6px">
        <input type="checkbox" ${this.selSet.has(i)?"checked":""} onchange="FRUXA_FLA.toggleSel(${i})" style="accent-color:#fde047;width:16px;height:16px">
        <img src="${c.img ? c.img.src : ''}" style="width:32px;height:32px;object-fit:contain;background:#020617;border-radius:6px">
        <span style="font-size:11.5px;font-weight:700;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${c.name} (${c.animFrames.length}f)</span>
        <button class="btn btn-grn" style="padding:6px 10px;font-size:11px" onclick="FRUXA_NLE.addClip('char','${c.name.replace(/'/g,"")}',${i})">+ Stage</button>
        <button class="btn btn-red" style="padding:6px 8px" onclick="FRUXA_FLA.delOne(${i})">🗑️</button>
      </div>`).join("");
  }
};
