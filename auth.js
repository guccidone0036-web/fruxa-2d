window.FRUXA_2D_AUTH = {
  init: function () {
    const u = localStorage.getItem("f2d_user");
    const box = document.getElementById("authBox");
    if (u && u.startsWith("{")) {
      if (box) box.style.display = "none";
      return;
    }
    localStorage.removeItem("f2d_user");
    const s = document.createElement("script");
    s.src = "https://" + ["accounts", "google", "com"].join(".") + "/gsi/client";
    s.onload = () => {
      google.accounts.id.initialize({
        client_id: FRUXA_2D_CFG.googleClientId,
        callback: (res) => {
          try {
            const p = JSON.parse(atob(res.credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
            if (!p.email_verified) return alert("Verified Google account zaroori hai!");
            localStorage.setItem("f2d_user", JSON.stringify({ name: p.name || p.email, email: p.email }));
            if (box) box.style.display = "none";
          } catch (e) { alert("Google Sign-In Error"); }
        }
      });
      const btn = document.getElementById("g2dBtn");
      if (btn) google.accounts.id.renderButton(btn, { theme: "filled_blue", size: "large", text: "continue_with", width: 250 });
    };
    document.head.appendChild(s);
  },
  logout: function () {
    localStorage.removeItem("f2d_user");
    if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
    location.reload();
  }
};
