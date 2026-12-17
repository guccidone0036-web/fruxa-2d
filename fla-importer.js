window.FRUXA_FLA = {
  library: new Array(),
  selSet: new Set(),
  pendingChar: null,
  prevRaf: null,
  renderTimelineAt: function (tlObj, localF, symbolsMap, bitmapsMap, ctx, depth) {
    if (!tlObj || depth > 7) return false;
    const fIdx = localF % Math.max(1, tlObj.maxF);
    let drew = false;
    let activeMask = false;

    for (let li = 0; li < tlObj.layers.length; li++) {
      const layer = tlObj.layers[li];
      if (!layer.hasParent && activeMask) {
        ctx.restore();
        activeMask = false;
      }
      const curF = layer.frames.find(x => fIdx >= x.s && fIdx < x.s + x.d);
      if (!curF) continue;
      const node = curF.node;
      const t = (curF.tween && curF.d > 1) ? ((fIdx - curF.s) / curF.d) : 0;

      if (layer.isMask) {
        if (activeMask) ctx.restore();
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < node.ops.length; i++) {
          const op = node.ops[i];
          if (op.path) ctx.addPath(op.path);
        }
        ctx.clip();
        activeMask = true;
        continue;
      }

      for (let i = 0; i < node.ops.length; i++) {
        const op = node.ops[i];
        ctx.save();
        if (op.m) ctx.transform(op.m[0], op.m[1], op.m[2], op.m[3], op.m[4], op.m[5]);
        if (op.fill) { ctx.fillStyle = op.fill; ctx.fill(op.path, "evenodd"); drew = true; }
        if (op.stroke) { ctx.strokeStyle = op.stroke.color; ctx.lineWidth = op.stroke.w; ctx.stroke(op.path); drew = true; }
        ctx.restore();
      }

      for (let i = 0; i < node.insts.length; i++) {
        const ins = node.insts[i];
        let mat = ins.m;
        if (t > 0 && node.nextInsts && node.nextInsts[i] && node.nextInsts[i].ref === ins.ref) {
          mat = FRUXA_FLA_PARSER.lerpMat(ins.m, node.nextInsts[i].m, t);
        }
        ctx.save();
        if (mat) ctx.transform(mat[0], mat[1], mat[2], mat[3], mat[4], mat[5]);
        if (ins.isBmp) {
          const im = bitmapsMap[ins.ref] || Object.values(bitmapsMap).find(x => ins.ref.includes(x._short));
          if (im && im.complete && im.naturalWidth > 0) { ctx.drawImage(im, 0, 0); drew = true; }
        } else {
          const sym = symbolsMap[ins.ref] || Object.entries(symbolsMap).find(([k]) => k.endsWith("/" + ins.ref) || ins.ref.endsWith("/" + k))?.[1];
          if (sym) {
            const childF = ins.loop === "single frame" ? ins.firstF : (ins.firstF + (localF - curF.s));
            if (this.renderTimelineAt(sym, Math.max(0, childF), symbolsMap, bitmapsMap, ctx, depth + 1)) drew = true;
          }
        }
        ctx.restore();
      }
    }
    if (activeMask) ctx.restore();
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
    const files = Array.from(inp.files || new Array());
    if (!files.length) return;
    cancelAnimationFrame(this.prevRaf);
    this.pendingChar = null;
    this.setLoaderUi(12, "100x Native C++ slicer starting...", false);

    for (const file of files) {
      try {
        await new Promise(r => setTimeout(r, 10));
        const rawMap = await FRUXA_FLA_PARSER.readZipFast(file);
        if (!rawMap) {
          this.setLoaderUi(100, "❌ Purana Binary .FLA format! Adobe Animate se CS6+ FLA/XFL save karein.", false);
          continue;
        }
        this.setLoaderUi(48, "Parsing XFL shapes, masks & tweens...", false);
        const symbolsMap = {}, bitmapsMap = {}, rawImgs = new Array();
        let domXml = "";
        for (const path of Object.keys(rawMap)) {
          const val = rawMap[path];
          if (/DOMDocument\.xml$/i.test(path)) domXml = val;
          else if (/LIBRARY\/.*\.xml$/i.test(path)) {
            const symName = path.replace(/^.*LIBRARY\//i, "").replace(/\.xml$/i, "");
            symbolsMap[symName] = FRUXA_FLA_PARSER.parseTimelineXml(val);
          } else if (val instanceof Uint8Array) {
            const mime = /\.png$/i.test(path) ? "image/png" : "image/jpeg";
            const im = new Image();
            const url = URL.createObjectURL(new Blob(new Array(val), { type: mime }));
            await new Promise(r => { im.onload = r; im.onerror = r; im.src = url; });
            if (im.width > 12) { im._short = path.split("/").pop(); bitmapsMap[im._short] = im; rawImgs.push(im); }
          }
        }

        this.setLoaderUi(88, "Calibrating animation & center...", false);
        const cleanName = file.name.replace(/\.(fla|xfl|zip)$/i, "");
        const mainTl = domXml ? FRUXA_FLA_PARSER.parseTimelineXml(domXml) : null;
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

        this.pendingChar = { id: "fla_" + Date.now() + Math.random(), name: cleanName, img: thumbImg, liveFla: livePlayer, animFrames: new Array(), frames: Math.max(60, animLen) };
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
  clearAll: function () { this.library = new Array(); this.selSet.clear(); this.renderLibrary(); },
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
