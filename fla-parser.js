window.FRUXA_FLA_PARSER = {
  readZipFast: async function (file, onProgress) {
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
    const entries = [];
    for (let k = 0; k < total && ptr < eocd; k++) {
      if (ptr + 46 > u8.length || dv.getUint32(ptr, true) !== 0x02014b50) break;
      const method = dv.getUint16(ptr + 10, true);
      const compSz = dv.getUint32(ptr + 20, true);
      const nameLen = dv.getUint16(ptr + 28, true);
      const extraLen = dv.getUint16(ptr + 30, true);
      const commLen = dv.getUint16(ptr + 32, true);
      const locOff = dv.getUint32(ptr + 42, true);
      const name = dec.decode(u8.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commLen;
      if (name.endsWith("/")) continue;
      if (!/(DOMDocument\.xml$|LIBRARY\/.*\.xml$|\.(png|jpg|jpeg|webp|gif|svg|bmp|tif|tiff))$/i.test(name)) continue;
      if (locOff + 30 > u8.length) continue;
      const lNameLen = dv.getUint16(locOff + 26, true);
      const lExtraLen = dv.getUint16(locOff + 28, true);
      const dataStart = locOff + 30 + lNameLen + lExtraLen;
      if (dataStart + compSz > u8.length) continue;
      entries.push({ name, method, bytes: u8.subarray(dataStart, dataStart + compSz) });
    }
    const decodeEntry = async entry => {
      let rawBytes = entry.bytes;
      if (entry.method === 8) {
        if (!window.DecompressionStream) throw new Error("Is browser mein FLA ZIP decompression supported nahi hai.");
        const ds = new DecompressionStream("deflate-raw");
        // Consume the readable side while streaming input; awaiting writer.close()
        // before reading can stall indefinitely on browser stream backpressure.
        const stream = new Blob([entry.bytes]).stream().pipeThrough(ds);
        rawBytes = new Uint8Array(await new Response(stream).arrayBuffer());
      } else if (entry.method !== 0) {
        throw new Error("FLA mein unsupported ZIP compression method: " + entry.method);
      }
      out[entry.name] = /\.xml$/i.test(entry.name) ? dec.decode(rawBytes) : rawBytes;
    };
    let done = 0;
    const batchSize = 32;
    for (let start = 0; start < entries.length; start += batchSize) {
      const batch = entries.slice(start, start + batchSize);
      await Promise.all(batch.map(decodeEntry));
      done += batch.length;
      if (onProgress) onProgress(entries.length ? done / entries.length : 1, done, entries.length);
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    if (onProgress) onProgress(1, entries.length, entries.length);
    return out;
  },

  parseTwip: function (tok) {
    if (!tok) return 0;
    if (tok.startsWith("#")) {
      const parts = tok.slice(1).split(".");
      const hi = (parseInt(parts[0], 16) << 8) >> 8;
      const lo = parts[1] ? parseInt(parts[1], 16) / 256 : 0;
      return (hi + lo) / 20;
    }
    return parseFloat(tok) / 20;
  },

  mulMat: function (m1, m2) {
    if (!m1) return m2;
    if (!m2) return m1;
    return new Array(
      m1[0] * m2[0] + m1[2] * m2[1],
      m1[1] * m2[0] + m1[3] * m2[1],
      m1[0] * m2[2] + m1[2] * m2[3],
      m1[1] * m2[2] + m1[3] * m2[3],
      m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
      m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
    );
  },

  lerpMat: function (m1, m2, t) {
    const a = m1 ? m1 : new Array(1, 0, 0, 1, 0, 0);
    const b = m2 ? m2 : new Array(1, 0, 0, 1, 0, 0);
    return new Array(
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
      a[3] + (b[3] - a[3]) * t,
      a[4] + (b[4] - a[4]) * t,
      a[5] + (b[5] - a[5]) * t
    );
  },

  readElMat: function (el) {
    const m = el.querySelector(":scope > matrix > Matrix, :scope > Matrix");
    if (!m) return null;
    return new Array(
      +(m.getAttribute("a") || 1),
      +(m.getAttribute("b") || 0),
      +(m.getAttribute("c") || 0),
      +(m.getAttribute("d") || 1),
      +(m.getAttribute("tx") || 0),
      +(m.getAttribute("ty") || 0)
    );
  },

  readShadow: function (el) {
    const filters = el.querySelector(":scope > filters");
    if (!filters) return null;
    const filter = filters.querySelector("DropShadowFilter, GlowFilter");
    if (!filter || filter.getAttribute("hideObject") === "true") return null;
    const color = (filter.getAttribute("color") || "#000000").toUpperCase();
    const strength = Math.max(0, Math.min(1, +(filter.getAttribute("strength") || 1)));
    const alpha = filter.getAttribute("alpha") !== null ? Math.max(0, Math.min(1, +filter.getAttribute("alpha"))) : strength;
    const blurX = Math.max(0, +(filter.getAttribute("blurX") || 0));
    const blurY = Math.max(0, +(filter.getAttribute("blurY") || blurX));
    const angle = +(filter.getAttribute("angle") || 0) * Math.PI / 180;
    const distance = filter.tagName === "GlowFilter" ? 0 : +(filter.getAttribute("distance") || 0);
    return {
      color: this.hexToRgba(color, alpha),
      blur: Math.max(0, (blurX + blurY) / 2),
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance
    };
  },

  hexToRgba: function (hex, alpha) {
    const c = (hex || "#000000").replace("#", "");
    const r = parseInt(c.slice(0, 2), 16) || 0;
    const g = parseInt(c.slice(2, 4), 16) || 0;
    const b = parseInt(c.slice(4, 6), 16) || 0;
    return `rgba(${r},${g},${b},${alpha})`;
  },

  parseFillDef: function (fs) {
    const sc = fs.querySelector("SolidColor");
    if (sc) {
      const col = (sc.getAttribute("color") || "#000000").toUpperCase();
      const al = sc.getAttribute("alpha");
      if (al !== null && +al <= 0.001) return "rgba(0,0,0,0)";
      if (al !== null && +al < 1) return this.hexToRgba(col, Math.max(0, Math.min(1, +al)));
      return col;
    }
    const lg = fs.querySelector("LinearGradient, RadialGradient");
    if (lg) {
      const entries = Array.from(lg.querySelectorAll("GradientEntry"));
      if (!entries.length) return "rgba(0,0,0,0)";
      const stops = entries.map((ge, i) => {
        const color = (ge.getAttribute("color") || "#000000").toUpperCase();
        const alpha = ge.getAttribute("alpha") !== null ? Math.max(0, Math.min(1, +ge.getAttribute("alpha"))) : 1;
        const offset = ge.getAttribute("ratio") !== null ? Math.max(0, Math.min(1, +ge.getAttribute("ratio") / 255)) : (entries.length === 1 ? 0 : i / (entries.length - 1));
        return { offset, color: alpha < 1 ? this.hexToRgba(color, alpha) : color };
      }).sort((a, b) => a.offset - b.offset);
      const gm = lg.querySelector(":scope > matrix > Matrix, :scope > Matrix");
      const matrix = gm ? [
        +(gm.getAttribute("a") || 1), +(gm.getAttribute("b") || 0),
        +(gm.getAttribute("c") || 0), +(gm.getAttribute("d") || 1),
        +(gm.getAttribute("tx") || 0), +(gm.getAttribute("ty") || 0)
      ] : [1, 0, 0, 1, 0, 0];
      return { type: "gradient", kind: lg.tagName === "RadialGradient" ? "radial" : "linear", stops, matrix };
    }
    return "rgba(0,0,0,0)";
  },
  compileShapeEl: function (shapeEl, fills, strokes, parentMat, ops) {
    const fillSegs = {};
    const strokePaths = new Array();
    shapeEl.querySelectorAll("Edge").forEach(ed => {
      const raw = ed.getAttribute("edges") || "";
      const cubicRaw = ed.getAttribute("cubics") || "";
      let f0 = ed.getAttribute("fillStyle0");
      let f1 = ed.getAttribute("fillStyle1");
      let st = ed.getAttribute("strokeStyle");
      const tokens = raw.match(/#[0-9A-Fa-f.]+|[!|/[\\]()Ss]|[+-]?\\d*\\.?\\d+/g);
      if ((!tokens || tokens.length < 3) && !cubicRaw) return;
      let i = 0, cx = 0, cy = 0, segPts = new Array();
      const flushSeg = () => {
        if (segPts.length < 2) { segPts = new Array(); return; }
        if (f1 && fills[f1] && fills[f1] !== "rgba(0,0,0,0)") {
          (fillSegs[f1] = fillSegs[f1] || new Array()).push(segPts.slice());
        }
        if (f0 && fills[f0] && fills[f0] !== "rgba(0,0,0,0)") {
          (fillSegs[f0] = fillSegs[f0] || new Array()).push(segPts.slice().reverse());
        }
        if (st && strokes[st]) {
          const sp = new Path2D();
          sp.moveTo(segPts[0].x, segPts[0].y);
          for (let k = 1; k < segPts.length; k++) {
            const pt = segPts[k];
            if (pt.c) sp.bezierCurveTo(pt.c1x, pt.c1y, pt.c2x, pt.c2y, pt.x, pt.y);
            else if (pt.q) sp.quadraticCurveTo(pt.qx, pt.qy, pt.x, pt.y);
            else sp.lineTo(pt.x, pt.y);
          }
          strokePaths.push({ path: sp, stroke: strokes[st], m: parentMat });
        }
        segPts = new Array();
      };
      while (tokens && i < tokens.length) {
        const tk = tokens[i];
        if (tk === "!" && i + 2 < tokens.length) {
          flushSeg(); cx = this.parseTwip(tokens[i + 1]); cy = this.parseTwip(tokens[i + 2]);
          segPts.push({ x: cx, y: cy }); i += 3;
        } else if ((tk === "|" || tk === "/") && i + 2 < tokens.length) {
          cx = this.parseTwip(tokens[i + 1]); cy = this.parseTwip(tokens[i + 2]);
          segPts.push({ x: cx, y: cy }); i += 3;
        } else if (tk === "(" && i + 6 < tokens.length) {
          const c1x = this.parseTwip(tokens[i + 1]), c1y = this.parseTwip(tokens[i + 2]);
          const c2x = this.parseTwip(tokens[i + 3]), c2y = this.parseTwip(tokens[i + 4]);
          cx = this.parseTwip(tokens[i + 5]); cy = this.parseTwip(tokens[i + 6]);
          segPts.push({ x: cx, y: cy, c: true, c1x, c1y, c2x, c2y }); i += 7;
        } else if (tk === "[" && i + 4 < tokens.length) {
          const qx = this.parseTwip(tokens[i + 1]), qy = this.parseTwip(tokens[i + 2]);
          cx = this.parseTwip(tokens[i + 3]); cy = this.parseTwip(tokens[i + 4]);
          segPts.push({ x: cx, y: cy, q: true, qx, qy }); i += 5;
        } else if (tk === "S" && i + 1 < tokens.length) {
          flushSeg();
          const mask = parseInt(tokens[i + 1], 10) || 0;
          if (!(mask & 1)) f0 = null;
          if (!(mask & 2)) f1 = null;
          if (!(mask & 4)) st = null;
          segPts.push({ x: cx, y: cy });
          i += 2;
        } else i++;
      }

      // Finish edge geometry before parsing cubic geometry. XFL can provide
      // both attributes on one Edge; keeping them in separate subpaths avoids
      // accidentally connecting the final edge point to the first cubic point.
      flushSeg();

      // XFL also stores many shapes as cubic Bezier paths in the separate
      // "cubics" attribute. These are not a fallback for "edges": they are
      // the only geometry on a large number of Animate exports.
      if (cubicRaw) {
        const ct = cubicRaw.match(/\(;|\);|[()!;qQ]|#[0-9A-Fa-f.]+|[+-]?\d*\.?\d+/g) || [];
        let ci = 0;
        const isCoord = v => v !== undefined && !["!", "(", ")", "(;", ");", ";", "q", "Q"].includes(v);
        const readCubicRun = () => {
          while (ci < ct.length && ct[ci] !== "q" && ct[ci] !== "Q" && ct[ci] !== ");" && ct[ci] !== ")") {
            if (ci + 5 >= ct.length || !ct.slice(ci, ci + 6).every(isCoord)) break;
            const vals = ct.slice(ci, ci + 6).map(v => this.parseTwip(v));
            if (vals.every(Number.isFinite)) {
              const [c1x, c1y, c2x, c2y, x, y] = vals;
              segPts.push({ x, y, c: true, c1x, c1y, c2x, c2y });
              cx = x; cy = y;
            }
            ci += 6;
          }
        };
        while (ci < ct.length) {
          const tk = ct[ci];
          if (tk === "!") {
            flushSeg();
            if (ci + 2 < ct.length) {
              cx = this.parseTwip(ct[ci + 1]); cy = this.parseTwip(ct[ci + 2]);
              if (Number.isFinite(cx) && Number.isFinite(cy)) segPts.push({ x: cx, y: cy });
            }
            ci += 3;
          } else if (tk === "(;") {
            ci++;
            readCubicRun();
          } else if (tk === "(") {
            ci++;
            while (ci < ct.length && ct[ci] !== ";") ci++;
            if (ci < ct.length && ct[ci] === ";") ci++;
            readCubicRun();
          } else if (tk === "q" || tk === "Q") {
            ci++;
            while (ci < ct.length && ct[ci] !== ");" && ct[ci] !== ")") ci++;
          } else {
            ci++;
          }
        }
      }
      flushSeg();
    });

    // Animate/FLA edge coordinates can differ slightly after twip conversion.
    // Join nearby endpoints so tiny export-rounding gaps do not leave holes in filled body shapes.
    // Join only genuinely matching endpoints. A 10px tolerance merged
    // nearby tiny details (eyes, fingers, ornaments) into unrelated paths.
    const samePoint = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= 0.35;
    const reversed = seg => {
      const out = seg.slice().reverse().map(p => ({ x: p.x, y: p.y }));
      for (let i = 1; i < out.length; i++) {
        const control = seg[seg.length - i];
        if (control && control.c) {
          out[i].c = true;
          out[i].c1x = control.c2x; out[i].c1y = control.c2y;
          out[i].c2x = control.c1x; out[i].c2y = control.c1y;
        } else if (control && control.q) {
          out[i].q = true; out[i].qx = control.qx; out[i].qy = control.qy;
        }
      }
      return out;
    };
    Object.keys(fillSegs).forEach(fId => {
      const fDef = fills[fId];
      if (!fDef || fDef === "rgba(0,0,0,0)") return;
      const segs = fillSegs[fId];
      const used = new Uint8Array(segs.length);
      const path = new Path2D();
      for (let s = 0; s < segs.length; s++) {
        if (used[s]) continue;
        used[s] = 1;
        let chain = segs[s].slice(), moved = true;
        while (moved) {
          moved = false;
          const tail = chain[chain.length - 1];
          for (let j = 0; j < segs.length; j++) {
            if (used[j]) continue;
            const candidate = segs[j];
            const head = chain[0];
            if (samePoint(candidate[0], tail)) {
              used[j] = 1;
              chain.push(...candidate.slice(1));
              moved = true;
              break;
            }
            if (samePoint(candidate[candidate.length - 1], tail)) {
              used[j] = 1;
              chain.push(...reversed(candidate).slice(1));
              moved = true;
              break;
            }
            if (samePoint(candidate[candidate.length - 1], head)) {
              used[j] = 1;
              chain = candidate.slice(0, -1).concat(chain);
              moved = true;
              break;
            }
            if (samePoint(candidate[0], head)) {
              used[j] = 1;
              chain = reversed(candidate).slice(0, -1).concat(chain);
              moved = true;
              break;
            }
          }
        }
        path.moveTo(chain[0].x, chain[0].y);
        for (let k = 1; k < chain.length; k++) {
          const pt = chain[k];
          if (pt.c) path.bezierCurveTo(pt.c1x, pt.c1y, pt.c2x, pt.c2y, pt.x, pt.y);
          else if (pt.q) path.quadraticCurveTo(pt.qx, pt.qy, pt.x, pt.y);
          else path.lineTo(pt.x, pt.y);
        }
        path.closePath();
      }
      ops.push({ path, fill: fDef, stroke: null, m: parentMat });
    });
    strokePaths.forEach(sp => ops.push({ path: sp.path, fill: null, stroke: sp.stroke, m: sp.m }));
  },

  walkElements: function (containerEl, fills, strokes, curMat, ops, insts) {
    if (!containerEl) return;
    Array.from(containerEl.children).forEach(ch => {
      const tag = ch.tagName;
      if (tag === "DOMGroup") {
        const members = ch.querySelector(":scope > members") || ch;
        this.walkElements(members, fills, strokes, curMat, ops, insts);
      } else if (tag === "DOMShape") {
        const sMat = this.mulMat(curMat, this.readElMat(ch));
        const localFills = { ...fills };
        const localStrokes = { ...strokes };
        ch.querySelectorAll("FillStyle").forEach(fs => { localFills[fs.getAttribute("index")] = this.parseFillDef(fs); });
        ch.querySelectorAll("StrokeStyle").forEach(ss => {
          const sc = ss.querySelector("SolidColor");
          localStrokes[ss.getAttribute("index")] = { color: sc ? (sc.getAttribute("color") || "#0f172a") : "#0f172a", w: Math.max(0.1, this.parseTwip(ss.getAttribute("weight") || "30")), cap: ss.getAttribute("caps") || "round", join: ss.getAttribute("joints") || "round" };
        });
        this.compileShapeEl(ch, localFills, localStrokes, sMat, ops);
      } else if (tag === "DOMSymbolInstance" || tag === "DOMBitmapInstance") {
        const ref = ch.getAttribute("libraryItemName") || "";
        if (!ref) return;
        const colEl = ch.querySelector(":scope > color > Color");
        let alpha = 1;
        if (colEl && colEl.getAttribute("alphaMultiplier") !== null) {
          alpha = +colEl.getAttribute("alphaMultiplier");
          if (alpha <= 0.02) return;
        }
        const iMat = this.mulMat(curMat, this.readElMat(ch));
        insts.push({
          isBmp: tag === "DOMBitmapInstance",
          ref: ref.replace(/\\/g, "/"),
          m: iMat,
          alpha,
          shadow: this.readShadow(ch),
          firstF: Math.max(0, +(ch.getAttribute("firstFrame") || 0)),
          loop: ch.getAttribute("loop") || "loop"
        });
      } else if (ch.children && ch.children.length) {
        // Animate may wrap drawable elements in extra member/container nodes.
        this.walkElements(ch, fills, strokes, curMat, ops, insts);
      }
    });
  },

  parseTimelineXml: function (xmlStr) {
    const doc = new DOMParser().parseFromString(xmlStr, "text/xml");
    const docEl = doc.querySelector("DOMDocument");
    const stageW = docEl ? +(docEl.getAttribute("width") || 1280) : 1280;
    const stageH = docEl ? +(docEl.getAttribute("height") || 720) : 720;

    const fills = {};
    doc.querySelectorAll("FillStyle").forEach(fs => {
      fills[fs.getAttribute("index")] = this.parseFillDef(fs);
    });
    const strokes = {};
    doc.querySelectorAll("StrokeStyle").forEach(ss => {
      const sc = ss.querySelector("SolidColor");
      strokes[ss.getAttribute("index")] = {
        color: sc ? (sc.getAttribute("color") || "#0f172a") : "#0f172a",
        w: Math.max(0.1, this.parseTwip(ss.getAttribute("weight") || "30")), cap: ss.getAttribute("caps") || "round", join: ss.getAttribute("joints") || "round"
      };
    });

    const layers = new Array();
    let maxF = 1;
    const allDomLayers = Array.from(doc.querySelectorAll("DOMTimeline > layers > DOMLayer"));

    for (let li = allDomLayers.length - 1; li >= 0; li--) {
      const layerEl = allDomLayers[li];
      if (layerEl.getAttribute("visible") === "false") continue;
      const lt = (layerEl.getAttribute("layerType") || "").toLowerCase();
      if (lt === "guide" || lt === "motionguide" || lt === "folder") continue;

      const frames = Array.from(layerEl.querySelectorAll(":scope > frames > DOMFrame"));
      const fList = new Array();

      frames.forEach((fr, fi) => {
        const s = +(fr.getAttribute("index") || 0);
        const d = +(fr.getAttribute("duration") || 1);
        if (s + d > maxF) maxF = s + d;
        const tween = (fr.getAttribute("tweenType") || "").toLowerCase() === "motion";
        const ops = new Array();
        const insts = new Array();
        this.walkElements(fr.querySelector(":scope > elements"), fills, strokes, null, ops, insts);

        let nextInsts = null;
        if (tween && frames[fi + 1]) {
          const nOps = new Array();
          const nInsts = new Array();
          this.walkElements(frames[fi + 1].querySelector(":scope > elements"), fills, strokes, null, nOps, nInsts);
          nextInsts = nInsts;
        }
        fList.push({ s, d, tween, node: { ops, insts, nextInsts } });
      });
      if (fList.length) layers.push({ frames: fList, layerIndex: li, layerType: lt, parentLayerIndex: layerEl.hasAttribute("parentLayerIndex") ? +layerEl.getAttribute("parentLayerIndex") : null });
    }
    return { layers, maxF, stageW, stageH };
  }
};
