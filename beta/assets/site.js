/* Pracownia JUKA — galerie, próbki na stronie głównej i podgląd zdjęć.
   Zdjęcia i lista plików pochodzą z osobnego repozytorium (galeria),
   które samo buduje manifest.json po każdym dodaniu zdjęć. */

// Adres galerii (GitHub Pages repozytorium PracowniaJuka-galeria).
// Jeśli kiedyś przeniesiesz galerię pod własną domenę, zmień tylko tę linię.
const GALLERY_BASE = "https://mmaterski123.github.io/PracowniaJuka-galeria/";

const url = (rel) => rel.startsWith("assets/") ? rel : GALLERY_BASE + rel.split("/").map(encodeURIComponent).join("/");

let manifestPromise = null;
function loadManifest() {
  if (!manifestPromise) {
    manifestPromise = fetch(GALLERY_BASE + "manifest.json", { cache: "no-cache" })
      .then((r) => {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      });
  }
  return manifestPromise;
}

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (n === 1) return one;
  if (m10 >= 2 && m10 <= 4 && !(m100 >= 12 && m100 <= 14)) return few;
  return many;
}

const fold = (s) =>
  (s || "").toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) node.append(c);
  return node;
}

/* ---------- Menu na telefonie ---------- */
const toggle = document.querySelector(".nav-toggle");
if (toggle) {
  const nav = document.getElementById("menu");
  toggle.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(open));
  });
}

/* ---------- Galeria: układ kolumnowy ---------- */
function Gallery(root, items, opts) {
  this.root = root;
  this.all = items;
  this.view = items;
  this.opts = opts;
  this.cols = 0;
  this.render();
  let t;
  new ResizeObserver(() => {
    clearTimeout(t);
    t = setTimeout(() => this.cols !== this.colCount() && this.render(), 120);
  }).observe(root);
}

Gallery.prototype.colCount = function () {
  const w = this.root.clientWidth || 320;
  return Math.max(2, Math.min(6, Math.floor((w + 16) / (this.opts.minCard + 16))));
};

Gallery.prototype.render = function () {
  this.cols = this.colCount();
  if (document.body.dataset.collection === "wzory") {
    const grid = el("div", {class:"samples"}, this.view.map((item,i)=>this.card(item,i)));
    this.root.replaceChildren(grid);
    this.root.setAttribute("aria-busy","false");
    return;
  }
  const heights = new Array(this.cols).fill(0);
  const cols = heights.map(() => el("div", { class: "col" }));
  this.view.forEach((item, idx) => {
    let k = 0;
    for (let i = 1; i < this.cols; i++) if (heights[i] < heights[k]) k = i;
    cols[k].append(this.card(item, idx));
    heights[k] += item.h / item.w + (this.opts.captions ? 0.22 : 0.04);
  });
  const wrap = el("div", { class: "columns" }, cols);
  this.root.replaceChildren(wrap);
  this.root.setAttribute("aria-busy", "false");
};

Gallery.prototype.card = function (item, idx) {
  const img = el("img", {
    src: url(item.thumb),
    alt: item.name || this.opts.fallbackAlt,
    width: item.w, height: item.h, loading: "lazy", decoding: "async",
  });
  const btn = el("button", { type: "button", class: "card-btn", "aria-label": "Powiększ: " + (item.name || this.opts.fallbackAlt) }, img);
  btn.addEventListener("click", () => Lightbox.open(this.view, idx, this.opts, btn));
  const fig = el("figure", { class: "card" }, btn);
  if (this.opts.captions && item.name) fig.append(el("figcaption", { text: item.name }));
  return fig;
};

Gallery.prototype.filter = function (q) {
  const f = fold(q.trim());
  this.view = f ? this.all.filter((i) => fold(i.name).includes(f)) : this.all;
  this.render();
  return this.view.length;
};

/* ---------- Podgląd zdjęcia (lightbox) ---------- */
const Lightbox = {
  dlg: null, items: [], i: 0, opts: null, opener: null, token: 0,

  build() {
    const d = el("dialog", { class: "lightbox", "aria-label": "Podgląd zdjęcia" });
    d.innerHTML =
      '<button type="button" class="lb-btn lb-close" aria-label="Zamknij">×</button>' +
      '<button type="button" class="lb-btn lb-prev" aria-label="Poprzednie zdjęcie">‹</button>' +
      '<button type="button" class="lb-btn lb-next" aria-label="Następne zdjęcie">›</button>' +
      '<div class="lb-inner"><div class="lb-stage"><img alt=""></div>' +
      '<div class="lb-bar"><p class="lb-title"></p><a class="button lb-ask"></a></div></div>';
    document.body.append(d);
    d.querySelector(".lb-close").onclick = () => d.close();
    d.querySelector(".lb-prev").onclick = () => this.go(-1);
    d.querySelector(".lb-next").onclick = () => this.go(1);
    d.addEventListener("click", (e) => {
      if (e.target === d || e.target.classList.contains("lb-inner") || e.target.classList.contains("lb-stage")) d.close();
    });
    d.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") this.go(-1);
      if (e.key === "ArrowRight") this.go(1);
    });
    d.addEventListener("close", () => {
      document.body.style.overflow = "";
      if (this.opener) this.opener.focus();
    });
    let x0 = null;
    d.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    d.addEventListener("touchend", (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 50) this.go(dx < 0 ? 1 : -1);
      x0 = null;
    });
    this.dlg = d;
  },

  open(items, i, opts, opener) {
    if (!this.dlg) this.build();
    this.items = items; this.i = i; this.opts = opts; this.opener = opener;
    document.body.style.overflow = "hidden";
    this.dlg.showModal();
    this.show();
  },

  go(step) {
    const n = this.items.length;
    this.i = (this.i + step + n) % n;
    this.show();
  },

  show() {
    const item = this.items[this.i];
    const d = this.dlg, img = d.querySelector(".lb-stage img");
    const title = item.name || "";
    const single = this.items.length < 2;
    d.querySelector(".lb-prev").hidden = single;
    d.querySelector(".lb-next").hidden = single;
    const t = d.querySelector(".lb-title");
    t.textContent = title; t.hidden = !title;

    // najpierw miniatura (jest już w pamięci), potem pełna jakość
    const mine = ++this.token;
    img.alt = title || this.opts.fallbackAlt;
    img.src = url(item.thumb);
    const big = new Image();
    big.onload = () => { if (mine === this.token) img.src = big.src; };
    big.src = url(item.full);
    [1, -1].forEach((s) => {
      const nb = this.items[(this.i + s + this.items.length) % this.items.length];
      if (nb) new Image().src = url(nb.full);
    });

    // przycisk "Zapytaj" — formularz z tematem zapytania
    const ask = d.querySelector(".lb-ask");
    ask.textContent = this.opts.askLabel;
    const subject = this.opts.askSubject(item);
    ask.href = "index.html?temat=" + encodeURIComponent(subject) + "#zapytanie";
  },
};

/* ---------- Strony galerii ---------- */
const CONFIG = {
  wzory: {
    minCard: 170, captions: true, fallbackAlt: "Wzór", askLabel: "Zapytaj o ten wzór",
    askSubject: (i) => `Zapytanie o wzór „${i.name || "ze zdjęcia"}”`,
    nouns: ["wzór", "wzory", "wzorów"], empty: "Wzory pojawią się tutaj wkrótce.",
  },
  produkty: {
    minCard: 230, captions: true, fallbackAlt: "Produkt Pracowni JUKA", askLabel: "Zapytaj o ten produkt",
    askSubject: (i) => `Zapytanie o produkt${i.name ? ` „${i.name}”` : ""}`,
    nouns: ["zdjęcie", "zdjęcia", "zdjęć"], empty: "Gotowe produkty pojawią się tutaj wkrótce.",
  },
};

async function initGallery(name) {
  const cfg = CONFIG[name];
  const host = document.getElementById("galeria");
  const counter = document.getElementById("licznik");
  let items;
  try {
    items = name === "produkty"
      ? await fetch("assets/przymiarka.json?v=2").then(r => r.json())
      : (await loadManifest()).collections[name] || [];
  } catch (e) {
    host.setAttribute("aria-busy", "false");
    host.replaceChildren(el("p", { class: "gallery-note" }, [
      "Nie udało się wczytać galerii. Odśwież stronę za chwilę albo ",
      el("a", { href: "index.html#kontakt", text: "napisz do mnie" }), ".",
    ]));
    return;
  }
  if (!items.length) {
    host.setAttribute("aria-busy", "false");
    host.replaceChildren(el("p", { class: "gallery-note", text: cfg.empty }));
    return;
  }

  const gallery = new Gallery(host, items, cfg);
  const [one, few, many] = cfg.nouns;
  const total = items.length;
  counter.textContent = `${total} ${plural(total, one, few, many)}`;

  const search = document.getElementById("szukaj");
  if (search) {
    search.addEventListener("input", () => {
      const n = gallery.filter(search.value);
      if (!search.value.trim()) counter.textContent = `${total} ${plural(total, one, few, many)}`;
      else if (n) counter.textContent = `Znaleziono ${n} z ${total}`;
      else counter.textContent = "";
      if (!n) {
        host.replaceChildren(el("p", { class: "gallery-note" }, [
          "Nie ma takiego wzoru w katalogu. Masz własny projekt? ",
          el("a", { href: "jak-zamawiac.html", text: "Zobacz, jak zamawiać" }), ".",
        ]));
      }
    });
  }
}

const page = document.body.dataset;

if (page.collection) initGallery(page.collection);

const form = document.querySelector("#zapytanie");
if (form) {
  const subject = new URLSearchParams(location.search).get("temat");
  if (subject) form.elements.temat.value = subject.slice(0,220);
  const status = form.querySelector("[role=status]");
  form.querySelector("button").disabled = false;
  form.onsubmit = event => {
    event.preventDefault();
    status.textContent = "To tylko makieta. Wiadomość nie została wysłana ani zapisana.";
  };
  form.addEventListener("input", () => { status.textContent = ""; });
}

/* Warianty zdjęć w wersji beta */
const collage = document.querySelector(".hero-media");
if (collage) {
  const sets = {
    stuptuty: Array.from(collage.querySelectorAll("img"), img => [img.getAttribute("src").slice(7), img.alt]),
    teren: [["las.jpg","Na leśnej ścieżce"],["woda.jpg","Różowa kurtka nad wodą"],["laka.jpg","Na łące z kijkami"]],
    detale: [["juka-4.webp","Nerka z górskim krajobrazem"],["trasa45.jpg","Stuptuty na trasie"],["juka-20.webp","Stuptuty z granatowym lasem we mgle"]]
  };
  const selectSet = key => {
    if (!Object.hasOwn(sets,key)) return;
    collage.dataset.set = key;
    collage.querySelectorAll("img").forEach((img,i) => {
      const [file,alt] = sets[key][i];
      img.src = "assets/" + file;
      img.alt = alt;
    });
    document.querySelectorAll(".variants button").forEach(btn =>
      btn.setAttribute("aria-pressed",String(btn.dataset.set === key)));
  };
  const variants = document.querySelector(".variants");
  selectSet(new URLSearchParams(location.search).get("kadr") || "stuptuty");
  variants.onclick = e => {
    const key = e.target.dataset.set;
    if (!key) return;
    selectSet(key);
    const target = new URL(location.href);
    target.searchParams.set("kadr",key);
    history.replaceState(null,"",target);
  };
}
