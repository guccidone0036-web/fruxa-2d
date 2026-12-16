window.FRUXA_FLA = {
  library: [],
  selSet: new Set(),
  pendingChar: null,
  prevRaf: null,
  loadJSZip: function () {
    return new Promise((res, rej) => {
      if (window.JSZip) return res(window.JSZip);
      const s = document.createElement("script");
      s.src = ["https:", "", "cdnjs.cloudflare.com", "ajax", "libs", "jszip", "3.10.1", "jszip.min.js"].join("/");
      s.onload = () => res(window.JSZip);
      s.onerror = rej;
      document.head.appendChild(s);
    });
  },
  parseTwip: function (tok) {
    if (!tok) return 0;
    if (tok.startsWith("#")) {
      const parts = tok.slice(1).split(".");
      let hi = parseInt(parts[0], 16);
      if (hi & 0x800000) hi -= 0x1000000;
      const lo = parts[1] ? parseInt(parts[1], 16) / 256 : 0;
      return (hi + lo) / 20;
    }
    return parseFloat(tok) / 20;
  },
  fastCompileRegex: function (xmlStr) {
    const fills = {};
    const fRe = /<FillStyle\s+index="([^"]+)"[\s\S]*?<\/FillStyle>/g;
    let m;
    while ((m = fRe.exec(xmlStr)) !== null) {
      const cM = /color="([^"]+)"/.exec(m[0]);
      fills[m[1]] = cM ? cM[1] : "#fbbf24";
    }
    const strokes = {};
    const sRe = /<StrokeStyle\s+index="([^"]+)"[\s\S]*?<\/StrokeStyle>/g;
    while ((m = sRe.exec(xmlStr)) !== null) {
      const cM = /color="([^"]+)"/.exec(m[0]);
      const wM = /weight="([^"]+)"/.exec(m[0]);
      strokes[m[1]] = { color: cM ? cM[1] : "#0f172a", w: Math.max(1, wM ? +wM[1] : 1.5) };
    }

    const ops = [];
    const eRe = /<Edge\b([^>]*)\/>/g;
    while ((m = eRe.exec(xmlStr)) !== null) {
      const attrs = m[1];
      const edM = /edges="([^"]+)"/.exec(attrs);
      if (!edM) continue;
      const fM = /fillStyle1="([^"]+)"/.exec(attrs) || /fillStyle0="([^"]+)"/.exec(attrs);
      const stM = /strokeStyle="([^"]+)"/.exec(attrs);
      const tokens = edM[1].match(/[!|/[\]()SsCc]|#[0-9A-Fa-f.]+|[+-]?\d*\.?\d+/g);
      if (!tokens || tokens.length < 3) continue;
      const path = new Path2D();
      let i = 0, cx = 0, cy = 0;
      while (i < tokens.length) {
        const tk = tokens[i];
        if (tk === "!" && i + 2 < tokens.length) {
          cx = this.parseTwip(tokens[i + 1]); cy = this.parseTwip(tokens[i + 2]);
          path.moveTo(cx, cy); i += 3;
        } else if ((tk === "|" || tk === "/") && i + 2 < tokens.length) {
          cx = this.parseTwip(tokens[i + 1]); cy = this.parseTwip(tokens[i + 2]);
          path.lineTo(cx, cy); i += 3;
        } else if ((tk === "[" || tk === "(") && i + 4 < tokens.length) {
          const qx = this.parseTwip(tokens[i + 1]), qy = this.parseTwip(tokens[i + 2]);
          cx = this.parseTwip(tokens[i + 3]); cy = this.parseTwip(tokens[i + 4]);
          path.quadraticCurveTo(qx, qy, cx, cy); i += 5;
        } else i++;
      }
      ops.push({
        path,
        fill: (fM && fills[fM[1]]) ? fills[fM[1]] : null,
        stroke: (stM && strokes[stM[1]]) ? strokes[stM[1]] : null
      });
    }

    const insts = [];
    const iRe = /<(DOMSymbolInstance|DOMBitmapInstance)\b([^>]*)>([\s\S]*?)<\/\1>|<(DOMSymbolInstance|DOMBitmapInstance)\b([^>]*)\/>/g;
    while ((m = iRe.exec(xmlStr)) !== null) {
      const tag = m[1] || m[4], attrs = m[2] || m[5], inner = m[3] || "";
      const refM = /libraryItemName="([^"]+)"/.exec(attrs);
      if (!refM) continue;
      const matM = /<Matrix\b([^>]*)\/>/.exec(inner);
      let mat = null;
      if (matM) {
        const ma = matM[1];
        const g = (k, def) => { const r = new RegExp(`\\b${k}="([^"]+)"`).exec(ma); return r ? +r[1] : def; };
        mat = [g("a", 1), g("b", 0), g("c", 0), g("d", 1), g("tx", 0), g("ty", 0)];
      }
      insts.push({ isBmp: tag === "DOMBitmapInstance", ref: refM[1], m: mat });
    }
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
  computeAutoBox: function (compiledTimeline, symbolsMap, bitmapsMap, fallbackKey) {
    const c = document.createElement("canvas");
    c.width = 900; c.height = 900;
    const cx = c.getContext("2d", { willReadFrequently: true });
    cx.translate(450, 450); cx.scale(0.35, 0.35);
    let drew = false;
    if (compiledTimeline.length) {
      compiledTimeline.forEach(fl => { if (fl[0] && this.renderCompiled(fl[0].node, symbolsMap, bitmapsMap, cx, 0)) drew = true; });
    }
    if (!drew && fallbackKey) this.renderCompiled(symbolsMap[fallbackKey], symbolsMap, bitmapsMap, cx, 0);
    const d = cx.getImageData(0, 0, 900, 900).data;
    let minX = 900, minY = 900, maxX = 0, maxY = 0, found = false;
    for (let y = 0; y < 900; y += 3) {
      for (let x = 0; x < 900; x += 3) {
        if (d[(y * 900 + x) * 4 + 3] > 15) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
          found = true;
        }
      }
    }
    if (!found) return { ox: 0, oy: 0, sc: 0.45 };
    const cxWorld = ((minX + maxX) / 2 - 450) / 0.35;
    const cyWorld = ((minY + maxY) / 2 - 450) / 0.35;
    const span = Math.max(80, (maxX - minX) / 0.35, (maxY - minY) / 0.35);
    return { ox: -cxWorld, oy: -cyWorld, sc: 560 / span };
  },
  setLoaderUi: function (pct, txt, showPreview) {
    const tab = document.getElementById("flaStudioTab");
    if (tab) tab.style.display = "grid";
    const fill = document.getElementById("flaLoadFill");
    const pLbl = document.getElementById("flaLoadPct");
    const sLbl = document.getElementById("flaLoadMsg");
    if (fill) fill.style.width = pct + "%";
    if (pLbl) pLbl.textContent = pct + "%";
    if (sLbl && txt) sLbl.textContent = txt;
    const addBtn = document.getElementById("flaAddStageBtn");
    if (addBtn) addBtn.style.display = showPreview ? "inline-flex" : "none";
  },
  closeFlaTab: function () {
    cancelAnimationFrame(this.prevRaf);
    const tab = document.getElementById("flaStudioTab");
    if (tab) tab.style.display = "none";
  },
  confirmAddToLayer: function () {
    if (!this.pendingChar) return;
    this.library.push(this.pendingChar);
    this.renderLibrary();
    if (window.FRUXA_NLE) FRUXA_NLE.addClip("char", this.pendingChar.name, this.library.length - 1);
    this.pendingChar = null;
    this.closeFlaTab();
  },
  importFiles: async function (inp) {
    const files = Array.from(inp.files || []);
    if (!files.length) return;
    cancelAnimationFrame(this.prevRaf);
    this.pendingChar = null;
    this.setLoaderUi(5, "Starting ultra-fast engine...", false);
    const JSZip = await this.loadJSZip();

    for (const file of files) {
      try {
        this.setLoaderUi(12, `Unpacking ${(file.size / 1048576).toFixed(1)} MB archive...`, false);
        await new Promise(r => setTimeout(r, 15));
        const buf = await file.arrayBuffer();
        const zip = await JSZip.loadAsync(buf);
        const symbolsMap = {}, bitmapsMap = {}, rawImgs = [];
        let domXml = "";
        const entries = Object.keys(zip.files).filter(p => !zip.files[p].dir && !/Duplicate Items|Tween/i.test(p));
        let done = 0;

        for (const path of entries) {
          const entry = zip.files[path];
          if (/DOMDocument\.xml$/i.test(path)) {
            domXml = await entry.async("text");
          } else if (/LIBRARY\/.*\.xml$/i.test(path)) {
            const symName = path.replace(/^.*LIBRARY\//i, "").replace(/\.xml$/i, "");
            const txt = await entry.async("text");
            symbolsMap[symName] = this.fastCompileRegex(txt);
          } else if (/\.(png|jpg|jpeg|webp)$/i.test(path)) {
            const b64 = await entry.async("base64");
            const im = new Image();
            await new Promise(r => { im.onload = r; im.onerror = r; im.src = `data:image/png;base64,${b64}`; });
            if (im.width > 12) { im._short = path.split("/").pop(); bitmapsMap[im._short] = im; rawImgs.push(im); }
          }
          done++;
          if (done % 25 === 0) {
            const p = Math.min(84, 15 + Math.round((done / entries.length) * 68));
            this.setLoaderUi(p, `Compiling vectors (${done}/${entries.length})...`, false);
            await new Promise(r => setTimeout(r, 0));
          }
        }

        this.setLoaderUi(90, "Centering & calibrating character...", false);
        const cleanName = file.name.replace(/\.(fla|xfl|zip)$/i, "");
        const compiledTimeline = [];
        let maxF = 1;
        if (domXml) {
          const layerRe = /<DOMLayer\b[\s\S]*?<\/DOMLayer>/g;
          let lm; const layerBlocks = [];
          while ((lm = layerRe.exec(domXml)) !== null) layerBlocks.push(lm[0]);
          for (let li = layerBlocks.length - 1; li >= 0; li--) {
            const fList = [];
            const frRe = /<DOMFrame\b([^>]*)>([\s\S]*?)<\/DOMFrame>/g;
            let fm;
            while ((fm = frRe.exec(layerBlocks[li])) !== null) {
              const sM = /\bindex="(\d+)"/.exec(fm[1]), dM = /\bduration="(\d+)"/.exec(fm[1]);
              const s = sM ? +sM[1] : 0, d = dM ? +dM[1] : 1;
              if (s + d > maxF) maxF = s + d;
              fList.push({ s, d, node: this.fastCompileRegex(fm[2]) });
            }
            if (fList.length) compiledTimeline.push(fList);
          }
        }

        const fallbackKey = Object.keys(symbolsMap).sort((a, b) => symbolsMap[b].ops.length - symbolsMap[a].ops.length)[0] || "";
        const box = this.computeAutoBox(compiledTimeline, symbolsMap, bitmapsMap, fallbackKey);

        const thumbCvs = document.createElement("canvas"); thumbCvs.width = 140; thumbCvs.height = 140;
        const tcx = thumbCvs.getContext("2d"); tcx.translate(70, 70); tcx.scale(0.2 * box.sc, 0.2 * box.sc); tcx.translate(box.ox, box.oy);
        if (compiledTimeline.length) compiledTimeline.forEach(fl => { if (fl[0]) this.renderCompiled(fl[0].node, symbolsMap, bitmapsMap, tcx, 0); });
        else if (fallbackKey) this.renderCompiled(symbolsMap[fallbackKey], symbolsMap, bitmapsMap, tcx, 0);
        else if (rawImgs.length) tcx.drawImage(rawImgs[0], -250, -250, 500, 500);
        const thumbImg = new Image(); thumbImg.src = thumbCvs.toDataURL();

        const livePlayer = {
          isLiveFla: true, maxF: Math.max(1, maxF),
          drawAt: (c, localF, iw, ih) => {
            c.save();
            const k = (iw / 650) * box.sc;
            c.scale(k, k);
            c.translate(box.ox, box.oy);
            const fIdx = localF % Math.max(1, maxF);
            let drew = false;
            for (let li = 0; li < compiledTimeline.length; li++) {
              const fl = compiledTimeline[li];
              const curF = fl.find(x => fIdx >= x.s && fIdx < x.s + x.d) || fl[fl.length - 1];
              if (curF && this.renderCompiled(curF.node, symbolsMap, bitmapsMap, c, 0)) drew = true;
            }
            if (!drew && fallbackKey) drew = this.renderCompiled(symbolsMap[fallbackKey], symbolsMap, bitmapsMap, c, 0);
            if (!drew && rawImgs.length) c.drawImage(rawImgs[Math.floor(localF / 3) % rawImgs.length], -300, -300, 600, 600);
            c.restore();
          }
        };

        this.pendingChar = { id: "fla_" + Date.now() + Math.random(), name: cleanName, img: thumbImg, liveFla: livePlayer, animFrames: [], frames: Math.max(60, maxF) };
        this.setLoaderUi(100, `✅ "${cleanName}" Ready!`, true);

        const pCvs = document.getElementById("flaPrevCvs");
        if (pCvs) {
          let pf = 0;
          const runPrev = () => {
            if (!this.pendingChar) return;
            const px = pCvs.getContext("2d");
            px.clearRect(0, 0, pCvs.width, pCvs.height);
            px.save(); px.translate(pCvs.width / 2, pCvs.height / 2);
            livePlayer.drawAt(px, pf++, 230, 230);
            px.restore();
            this.prevRaf = requestAnimationFrame(runPrev);
          };
          runPrev();
        }
      } catch (e) {}
    }
    inp.value = "";
  },
  toggleSel: function (i) { if (this.selSet.has(i)) this.selSet.delete(i); else this.selSet.add(i); this.renderLibrary(); },
  deleteSelected: function () { this.library = this.library.filter((_, i) => !this.selSet.has(i)); this.selSet.clear(); this.renderLibrary(); },
  clearAll: function () { this.library = []; this.selSet.clear(); this.renderLibrary(); },
  delOne: function (i) { this.library.splice(i, 1); this.selSet.clear(); this.renderLibrary(); },
  renderLibrary: function () {
    const box = document.getElementById("charLibList");
    if (!box) return;
    let bar = this.library.length ? `<div style="display:flex;gap:5px;margin-bottom:5px;justify-content:flex-end">
      ${this.selSet.size ? `<button class="btn btn-red" onclick="FRUXA_FLA.deleteSelected()">🗑️ Delete (${this.selSet.size})</button>` : ""}
      <button class="btn btn-red" onclick="FRUXA_FLA.clearAll()">🧹 Clear All</button></div>` : "";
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
