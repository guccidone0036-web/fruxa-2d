window.FRUXA_FLA = {
  library: new Array(),
  selSet: new Set(),
  pendingChar: null,
  prevRaf: null,

  resolveSym: function (ref, rawXmlMap, symCache, symIndex) {
    if (!ref) return null;
    if (symCache[ref]) return symCache[ref];
    const cleanRef = String(ref).replace(/\\/g, "/").replace(/^\/+/, "").replace(/\.xml$/i, "");
    const baseRef = cleanRef.split("/").pop();
    const candidates = [cleanRef, cleanRef.toLowerCase(), baseRef, baseRef.toLowerCase()];
    let key = null;
    for (const candidate of candidates) {
      if (symIndex[candidate] && rawXmlMap[symIndex[candidate]]) { key = symIndex[candidate]; break; }
      const direct = Object.keys(rawXmlMap).find(k => k.toLowerCase() === candidate.toLowerCase());
      if (direct) { key = direct; break; }
    }
    if (!key) return null;
    const parsed = FRUXA_FLA_PARSER.parseTimelineXml(rawXmlMap[key]);
    symCache[ref] = parsed;
    return parsed;
  },

  renderAnySymbol: function (localF, rawXmlMap, symCache, symIndex, bitmapsMap, ctx) {
    // Some Animate exports keep the visible character in a library symbol
    // while the document root timeline has no drawable content.
    for (const key of Object.keys(rawXmlMap || {})) {
      try {
        const sym = this.resolveSym(key, rawXmlMap, symCache, symIndex);
        if (sym && this.renderTimelineAt(sym, localF, rawXmlMap, symCache, symIndex, bitmapsMap, ctx, 0)) return true;
      } catch (e) {}
    }
    return false;
  },

  resolveBitmap: function (ref, bitmapsMap) {
    const clean = String(ref || "").replace(/\\/g, "/").replace(/^\/+/, "");
    const base = clean.split("/").pop();
    const stem = base.replace(/\.[^.]+$/, "");
    const keys = [clean, base, clean.toLowerCase(), base.toLowerCase(), stem, stem.toLowerCase()];
    for (const key of keys) if (bitmapsMap[key]) return bitmapsMap[key];
    const lowerStem = stem.toLowerCase();
    const found = Object.keys(bitmapsMap).find(key => key.toLowerCase().replace(/\.[^.]+$/, "").split("/").pop() === lowerStem);
    return found ? bitmapsMap[found] : null;
  },

  renderLayerFrame: function (layer, localF, rawXmlMap, symCache, symIndex, bitmapsMap, ctx, depth) {
    const curF = layer.frames.find(x => localF >= x.s && localF < x.s + x.d);
    if (!curF) return false;
    const node = curF.node;
    const fIdx = localF;
    const t = (curF.tween && curF.d > 1) ? ((fIdx - curF.s) / curF.d) : 0;
    let drew = false;

    for (let i = 0; i < node.ops.length; i++) {
      const op = node.ops[i];
      ctx.save();
      try {
      if (op.m) ctx.transform(op.m[0], op.m[1], op.m[2], op.m[3], op.m[4], op.m[5]);
      if (op.fill) {
        if (typeof op.fill === "string") {
          ctx.fillStyle = op.fill;
        } else if (op.fill.type === "gradient" && op.fill.stops && op.fill.stops.length) {
          const gm = op.fill.matrix || [1, 0, 0, 1, 0, 0];
          ctx.save();
          ctx.transform(gm[0], gm[1], gm[2], gm[3], gm[4], gm[5]);
          const grad = op.fill.kind === "radial"
            ? ctx.createRadialGradient(0, 0, 0, 0, 0, 819.2)
            : ctx.createLinearGradient(-819.2, 0, 819.2, 0);
          op.fill.stops.forEach(stop => {
            try { grad.addColorStop(Math.max(0, Math.min(1, stop.offset)), stop.color); } catch (_) {}
          });
          ctx.restore();
          ctx.fillStyle = grad;
        }
        ctx.fill(op.path, "nonzero");
        drew = true;
      }
      if (op.stroke) {
        ctx.strokeStyle = op.stroke.color;
        ctx.lineWidth = op.stroke.w;
        ctx.lineCap = op.stroke.cap || "round";
        ctx.lineJoin = op.stroke.join || "round";
        ctx.stroke(op.path);
        drew = true;
      }
      } catch (e) {
        // Keep rendering other FLA artwork if one element is unsupported.
      } finally {
        ctx.restore();
      }
    }

    for (let i = 0; i < node.insts.length; i++) {
      const ins = node.insts[i];
      let mat = ins.m;
      if (t > 0 && node.nextInsts && node.nextInsts[i] && node.nextInsts[i].ref === ins.ref) {
        mat = FRUXA_FLA_PARSER.lerpMat(ins.m, node.nextInsts[i].m, t);
      }
      ctx.save();
      try {
      if (ins.alpha !== undefined && ins.alpha < 1) ctx.globalAlpha *= ins.alpha;
      if (mat) ctx.transform(mat[0], mat[1], mat[2], mat[3], mat[4], mat[5]);
      if (ins.shadow) {
        ctx.shadowColor = ins.shadow.color;
        ctx.shadowBlur = ins.shadow.blur;
        ctx.shadowOffsetX = ins.shadow.x;
        ctx.shadowOffsetY = ins.shadow.y;
      }
      if (ins.isBmp) {
        const im = this.resolveBitmap(ins.ref, bitmapsMap);
        if (im && im.complete && im.naturalWidth > 0) {
          ctx.drawImage(im, 0, 0);
          drew = true;
        }
      } else {
        const sym = this.resolveSym(ins.ref, rawXmlMap, symCache, symIndex);
        if (sym) {
          const frameOffset = Math.max(0, localF - curF.s);
          const rawChildF = ins.firstF + frameOffset;
          const loopMode = String(ins.loop || "loop").toLowerCase();
          let childF = rawChildF;
          if (loopMode === "single frame") childF = ins.firstF;
          else if (loopMode === "play once" || loopMode === "play once (stop at last frame)") {
            childF = Math.min(Math.max(0, sym.maxF - 1), rawChildF);
          } else if (sym.maxF > 0) {
            childF = rawChildF % sym.maxF;
          }
          if (this.renderTimelineAt(sym, Math.max(0, childF), rawXmlMap, symCache, symIndex, bitmapsMap, ctx, depth + 1)) drew = true;
        }
      }
      } catch (e) {
        // Keep rendering other FLA artwork if one element is unsupported.
      } finally {
        ctx.restore();
      }
    }
    return drew;
  },

  renderTimelineAt: function (tlObj, localF, rawXmlMap, symCache, symIndex, bitmapsMap, ctx, depth) {
    if (!tlObj || depth > 64) return false;
    const fIdx = localF % Math.max(1, tlObj.maxF);
    let drew = false;

    for (let li = 0; li < tlObj.layers.length; li++) {
      const layer = tlObj.layers[li];
      if (layer.layerType === "mask") continue;
      if (layer.parentLayerIndex !== null && layer.parentLayerIndex !== undefined) {
        const maskLayer = tlObj.layers.find(x => x.layerIndex === layer.parentLayerIndex && x.layerType === "mask");
        if (maskLayer && ctx.canvas && ctx.canvas.width && ctx.canvas.height) {
          const contentCanvas = document.createElement("canvas");
          const maskCanvas = document.createElement("canvas");
          contentCanvas.width = maskCanvas.width = ctx.canvas.width;
          contentCanvas.height = maskCanvas.height = ctx.canvas.height;
          const contentCtx = contentCanvas.getContext("2d");
          const maskCtx = maskCanvas.getContext("2d");
          const tr = ctx.getTransform ? ctx.getTransform() : null;
          if (tr) {
            contentCtx.setTransform(tr.a, tr.b, tr.c, tr.d, tr.e, tr.f);
            maskCtx.setTransform(tr.a, tr.b, tr.c, tr.d, tr.e, tr.f);
          }
          const contentDrew = this.renderLayerFrame(layer, fIdx, rawXmlMap, symCache, symIndex, bitmapsMap, contentCtx, depth);
          const maskDrew = this.renderLayerFrame(maskLayer, fIdx, rawXmlMap, symCache, symIndex, bitmapsMap, maskCtx, depth);
          if (contentDrew && maskDrew) {
            contentCtx.setTransform(1, 0, 0, 1, 0, 0);
            contentCtx.globalCompositeOperation = "destination-in";
            contentCtx.drawImage(maskCanvas, 0, 0);
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.drawImage(contentCanvas, 0, 0);
            ctx.restore();
            drew = true;
          } else if (contentDrew) {
            drew = true;
            this.renderLayerFrame(layer, fIdx, rawXmlMap, symCache, symIndex, bitmapsMap, ctx, depth);
          }
          continue;
        }
      }
      if (this.renderLayerFrame(layer, fIdx, rawXmlMap, symCache, symIndex, bitmapsMap, ctx, depth)) drew = true;
    }
    return drew;
  },

  computeAutoBox: function (mainTl) {
    const sw = (mainTl && mainTl.stageW) ? mainTl.stageW : 1920;
    const sh = (mainTl && mainTl.stageH) ? mainTl.stageH : 1080;
    return { ox: -(sw / 2), oy: -(sh / 2), sc: 650 / Math.max(sw, sh) };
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

  restoreLiveCharacter: async function (data, label) {
    const rawXmlMap = data.rawXmlMap || {}, symIndex = data.symIndex || {}, symCache = {}, bitmapsMap = {}, rawImgs = [];
    await Promise.all(Object.keys(data.bitmaps || {}).map(async path => {
      const im = new Image(), bytes = new Uint8Array(data.bitmaps[path]);
      const mime = /\.png$/i.test(path) ? "image/png" : (/\.webp$/i.test(path) ? "image/webp" : (/\.gif$/i.test(path) ? "image/gif" : (/\.svg$/i.test(path) ? "image/svg+xml" : (/\.bmp$/i.test(path) ? "image/bmp" : (/\.tif{1,2}$/i.test(path) ? "image/tiff" : "image/jpeg")))));
      const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
      im.src = url;
      await new Promise(resolve => { if (im.complete && im.naturalWidth) resolve(); else { im.onload = resolve; im.onerror = resolve; } });
      URL.revokeObjectURL(url);
      const base = path.split("/").pop();
      bitmapsMap[path] = im; bitmapsMap[base] = im;
      bitmapsMap[path.toLowerCase()] = im; bitmapsMap[base.toLowerCase()] = im;
      rawImgs.push(im);
    }));
    const mainTl = data.domXml ? FRUXA_FLA_PARSER.parseTimelineXml(data.domXml) : null;
    const firstSymKey = Object.keys(rawXmlMap)[0] || "", animLen = data.animLen || (mainTl ? mainTl.maxF : 60);
    const box = this.computeAutoBox(mainTl);
    const livePlayer = { isLiveFla: true, maxF: animLen, persistData: data,
      drawAt: (c, localF, iw, ih) => {
        c.save();

        try {

          const k = (iw / 650) * box.sc;

          c.scale(k, k);

          c.translate(box.ox, box.oy);

          let drew = false;

          try { drew = !!(mainTl && this.renderTimelineAt(mainTl, localF, rawXmlMap, symCache, symIndex, bitmapsMap, c, 0)); } catch (e) {}

          if (!drew) drew = this.renderAnySymbol(localF, rawXmlMap, symCache, symIndex, bitmapsMap, c);

          if (!drew && rawImgs.length) {

            const im = rawImgs[Math.floor(localF / 3) % rawImgs.length];

            if (im && im.complete && im.naturalWidth > 0) c.drawImage(im, -300, -300, 600, 600);

          }

        } finally { c.restore(); }
      }
    };
    const thumb = new Image(); thumb.src = data.thumbSrc || "";
    return { name: label || data.name || "FLA Character", img: thumb, liveFla: livePlayer, animFrames: [], frames: Math.max(60, animLen) };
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
    this.setLoaderUi(15, "150x Fast Native Import starting...", false);

    for (const file of files) {
      try {
        const rawMap = await FRUXA_FLA_PARSER.readZipFast(file, (ratio, done, total) => {
          const pct = 15 + Math.round(ratio * 35);
          this.setLoaderUi(pct, `Reading FLA assets... ${done}/${total}`, false);
        });
        if (!rawMap) {
          this.setLoaderUi(100, "❌ Purana Binary .FLA format! Adobe Animate se CS6+ FLA/XFL save karein.", false);
          continue;
        }
        this.setLoaderUi(55, "Indexing symbols & bitmaps...", false);
        const rawXmlMap = {}, symCache = {}, symIndex = {}, bitmapsMap = {}, rawImgs = new Array();
        let domXml = "";
        for (const path of Object.keys(rawMap)) {
          const val = rawMap[path];
          if (/DOMDocument\.xml$/i.test(path)) {
            domXml = val;
          } else if (/LIBRARY\/.*\.xml$/i.test(path)) {
            const symName = path.replace(/^.*LIBRARY\//i, "").replace(/\.xml$/i, "");
            rawXmlMap[symName] = val;
            symIndex[symName] = symName;
            symIndex[symName.toLowerCase()] = symName;
          } else if (val instanceof Uint8Array) {
            const mime = /\.png$/i.test(path) ? "image/png" : (/\.webp$/i.test(path) ? "image/webp" : (/\.gif$/i.test(path) ? "image/gif" : (/\.svg$/i.test(path) ? "image/svg+xml" : (/\.bmp$/i.test(path) ? "image/bmp" : (/\.tif{1,2}$/i.test(path) ? "image/tiff" : "image/jpeg")))));
            const im = new Image();
            im.src = URL.createObjectURL(new Blob(new Array(val), { type: mime }));
            const shortName = path.split("/").pop();
            const bitmapBase = shortName.replace(/\.[^.]+$/, "");
            bitmapsMap[path] = im; bitmapsMap[shortName] = im;
            bitmapsMap[path.toLowerCase()] = im; bitmapsMap[shortName.toLowerCase()] = im;
            bitmapsMap[bitmapBase] = im; bitmapsMap[bitmapBase.toLowerCase()] = im;
            rawImgs.push(im);
          }
        }
        Object.keys(rawXmlMap).sort((a, b) => a.length - b.length).forEach(sn => {
          const sk = sn.split("/").pop().toLowerCase();
          if (!symIndex[sk]) symIndex[sk] = sn;
        });

        await Promise.all(rawImgs.map(im => {
          if (im.complete && im.naturalWidth > 0) return Promise.resolve();
          return new Promise(resolve => {
            im.onload = resolve;
            im.onerror = resolve;
          });
        }));

        const cleanName = file.name.replace(/\.(fla|xfl|zip)$/i, "");
        const mainTl = domXml ? FRUXA_FLA_PARSER.parseTimelineXml(domXml) : null;
        const firstSymKey = Object.keys(rawXmlMap)[0] || "";
        const animLen = mainTl ? Math.max(1, mainTl.maxF) : 60;
        const box = this.computeAutoBox(mainTl);

        const thumbCvs = document.createElement("canvas"); thumbCvs.width = 140; thumbCvs.height = 140;
        const tcx = thumbCvs.getContext("2d"); tcx.translate(70, 70); tcx.scale(0.2 * box.sc, 0.2 * box.sc); tcx.translate(box.ox, box.oy);
        let thumbDrew = false;
        try { thumbDrew = !!(mainTl && this.renderTimelineAt(mainTl, 0, rawXmlMap, symCache, symIndex, bitmapsMap, tcx, 0)); } catch (e) {}
        if (!thumbDrew) this.renderAnySymbol(0, rawXmlMap, symCache, symIndex, bitmapsMap, tcx);
        const thumbImg = new Image(); thumbImg.src = thumbCvs.toDataURL();

        const persistData = {
          name: cleanName, domXml, rawXmlMap, symIndex, animLen, thumbSrc: thumbImg.src,
          bitmaps: Object.fromEntries(Object.entries(rawMap).filter(([path,val]) => val instanceof Uint8Array && /\.(png|jpg|jpeg|webp|gif|svg|bmp|tif|tiff)$/i.test(path)).map(([path,val]) => [path, Array.from(val)]))
        };
        const livePlayer = {
          isLiveFla: true, maxF: animLen, persistData,
          drawAt: (c, localF, iw, ih) => {
            c.save();

            try {

              const k = (iw / 650) * box.sc;

              c.scale(k, k);

              c.translate(box.ox, box.oy);

              let drew = false;

              try { drew = !!(mainTl && this.renderTimelineAt(mainTl, localF, rawXmlMap, symCache, symIndex, bitmapsMap, c, 0)); } catch (e) {}

              if (!drew) drew = this.renderAnySymbol(localF, rawXmlMap, symCache, symIndex, bitmapsMap, c);

              if (!drew && rawImgs.length) {

                const im = rawImgs[Math.floor(localF / 3) % rawImgs.length];

                if (im && im.complete && im.naturalWidth > 0) c.drawImage(im, -300, -300, 600, 600);

              }

            } finally { c.restore(); }
          }
        };

        this.pendingChar = { id: "fla_" + Date.now() + Math.random(), name: cleanName, img: thumbImg, liveFla: livePlayer, animFrames: new Array(), frames: Math.max(60, animLen) };
        this.setLoaderUi(100, `✅ "${cleanName}" (${animLen} frames) Added to layer!`, false);
        this.confirmAddToLayer();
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
      } catch (e) {
        this.setLoaderUi(100, "❌ Error: " + (e && e.message ? e.message : "Invalid FLA"), false);
      }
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
