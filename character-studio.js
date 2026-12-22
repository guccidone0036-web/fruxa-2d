/* Fruxa 2D — isolated Character Builder & Animator. Only this module is extended. */
(function () {
  const PARTS = [
    ["head","Head"],["body","Body"],
    ["eyeL","Both Eyes"],["mouth","Mouth"],["browL","Both Eyebrows"],
    ["upperArmL","Left Upper Arm"],["upperArmR","Right Upper Arm"],["lowerArmL","Left Forearm"],["lowerArmR","Right Forearm"],["palmL","Left Palm"],["palmR","Right Palm"],
    ["upperLegL","Left Upper Leg"],["upperLegR","Right Upper Leg"],["lowerLegL","Left Lower Leg"],["lowerLegR","Right Lower Leg"],["footL","Left Foot"],["footR","Right Foot"]
  ];
  const STORE = "fruxa_character_studio_v1";
  const state = { activePanel:"parts", parts:{}, transforms:{}, characters:[], selected:null, selectedPart:"head", partOrder:["upperLegL","upperLegR","lowerLegL","lowerLegR","footL","footR","body","upperArmL","upperArmR","lowerArmL","lowerArmR","palmL","palmR","head","eyeL","browL","mouth"], actions:new Set(["idle"]), previewFrame:0, previewZoom:1, timer:null, manual:{}, bones:{upperArmL:0,lowerArmL:0,upperArmR:0,lowerArmR:0,upperLegL:0,lowerLegL:0,upperLegR:0,lowerLegR:0,head:0}, activePreset:{}, undoStack:[], redoStack:[], history:[], imageCache:new Map() };
  const $ = id => document.getElementById(id);
  const esc = s => String(s || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const defaults = () => Object.fromEntries(PARTS.map(([k])=>[k,{x:0,y:0,sx:1,sy:1,rot:0}]));
  function load(){try{state.characters=JSON.parse(localStorage.getItem(STORE)||"[]");}catch(_){state.characters=[];}try{state.history=JSON.parse(localStorage.getItem(STORE+"_history")||"[]");}catch(_){state.history=[];}}
  function persist(){try{localStorage.setItem(STORE,JSON.stringify(state.characters));localStorage.setItem(STORE+"_history",JSON.stringify(state.history));}catch(_){alert("Storage full. Character save nahi ho paya.");}}
function snapshot(){return {parts:{...state.parts},transforms:JSON.parse(JSON.stringify(state.transforms)),order:[...state.partOrder],selectedPart:state.selectedPart};}
function checkpoint(){state.undoStack.push(snapshot());if(state.undoStack.length>60)state.undoStack.shift();state.redoStack=[];}
function restore(s){state.parts={...s.parts};state.transforms=JSON.parse(JSON.stringify(s.transforms));state.partOrder=[...s.order];state.selectedPart=s.selectedPart;renderParts();preview();}
function undo(){if(!state.undoStack.length)return;state.redoStack.push(snapshot());restore(state.undoStack.pop());}
function redo(){if(!state.redoStack.length)return;state.undoStack.push(snapshot());restore(state.redoStack.pop());}
function deletePart(){const p=state.selectedPart;if(!p||!state.parts[p])return;checkpoint();delete state.parts[p];renderParts();preview();}
function finishTransform(){state._transformCheckpoint=false;}
function loadHistory(i){const ch=state.history[i];if(!ch)return;state.parts={...ch.parts};state.transforms=JSON.parse(JSON.stringify(ch.transforms||defaults()));state.partOrder=[...ch.order];state.selectedPart="head";state.selected=null;state.mode="Idle";state.actions=new Set(["idle"]);state.activePreset={};state.manual={};state.activePanel="parts";render();preview();}
  function open(){const m=$("characterStudioModal");if(!m)return;m.style.display="grid";render();preview();}
  function close(){$("characterStudioModal").style.display="none";}
  function upload(part,input){
    const f=input.files&&input.files[0];if(!f)return;
    if(!f.type.startsWith("image/"))return alert("Image file upload karein.");
    const reader=new FileReader();reader.onload=()=>{checkpoint();state.parts[part]=reader.result;if(part==="eyeL")delete state.parts.eyeR;if(part==="browL")delete state.parts.browR;renderParts();preview();};reader.readAsDataURL(f);
  }
  function selectPart(part){state.selectedPart=(part==="eyeR"?"eyeL":part==="browR"?"browL":part);renderParts();preview();}
  function setTransform(key,val){if(!state.selectedPart)return;const p=state.selectedPart;if(!state._transformCheckpoint){checkpoint();state._transformCheckpoint=true;}state.transforms[p]=state.transforms[p]||{x:0,y:0,sx:1,sy:1,rot:0};state.transforms[p][key]=+val;const out=$("cs_val_"+key);if(out)out.textContent=(key==="sx"||key==="sy"?Number(val).toFixed(2)+"x":key==="rot"?val+"°":val+"px");preview();}
  function renderParts(){
    const host=$("cs_partsPlus");if(!host)return;
    const categories=[["head","Head",["head"]],["eyes","Eyes",["eyeL","mouth","browL"]],["arms","Hand / Arm",["upperArmL","upperArmR","lowerArmL","lowerArmR","palmL","palmR"]],["legs","Legs",["upperLegL","upperLegR","lowerLegL","lowerLegR","footL","footR"]],["empty","",[]]];
    if(!categories.some(v=>v[0]===state.partCategory))state.partCategory="head";
    const tile=(k,label)=>'<div style="min-height:62px;display:flex;flex-direction:column;gap:6px;padding:8px;border:1px solid '+(state.parts[k]?"#10b981":"#475569")+';border-radius:9px;background:#111c32"><div style="font-size:11px;font-weight:700;color:#e2e8f0">'+(state.parts[k]?"✓ ":"")+label+'</div><label class="btn" style="font-size:10px;min-height:30px;justify-content:center;cursor:pointer">＋ Upload Image<input type="file" accept="image/png,image/jpeg,image/webp" hidden onchange="FRUXA_CHARACTER_STUDIO.upload(&quot;'+k+'&quot;,this)"></label></div>';
    const dockClasses=["nc-up","nc-mus","nc-vid","nc-img","nc-fla"];const categoryThumbs=[["head"],["eyeL","mouth","browL"],["upperArmL","upperArmR","lowerArmL","lowerArmR","palmL","palmR"],["upperLegL","upperLegR","lowerLegL","lowerLegR","footL","footR"],[]];const dockIcons=["👤","👀","💪","🦵","＋"];const tabs='<div class="neon-dock" style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;padding:5px 0 8px;background:transparent;border:0;margin:6px 0 9px">'+categories.map(([id,label],i)=>{const thumb=categoryThumbs[i].map(k=>state.parts[k]).find(Boolean);const visual=thumb?'<img src="'+thumb+'" alt="" style="width:34px;height:34px;object-fit:contain;border-radius:5px">':'<span style="font-size:23px;line-height:1.2">'+dockIcons[i]+'</span>';return '<button type="button" class="ncard '+dockClasses[i]+' '+(state.partCategory===id?"act":"")+'" aria-pressed="'+(state.partCategory===id?"true":"false")+'" style="min-height:66px;padding:5px 2px;font-size:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px">'+visual+'<span>'+(label||"Empty")+'</span></button>';}).join("")+'</div>'
    const current=categories.find(v=>v[0]===state.partCategory);
    host.innerHTML=tabs+(current[2].length?'<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px">'+current[2].map(k=>tile(k,(PARTS.find(p=>p[0]===k)||[k,k])[1])).join("")+'</div>':'<div style="min-height:55px;border:1px dashed #475569;border-radius:8px;display:grid;place-items:center;color:#64748b;font-size:11px">Empty</div>');
    const selected=state.selectedPart,t=selected?(state.transforms[selected]||{x:0,y:0,sx:1,sy:1,rot:0}):null;
    const panel=$("cs_transformPlus");if(!panel)return;
    if(!selected){panel.innerHTML='<small style="color:#94a3b8">Preview par kisi body part ko touch karke select karein.</small>';return;}
    const label=selected==="eyeL"?"Both Eyes":(PARTS.find(p=>p[0]===selected)||[selected,selected])[1];
    panel.innerHTML='<b style="display:block;font-size:12px;margin-bottom:5px">Position & Transform — '+esc(label)+'</b><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px">'+[["x","Left / Right",-180,180],["y","Up / Down",-180,180],["rot","Rotate",-180,180]].map(([k,l,min,max])=>'<label style="display:block;font-size:10px;margin:2px 0">'+l+' <span id="cs_val_'+k+'">'+(k==="rot"?t[k]+"°":t[k]+"px")+'</span><input type="range" min="'+min+'" max="'+max+'" step="1" value="'+t[k]+'" style="display:block;width:100%;margin:3px 0" oninput="FRUXA_CHARACTER_STUDIO.setTransform(\''+k+'\',this.value)"></label>').join("")+'</div><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:5px 0"><button class="btn nc-up" style="padding:6px 2px;font-size:10px" onclick="FRUXA_CHARACTER_STUDIO.zoom(-1)">－ Zoom Out</button><button class="btn nc-mus" style="padding:6px 2px;font-size:10px" onclick="FRUXA_CHARACTER_STUDIO.zoom(1)">＋ Zoom In</button><button class="btn nc-vid" style="padding:6px 2px;font-size:10px" onclick="FRUXA_CHARACTER_STUDIO.resetPart()">↺ Reset</button></div><label style="display:block;font-size:10px;margin:5px 0">Scale <span id="cs_val_scale">'+t.sx.toFixed(2)+'x</span><input type="range" min="0.2" max="3" step="0.05" value="'+t.sx+'" style="width:100%;margin:3px 0" oninput="FRUXA_CHARACTER_STUDIO.setScale(this.value)"></label><div style="font-size:10px;color:#94a3b8;margin:5px 0 3px">Layer Order</div><div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px"><button class="btn nc-up" style="padding:6px 1px;font-size:9px" onclick="FRUXA_CHARACTER_STUDIO.movePart(1)">Forward ▲</button><button class="btn nc-mus" style="padding:6px 1px;font-size:9px" onclick="FRUXA_CHARACTER_STUDIO.movePart(-1)">Back ▼</button><button class="btn nc-vid" style="padding:6px 1px;font-size:9px" onclick="FRUXA_CHARACTER_STUDIO.movePart(&quot;front&quot;)">Front ⬆</button><button class="btn nc-img" style="padding:6px 1px;font-size:9px" onclick="FRUXA_CHARACTER_STUDIO.movePart(&quot;back&quot;)">Behind ⬇</button></div><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-top:6px"><button class="btn nc-fla" style="padding:6px 1px;font-size:10px" onclick="FRUXA_CHARACTER_STUDIO.deletePart()">🗑 Delete</button><button class="btn nc-up" style="padding:6px 1px;font-size:10px" onclick="FRUXA_CHARACTER_STUDIO.undo()">↶ Undo</button><button class="btn nc-mus" style="padding:6px 1px;font-size:10px" onclick="FRUXA_CHARACTER_STUDIO.redo()">↷ Redo</button></div>';
  }

  function renderRigging(){
    const host=$("cs_rigControls");if(!host)return;
    const groups=[["Arms",["upperArmL","lowerArmL","upperArmR","lowerArmR"]],["Legs",["upperLegL","lowerLegL","upperLegR","lowerLegR"]],["Head",["head"]]];
    const names={upperArmL:"Left shoulder",lowerArmL:"Left elbow",upperArmR:"Right shoulder",lowerArmR:"Right elbow",upperLegL:"Left hip",lowerLegL:"Left knee",upperLegR:"Right hip",lowerLegR:"Right knee",head:"Neck"};
    host.innerHTML=groups.map(([group,keys])=>'<div style="padding:7px;margin:6px 0;border:1px solid #334155;border-radius:8px"><b>'+group+'</b>'+keys.map(k=>'<label style="display:block;font-size:11px;margin:8px 0">'+names[k]+' <span id="cs_boneval_'+k+'">'+(state.bones[k]||0)+'°</span><input type="range" min="-120" max="120" value="'+(state.bones[k]||0)+'" style="width:100%" oninput="FRUXA_CHARACTER_STUDIO.setBoneAngle(\''+k+'\',this.value)"></label>').join('')+'</div>').join('');
  }
  function setBoneAngle(key,value){state.bones[key]=Math.max(-120,Math.min(120,+value||0));const el=$("cs_boneval_"+key);if(el)el.textContent=state.bones[key]+"°";preview();}

  function zoom(direction){state.previewZoom=Math.max(0.5,Math.min(2.5,Math.round(((state.previewZoom||1)+direction*0.1)*100)/100));preview();}
  function setScale(value){if(!state.selectedPart)return;const p=state.selectedPart;const t=state.transforms[p]||{x:0,y:0,sx:1,sy:1,rot:0};const next=Math.max(0.2,Math.min(3,+value));t.sx=next;t.sy=next;state.transforms[p]=t;const out=$("cs_val_scale");if(out)out.textContent=next.toFixed(2)+"x";preview();}
  function setPartCategory(name){state.partCategory=name;renderParts();}
  function movePart(direction){const order=state.partOrder.filter(k=>k!=="eyeR"&&k!=="browR");const i=order.indexOf(state.selectedPart);if(i<0)return;checkpoint();const [part]=order.splice(i,1);if(direction==="front")order.push(part);else if(direction==="back")order.unshift(part);else{const j=Math.max(0,Math.min(order.length,i+(direction>0?1:-1)));order.splice(j,0,part);}state.partOrder=order;renderParts();preview();}
  function resetPart(){if(!state.selectedPart)return;state.transforms[state.selectedPart]={x:0,y:0,sx:1,sy:1,rot:0};renderParts();preview();}
  function ensureUI(){
    const modal=$("characterStudioModal"),grid=modal&&modal.querySelector(".md > div:nth-child(2)");if(!grid||$("cs_partsPlus"))return;
    const left=grid.firstElementChild;
    const box=document.createElement("div");box.innerHTML='<div style="margin-top:12px"><h4 style="margin:6px 0;color:#7dd3fc">Detailed Parts Builder</h4><div id="cs_partsPlus"></div><div id="cs_transformPlus" style="padding:9px;border:1px solid #38bdf8;border-radius:9px;margin-top:8px"></div></div>';
    left.appendChild(box);
    grid.style.display="flex";
    grid.style.flexDirection="column";
    grid.style.alignItems="stretch";
    grid.style.gap="12px";
    grid.style.overflow="visible";
    const right=grid.lastElementChild;
    const canvas=$("characterStudioPreview");
    const addButton=right&&right.querySelector('button[onclick*="addToLayer"]');
    const stage=document.createElement("div");
    stage.id="cs_centerStage";
    stage.style.cssText="width:100%;display:flex;flex-direction:column;align-items:center;gap:12px";
    if(canvas){
      const sticky=document.createElement("div");
      sticky.id="cs_stickyPreview";
      sticky.style.cssText="position:sticky;top:8px;z-index:50;align-self:center;width:min(100%,760px);margin:0 auto;display:flex;flex-direction:column;align-items:center;background:#0b1224;padding:10px;border:1px solid #334155;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.35)";
      sticky.appendChild(canvas);
      canvas.style.display="block";
      canvas.style.width="100%";
      canvas.style.maxHeight="min(28vh,250px)";
      canvas.style.maxWidth="520px";
      canvas.style.objectFit="contain";
      stage.appendChild(sticky);
      if(!canvas.dataset.csSelectBound){
        canvas.dataset.csSelectBound="1";
        canvas.addEventListener("click",function(event){
          if(state.activePanel!=="parts")return;
          const rect=canvas.getBoundingClientRect();
          if(!rect.width||!rect.height)return;
          const px=(event.clientX-rect.left)*canvas.width/rect.width;
          const py=(event.clientY-rect.top)*canvas.height/rect.height;
          const coords={body:[180,175,92,112],head:[180,85,90,90],eyeL:[180,82,76,24],eyeR:[180,82,76,24],mouth:[180,119,22,12],browL:[180,65,80,16],browR:[180,65,80,16],upperArmL:[119,166,28,65],upperArmR:[241,166,28,65],lowerArmL:[112,225,24,58],lowerArmR:[248,225,24,58],palmL:[110,280,30,28],palmR:[250,280,30,28],upperLegL:[158,286,34,62],upperLegR:[202,286,34,62],lowerLegL:[158,342,30,62],lowerLegR:[202,342,30,62],footL:[150,393,48,22],footR:[202,393,48,22]};
          for(let i=state.partOrder.length-1;i>=0;i--){
            const key=state.partOrder[i];if(!state.parts[key]&&!(key==="eyeR"&&state.parts.eyeL))continue;
            const b=coords[key];if(!b)continue;
            const tr=state.transforms[key]||{x:0,y:0,sx:1,sy:1,rot:0};
            const cx=b[0]+(tr.x||0),cy=b[1]+(tr.y||0);
            const dx=px-cx,dy=py-cy,angle=-(tr.rot||0)*Math.PI/180;
            const rx=dx*Math.cos(angle)-dy*Math.sin(angle),ry=dx*Math.sin(angle)+dy*Math.cos(angle);
            if(Math.abs(rx)<=b[2]*(tr.sx||1)/2+5&&Math.abs(ry)<=b[3]*(tr.sy||1)/2+5){selectPart(key==="eyeR"?"eyeL":key);return;}
          }
        });
      }
      if(addButton)sticky.appendChild(addButton);
    }
    const bodyRow=document.createElement("section");
    bodyRow.style.cssText="width:100%;background:#0b1224;padding:10px;border:1px solid #64748b;border-radius:12px";
    bodyRow.innerHTML='<b style="display:block;margin-bottom:8px">Body Parts & Position</b>';
    const bodyBuilder=left.querySelector("#cs_partsPlus")?.parentElement?.parentElement;
    const transformPanel=$("cs_transformPlus");
    if(bodyBuilder)bodyRow.appendChild(bodyBuilder);
    if(transformPanel)bodyRow.insertBefore(transformPanel,bodyBuilder||bodyRow.firstChild);
    const animationRow=document.createElement("section");
    animationRow.style.cssText="width:100%;background:#0b1224;padding:10px;border:1px solid #64748b;border-radius:12px";
    animationRow.innerHTML='<b style="display:block;margin-bottom:8px">Animations</b><div id="cs_presetsPlus"></div>';
    const rigRow=document.createElement("section");rigRow.style.cssText="width:100%;background:#0b1224;padding:10px;border:1px solid #38bdf8;border-radius:12px";rigRow.innerHTML='<b style="display:block;color:#7dd3fc;margin-bottom:5px">Bone Rigging & Joint Controls</b><small style="color:#94a3b8">Joint angle set karein; animation ke saath movement combine hoga.</small><div id="cs_rigControls" style="margin-top:8px"></div>';    const historyRow=document.createElement("section");historyRow.style.cssText="width:100%;background:#0b1224;padding:10px;border:1px solid #64748b;border-radius:12px";historyRow.innerHTML='<b>Character History</b><div id="cs_historyList"></div>';
    const manualRow=document.createElement("section");
    manualRow.style.cssText="width:100%;background:#0b1224;padding:10px;border:1px solid #64748b;border-radius:12px";
    manualRow.innerHTML='<b style="display:block;margin-bottom:8px">Manually Animations</b><div style="display:flex;gap:5px;flex-wrap:wrap"><button class="btn" onclick="FRUXA_CHARACTER_STUDIO.manualSet(\'arms\',\'swing\')">Arm swing</button><button class="btn" onclick="FRUXA_CHARACTER_STUDIO.manualSet(\'legs\',\'step\')">Leg step</button><button class="btn" onclick="FRUXA_CHARACTER_STUDIO.manualSet(\'mouth\',\'talk\')">Mouth move</button><button class="btn" onclick="FRUXA_CHARACTER_STUDIO.manualSet(\'eyes\',\'blink\')">Blink</button><button class="btn" onclick="FRUXA_CHARACTER_STUDIO.manualSet(\'brows\',\'raise\')">Eyebrow raise</button><button class="btn btn-red" onclick="FRUXA_CHARACTER_STUDIO.manualClear()">Clear manual</button></div><small style="display:block;color:#94a3b8;margin-top:6px">Manual controls add independent part movement to preview.</small>';
    const controlsWrap=document.createElement("div");
    controlsWrap.style.cssText="width:100%;display:flex;flex-direction:column;gap:10px";
    const tabRow=document.createElement("div");
    tabRow.style.cssText="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;width:100%";
    tabRow.innerHTML='<button type="button" class="btn" data-cs-tab="parts" onclick="FRUXA_CHARACTER_STUDIO.showPanel(&quot;parts&quot;)">Parts</button><button type="button" class="btn" data-cs-tab="rigging" onclick="FRUXA_CHARACTER_STUDIO.showPanel(&quot;rigging&quot;)">Rigging</button><button type="button" class="btn" data-cs-tab="animations" onclick="FRUXA_CHARACTER_STUDIO.showPanel(&quot;animations&quot;)">Animations</button><button type="button" class="btn" data-cs-tab="manual" onclick="FRUXA_CHARACTER_STUDIO.showPanel(&quot;manual&quot;)">Manual</button><button type="button" class="btn" data-cs-tab="history" onclick="FRUXA_CHARACTER_STUDIO.showPanel(&quot;history&quot;)">History</button>';
    const panelHost=document.createElement("div");
    panelHost.id="cs_activePanel";
    panelHost.style.cssText="width:100%;min-width:0";
    [bodyRow,rigRow,animationRow,manualRow,historyRow].forEach((panel,i)=>{panel.style.cssText+=";width:100%;min-width:0;box-sizing:border-box";panel.dataset.csPanel=["parts","rigging","animations","manual","history"][i];panelHost.appendChild(panel);});
    controlsWrap.appendChild(tabRow);
    controlsWrap.appendChild(panelHost);
    stage.appendChild(controlsWrap);
    grid.insertBefore(stage,right);
    if(left)left.style.width="100%";
    if(right)right.style.display="none";
    if(left)left.style.display="none";

  }
  const categories={Legs:["step","stride","kick","bend","lift","cross","stretch","march","shuffle","bounce"],Hands:["swing","wave","reach","raise","point","clap","hold","open","close","rotate"],Mouth:["viseme-A","viseme-E","viseme-I","viseme-O","viseme-U","small-talk","wide-talk","smile-talk","frown-talk","lip-sync"],Eyes:["blink-soft","blink-fast","blink-double","wink-left","wink-right","squint","wide-open","look-left","look-right","natural-blink"],Eyebrows:["raise","lower","left-up","right-up","both-up","frown","surprised","angry","sad","expressive"]};
  const modes=["Idle","Talk","Sitting","Sitting + Talk","Walk","Talk + Walk","Normal Run","Fast Run","Jump","Kick","Carrying","Angry"];
  function renderPresets(){
    const host=$("cs_presetsPlus");if(!host)return;
    host.innerHTML='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:7px">'+modes.map(v=>'<button class="btn '+(state.mode===v?"btn-grn":"")+'" style="min-height:38px" onclick="FRUXA_CHARACTER_STUDIO.setMode(\''+v+'\')">'+v+'</button>').join("")+'</div>';
  }
  function showPanel(name){
    if(!["parts","rigging","animations","manual","history"].includes(name))return;
    state.activePanel=name;
    document.querySelectorAll("#cs_activePanel [data-cs-panel]").forEach(el=>{el.style.display=el.dataset.csPanel===name?"block":"none";});
    document.querySelectorAll("#cs_centerStage [data-cs-tab]").forEach(el=>{const active=el.dataset.csTab===name;el.classList.toggle("btn-grn",active);el.setAttribute("aria-pressed",active?"true":"false");});
  }
  function playPreset(cat,v){state.activePreset[cat]=v;renderPresets();preview();}
  function stopPreset(cat){delete state.activePreset[cat];renderPresets();preview();}
  function setMode(v){
    state.mode=v;
    state.actions.clear();
    if(/Sitting/.test(v))state.actions.add("sitting");
    else if(/Walk/.test(v)||/Run/.test(v))state.actions.add("walk");
    else if(v==="Talk")state.actions.add("talk");
    else state.actions.add("idle");
    if(/Talk/.test(v))state.actions.add("talk");
    renderPresets();preview();
  }
  function manualSet(k,v){state.manual[k]=v;preview();}
  function manualClear(){state.manual={};preview();}
  function render(){
    const list=$("cs_characterList");if(list)list.innerHTML=state.characters.length?state.characters.map(ch=>'<button class="btn '+(ch.id===state.selected?"btn-grn":"")+'" style="width:100%;margin:3px 0;text-align:left" onclick="FRUXA_CHARACTER_STUDIO.select(\''+ch.id+'\')">'+esc(ch.name)+'</button>').join(""):'<small style="color:#94a3b8">Abhi saved character nahi hai.</small>';
    ["idle","walk","talk","sitting"].forEach(a=>{const el=$("cs_act_"+a);if(el)el.checked=state.actions.has(a);});
    const hl=$("cs_historyList");if(hl)hl.innerHTML=state.history.map((ch,i)=>'<button class="btn" style="width:100%;margin:3px 0" onclick="FRUXA_CHARACTER_STUDIO.loadHistory('+i+')">🧍 '+esc(ch.name)+'</button>').join("")||'<small>History khali hai.</small>';
    renderParts();renderRigging();renderPresets();showPanel(state.activePanel||"parts");
  }
  function save(){
    const name=(($("cs_name")&&$("cs_name").value)||"My Character").trim();
    if(!PARTS.some(([p])=>state.parts[p]))return alert("Pehle character ke parts upload karein.");
    const ch={id:"cs_"+Date.now(),name,parts:{...state.parts},transforms:JSON.parse(JSON.stringify(state.transforms)),bones:{...state.bones},order:[...state.partOrder]};
    state.characters.push(ch);state.selected=ch.id;persist();render();preview();
  }
  function select(id){const ch=state.characters.find(v=>v.id===id);if(!ch)return;state.selected=id;state.parts={...ch.parts};state.transforms=ch.transforms||defaults();state.bones={...(ch.bones||state.bones)};state.partOrder=ch.order||[...state.partOrder];state.selectedPart="head";render();preview();}
  function setAction(a,on){if(on)state.actions.add(a);else state.actions.delete(a);if(!state.actions.size)state.actions.add("idle");if(a!=="idle"&&on)state.actions.delete("idle");render();preview();}
  function imgFrom(src){
    if(!src)return Promise.resolve(null);
    if(state.imageCache.has(src))return state.imageCache.get(src);
    const task=new Promise(resolve=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>resolve(null);im.src=src;});
    state.imageCache.set(src,task);
    if(state.imageCache.size>120){const first=state.imageCache.keys().next().value;state.imageCache.delete(first);}
    return task;
  }
  async function makeRig(ch){const parts={};for(const [p] of PARTS)parts[p]=await imgFrom(ch.parts[p]);delete parts.eyeR;delete parts.browR;const transforms=JSON.parse(JSON.stringify(ch.transforms||state.transforms||{}));delete transforms.eyeR;delete transforms.browR;return {parts,transforms,bones:{...(ch.bones||state.bones)},order:(ch.order||state.partOrder).filter(k=>k!=="eyeR"&&k!=="browR")};}
  function draw(rig,frame){
    const c=$("characterStudioPreview");if(!c)return;const x=c.getContext("2d");x.clearRect(0,0,c.width,c.height);x.fillStyle="#0b1224";x.fillRect(0,0,c.width,c.height);x.save();const cameraZoom=state.previewZoom||1;x.translate(c.width/2,c.height/2);x.scale(cameraZoom,cameraZoom);x.translate(-c.width/2,-c.height/2);
    const t=frame*.12, mode=state.mode||"Normal Idle", walk=/Walk|Run/.test(mode)||state.actions.has("walk"), sit=/Sitting/.test(mode)||state.actions.has("sitting"), talk=/Talk/.test(mode)||state.actions.has("talk");
    const fast=/Fast/.test(mode), speed=fast?1.8:1, jump=mode==="Jump", kick=mode==="Kick", carry=mode==="Carrying", angry=mode==="Angry", bob=jump?Math.abs(Math.sin(t*2.4))*-42:walk?Math.abs(Math.sin(t*speed))*8:sit?3:Math.sin(t*.5)*2;
    const coords={body:[180,175,92,112],head:[180,85,90,90],eyeL:[180,82,76,24],eyeR:[180,82,76,24],mouth:[180,119,22,12],browL:[180,65,80,16],browR:[180,65,80,16],upperArmL:[119,166,28,65],upperArmR:[241,166,28,65],lowerArmL:[112,225,24,58],lowerArmR:[248,225,24,58],palmL:[110,280,30,28],palmR:[250,280,30,28],upperLegL:[158,286,34,62],upperLegR:[202,286,34,62],lowerLegL:[158,342,30,62],lowerLegR:[202,342,30,62],footL:[150,393,48,22],footR:[202,393,48,22]};
    const order=state.partOrder;
    for(const key of order){const im=rig.parts[key];if(!im)continue;const base=coords[key],tr=rig.transforms[key]||{x:0,y:0,sx:1,sy:1,rot:0};let [cx,cy,w,h]=base;cx+=tr.x||0;cy+=tr.y||0;
      let dx=0,dy=0,rot=((tr.rot||0)+(state.bones[key]||0))*Math.PI/180;
      if(key.includes("Leg")||key.startsWith("foot")){if(walk)rot+=Math.sin(t*speed+(key.endsWith("L")?0:Math.PI))*(fast?.65:.42);if(sit)rot+=key.endsWith("L")?-.65:.65;if(kick&&key==="upperLegR")rot+=Math.sin(t*3)*1.05;if(kick&&key==="lowerLegR")rot-=Math.sin(t*3)*.7;}
      if(key.toLowerCase().includes("arm")||key.startsWith("palm")){if(walk)rot+=Math.sin(t*speed+(key.endsWith("L")?Math.PI:0))*.35;if(talk&&key.toLowerCase().includes("arm"))rot+=Math.sin(t*1.7)*.16;if(carry)rot+=key.endsWith("L")?-.75:-.75;if(angry)rot+=key.endsWith("L")?-.12:.12;}
      if(key==="mouth"&&talk){h*=.5+Math.abs(Math.sin(t*2.4))*1.6;}
      if((key==="eyeL"||key==="eyeR")&&state.activePreset.Eyes){if(/blink|wink|squint/.test(state.activePreset.Eyes)&&Math.sin(t*4)>.72)h*=.12;}
      if(key.startsWith("brow")&&angry)dy=5;if(key.startsWith("brow")&&state.activePreset.Eyebrows){if(/raise|surpris/.test(state.activePreset.Eyebrows))dy=-5;if(/lower|angry|frown/.test(state.activePreset.Eyebrows))dy=5;}
      if(state.manual.legs&&key.includes("Leg"))rot+=Math.sin(t*2)*.35;if(state.manual.arms&&key.toLowerCase().includes("arm"))rot+=Math.sin(t*2)*.4;if(state.manual.mouth&&key==="mouth")h*=.5+Math.abs(Math.sin(t*3))*1.5;if(state.manual.eyes&&key.startsWith("eye")&&Math.sin(t*3)>.6)h*=.1;if(state.manual.brows&&key.startsWith("brow"))dy=-6;
      const parentMap={lowerArmL:"upperArmL",lowerArmR:"upperArmR",palmL:"lowerArmL",palmR:"lowerArmR",lowerLegL:"upperLegL",lowerLegR:"upperLegR",footL:"lowerLegL",footR:"lowerLegR"};
      const parent=parentMap[key];
      if(parent){const pb=coords[parent];const pt=state.transforms[parent]||{x:0,y:0};const px=pb[0]+(pt.x||0),py=pb[1]-pb[3]/2+(pt.y||0);let pa=(state.bones[parent]||0)*Math.PI/180;if(walk&&parent.toLowerCase().includes("arm"))pa+=Math.sin(t*speed+(parent.endsWith("L")?Math.PI:0))*.35;if(walk&&parent.includes("Leg"))pa+=Math.sin(t*speed+(parent.endsWith("L")?0:Math.PI))*.42;const rx=cx-px,ry=cy-py;cx=px+rx*Math.cos(pa)-ry*Math.sin(pa);cy=py+rx*Math.sin(pa)+ry*Math.cos(pa);}
      const pivoted=/^(upperArm|lowerArm|upperLeg|lowerLeg)/.test(key);
      x.save();x.translate(cx,cy+(pivoted?-h/2:0)+bob+dy);x.rotate(rot);x.scale(tr.sx||1,tr.sy||1);x.drawImage(im,-w/2,pivoted?0:-h/2,w,h);if(key===state.selectedPart){x.save();x.strokeStyle="#22d3ee";x.lineWidth=3/Math.max(tr.sx||1,0.2);x.setLineDash([7,4]);x.strokeRect(-w/2-3,pivoted?-3:-h/2-3,w+6,h+6);x.setLineDash([]);x.restore();}x.restore();
    }
    x.restore();
  }
  async function preview(){const ch=state.characters.find(v=>v.id===state.selected);const rig=await makeRig({parts:ch?ch.parts:state.parts,transforms:ch?ch.transforms:state.transforms});draw(rig,state.previewFrame++);}
  async function addToLayer(){
    const ch=state.characters.find(v=>v.id===state.selected)||{id:"temp_"+Date.now(),name:(($("cs_name")&&$("cs_name").value)||"Character"),parts:{...state.parts},transforms:JSON.parse(JSON.stringify(state.transforms))};
    if(!PARTS.some(([p])=>ch.parts[p]))return alert("Pehle character ke parts upload/save karein.");
    const rig=await makeRig(ch),n=window.FRUXA_NLE;if(!n||!Array.isArray(n.tracks))return alert("Fruxa timeline abhi ready nahi hai.");
    state.history.unshift({name:ch.name,parts:{...ch.parts},transforms:JSON.parse(JSON.stringify(ch.transforms||state.transforms)),bones:{...(ch.bones||state.bones)},order:[...(ch.order||state.partOrder)]});state.history=state.history.slice(0,100);persist();render();
    n.tracks.push({id:"cs_layer_"+Date.now(),type:"char",label:"🧍 "+ch.name,item:{name:ch.name,rig,action:state.actions.has("talk")?"talk":state.actions.has("walk")?"walk":"idle",frames:240},start:+(n.curSec||0).toFixed(1),dur:10,x:960,y:540,scale:1,rot:0,flipX:1,chroma:"none",blend:"source-over",animIn:"none",animLoop:"none",animOut:"none",cropMask:"none",cropW:1,cropH:1,speed:1,pingPong:false,fxBright:100,fxCont:100,fxSat:100,fxBlur:0,opacity:1,keyframes:{}});
    n.selIdx=n.tracks.length-1;n.syncTimelineEnd();n.queueSave();n.renderTracks();n.requestDraw();close();
  }
  function installTimelineRenderer(){
    if(!window.FRUXA_RIG)return;
    window.FRUXA_RIG.drawRig=function(c,rig,action,frame,x,y,scale,rotDeg,opacity){
      const parts=rig.parts||{},tr=rig.transforms||{},t=frame*.12,walk=action==="walk"||action==="walk_talk",talk=action==="talk"||action==="walk_talk",sit=action==="sitting";
      const coords={body:[0,-5,92,112],head:[0,-95,90,90],eyeL:[0,-98,76,24],eyeR:[0,-98,76,24],mouth:[0,-61,22,12],browL:[0,-115,80,16],browR:[0,-115,80,16],upperArmL:[-61,-14,28,65],upperArmR:[61,-14,28,65],lowerArmL:[-68,45,24,58],lowerArmR:[68,45,24,58],palmL:[-70,100,30,28],palmR:[70,100,30,28],upperLegL:[-22,105,34,62],upperLegR:[22,105,34,62],lowerLegL:[-22,161,30,62],lowerLegR:[22,161,30,62],footL:[-30,212,48,22],footR:[22,212,48,22]};
      const aliases={upperArmL:"armL",upperArmR:"armR",upperLegL:"legL",upperLegR:"legR"};
      c.save();c.globalAlpha=opacity==null?1:opacity;c.translate(x,y+(walk?Math.abs(Math.sin(t))*8:0));c.rotate((rotDeg||0)*Math.PI/180);c.scale(scale||1,scale||1);
      const order=(rig.order||["upperLegL","upperLegR","lowerLegL","lowerLegR","footL","footR","body","upperArmL","upperArmR","lowerArmL","lowerArmR","palmL","palmR","head","eyeL","browL","mouth"]).filter(k=>parts[k]&&k!=="eyeR"&&k!=="browR");
      for(const k of order){const im=parts[k]||parts[aliases[k]];if(!im)continue;const b=coords[k]||({armL:[-42,-14,28,65],armR:[42,-14,28,65],legL:[-22,105,34,75],legR:[22,105,34,75]}[k]);if(!b)continue;
        const q=tr[k]||{},w=b[2]*(q.sx||1),h=b[3]*(q.sy||1);let a=((q.rot||0)+(rig.bones&&rig.bones[k]||0))*Math.PI/180;if(walk&&(k.includes("Leg")||k.startsWith("foot")))a+=Math.sin(t+(k.endsWith("L")?0:Math.PI))*.42;if(walk&&(k.toLowerCase().includes("arm")||k.startsWith("palm")))a+=Math.sin(t+(k.endsWith("L")?Math.PI:0))*.3;if(talk&&k==="mouth")h*=.5+Math.abs(Math.sin(t*2.4))*1.5;
        let px=b[0]+(q.x||0),py=b[1]+(q.y||0);
        const parentMap={lowerArmL:"upperArmL",lowerArmR:"upperArmR",palmL:"lowerArmL",palmR:"lowerArmR",lowerLegL:"upperLegL",lowerLegR:"upperLegR",footL:"lowerLegL",footR:"lowerLegR"};
        const parent=parentMap[k];
        if(parent&&coords[parent]){const pb=coords[parent],pt=tr[parent]||{},jx=pb[0]+(pt.x||0),jy=pb[1]-pb[3]/2+(pt.y||0),pa=((rig.bones&&rig.bones[parent])||0)*Math.PI/180,dx=px-jx,dy=py-jy;px=jx+dx*Math.cos(pa)-dy*Math.sin(pa);py=jy+dx*Math.sin(pa)+dy*Math.cos(pa);}
        const pivoted=/^(upperArm|lowerArm|upperLeg|lowerLeg)/.test(k);
        c.save();c.translate(px,py+(pivoted?-b[3]/2:0));c.rotate(a);c.scale(q.sx||1,q.sy||1);c.drawImage(im,-b[2]/2,pivoted?0:-b[3]/2,b[2],b[3]);c.restore();
      }c.restore();
    };
  }
  function init(){load();ensureUI();installTimelineRenderer();render();if(!state.timer)state.timer=setInterval(()=>{if($("characterStudioModal")&&$("characterStudioModal").style.display==="grid")preview();},120);}
  window.FRUXA_CHARACTER_STUDIO={open,close,upload,save,select,setAction,addToLayer,selectPart,setTransform,resetPart,zoom,setScale,movePart,playPreset,stopPreset,setMode,manualSet,manualClear,showPanel,deletePart,undo,redo,finishTransform,loadHistory,setBoneAngle,setPartCategory};
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();