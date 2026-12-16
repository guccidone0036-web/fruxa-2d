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
  compileXmlShapes: function (doc) {
    const fills = {};
    doc.querySelectorAll("FillStyle").forEach(fs => {
      const idx = fs.getAttribute("index");
      const sc = fs.querySelector("SolidColor");
      const gf = fs.querySelector("GradientEntry");
      fills[idx] = sc ? (sc.getAttribute("color") || "#fbbf24") : (gf ? (gf.getAttribute("color") || "#f59e0b") : "#e2e8f0");
    });
    const strokes = {};
    doc.querySelectorAll("StrokeStyle").forEach(ss => {
      const idx = ss.getAttribute("index");
      const sc = ss.querySelector("SolidColor");
      strokes[idx] = { color: sc ? (sc.getAttribute("color") || "#1e293b") : "#1e293b", w: Math.max(1, +(ss.getAttribute("weight") || 2)) };
    });
    const ops = [];
    doc.querySelectorAll("Edge").forEach(ed => {
      const raw = ed.getAttribute("edges") || "";
      const f1 = ed.getAttribute("fillStyle1") || ed.getAttribute("fillStyle0");
      const st = ed.getAttribute("strokeStyle");
      const tokens = raw.match(/[!|/[\]()]|[+-]?\d*\.?\d+/g);
      if (!tokens || tokens.length < 3) return;
      const path = new Path2D();
      let i = 0, cx = 0, cy = 0;
      while (i < tokens.length) {
        const tk = tokens[i];
        if (tk === "!" && i + 2 < tokens.length) {
          cx = parseFloat(tokens[i + 1]) / 20; cy = parseFloat(tokens[i + 2]) / 20;
          path.moveTo(cx, cy); i += 3;
        } else if ((tk === "|" || tk === "/") && i + 2 < tokens.length) {
          cx = parseFloat(tokens[i + 1]) / 20; cy = parseFloat(tokens[i + 2]) / 20;
          path.lineTo(cx, cy); i += 3;
        } else if ((tk === "[" || tk === "(") && i + 4 < tokens.length) {
          const qx = parseFloat(tokens[i + 1]) / 20, qy = parseFloat(tokens[i + 2]) / 20;
          cx = parseFloat(tokens[i + 3]) / 20; cy = parseFloat(tokens[i + 4]) / 20;
          path.quadraticCurveTo(qx, qy, cx, cy); i += 5;
        } else i++;
      }
      ops.push({ path, fill: f1 ? fills[f1] : null, stroke: st ? strokes[st] : null });
    });
    const insts = [];
    doc.querySelectorAll("DOMSymbolInstance, DOMBitmapInstance").forEach(el => {
      const m = el.querySelector("Matrix");
      insts.push({
        isBmp: el.tagName === "DOMBitmapInstance",
        ref: el.getAttribute("libraryItemName") || "",
        m: m ? [+(m.getAttribute("a")||1), +(m.getAttribute("b")||0), +(m.getAttribute("c")||0), +(m.getAttribute("d")||1), +(m.getAttribute("tx")||0), +(m.getAttribute("ty")||0)] : null
      });
    });
    return { ops, insts };
  },
  renderCompiled: function (node, symbolsMap, bitmapsMap, ctx, depth) {
    if (!node || depth > 5) return false;
    let drew = false;
    for (let i = 0; i < node.ops.length; i++) {
      const op = node.ops[i];
      if (op.fill) { ctx.fillStyle = op.fill; ctx.fill(op.path); drew = true; }
      if (op.stroke) { ctx.strokeStyle = op.stroke.color; ctx.lineWidth = op.stroke.w; ctx.stroke(op.path); drew = true; }
    }
    for (let i = 0; i < node.insts.length; i++) {
      const ins = node.insts[i];
      ctx.save();
      if (ins.m) ctx.transform(ins.m[0], ins.m[1], ins.m[2], ins.m[3], ins.m[4], ins.m[5]);
      if (ins.isBmp) {
        const im = bitmapsMap[ins.ref] || Object.values(bitmapsMap).find(x => ins.ref.includes(x._short));
        if (im && im.complete && im.naturalWidth > 0) { ctx.drawImage(im, 0, 0); drew = true; }
      } else if (symbolsMap[ins.ref]) {
        if (this.renderCompiled(symbolsMap[ins.ref], symbolsMap, bitmapsMap, ctx, depth + 1)) drew = true;
      }
      ctx.restore();
    }
    return drew;
  },
  importFiles: async function (inp) {
    const files = Array.from(inp.files || []);
    if (!files.length) return;
    const st = document.getElementById("flaStat");
    if (st) st.textContent = `⚡ Fast loading ${files.length} FLA/XFL...`;
    const JSZip = await this.loadJSZip();

    for (const file of files) {
      try {
        const zip = await JSZip.loadAsync(file);
        const symbolsMap = {}, bitmapsMap = {}, rawImgs = [];
        let domXml = "";
        const tasks = [];
        for (const path of Object.keys(zip.files)) {
          const entry = zip.files[path];
          if (entry.dir) continue;
          if (/DOMDocument\.xml$/i.test(path)) {
            tasks.push(entry.async("text").then(t => { domXml = t; }));
          } else if (/LIBRARY\/.*\.xml$/i.test(path)) {
            const symName = path.replace(/^.*LIBRARY\//i, "").replace(/\.xml$/i, "");
            tasks.push(entry.async("text").then(txt => {
              const doc = new DOMParser().parseFromString(txt, "text/xml");
              symbolsMap[symName] = this.compileXmlShapes(doc);
            }));
          } else if (/\.(png|jpg|jpeg|webp)$/i.test(path)) {
            tasks.push(entry.async("base64").then(b64 => new Promise(r => {
              const mime = /\.png$/i.test(path) ? "image/png" : "image/jpeg";
              const im = new Image();
              im.onload = () => {
                if (im.width > 12) {
                  const sName = path.split("/").pop();
                  im._short = sName;
                  bitmapsMap[sName] = im;
                  rawImgs.push({ area: im.width * im.height, im });
                }
                r();
              };
              im.onerror = r;
              im.src = `data:${mime};base64,${b64}`;
            })));
          }
        }
        await Promise.all(tasks);

        const cleanName = file.name.replace(/\.(fla|xfl|zip)$/i, "");
        const compiledTimeline = [];
        let maxF = 1;
        if (domXml) {
          const domDoc = new DOMParser().parseFromString(domXml, "text/xml");
          const layers = Array.from(domDoc.querySelectorAll("DOMTimeline > layers > DOMLayer"));
          layers.forEach(l => l.querySelectorAll("DOMFrame").forEach(fr => {
            const end = (+(fr.getAttribute("index")||0)) + (+(fr.getAttribute("duration")||1));
            if (end > maxF) maxF = end;
          }));
          for (let li = layers.length - 1; li >= 0; li--) {
            const fList = Array.from(layers[li].querySelectorAll("DOMFrame")).map(fr => ({
              s: +(fr.getAttribute("index")||0),
              d: +(fr.getAttribute("duration")||1),
              node: this.compileXmlShapes(fr)
            }));
            if (fList.length) compiledTimeline.push(fList);
          }
        }

        const fallbackKey = Object.keys(symbolsMap).sort((a, b) => (symbolsMap[b].ops.length) - (symbolsMap[a].ops.length))[0] || "";
        const thumbCvs = document.createElement("canvas"); thumbCvs.width = 160; thumbCvs.height = 160;
        const tcx = thumbCvs.getContext("2d"); tcx.translate(80, 80); tcx.scale(0.22, 0.22);
        if (compiledTimeline.length) {
          compiledTimeline.forEach(fl => { const f0 = fl.find(x => 0 >= x.s && 0 < x.s + x.d) || fl[0]; if (f0) this.renderCompiled(f0.node, symbolsMap, bitmapsMap, tcx, 0); });
        } else if (fallbackKey) {
          this.renderCompiled(symbolsMap[fallbackKey], symbolsMap, bitmapsMap, tcx, 0);
        } else if (rawImgs.length) {
          rawImgs.sort((a, b) => b.area - a.area);
          tcx.drawImage(rawImgs[0].im, -300, -300, 600, 600);
        }
        const thumbImg = new Image(); thumbImg.src = thumbCvs.toDataURL();

        const livePlayer = {
          isLiveFla: true,
          maxF: Math.max(1, maxF),
          drawAt: (c, localF, iw, ih) => {
            c.save();
            c.scale(iw / 700, ih / 700);
            const fIdx = localF % Math.max(1, maxF);
            let drew = false;
            if (compiledTimeline.length) {
              for (let li = 0; li < compiledTimeline.length; li++) {
                const fl = compiledTimeline[li];
                const curF = fl.find(x => fIdx >= x.s && fIdx < x.s + x.d) || fl[fl.length - 1];
                if (curF && this.renderCompiled(curF.node, symbolsMap, bitmapsMap, c, 0)) drew = true;
              }
            }
            if (!drew && fallbackKey) {
              drew = this.renderCompiled(symbolsMap[fallbackKey], symbolsMap, bitmapsMap, c, 0);
            }
            if (!drew && rawImgs.length) {
              const im = rawImgs[Math.floor(localF / 3) % rawImgs.length].im;
              c.drawImage(im, -iw / 2, -ih / 2, iw, ih);
            }
            c.restore();
          }
        };

        this.library.push({
          id: "fla_" + Date.now() + Math.random(),
          name: cleanName,
          img: thumbImg,
          liveFla: livePlayer,
          animFrames: [],
          frames: Math.max(60, maxF)
        });
      } catch (e) {}
    }
    inp.value = "";
    if (st) st.textContent = `✅ ${this.library.length} Ready Animated Characters!`;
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
        <span style="font-size:11.5px;font-weight:700;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${c.name}</span>
        <button class="btn btn-grn" style="padding:6px 10px;font-size:11px" onclick="FRUXA_NLE.addClip('char','${c.name.replace(/'/g,"")}',${i})">+ Stage</button>
        <button class="btn btn-red" style="padding:6px 8px" onclick="FRUXA_FLA.delOne(${i})">🗑️</button>
      </div>`).join("");
  }
};
