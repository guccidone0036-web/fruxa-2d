window.FRUXA_FLA = {
  library: [],
  selSet: new Set(),
  pendingChar: null,
  prevRaf: null,
  readZipFast: async function (file) {
    const buf = await file.arrayBuffer();
    const u8 = new Uint8Array(buf);
    const dv = new DataView(buf);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return null;
    const total = dv.getUint16(eocd + 10, true);
    let ptr = dv.getUint32(eocd + 16, true);
    const dec = new TextDecoder("utf-8");
    const out = {};

    for (let k = 0; k < total && ptr < eocd; k++) {
      if (dv.getUint32(ptr, true) !== 0x02014b50) break;
      const method = dv.getUint16(ptr + 10, true);
      const compSz = dv.getUint32(ptr + 20, true);
      const nameLen = dv.getUint16(ptr + 28, true);
      const extraLen = dv.getUint16(ptr + 30, true);
      const commLen = dv.getUint16(ptr + 32, true);
      const locOff = dv.getUint32(ptr + 42, true);
      const name = dec.decode(u8.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commLen;

      if (name.endsWith("/") || /Duplicate Items|Tween|^bin\//i.test(name)) continue;
      if (!/(DOMDocument\.xml$|LIBRARY\/.*\.xml$|\.(png|jpg|jpeg|webp)$)/i.test(name)) continue;

      const lNameLen = dv.getUint16(locOff + 26, true);
      const lExtraLen = dv.getUint16(locOff + 28, true);
      const dataStart = locOff + 30 + lNameLen + lExtraLen;
      const compSlice = u8.subarray(dataStart, dataStart + compSz);

      let rawBytes = compSlice;
      if (method === 8 && window.DecompressionStream) {
        const ds = new DecompressionStream("deflate-raw");
        const w = ds.writable.getWriter();
        w.write(compSlice); w.close();
        rawBytes = new Uint8Array(await new Response(ds.readable).arrayBuffer());
      }
      out[name] = /\.xml$/i.test(name) ? dec.decode(rawBytes) : rawBytes;
    }
    return out;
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
  compileFrameNode: function (frameXml, fills, strokes) {
    const fillSegs = {};
    const strokePaths = [];
    const eRe = /<Edge\b([^>]*)\/>/g;
    let m;
    while ((m = eRe.exec(frameXml)) !== null) {
      const attrs = m[1];
      const edM = /edges="([^"]+)"/.exec(attrs);
      if (!edM) continue;
      const f0M = /fillStyle0="([^"]+)"/.exec(attrs);
      const f1M = /fillStyle1="([^"]+)"/.exec(attrs);
      const stM = /strokeStyle="([^"]+)"/.exec(attrs);
      const tokens = edM[1].match(/[!|/[\]()SsCc]|#[0-9A-Fa-f.]+|[+-]?\d*\.?\d+/g);
      if (!tokens || tokens.length < 3) continue;

      let i = 0, cx = 0, cy = 0, segPts = [];
      const flushSeg = () => {
        if (segPts.length < 2) { segPts = []; return; }
        if (f1M && fills[f1M[1]]) (fillSegs[f1M[1]] = fillSegs[f1M[1]] || []).push(segPts.slice());
        if (f0M && fills[f0M[1]]) (fillSegs[f0M[1]] = fillSegs[f0M[1]] || []).push(segPts.slice().reverse());
        if (stM && strokes[stM[1]]) {
          const sp = new Path2D();
          sp.moveTo(segPts[0].x, segPts[0].y);
          for (let k = 1; k < segPts.length; k++) {
            const pt = segPts[k];
            if (pt.q) sp.quadraticCurveTo(pt.qx, pt.qy, pt.x, pt.y);
            else sp.lineTo(pt.x, pt.y);
          }
          strokePaths.push({ path: sp, stroke: strokes[stM[1]] });
        }
        segPts = [];
      };

      while (i < tokens.length) {
        const tk = tokens[i];
        if (tk === "!" && i + 2 < tokens.length) {
          flushSeg(); cx = this.parseTwip(tokens[i + 1]); cy = this.parseTwip(tokens[i + 2]);
          segPts.push({ x: cx, y: cy }); i += 3;
        } else if ((tk === "|" || tk === "/") && i + 2 < tokens.length) {
          cx = this.parseTwip(tokens[i + 1]); cy = this.parseTwip(tokens[i + 2]);
          segPts.push({ x: cx, y: cy }); i += 3;
        } else if ((tk === "[" || tk === "(") && i + 4 < tokens.length) {
          const qx = this.parseTwip(tokens[i + 1]), qy = this.parseTwip(tokens[i + 2]);
          cx = this.parseTwip(tokens[i + 3]); cy = this.parseTwip(tokens[i + 4]);
          segPts.push({ x: cx, y: cy, q: true, qx, qy }); i += 5;
        } else if (tk === "S" && i + 1 < tokens.length) { i += 2; }
        else i++;
      }
      flushSeg();
    }

    const ops = [];
    const keyPt = (p) => `${Math.round(p.x * 4)},${Math.round(p.y * 4)}`;
    Object.keys(fillSegs).forEach(fId => {
      const segs = fillSegs[fId];
      const used = new Uint8Array(segs.length);
      const path = new Path2D();
      for (let s = 0; s < segs.length; s++) {
        if (used[s]) continue;
        used[s] = 1;
        let chain = segs[s].slice(), moved = true;
        while (moved) {
          moved = false;
          const tailKey = keyPt(chain[chain.length - 1]);
          for (let j = 0; j < segs.length; j++) {
            if (used[j]) continue;
            if (keyPt(segs[j][0]) === tailKey) { used[j] = 1; chain.push(...segs[j].slice(1)); moved = true; break; }
          }
        }
        let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
        chain.forEach(p => { if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x; if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y; });
        if (chain.length <= 5 && (maxX - minX) > 900 && (maxY - minY) > 550) continue;
        path.moveTo(chain[0].x, chain[0].y);
        for (let k = 1; k < chain.length; k++) {
          const pt = chain[k];
          if (pt.q) path.quadraticCurveTo(pt.qx, pt.qy, pt.x, pt.y);
          else path.lineTo(pt.x, pt.y);
        }
        path.closePath();
      }
      ops.push({ path, fill: fills[fId], stroke: null });
    });
    strokePaths.forEach(sp => ops.push({ path: sp.path, fill: null, stroke: sp.stroke }));

    const insts = [];
    const iRe = /<(DOMSymbolInstance|DOMBitmapInstance)\b([^>]*)>([\s\S]*?)<\/\1>|<(DOMSymbolInstance|DOMBitmapInstance)\b([^>]*)\/>/g;
    while ((m = iRe.exec(frameXml)) !== null) {
      const tag = m[1] || m[4], attrs = m[2] || m[5], inner = m[3] || "";
      const refM = /libraryItemName="([^"]+)"/.exec(attrs);
      if (!refM) continue;
      const firstM = /firstFrame="(\d+)"/.exec(attrs);
      const loopM = /loop="([^"]+)"/.exec(attrs);
      const matM = /<Matrix\b([^>]*)\/>/.exec(inner);
      let mat = null;
      if (matM) {
        const ma = matM[1];
        const g = (k, def) => { const r = new RegExp(`\\b${k}="([^"]+)"`).exec(ma); return r ? +r[1] : def; };
        mat = [g("a", 1), g("b", 0), g("c", 0), g("d", 1), g("tx", 0), g("ty", 0)];
      }
      insts.push({ isBmp: tag === "DOMBitmapInstance", ref: refM[1], m: mat, firstF: firstM ? +firstM[1] : 0, loop: loopM ? loopM[1] : "loop" });
    }
    return { ops, insts };
  },
  parseTimelineXml: function (xmlStr) {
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
    const layers = [];
    let maxF = 1;
    const layerRe = /<DOMLayer\b([^>]*)>([\s\S]*?)<\/DOMLayer>/g;
    let lm;
    const rawLayers = [];
    while ((lm = layerRe.exec(xmlStr)) !== null) {
      if (/layerType="guide"|layerType="folder"/i.test(lm[1])) continue;
      rawLayers.push(lm[2]);
    }
    for (let li = rawLayers.length - 1; li >= 0; li--) {
      const fList = [];
      const frRe = /<DOMFrame\b([^>]*)>([\s\S]*?)<\/DOMFrame>/g;
      let fm;
      while ((fm = frRe.exec(rawLayers[li])) !== null) {
        const sM = /\bindex="(\d+)"/.exec(fm[1]), dM = /\bduration="(\d+)"/.exec(fm[1]);
        const s = sM ? +sM[1] : 0, d = dM ? +dM[1] : 1;
        if (s + d > maxF) maxF = s + d;
        fList.push({ s, d, node: this.compileFrameNode(fm[2], fills, strokes) });
      }
      if (fList.length) layers.push(fList);
    }
    if (!layers.length) {
      layers.push([{ s: 0, d: 1, node: this.compileFrameNode(xmlStr, fills, strokes) }]);
    }
    return { layers, maxF };
  },
  renderTimelineAt: function (tlObj, localF, symbolsMap, bitmapsMap, ctx, depth) {
    if (!tlObj || depth > 7) return false;
    const fIdx = localF % Math.max(1, tlObj.maxF);
    let drew = false;
    for (let li = 0; li < tlObj.layers.length; li++) {
      const fl = tlObj.layers[li];
      const curF = fl.find(x => fIdx >= x.s && fIdx < x.s + x.d);
      if (!curF) continue;
      const node = curF.node;
      for (let i = 0; i < node.ops.length; i++) {
        const op = node.ops[i];
        if (op.fill) { ctx.fillStyle = op.fill; ctx.fill(op.path, "evenodd"); drew = true; }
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
          const childF = ins.loop === "single frame" ? ins.firstF : (ins.firstF + (localF - curF.s));
          if (this.renderTimelineAt(symbolsMap[ins.ref], Math.max(0, childF), symbolsMap, bitmapsMap, ctx, depth + 1)) drew = true;
        }
        ctx.restore();
      }
    }
    return drew;
  },
  computeAutoBox: function (mainTl, symbolsMap, bitmapsMap, fallbackKey) {
    const c = document.createElement("canvas");
    c.width = 900; c.height = 900;
    const cx = c.getContext("2d", { willReadFrequently: true });
    cx.translate(450, 450); cx.scale(0.35, 0.35);
    let drew = mainTl && mainTl.layers.length ? this.renderTimelineAt(mainTl, 0, symbolsMap, bitmapsMap, cx, 0) : false;
    if (!drew && fallbackKey) this.renderTimelineAt(symbolsMap[fallbackKey], 0, symbolsMap, bitmapsMap, cx, 0);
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
    this.setLoaderUi(12, "100x Native C++ slicer starting...", false);

    for (const file of files) {
      try {
        await new Promise(r => setTimeout(r, 10));
        const rawMap = await this.readZipFast(file);
        if (!rawMap) {
          this.setLoaderUi(100, "❌ Purana Binary .FLA format! Adobe Animate se CS6+ FLA/XFL save karein.", false);
          continue;
        }
        this.setLoaderUi(48, "Parsing symbol timelines & clothes...", false);
        const symbolsMap = {}, bitmapsMap = {}, rawImgs = [];
        let domXml = "";
        for (const path of Object.keys(rawMap)) {
          const val = rawMap[path];
          if (/DOMDocument\.xml$/i.test(path)) domXml = val;
          else if (/LIBRARY\/.*\.xml$/i.test(path)) {
            const symName = path.replace(/^.*LIBRARY\//i, "").replace(/\.xml$/i, "");
            symbolsMap[symName] = this.parseTimelineXml(val);
          } else if (val instanceof Uint8Array) {
            const mime = /\.png$/i.test(path) ? "image/png" : "image/jpeg";
            const im = new Image();
            const url = URL.createObjectURL(new Blob([val], { type: mime }));
            await new Promise(r => { im.onload = r; im.onerror = r; im.src = url; });
            if (im.width > 12) { im._short = path.split("/").pop(); bitmapsMap[im._short] = im; rawImgs.push(im); }
          }
        }

        this.setLoaderUi(88, "Calibrating animation & center...", false);
        const cleanName = file.name.replace(/\.(fla|xfl|zip)$/i, "");
        const mainTl = domXml ? this.parseTimelineXml(domXml) : null;
        const fallbackKey = Object.keys(symbolsMap).sort((a, b) => (symbolsMap[b].layers.length * 10 + symbolsMap[b].maxF) - (symbolsMap[a].layers.length * 10 + symbolsMap[a].maxF))[0] || "";
        let animLen = mainTl ? mainTl.maxF : 1;
        Object.values(symbolsMap).forEach(s => { if (s.maxF > animLen) animLen = s.maxF; });

        const box = this.computeAutoBox(mainTl, symbolsMap, bitmapsMap, fallbackKey);
        const thumbCvs = document.createElement("canvas"); thumbCvs.width = 140; thumbCvs.height = 140;
        const tcx = thumbCvs.getContext("2d"); tcx.translate(70, 70); tcx.scale(0.2 * box.sc, 0.2 * box.sc); tcx.translate(box.ox, box.oy);
        if (!(mainTl && this.renderTimelineAt(mainTl, 0, symbolsMap, bitmapsMap, tcx, 0)) && fallbackKey) {
          this.renderTimelineAt(symbolsMap[fallbackKey], 0, symbolsMap, bitmapsMap, tcx, 0);
        }
        const thumbImg = new Image(); thumbImg.src = thumbCvs.toDataURL();

        const livePlayer = {
          isLiveFla: true, maxF: Math.max(1, animLen),
          drawAt: (c, localF, iw, ih) => {
            c.save();
            const k = (iw / 650) * box.sc;
            c.scale(k, k);
            c.translate(box.ox, box.oy);
            let drew = mainTl ? this.renderTimelineAt(mainTl, localF, symbolsMap, bitmapsMap, c, 0) : false;
            if (!drew && fallbackKey) drew = this.renderTimelineAt(symbolsMap[fallbackKey], localF, symbolsMap, bitmapsMap, c, 0);
            if (!drew && rawImgs.length) c.drawImage(rawImgs[Math.floor(localF / 3) % rawImgs.length], -300, -300, 600, 600);
            c.restore();
          }
        };

        this.pendingChar = { id: "fla_" + Date.now() + Math.random(), name: cleanName, img: thumbImg, liveFla: livePlayer, animFrames: [], frames: Math.max(60, animLen) };
        this.setLoaderUi(100, `✅ "${cleanName}" (${animLen} frames) Ready!`, true);

        const pCvs = document.getElementById("flaPrevCvs");
        if (pCvs) {
          let pf = 0;
          const runPrev = () => {
            if (!this.pendingChar) return;
            const px = pCvs.getContext("2d");
            px.clearRect(0, 0, pCvs.width, pCvs.height);
            px.save(); px.translate(pCvs.width / 2, pCvs.height / 2);
            livePlayer.drawAt(px, Math.floor(pf++ / 2), 230, 230);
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
  
