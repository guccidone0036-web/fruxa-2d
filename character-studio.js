/* Fruxa 2D — isolated Character Builder & Animator */
(function () {
  const PARTS = ["head","body","armL","armR","legL","legR"];
  const STORE = "fruxa_character_studio_v1";
  const state = { parts:{}, characters:[], selected:null, actions:new Set(["idle"]), previewFrame:0, timer:null };
  const $ = id => document.getElementById(id);
  const esc = s => String(s || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function load() { try { state.characters = JSON.parse(localStorage.getItem(STORE) || "[]"); } catch (_) { state.characters=[]; } }
  function persist() { try { localStorage.setItem(STORE, JSON.stringify(state.characters)); } catch (_) { alert("Storage full. Character save nahi ho paya."); } }
  function actionName() {
    const a = state.actions;
    if (a.has("walk") && a.has("talk")) return "walk_talk";
    if (a.has("sitting")) return "sitting";
    if (a.has("walk")) return "walk";
    if (a.has("talk")) return "talk";
    return "idle";
  }
  function open() { $("characterStudioModal").style.display="grid"; render(); preview(); }
  function close() { $("characterStudioModal").style.display="none"; }
  function upload(part, input) {
    const f=input.files && input.files[0]; if(!f) return;
    const reader=new FileReader();
    reader.onload=()=>{ state.parts[part]=reader.result; const l=$("cs_"+part); if(l) l.textContent="✓ "+part; preview(); };
    reader.readAsDataURL(f);
  }
  function imgFrom(src) { return new Promise(resolve=>{ if(!src) return resolve(null); const im=new Image(); im.onload=()=>resolve(im); im.onerror=()=>resolve(null); im.src=src; }); }
  async function makeRig(ch) {
    const parts={};
    for(const p of PARTS) parts[p]=await imgFrom(ch.parts[p]);
    return {parts};
  }
  function draw(rig, action, frame) {
    const c=$("characterStudioPreview"); if(!c) return;
    const x=c.getContext("2d"); x.clearRect(0,0,c.width,c.height);
    x.fillStyle="#0b1224"; x.fillRect(0,0,c.width,c.height);
    if(window.FRUXA_RIG) FRUXA_RIG.drawRig(x,rig,action,frame,180,190,1.35,0,1);
    else { x.fillStyle="#fff"; x.fillText("Rig module loading…",20,25); }
  }
  async function preview() {
    const ch=state.characters.find(v=>v.id===state.selected);
    const source=ch ? ch.parts : state.parts;
    const rig=await makeRig({parts:source});
    draw(rig,actionName(),state.previewFrame++);
  }
  function render() {
    const list=$("cs_characterList");
    list.innerHTML=state.characters.length ? state.characters.map(ch=>'<button class="btn '+(ch.id===state.selected?'btn-grn':'')+'" style="width:100%;margin:3px 0;text-align:left" onclick="FRUXA_CHARACTER_STUDIO.select(\''+ch.id+'\')">'+esc(ch.name)+'</button>').join("") : '<small style="color:#94a3b8">Abhi saved character nahi hai.</small>';
    PARTS.forEach(p=>{ const l=$("cs_"+p); if(l) l.textContent=state.parts[p]?"✓ "+p:p; });
    ["idle","walk","talk","sitting"].forEach(a=>{const el=$("cs_act_"+a); if(el) el.checked=state.actions.has(a);});
  }
  function save() {
    const name=($("cs_name").value||"My Character").trim();
    if(!PARTS.some(p=>state.parts[p])) return alert("Pehle character ke body parts upload karein.");
    const ch={id:"cs_"+Date.now(),name,parts:{...state.parts}};
    state.characters.push(ch); state.selected=ch.id; persist(); render(); preview();
  }
  function select(id) { state.selected=id; const ch=state.characters.find(v=>v.id===id); if(ch) state.parts={...ch.parts}; render(); preview(); }
  function setAction(a,on) { if(on) state.actions.add(a); else state.actions.delete(a); if(!state.actions.size) state.actions.add("idle"); if(a!=="idle" && on) state.actions.delete("idle"); render(); preview(); }
  async function addToLayer() {
    const ch=state.characters.find(v=>v.id===state.selected) || {id:"temp_"+Date.now(),name:($("cs_name").value||"Character"),parts:{...state.parts}};
    if(!PARTS.some(p=>ch.parts[p])) return alert("Pehle character ke parts upload/save karein.");
    const rig=await makeRig(ch);
    const n=window.FRUXA_NLE;
    if(!n || !Array.isArray(n.tracks)) return alert("Fruxa timeline abhi ready nahi hai.");
    n.tracks.push({id:"cs_layer_"+Date.now(),type:"char",label:"🧍 "+ch.name,item:{name:ch.name,rig,action:actionName(),frames:240},start:+(n.curSec||0).toFixed(1),dur:10,x:960,y:540,scale:1,rot:0,flipX:1,chroma:"none",blend:"source-over",animIn:"none",animLoop:"none",animOut:"none",cropMask:"none",cropW:1,cropH:1,speed:1,pingPong:false,fxBright:100,fxCont:100,fxSat:100,fxBlur:0,opacity:1,keyframes:{}});
    n.selIdx=n.tracks.length-1; n.syncTimelineEnd(); n.queueSave(); n.renderTracks(); n.requestDraw(); close();
  }
  function init() {
    load();
    if(!$("characterStudioModal")) return;
    if(!state.timer) state.timer=setInterval(()=>{if($("characterStudioModal").style.display==="grid") preview();},120);
  }
  window.FRUXA_CHARACTER_STUDIO={open,close,upload,save,select,setAction,addToLayer};
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",init); else init();
})();