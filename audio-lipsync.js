window.FRUXA_2D_AUDIO = {
  items: [],
  activeIdx: -1,
  au: null,
  loadFiles: async function (inp) {
    const files = Array.from(inp.files || []);
    if (!files.length) return;
    const st = document.getElementById("audioStat");
    if (st) st.textContent = "⏳ Loading audio...";
    for (const f of files) {
      if (/\.zip$/i.test(f.name)) {
        const JSZip = await FRUXA_FLA.ensureZip();
        const zip = await JSZip.loadAsync(await f.arrayBuffer(), { checkCRC32: false });
        for (const p of Object.keys(zip.files)) {
          if (/\.(mp3|wav|ogg|m4a)$/i.test(p) && !zip.files[p].dir) {
            const blob = await zip.files[p].async("blob");
            this.items.push({ name: p.split("/").pop(), url: URL.createObjectURL(blob) });
          }
        }
      } else {
        this.items.push({ name: f.name, url: URL.createObjectURL(f) });
      }
    }
    if (this.items.length && this.activeIdx < 0) this.select(this.items.length - 1);
    this.renderList();
  },
  select: function (idx) {
    this.activeIdx = idx;
    const it = this.items[idx];
    if (!it) return;
    if (this.au) this.au.pause();
    this.au = new Audio(it.url);
    this.au.onloadedmetadata = () => {
      if (this.au.duration && isFinite(this.au.duration)) {
        FRUXA_NLE.totalSec = Math.max(FRUXA_NLE.totalSec, Math.ceil(this.au.duration));
      }
      FRUXA_NLE.renderTracks();
    };
    const st = document.getElementById("audioStat");
    if (st) st.textContent = "🎵 Active: " + it.name;
    this.renderList();
    FRUXA_NLE.renderTracks();
  },
  renderList: function () {
    const box = document.getElementById("audioLibList");
    if (!box) return;
    box.innerHTML = this.items.map((it, i) => `
      <div onclick="FRUXA_2D_AUDIO.select(${i})" style="padding:6px 9px;border-radius:9px;margin-bottom:4px;cursor:pointer;display:flex;justify-content:space-between;align-items:center;background:${i===this.activeIdx?'#3b1578':'#0f172a'};border:1px solid ${i===this.activeIdx?'#c084fc':'#334155'}">
        <span style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">🎙️ ${it.name}</span>
        <span style="font-size:10px;color:#34d399;font-weight:700">${i===this.activeIdx?'On Track':'Use'}</span>
      </div>`).join("");
  }
};
