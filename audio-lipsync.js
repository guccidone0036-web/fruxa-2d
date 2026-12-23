window.FRUXA_2D_AUDIO = {
  tracks: [],
  selSet: new Set(),
  au: null,
  vol: 1.0,
  pitch: 1.0,
  loadFiles: async function (inp) {
    const files = Array.from(inp.files || []);
    if (!files.length) return;
    const st = document.getElementById("audioStat");
    const firstNewTrack = this.tracks.length;
    for (const f of files) {
      const fileDataUrl = await new Promise(resolve => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || "")); reader.onerror = () => resolve(""); reader.readAsDataURL(f); });
      if (/\.zip$/i.test(f.name) && window.FRUXA_FLA) {
        const JSZip = await FRUXA_FLA.loadJSZip();
        const zip = await JSZip.loadAsync(f);
        for (const p of Object.keys(zip.files)) {
          if (!zip.files[p].dir && /\.(mp3|wav|ogg|m4a)$/i.test(p)) {
            const blob = await zip.files[p].async("blob");
            const dataUrl = await new Promise(resolve => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || "")); reader.onerror = () => resolve(""); reader.readAsDataURL(blob); });
            this.tracks.push({ name: p.split("/").pop(), url: URL.createObjectURL(blob), blob, dataUrl });
          }
        }
      } else {
        this.tracks.push({ name: f.name, url: URL.createObjectURL(f), blob: f, dataUrl: fileDataUrl });
      }
    }
    inp.value = "";
    if (st) st.textContent = `✅ ${this.tracks.length} Audio tracks ready!`;
    if (this.tracks.length > firstNewTrack) this.useTrack(firstNewTrack);
  },
  useTrack: function (idx) {
    const tr = this.tracks[idx];
    if (!tr) return;
    if (this.au) { try { this.au.pause(); } catch (e) {} }
    this.au = new Audio(tr.url);
    this.au.volume = this.vol;
    this.au.playbackRate = this.pitch;
    this.au.preservesPitch = false;
    this.au.onloadedmetadata = () => {
      if (window.FRUXA_NLE) {
        FRUXA_NLE.syncTimelineEnd();
        FRUXA_NLE.renderTracks();
      }
    };
    const st = document.getElementById("audioStat");
    if (st) st.textContent = `🎵 Active: ${tr.name}`;
    if (window.FRUXA_NLE) FRUXA_NLE.renderTracks();
  },
  toggleTimelineSelect: function () {
    this._timelineSelected = !this._timelineSelected;
    if (window.FRUXA_NLE) {
      if (this._timelineSelected) {
        FRUXA_NLE.selIdx = -1;
        FRUXA_NLE.closeAllPanels();
        const ctx = document.getElementById("selCtxBar");
        if (ctx) ctx.style.display = "none";
        const idle = document.getElementById("idleCamRow");
        if (idle) idle.style.display = "flex";
      }
      FRUXA_NLE.renderTracks();
    }
  },
  setVol: function (v) {
    this.vol = +v;
    if (this.au) this.au.volume = this.vol;
    const l = document.getElementById("auVolLbl");
    if (l) l.textContent = Math.round(this.vol * 100) + "%";
  },
  setPitch: function (p) {
    this.pitch = +p;
    if (this.au) {
      this.au.playbackRate = this.pitch;
      this.au.preservesPitch = false;
    }
    const l = document.getElementById("auPitchLbl");
    if (l) l.textContent = this.pitch.toFixed(2) + "x";
  },
  toggleSel: function (i) {
    if (this.selSet.has(i)) this.selSet.delete(i);
    else this.selSet.add(i);
    this.renderList();
  },
  delSelected: function () {
    if (!this.selSet.size) return;
    this.tracks = this.tracks.filter((_, i) => !this.selSet.has(i));
    this.selSet.clear();
    this.renderList();
  },
  clearAll: function () {
    this.tracks = [];
    this.selSet.clear();
    if (this.au) { try { this.au.pause(); } catch (e) {} this.au = null; }
    this.renderList();
    if (window.FRUXA_NLE) { FRUXA_NLE.syncTimelineEnd(); FRUXA_NLE.renderTracks(); }
  },
  delOne: function (i) {
    this.tracks.splice(i, 1);
    this.selSet.clear();
    this.renderList();
  },
  renderList: function () {
    const box = document.getElementById("audioLibList");
    if (!box) return;
    let topCtrl = `
      <div style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:6px 8px;margin-bottom:6px;font-size:10px">
        <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
          <span style="color:#c084fc;width:54px">🔊 Vol:</span>
          <input type="range" min="0" max="1" step="0.05" value="${this.vol}" oninput="FRUXA_2D_AUDIO.setVol(this.value)" style="flex:1">
          <span id="auVolLbl" style="width:32px;text-align:right">${Math.round(this.vol*100)}%</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <span style="color:#38bdf8;width:54px">🎙️ Pitch:</span>
          <input type="range" min="0.6" max="1.5" step="0.05" value="${this.pitch}" oninput="FRUXA_2D_AUDIO.setPitch(this.value)" style="flex:1">
          <span id="auPitchLbl" style="width:32px;text-align:right">${this.pitch.toFixed(2)}x</span>
        </div>
      </div>`;
    let delBar = this.tracks.length ? `
      <div style="display:flex;gap:5px;margin-bottom:5px;justify-content:flex-end">
        ${this.selSet.size ? `<button class="btn btn-red" onclick="FRUXA_2D_AUDIO.delSelected()">🗑️ Delete (${this.selSet.size})</button>` : ""}
        <button class="btn btn-red" onclick="FRUXA_2D_AUDIO.clearAll()">🧹 Clear All</button>
      </div>` : "";
    box.innerHTML = topCtrl + delBar + this.tracks.map((t, i) => `
      <div style="background:${this.selSet.has(i)?'#1e1b4b':'#0f172a'};border:1px solid ${this.selSet.has(i)?'#fde047':'#334155'};border-radius:9px;padding:5px 8px;display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:5px">
        <input type="checkbox" ${this.selSet.has(i)?"checked":""} onchange="FRUXA_2D_AUDIO.toggleSel(${i})" style="accent-color:#fde047">
        <span style="font-size:11px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🎵 ${t.name}</span>
        <button class="btn btn-grn" onclick="FRUXA_2D_AUDIO.useTrack(${i})">+ Timeline</button>
        <button class="btn btn-red" onclick="FRUXA_2D_AUDIO.delOne(${i})">🗑️</button>
      </div>`).join("");
  }
};
