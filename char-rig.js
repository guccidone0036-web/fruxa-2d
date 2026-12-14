window.FRUXA_RIG = {
  characters: [],
  builder: { name: "Hero Boy", head: null, body: null, armL: null, armR: null, legL: null, legR: null },
  openBuilder: function () {
    document.getElementById("rigModal").style.display = "grid";
  },
  loadPart: function (part, inp) {
    const f = inp.files[0];
    if (!f) return;
    const img = new Image();
    img.src = URL.createObjectURL(f);
    img.onload = () => {
      this.builder[part] = img;
      const lbl = document.getElementById("lbl_" + part);
      if (lbl) lbl.textContent = "✅ " + part.toUpperCase();
    };
  },
  saveCharacter: function () {
    const nm = document.getElementById("rigCharName").value.trim() || "Custom Character";
    const rigObj = {
      id: "rig_" + Date.now(),
      name: nm,
      parts: { ...this.builder },
      action: "idle"
    };
    this.characters.push(rigObj);
    ["idle", "walk", "talk", "walk_talk", "sitting"].forEach(act => {
      const label = `${nm} (${act.replace("_", "+").toUpperCase()})`;
      FRUXA_FLA.library.push({
        id: rigObj.id + "_" + act,
        name: label,
        frames: 120,
        rig: rigObj,
        action: act,
        source: "Fruxa Rig"
      });
    });
    FRUXA_FLA.renderLibrary();
    document.getElementById("rigModal").style.display = "none";
    alert(`✅ ${nm} ke 5 animations (Idle, Walk, Talk, Walk+Talk, Sitting) ready hain!`);
  },
  drawRig: function (c, rig, action, frame, x, y, scale, rotDeg, opacity) {
    c.save();
    c.globalAlpha = opacity != null ? opacity : 1;
    c.translate(x, y);
    c.rotate((rotDeg || 0) * Math.PI / 180);
    c.scale(scale || 1, scale || 1);

    const t = frame * 0.25;
    const isWalk = action === "walk" || action === "walk_talk";
    const isTalk = action === "talk" || action === "walk_talk";
    const isSit = action === "sitting";

    const bobY = isSit ? 35 : (isWalk ? Math.abs(Math.sin(t)) * -10 : Math.sin(t * 0.5) * 3);
    const legSwing = isWalk ? Math.sin(t) * 0.45 : (isSit ? -1.1 : 0);
    const armSwing = isWalk ? -Math.sin(t) * 0.4 : (isTalk ? Math.sin(t * 1.4) * 0.25 : 0.08);
    const mouthOpen = isTalk ? Math.abs(Math.sin(t * 2.2)) * 12 + 3 : 2;

    c.translate(0, bobY);
    const p = rig.parts || {};

    // Left Leg (Locked Hip Joint)
    c.save(); c.translate(-18, 45); c.rotate(legSwing);
    if (p.legL) c.drawImage(p.legL, -15, 0, 30, 75);
    else { c.fillStyle = "#1e3a8a"; c.fillRect(-10, 0, 20, 70); }
    c.restore();

    // Right Leg (Locked Hip Joint)
    c.save(); c.translate(18, 45); c.rotate(-legSwing);
    if (p.legR) c.drawImage(p.legR, -15, 0, 30, 75);
    else { c.fillStyle = "#1d4ed8"; c.fillRect(-10, 0, 20, 70); }
    c.restore();

    // Torso / Body (Center Anchor)
    if (p.body) c.drawImage(p.body, -40, -45, 80, 95);
    else { c.fillStyle = "#f97316"; c.beginPath(); c.roundRect(-32, -40, 64, 88, 16); c.fill(); }

    // Left Arm (Locked Shoulder Joint)
    c.save(); c.translate(-34, -30); c.rotate(armSwing);
    if (p.armL) c.drawImage(p.armL, -12, 0, 24, 65);
    else { c.fillStyle = "#fed7aa"; c.fillRect(-8, 0, 16, 60); }
    c.restore();

    // Right Arm (Locked Shoulder Joint)
    c.save(); c.translate(34, -30); c.rotate(-armSwing);
    if (p.armR) c.drawImage(p.armR, -12, 0, 24, 65);
    else { c.fillStyle = "#fed7aa"; c.fillRect(-8, 0, 16, 60); }
    c.restore();

    // Head + LipSync Mouth (Locked Neck Joint)
    c.save(); c.translate(0, -48); c.rotate(isTalk ? Math.sin(t) * 0.05 : 0);
    if (p.head) c.drawImage(p.head, -42, -80, 84, 84);
    else {
      c.fillStyle = "#fed7aa"; c.beginPath(); c.arc(0, -40, 36, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#0f172a"; c.beginPath(); c.arc(-12, -46, 4, 0, Math.PI * 2); c.arc(12, -46, 4, 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = "#be123c";
    c.beginPath(); c.ellipse(0, -24, 9, mouthOpen * 0.5, 0, 0, Math.PI * 2); c.fill();
    c.restore();

    c.restore();
  }
};
