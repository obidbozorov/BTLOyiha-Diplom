// Admin panel uslubidagi umumiy maket: yon menyu + yuqori panel.
// Oddiy (module bo'lmagan) skript — sahifa chizilishi bilan darhol ishlaydi.
(function () {
  const path = location.pathname.replace(/\.html$/, "").replace(/\/$/, "") || "/";
  const oldHeader = document.querySelector("header.top");
  const main = document.querySelector("main");
  const footer = document.querySelector("body > footer");
  if (!main) return;

  // Sahifa sarlavhasi yuqori panelga ko'chadi
  const h1 = main.querySelector("h1");
  const title = h1 ? h1.textContent : document.title;
  if (h1) h1.remove();

  // Admin sahifasidagi ko'rinish: "" (boshqaruv paneli) | "yaratish" | "diplomlar"
  const view = () => (path === "/admin" ? location.hash.replace("#", "") : null);
  const isActive = (href) => {
    const [p, h = ""] = href.split("#");
    return path === p && (p !== "/admin" || view() === h);
  };
  const item = (href, icon, text) =>
    `<a href="${href}" class="side-link${isActive(href) ? " active" : ""}"><span class="side-ico">${icon}</span><span>${text}</span></a>`;

  /** Kirgan universitet (header.js/admin.js saqlaydi) — faqat kontrakti bo'lsa universitet hisoblanadi. */
  const session = () => { try { return JSON.parse(localStorage.getItem("diplom.session") || "null"); } catch { return null; } };

  function uniGroup() {
    const s = session();
    const open = item("/admin#ochish", "🏫", "Universitet ochish");
    if (!s?.contract) return item("/admin", "🎓", "Universitet paneli") + open;
    return `
      <div class="side-uni" title="${s.universityName || ""}">🎓 ${(s.universityName || "Universitet").replace(/</g, "&lt;")}</div>
      ${item("/admin", "📊", "Boshqaruv paneli")}
      ${item("/admin#yaratish", "➕", "Diplom yaratish")}
      ${item("/admin#diplomlar", "📋", "Diplomlar ro'yxati")}
      ${open}`;
  }

  const aside = document.createElement("aside");
  aside.className = "sidebar";
  aside.innerHTML = `
    <a class="side-logo" href="/"><span class="dot">✓</span><span>Diplom<br><small>reyestri</small></span></a>
    <div class="side-group">Umumiy</div>
    ${item("/", "🔍", "Diplomni tekshirish")}
    ${item("/university", "🏛️", "Universitetlar")}
    <div class="side-group">Universitet</div>
    <div id="uniGroup">${uniGroup()}</div>
    <div class="side-foot">
      <div class="net"><span class="net-dot"></span> Ethereum Sepolia</div>
      <div class="muted-l">Ma'lumotlar blokcheyndan o'qiladi</div>
    </div>`;

  const topbar = document.createElement("div");
  topbar.className = "topbar";
  topbar.innerHTML = `
    <button type="button" class="burger" aria-label="Menyu">☰</button>
    <div class="top-title">${title}</div>
    <div class="top-right" id="nav"></div>`;

  const content = document.createElement("div");
  content.className = "content";
  content.appendChild(topbar);
  main.classList.add("page");
  content.appendChild(main);
  if (footer) content.appendChild(footer);

  const shell = document.createElement("div");
  shell.className = "shell";
  shell.append(aside, content);
  const backdrop = document.createElement("div");
  backdrop.className = "backdrop";
  shell.appendChild(backdrop);

  if (oldHeader) oldHeader.replaceWith(shell);
  else document.body.prepend(shell);
  document.body.classList.add("app");

  // Kirish/chiqish yoki ko'rinish (#yaratish) o'zgarganda menyuni yangilash
  const rerender = () => { aside.querySelector("#uniGroup").innerHTML = uniGroup(); };
  window.addEventListener("diplom-session", rerender);
  window.addEventListener("storage", (e) => e.key === "diplom.session" && rerender());
  window.addEventListener("hashchange", rerender);

  // Mobil menyu
  const toggle = (open) => document.body.classList.toggle("menu-open", open);
  topbar.querySelector(".burger").onclick = () => toggle(!document.body.classList.contains("menu-open"));
  backdrop.onclick = () => toggle(false);
  aside.addEventListener("click", (e) => { if (e.target.closest("a")) toggle(false); });
})();
