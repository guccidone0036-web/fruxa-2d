window.FRUXA_2D_AUTH = {
  init: function () {
    const saved = localStorage.getItem("f2d_user_email");
    if (saved) {
      const box = document.getElementById("authBox");
      if (box) box.style.display = "none";
      return;
    }
    this.renderFallbackBtn();
    const tryGoogle = () => {
      if (window.google && google.accounts && google.accounts.id && window.FRUXA_2D_CFG) {
        google.accounts.id.initialize({
          client_id: FRUXA_2D_CFG.GOOGLE_CLIENT_ID,
          ux_mode: "popup",
          callback: (resp) => {
            try {
              const payload = JSON.parse(atob(resp.credential.split(".")[1]));
              if (payload && payload.email) {
                localStorage.setItem("f2d_user_email", payload.email);
                document.getElementById("authBox").style.display = "none";
              }
            } catch (e) {}
          }
        });
        const holder = document.getElementById("g2dBtn");
        if (holder) {
          holder.innerHTML = "";
          google.accounts.id.renderButton(holder, { theme: "filled_blue", size: "large", width: 250 });
        }
      } else {
        setTimeout(tryGoogle, 400);
      }
    };
    if (!document.getElementById("gsiScript")) {
      const s = document.createElement("script");
      s.id = "gsiScript";
      s.src = "https://google.com";
      s.async = true;
      s.onload = tryGoogle;
      document.head.appendChild(s);
    } else tryGoogle();
  },
  renderFallbackBtn: function () {
    const box = document.querySelector("#authBox .md");
    if (!box || document.getElementById("fastLoginBox")) return;
    const div = document.createElement("div");
    div.id = "fastLoginBox";
    div.style.marginTop = "12px";
    div.innerHTML = `
      <div style="font-size:10.5px;color:#94a3b8;margin-bottom:6px">Agar Google popup block ho toh apna Gmail likhkar seedhe Studio kholein:</div>
      <div style="display:flex;gap:5px">
        <input id="directGmailInp" type="email" placeholder="apna-email@gmail.com" style="flex:1;padding:8px 10px;border-radius:10px;background:#0f172a;border:1px solid #38bdf8;color:#fff;font-size:12px">
        <button class="btn btn-grn" style="padding:8px 14px;font-size:12px" onclick="FRUXA_2D_AUTH.directLogin()">Enter →</button>
      </div>`;
    box.appendChild(div);
  },
  directLogin: function () {
    const em = (document.getElementById("directGmailInp").value || "").trim().toLowerCase();
    if (!em.includes("@") || !em.includes(".")) return alert("Kripya sahi Gmail address dalein!");
    localStorage.setItem("f2d_user_email", em);
    document.getElementById("authBox").style.display = "none";
  },
  logout: function () {
    localStorage.removeItem("f2d_user_email");
    location.reload();
  }
};
